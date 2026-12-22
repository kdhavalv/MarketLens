import type { Candle, CandleSeries, NormalizedSymbol, Provider, Quote, SearchResult } from '../types'

const BASE_URL = 'https://api.twelvedata.com'
const SOURCE = 'twelvedata'
const DELAY_MINUTES = 15

interface TDQuote {
  symbol?: string
  name?: string
  exchange?: string
  mic_code?: string
  currency?: string
  datetime?: string
  timestamp?: number
  open?: string | number
  high?: string | number
  low?: string | number
  close?: string | number
  volume?: string | number
  previous_close?: string | number
  change?: string | number
  percent_change?: string | number
  is_market_open?: boolean
  code?: number
  status?: string
  message?: string
}

interface TDSearchItem {
  symbol: string
  instrument_name: string
  exchange: string
  mic_code?: string
  exchange_timezone?: string
  instrument_type?: string
  country?: string
  currency?: string
}

interface TDTimeSeries {
  meta?: {
    symbol?: string
    interval?: string
    currency?: string
    exchange?: string
    mic_code?: string
    type?: string
  }
  values?: Array<{
    datetime: string
    open: string
    high: string
    low: string
    close: string
    volume?: string
  }>
  status?: string
  code?: number
  message?: string
}

export class TwelveDataProvider implements Provider {
  readonly name = SOURCE

  constructor(private readonly apiKey: string) {}

  async search(query: string, limit: number): Promise<SearchResult[]> {
    const url = new URL(`${BASE_URL}/symbol_search`)
    url.searchParams.set('symbol', query)
    url.searchParams.set('outputsize', String(limit))
    url.searchParams.set('apikey', this.apiKey)

    const data = await fetchJson<{ data?: TDSearchItem[]; status?: string; message?: string }>(url)
    const items = data.data ?? []
    return items.slice(0, limit).map((item) => ({
      symbol: toInternalSymbol(item),
      name: item.instrument_name,
      exchange: item.mic_code || item.exchange || 'UNKNOWN',
      market: inferMarketFromCountry(item.country, item.exchange, item.mic_code),
      currency: item.currency,
      type: item.instrument_type,
    }))
  }

  async getQuotes(symbols: NormalizedSymbol[]): Promise<Quote[]> {
    // Twelve Data behaves differently for single vs multiple symbols and mixed exchanges.
    // Request individually to keep mapping deterministic; caching above this layer limits cost.
    const results = await Promise.all(symbols.map((s) => this.getQuoteOne(s)))
    return results
  }

  async getCandles(symbol: NormalizedSymbol, interval: string, range: string): Promise<CandleSeries> {
    const tdInterval = mapInterval(interval)
    const outputsize = rangeToOutputSize(interval, range)

    const url = new URL(`${BASE_URL}/time_series`)
    url.searchParams.set('symbol', symbol.providerSymbol)
    if (symbol.providerExchange && symbol.exchange !== 'US') {
      url.searchParams.set('exchange', symbol.providerExchange)
    }
    url.searchParams.set('interval', tdInterval)
    url.searchParams.set('outputsize', String(outputsize))
    url.searchParams.set('order', 'ASC')
    url.searchParams.set('apikey', this.apiKey)

    const data = await fetchJson<TDTimeSeries>(url)
    if (data.status === 'error') {
      throw new Error(data.message || 'Twelve Data time_series error')
    }

    const candles = (data.values ?? [])
      .map((bar) => toCandle(bar))
      .filter((c): c is Candle => c !== null)
      .sort((a, b) => a.t - b.t)

    return {
      symbol: symbol.id,
      interval,
      range,
      candles,
      delayed: true,
      delayMinutes: DELAY_MINUTES,
      source: SOURCE,
    }
  }

  private async getQuoteOne(symbol: NormalizedSymbol): Promise<Quote> {
    const url = new URL(`${BASE_URL}/quote`)
    url.searchParams.set('symbol', symbol.providerSymbol)
    if (symbol.providerExchange && symbol.exchange !== 'US') {
      url.searchParams.set('exchange', symbol.providerExchange)
    }
    url.searchParams.set('apikey', this.apiKey)

    const data = await fetchJson<TDQuote>(url)
    if (data.status === 'error' || data.code) {
      throw new Error(data.message || `Twelve Data quote error for ${symbol.id}`)
    }

    const price = toNumber(data.close)
    const previousClose = toNumber(data.previous_close)
    const change = toNumber(data.change) ?? (price !== null && previousClose !== null ? price - previousClose : null)
    const changePercent =
      toNumber(data.percent_change) ??
      (change !== null && previousClose ? (change / previousClose) * 100 : null)

    return {
      symbol: symbol.id,
      name: data.name,
      exchange: data.mic_code || data.exchange || symbol.exchange,
      currency: data.currency,
      price,
      open: toNumber(data.open),
      high: toNumber(data.high),
      low: toNumber(data.low),
      previousClose,
      change,
      changePercent,
      volume: toNumber(data.volume),
      timestamp: typeof data.timestamp === 'number' ? data.timestamp : null,
      marketState: data.is_market_open ? 'open' : 'closed',
      delayed: true,
      delayMinutes: DELAY_MINUTES,
      source: SOURCE,
    }
  }
}

