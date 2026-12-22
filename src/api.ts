export interface SearchResult {
  symbol: string
  name: string
  exchange: string
  market: 'US' | 'EU' | 'OTHER'
  currency?: string
  type?: string
}

export interface Quote {
  symbol: string
  name?: string
  exchange: string
  currency?: string
  price: number | null
  open?: number | null
  high?: number | null
  low?: number | null
  previousClose?: number | null
  change?: number | null
  changePercent?: number | null
  volume?: number | null
  timestamp: number | null
  marketState?: 'open' | 'closed' | 'pre' | 'post' | 'unknown'
  delayed: boolean
  delayMinutes?: number
  source: string
}

interface SearchResponse {
  results: SearchResult[]
}

interface QuoteResponse {
  quotes: Quote[]
  errors?: Array<{ symbol: string; message: string }>
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || ''

export function getApiBaseUrl(): string {
  return API_BASE_URL
}

export function isApiConfigured(): boolean {
  return API_BASE_URL.length > 0
}

async function apiGet<T>(path: string, params: Record<string, string | undefined>): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error('API is not configured. Set VITE_API_BASE_URL.')
  }
  const url = new URL(`${API_BASE_URL}${path}`)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') url.searchParams.set(key, value)
  }
  const res = await fetch(url.toString(), { headers: { Accept: 'application/json' } })
  const data = (await res.json()) as T | { error?: { message?: string } }
  if (!res.ok) {
    const message = (data as { error?: { message?: string } })?.error?.message || `Request failed (${res.status})`
    throw new Error(message)
  }
  return data as T
}

export async function searchSymbols(query: string, limit = 8): Promise<SearchResult[]> {
  const data = await apiGet<SearchResponse>('/api/search', { q: query, limit: String(limit) })
  return data.results ?? []
}

export async function getQuotes(symbols: string[]): Promise<QuoteResponse> {
  if (symbols.length === 0) return { quotes: [], errors: [] }
  return apiGet<QuoteResponse>('/api/quote', { symbols: symbols.join(',') })
}
