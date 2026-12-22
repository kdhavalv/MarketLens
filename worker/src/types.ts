export type Market = 'US' | 'EU' | 'OTHER'

export interface NormalizedSymbol {
  /** Internal canonical form, e.g. "NASDAQ:AAPL" or "XETR:SAP" */
  id: string
  ticker: string
  exchange: string
  market: Market
  /** Provider-native symbol/request shape */
  providerSymbol: string
  providerExchange?: string
}

export interface SearchResult {
  symbol: string
  name: string
  exchange: string
  market: Market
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
  /** Unix epoch seconds */
  timestamp: number | null
  marketState?: 'open' | 'closed' | 'pre' | 'post' | 'unknown'
  delayed: boolean
  delayMinutes?: number
  source: string
}

export interface Candle {
  /** Unix epoch seconds (UTC) */
  t: number
  o: number
  h: number
  l: number
  c: number
  v?: number
}

export interface CandleSeries {
  symbol: string
  interval: string
  range: string
  candles: Candle[]
  delayed: boolean
  delayMinutes?: number
  source: string
}

export interface ApiError {
  error: {
    code: string
    message: string
  }
}

export interface Provider {
  readonly name: string
  search(query: string, limit: number): Promise<SearchResult[]>
  getQuotes(symbols: NormalizedSymbol[]): Promise<Quote[]>
  getCandles(symbol: NormalizedSymbol, interval: string, range: string): Promise<CandleSeries>
}