async function fetchJson<T>(url: URL): Promise<T> {
  const res = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
  })
  const text = await res.text()
  let data: T
  try {
    data = JSON.parse(text) as T
  } catch {
    throw new Error(`Invalid JSON from Twelve Data (${res.status})`)
  }
  if (!res.ok) {
    const msg = (data as { message?: string })?.message || `Twelve Data HTTP ${res.status}`
    throw new Error(msg)
  }
  return data
}

function toNumber(value: string | number | undefined | null): number | null {
  if (value === undefined || value === null || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

function toCandle(bar: { datetime: string; open: string; high: string; low: string; close: string; volume?: string }): Candle | null {
  const t = Date.parse(bar.datetime.replace(' ', 'T') + 'Z')
  const o = toNumber(bar.open)
  const h = toNumber(bar.high)
  const l = toNumber(bar.low)
  const c = toNumber(bar.close)
  if (!Number.isFinite(t) || o === null || h === null || l === null || c === null) return null
  const v = toNumber(bar.volume ?? null)
  return { t: Math.floor(t / 1000), o, h, l, c, ...(v === null ? {} : { v }) }
}

function mapInterval(interval: string): string {
  const map: Record<string, string> = {
    '1min': '1min',
    '5min': '5min',
    '15min': '15min',
    '30min': '30min',
    '1h': '1h',
    '4h': '4h',
    '1day': '1day',
    '1d': '1day',
    '1week': '1week',
    '1w': '1week',
    '1month': '1month',
    '1m': '1month',
  }
  return map[interval.toLowerCase()] ?? interval
}

function rangeToOutputSize(interval: string, range: string): number {
  // Twelve Data expects outputsize (number of bars). Keep it conservative for free tier.
  const key = `${interval.toLowerCase()}:${range.toLowerCase()}`
  const table: Record<string, number> = {
    '1d:1m': 22,
    '1d:3m': 66,
    '1d:6m': 132,
    '1d:1y': 260,
    '1d:5y': 1300,
    '1day:1m': 22,
    '1day:3m': 66,
    '1day:6m': 132,
    '1day:1y': 260,
    '1day:5y': 1300,
    '1h:1d': 24,
    '1h:5d': 120,
    '1h:1m': 170,
    '1h:3m': 510,
    '5min:1d': 96,
    '15min:1d': 32,
    '15min:5d': 160,
    '30min:5d': 80,
    '1week:1y': 53,
    '1week:5y': 260,
    '1month:1y': 12,
    '1month:5y': 60,
  }
  if (table[key] !== undefined) return table[key]
  // Fallbacks by range.
  switch (range.toLowerCase()) {
    case '1d':
      return 100
    case '5d':
      return 120
    case '1m':
      return 30
    case '3m':
      return 100
    case '6m':
      return 200
    case '1y':
      return 260
    case '5y':
      return 1300
    default:
      return 100
  }
}

function inferMarketFromCountry(country?: string, exchange?: string, mic?: string): 'US' | 'EU' | 'OTHER' {
  const usMics = new Set(['XNYS', 'XNAS', 'ARCX', 'NAS', 'NYS', 'AMEX'])
  const euCountries = new Set([
    'Germany',
    'France',
    'United Kingdom',
    'Netherlands',
    'Switzerland',
    'Italy',
    'Sweden',
    'Spain',
    'Belgium',
    'Portugal',
    'Ireland',
    'Austria',
    'Denmark',
    'Norway',
    'Finland',
  ])
  if (mic && usMics.has(mic.toUpperCase())) return 'US'
  if (country === 'United States') return 'US'
  if (country && euCountries.has(country)) return 'EU'
  // Heuristic by exchange name.
  const ex = (exchange ?? '').toUpperCase()
  if (ex.includes('NASDAQ') || ex.includes('NYSE') || ex.includes('AMEX')) return 'US'
  if (ex.includes('XETRA') || ex.includes('EURONEXT') || ex.includes('LSE') || ex.includes('SIX')) return 'EU'
  return 'OTHER'
}

function toInternalSymbol(item: TDSearchItem): string {
  const mic = (item.mic_code || '').toUpperCase()
  const ex = (item.exchange || '').toUpperCase()
  const sym = item.symbol.toUpperCase()

  // Prefer MIC-based canonicalization for known exchanges.
  const micToExchange: Record<string, string> = {
    XNAS: 'NASDAQ',
    XNYS: 'NYSE',
    ARCX: 'AMEX',
    XETR: 'XETR',
    XPAR: 'XPAR',
    XLON: 'XLON',
    XAMS: 'XAMS',
    XSWX: 'XSWX',
    XMIL: 'XMIL',
    XSTO: 'XSTO',
  }
  if (mic && micToExchange[mic]) return `${micToExchange[mic]}:${sym}`
  if (ex.includes('NASDAQ')) return `NASDAQ:${sym}`
  if (ex.includes('NYSE')) return `NYSE:${sym}`
  if (mic) return `${mic}:${sym}`
  if (ex) return `${ex.replace(/\s+/g, '_')}:${sym}`
  return `US:${sym}`
}
