import { useCallback, useEffect, useMemo, useState } from 'react'
import { getApiBaseUrl, getQuotes, isApiConfigured, searchSymbols, type Quote, type SearchResult } from './api'

type Theme = 'light' | 'dark'

interface WatchItem {
  symbol: string
  name: string
  exchange: string
}

const THEME_KEY = 'marketlens-theme'
const WATCHLIST_KEY = 'marketlens-watchlist'

const DEFAULT_WATCHLIST: WatchItem[] = [
  { symbol: 'US:AAPL', name: 'Apple Inc.', exchange: 'NASDAQ' },
  { symbol: 'US:MSFT', name: 'Microsoft Corp.', exchange: 'NASDAQ' },
  { symbol: 'XETR:SAP', name: 'SAP SE (XETRA)', exchange: 'XETR' },
]

function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'light'
  const stored = window.localStorage.getItem(THEME_KEY)
  return stored === 'dark' ? 'dark' : 'light'
}

function applyTheme(theme: Theme) {
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.dataset.theme = theme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute('content', theme === 'dark' ? '#0f172a' : '#f8fafc')
  }
}

function loadWatchlist(): WatchItem[] {
  if (typeof window === 'undefined') return DEFAULT_WATCHLIST
  try {
    const raw = window.localStorage.getItem(WATCHLIST_KEY)
    if (!raw) return DEFAULT_WATCHLIST
    const parsed = JSON.parse(raw) as WatchItem[]
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_WATCHLIST
    return parsed.filter((x) => x && typeof x.symbol === 'string').slice(0, 20)
  } catch {
    return DEFAULT_WATCHLIST
  }
}

function saveWatchlist(items: WatchItem[]) {
  window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify(items))
}

