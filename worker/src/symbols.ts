import type { Market, NormalizedSymbol } from './types'

interface ExchangeDef {
  exchange: string
  market: Market
  /** Suffix used in common market notation, e.g. ".DE" */
  suffix?: string
  /** Twelve Data exchange code when it differs from our internal exchange id */
  twelveDataExchange?: string
}

const EXCHANGES: ExchangeDef[] = [
  { exchange: 'NASDAQ', market: 'US', twelveDataExchange: 'NASDAQ' },
  { exchange: 'NYSE', market: 'US', twelveDataExchange: 'NYSE' },
  { exchange: 'AMEX', market: 'US', twelveDataExchange: 'AMEX' },
  { exchange: 'XETR', market: 'EU', suffix: '.DE', twelveDataExchange: 'XETR' },
  { exchange: 'XPAR', market: 'EU', suffix: '.PA', twelveDataExchange: 'XPAR' },
  { exchange: 'XLON', market: 'EU', suffix: '.L', twelveDataExchange: 'XLON' },
  { exchange: 'XAMS', market: 'EU', suffix: '.AS', twelveDataExchange: 'XAMS' },
  { exchange: 'XSWX', market: 'EU', suffix: '.SW', twelveDataExchange: 'XSWX' },
  { exchange: 'XMIL', market: 'EU', suffix: '.MI', twelveDataExchange: 'XMIL' },
  { exchange: 'XSTO', market: 'EU', suffix: '.ST', twelveDataExchange: 'XSTO' },
]

const SUFFIX_MAP = new Map(
  EXCHANGES.filter((e) => e.suffix).map((e) => [e.suffix!.toLowerCase(), e]),
)

const EXCHANGE_MAP = new Map(EXCHANGES.map((e) => [e.exchange.toUpperCase(), e]))

export function normalizeSymbol(input: string): NormalizedSymbol {
  const raw = input.trim().toUpperCase()
  if (!raw) {
    throw new Error('Symbol is required')
  }

  // Internal format: EXCHANGE:TICKER
  if (raw.includes(':')) {
    const [exchangeRaw, tickerRaw] = raw.split(':', 2)
    const exchange = exchangeRaw.trim()
    const ticker = tickerRaw.trim()
    if (!exchange || !ticker) throw new Error(`Invalid symbol: ${input}`)
    const def = EXCHANGE_MAP.get(exchange)
    return {
      id: `${exchange}:${ticker}`,
      ticker,
      exchange,
      market: def?.market ?? inferMarket(exchange),
      providerSymbol: ticker,
      providerExchange: def?.twelveDataExchange ?? exchange,
    }
  }

  // Suffix format: SAP.DE
  const dot = raw.lastIndexOf('.')
  if (dot > 0) {
    const suffix = raw.slice(dot).toLowerCase()
    const ticker = raw.slice(0, dot)
    const def = SUFFIX_MAP.get(suffix)
    if (def) {
      return {
        id: `${def.exchange}:${ticker}`,
        ticker,
        exchange: def.exchange,
        market: def.market,
        providerSymbol: ticker,
        providerExchange: def.twelveDataExchange ?? def.exchange,
      }
    }
    // Unknown suffix: preserve as-is, treat as unknown market.
    return {
      id: `UNKNOWN:${raw}`,
      ticker: raw,
      exchange: suffix.slice(1).toUpperCase(),
      market: 'OTHER',
      providerSymbol: raw,
    }
  }

  // Plain ticker: assume US (plan default). Provider can resolve exchange.
  return {
    id: `US:${raw}`,
    ticker: raw,
    exchange: 'US',
    market: 'US',
    providerSymbol: raw,
  }
}

export function normalizeSymbols(inputs: string[]): NormalizedSymbol[] {
  const seen = new Set<string>()
  const out: NormalizedSymbol[] = []
  for (const input of inputs) {
    const normalized = normalizeSymbol(input)
    if (seen.has(normalized.id)) continue
    seen.add(normalized.id)
    out.push(normalized)
  }
  return out
}

function inferMarket(exchange: string): Market {
  if (['NASDAQ', 'NYSE', 'AMEX', 'US'].includes(exchange.toUpperCase())) return 'US'
  return 'OTHER'
}

export function toPublicSymbol(symbol: NormalizedSymbol): string {
  return symbol.id
}
