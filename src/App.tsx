const placeholderSymbols = [
  { symbol: 'AAPL', exchange: 'NASDAQ' },
  { symbol: 'SAP', exchange: 'XETRA' },
  { symbol: 'ASML', exchange: 'AMS' },
]

function App() {
  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-800 bg-slate-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt=""
            className="h-7 w-7"
          />
          <h1 className="text-lg font-semibold tracking-tight">
            Market<span className="text-sky-400">Lens</span>
          </h1>
          <span className="ml-auto rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-xs text-amber-300">
            Delayed data
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        <section aria-labelledby="watchlist-heading">
          <h2
            id="watchlist-heading"
            className="mb-3 text-sm font-medium uppercase tracking-wider text-slate-400"
          >
            Watchlist
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {placeholderSymbols.map(({ symbol, exchange }) => (
              <article
                key={`${exchange}:${symbol}`}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-4"
              >
                <p className="font-mono text-sm text-slate-300">
                  {symbol} <span className="text-slate-500">· {exchange}</span>
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-600">--</p>
                <p className="text-xs text-slate-500">Waiting for data source</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-6 rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-500">
          Charts will appear here once the data layer is connected.
        </section>
      </main>
    </div>
  )
}

export default App