function formatPrice(price: number | null | undefined, currency?: string): string {
  if (price === null || price === undefined || Number.isNaN(price)) return '—'
  try {
    return new Intl.NumberFormat(undefined, {
      style: currency ? 'currency' : 'decimal',
      currency: currency || undefined,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(price)
  } catch {
    return price.toFixed(2)
  }
}

function formatChange(change: number | null | undefined, percent: number | null | undefined): string {
  if (change === null || change === undefined) return '—'
  const sign = change > 0 ? '+' : ''
  const pct = percent === null || percent === undefined ? '' : ` (${sign}${percent.toFixed(2)}%)`
  return `${sign}${change.toFixed(2)}${pct}`
}

function SunIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.55 1.55M17.55 17.55l1.55 1.55M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.55-1.55M17.55 6.45l1.55-1.55" />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  )
}

function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)
  const [watchlist, setWatchlist] = useState<WatchItem[]>(loadWatchlist)
  const [quotesBySymbol, setQuotesBySymbol] = useState<Record<string, Quote>>({})
  const [quoteErrors, setQuoteErrors] = useState<Record<string, string>>({})
  const [loadingQuotes, setLoadingQuotes] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)

  const apiConfigured = isApiConfigured()
  const apiBaseUrl = getApiBaseUrl()

  useEffect(() => {
    applyTheme(theme)
    window.localStorage.setItem(THEME_KEY, theme)
  }, [theme])

  useEffect(() => {
    saveWatchlist(watchlist)
  }, [watchlist])

  const symbols = useMemo(() => watchlist.map((w) => w.symbol), [watchlist])

  const refreshQuotes = useCallback(async () => {
    if (!apiConfigured || symbols.length === 0) return
    setLoadingQuotes(true)
    try {
      const res = await getQuotes(symbols)
      const next: Record<string, Quote> = {}
      for (const q of res.quotes) next[q.symbol] = q
      setQuotesBySymbol(next)
      const errs: Record<string, string> = {}
      for (const e of res.errors ?? []) errs[e.symbol] = e.message
      setQuoteErrors(errs)
      setLastUpdated(new Date())
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load quotes'
      setQuoteErrors({ __global: message })
    } finally {
      setLoadingQuotes(false)
    }
  }, [apiConfigured, symbols])

  useEffect(() => {
    void refreshQuotes()
  }, [refreshQuotes])

  useEffect(() => {
    if (!apiConfigured) return
    const id = window.setInterval(() => {
      void refreshQuotes()
    }, 60_000)
    return () => window.clearInterval(id)
  }, [apiConfigured, refreshQuotes])

  useEffect(() => {
    if (!apiConfigured) return
    const q = searchQuery.trim()
    if (q.length < 2) {
      setSearchResults([])
      setSearchError(null)
      return
    }
    const handle = window.setTimeout(async () => {
      setSearching(true)
      setSearchError(null)
      try {
        const results = await searchSymbols(q, 8)
        setSearchResults(results)
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Search failed')
        setSearchResults([])
      } finally {
        setSearching(false)
      }
    }, 350)
    return () => window.clearTimeout(handle)
  }, [searchQuery, apiConfigured])

  function addToWatchlist(item: SearchResult) {
    setWatchlist((prev) => {
      if (prev.some((p) => p.symbol === item.symbol)) return prev
      return [...prev, { symbol: item.symbol, name: item.name, exchange: item.exchange }]
    })
    setSearchQuery('')
    setSearchResults([])
  }

  function removeFromWatchlist(symbol: string) {
    setWatchlist((prev) => prev.filter((p) => p.symbol !== symbol))
    setQuotesBySymbol((prev) => {
      const next = { ...prev }
      delete next[symbol]
      return next
    })
  }

  const nextTheme = theme === 'dark' ? 'light' : 'dark'

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-200/80 bg-white/85 backdrop-blur dark:border-slate-800 dark:bg-slate-950/85">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 17l5-5 4 4 7-8" />
              <path d="M14 8h5v5" />
            </svg>
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              Market<span className="text-sky-600 dark:text-sky-400">Lens</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">US &amp; European market overview</p>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <span className="hidden rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300 sm:inline-flex">
              Delayed data (15 min)
            </span>
            <button
              type="button"
              onClick={() => setTheme(nextTheme)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
              aria-label={`Switch to ${nextTheme} theme`}
              title={`Switch to ${nextTheme} theme`}
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-sky-700 dark:text-sky-400">M1/M2 in progress</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">Your market watchlist</h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
              Live(ish) quotes via the MarketLens Worker proxy. Free-tier data is delayed and some EU exchanges may be plan-limited by the provider.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshQuotes()}
              disabled={!apiConfigured || loadingQuotes}
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {loadingQuotes ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>

        {!apiConfigured && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
            API is not configured. Set <code className="font-mono">VITE_API_BASE_URL</code> (for local dev: <code className="font-mono">http://127.0.0.1:8787</code>) and restart the dev server.
          </div>
        )}

        {apiConfigured && (
          <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/60">
            <label htmlFor="symbol-search" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Add symbol
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="symbol-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by company or ticker (e.g. Apple, SAP, MSFT)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none ring-sky-500 placeholder:text-slate-400 focus:ring-2 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="mt-2 min-h-5 text-xs text-slate-500 dark:text-slate-400">
              {searching ? 'Searching…' : searchError ? <span className="text-rose-600 dark:text-rose-400">{searchError}</span> : apiBaseUrl ? `API: ${apiBaseUrl}` : null}
            </div>
            {searchResults.length > 0 && (
              <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {searchResults.map((r) => {
                  const alreadyAdded = watchlist.some((w) => w.symbol === r.symbol)
                  return (
                    <li key={r.symbol} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          <span className="font-mono">{r.symbol}</span> <span className="text-slate-500 dark:text-slate-400">· {r.name}</span>
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{r.exchange}{r.currency ? ` · ${r.currency}` : ''}</p>
                      </div>
                      <button
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() => addToWatchlist(r)}
                        className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {alreadyAdded ? 'Added' : 'Add'}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}

        <section aria-labelledby="watchlist-heading">
          <div className="mb-3 flex items-center justify-between gap-4">
            <h3 id="watchlist-heading" className="text-sm font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Watchlist
            </h3>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString()}` : 'Not updated yet'}
            </div>
          </div>

          {quoteErrors.__global && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-200">
              {quoteErrors.__global}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {watchlist.map((item) => {
              const quote = quotesBySymbol[item.symbol]
              const err = quoteErrors[item.symbol]
              const change = quote?.change ?? null
              const changeClass =
                change === null ? 'text-slate-500 dark:text-slate-400' : change > 0 ? 'text-emerald-600 dark:text-emerald-400' : change < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'

              return (
                <article key={item.symbol} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">{item.symbol}</p>
                      <p className="mt-1 truncate text-sm text-slate-500 dark:text-slate-400">{quote?.name || item.name}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {quote?.exchange || item.exchange}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeFromWatchlist(item.symbol)}
                        className="rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        aria-label={`Remove ${item.symbol}`}
                        title="Remove"
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  <p className="mt-6 text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    {quote ? formatPrice(quote.price, quote.currency) : '—'}
                  </p>
                  <p className={`mt-2 text-sm ${changeClass}`}>
                    {quote ? formatChange(quote.change ?? null, quote.changePercent ?? null) : err ? 'Unavailable' : 'Waiting for data…'}
                  </p>
                  {err && <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">{err}</p>}
                  {!err && quote && (
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                      {quote.marketState === 'open' ? 'Market open' : 'Market closed'} · delayed
                    </p>
                  )}
                </article>
              )
            })}
          </div>
        </section>

        <section className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center dark:border-slate-800 dark:bg-slate-900/30">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Chart area (next)</p>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Candlestick chart + timeframe switcher will be added next (M2). The Worker candles endpoint is ready.
          </p>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-4 text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <p>MarketLens · Free delayed data (15 min) · Personal use</p>
          <p>{apiConfigured ? 'API connected' : 'API not configured'} · XETRA priority for EU</p>
        </div>
      </footer>
    </div>
  )
}

export default App
