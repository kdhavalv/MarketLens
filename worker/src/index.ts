import { cacheGetJson, cacheKey, cachePutJson } from './cache'
import { corsHeaders, errorResponse, json, withCors } from './http'
import { TwelveDataProvider } from './providers/twelvedata'
import { normalizeSymbol, normalizeSymbols } from './symbols'
import type { CandleSeries, NormalizedSymbol, Provider, Quote, SearchResult } from './types'

export interface Env {
  TWELVE_DATA_API_KEY?: string
  CACHE?: KVNamespace
  ALLOWED_ORIGINS?: string
}

const DEFAULT_ALLOWED_ORIGINS = ['https://kdhavalv.github.io']

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS)
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, allowedOrigins) })
    }

    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'

    try {
      let response: Response
      switch (path) {
        case '/':
        case '/health':
          response = json({ ok: true, service: 'marketlens-api', time: new Date().toISOString() })
          break
        case '/api/search':
          response = await handleSearch(request, url, env)
          break
        case '/api/quote':
          response = await handleQuote(request, url, env)
          break
        case '/api/candles':
          response = await handleCandles(request, url, env)
          break
        case '/api/stream-token':
          response = errorResponse(501, 'not_implemented', 'Live stream is planned for M3.')
          break
        default:
          response = errorResponse(404, 'not_found', `No route for ${path}`)
      }
      return withCors(response, request, allowedOrigins)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected error'
      const status = isUserError(message) ? 400 : 502
      const code = status === 400 ? 'bad_request' : 'upstream_error'
      return withCors(errorResponse(status, code, message), request, allowedOrigins)
    }
  },
}

async function handleSearch(_request: Request, url: URL, env: Env): Promise<Response> {
  const q = (url.searchParams.get('q') ?? '').trim()
  if (!q) return errorResponse(400, 'bad_request', 'Query parameter "q" is required')
  if (q.length < 2) return errorResponse(400, 'bad_request', 'Query "q" must be at least 2 characters')

  const limit = clampInt(url.searchParams.get('limit'), 10, 1, 20)
  const key = cacheKey(['search', q, limit])
  const cached = await cacheGetJson<{ results: SearchResult[] }>(env.CACHE, key)
  if (cached) {
    return json({ ...cached, cached: true })
  }

  const provider = getProvider(env)
  const results = await provider.search(q, limit)
  const payload = {
    query: q,
    results,
    delayed: true,
    delayMinutes: 15,
    source: provider.name,
  }
  await cachePutJson(env.CACHE, key, payload, { ttlSeconds: 24 * 60 * 60 })
  return json({ ...payload, cached: false })
}

async function handleQuote(_request: Request, url: URL, env: Env): Promise<Response> {
  const raw = (url.searchParams.get('symbols') ?? '').trim()
  if (!raw) return errorResponse(400, 'bad_request', 'Query parameter "symbols" is required')

  const inputs = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (inputs.length === 0) return errorResponse(400, 'bad_request', 'At least one symbol is required')
  if (inputs.length > 20) return errorResponse(400, 'bad_request', 'Maximum 20 symbols per request')

  const symbols = normalizeSymbols(inputs)
  const provider = getProvider(env)

  const quotes: Quote[] = []
  const errors: Array<{ symbol: string; message: string }> = []
  const missing: NormalizedSymbol[] = []
  const cachedById = new Map<string, Quote>()

  // Read per-symbol cache first.
  await Promise.all(
    symbols.map(async (symbol) => {
      const key = cacheKey(['quote', symbol.id])
      const cached = await cacheGetJson<Quote>(env.CACHE, key)
      if (cached) {
        cachedById.set(symbol.id, cached)
      } else {
        missing.push(symbol)
      }
    }),
  )

  // Fetch missing from provider.
  if (missing.length > 0) {
    const fetched = await Promise.allSettled(missing.map((s) => provider.getQuotes([s]).then((r) => r[0])))
    for (let i = 0; i < missing.length; i++) {
      const symbol = missing[i]
      const result = fetched[i]
      if (result.status === 'fulfilled' && result.value) {
        const quote = result.value
        quotes.push(quote)
        // Cloudflare KV requires expirationTtl >= 60.
        await cachePutJson(env.CACHE, cacheKey(['quote', symbol.id]), quote, { ttlSeconds: 60 })
      } else {
        const message = result.status === 'rejected' ? formatError(result.reason) : 'No quote returned'
        errors.push({ symbol: symbol.id, message })
      }
    }
  }

  // Add cached quotes in requested order.
  for (const symbol of symbols) {
    const cached = cachedById.get(symbol.id)
    if (cached) quotes.push(cached)
  }

  // Preserve requested order.
  const byId = new Map(quotes.map((q) => [q.symbol, q]))
  const ordered = symbols.map((s) => byId.get(s.id)).filter((q): q is Quote => !!q)

  return json({
    quotes: ordered,
    errors,
    delayed: true,
    delayMinutes: 15,
    source: provider.name,
    cachedCount: cachedById.size,
  })
}

async function handleCandles(_request: Request, url: URL, env: Env): Promise<Response> {
  const rawSymbol = (url.searchParams.get('symbol') ?? '').trim()
  if (!rawSymbol) return errorResponse(400, 'bad_request', 'Query parameter "symbol" is required')

  const interval = (url.searchParams.get('interval') ?? '1d').trim().toLowerCase()
  const range = (url.searchParams.get('range') ?? '1y').trim().toLowerCase()
  validateInterval(interval)
  validateRange(range)

  const symbol = normalizeSymbol(rawSymbol)
  const key = cacheKey(['candles', symbol.id, interval, range])
  const cached = await cacheGetJson<CandleSeries>(env.CACHE, key)
  if (cached) {
    return json({ ...cached, cached: true })
  }

  const provider = getProvider(env)
  const series = await provider.getCandles(symbol, interval, range)
  const ttlSeconds = isIntradayInterval(interval) ? 60 : 60 * 60
  await cachePutJson(env.CACHE, key, series, { ttlSeconds })
  return json({ ...series, cached: false })
}

function getProvider(env: Env): Provider {
  const key = env.TWELVE_DATA_API_KEY
  if (!key) {
    throw new Error('TWELVE_DATA_API_KEY is not configured')
  }
  return new TwelveDataProvider(key)
}

function parseAllowedOrigins(value: string | undefined): string[] {
  const items = (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return [...new Set([...DEFAULT_ALLOWED_ORIGINS, ...items])]
}

function clampInt(value: string | null, fallback: number, min: number, max: number): number {
  if (value === null || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.floor(n)))
}

function validateInterval(interval: string): void {
  const allowed = new Set(['1min', '5min', '15min', '30min', '1h', '4h', '1d', '1day', '1w', '1week', '1m', '1month'])
  if (!allowed.has(interval)) {
    throw new Error(`Unsupported interval: ${interval}`)
  }
}

function validateRange(range: string): void {
  const allowed = new Set(['1d', '5d', '1m', '3m', '6m', '1y', '5y'])
  if (!allowed.has(range)) {
    throw new Error(`Unsupported range: ${range}`)
  }
}

function isIntradayInterval(interval: string): boolean {
  return ['1min', '5min', '15min', '30min', '1h', '4h'].includes(interval)
}

function isUserError(message: string): boolean {
  return (
    message.startsWith('Unsupported ') ||
    message.startsWith('Invalid symbol') ||
    message.startsWith('Symbol is required') ||
    message.includes('parameter') ||
    message.includes('At least one symbol') ||
    message.includes('Maximum 20 symbols')
  )
}

function formatError(err: unknown): string {
  if (err instanceof Error) return err.message
  return String(err)
}
