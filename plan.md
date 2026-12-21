# Plan: MarketLens PWA

A Progressive Web App that pulls live stock market data from US and European exchanges and renders interactive charts.

---

## 1. Product Summary

| Item | Decision |
|---|---|
| Type | Installable PWA (desktop + mobile) |
| Markets | US (NYSE, NASDAQ) and Europe (XETRA, Euronext, LSE, SIX, Borsa Italiana, OMX…) |
| Core features | Watchlist, symbol search, live quotes, candlestick/line charts, market indices (S&P 500, DAX, FTSE 100, CAC 40, STOXX 50) |
| Nice-to-haves | Price alerts via push notifications (later, not v1), offline chart history, light/dark theme toggle (light default) |
| Data tier | Free-tier APIs deliver **delayed** quotes (often 15 min) → UI must label data as "delayed" vs "real-time" honestly |

## 2. Key Constraints & Assumptions

- **Browser-only apps can't hold API keys** and most market data APIs block CORS → a thin backend proxy is required.
- Free API tiers are rate-limited → aggressive caching and batched symbol requests are mandatory.
- Market data has licensing terms: this stays a personal-use app with provider attribution; no redistribution or commercial resale.
- European coverage is weaker than US on most free providers → provider abstraction so sources can be swapped.

## 3. Architecture

```
┌────────────────────────────────────────────┐
│  PWA Client (React + TS + Vite)             │
│  ┌──────────┐ ┌──────────┐ ┌─────────────┐ │
│  │ Watchlist│ │ Charts   │ │ Search      │ │
│  └──────────┘ └──────────┘ └─────────────┘ │
│  Service Worker (Workbox) + IndexedDB      │
└──────────────────────┬─────────────────────┘
                       │ HTTPS / WebSocket
┌──────────────────────▼─────────────────────┐
│  Edge API Proxy (Cloudflare Worker)         │
│  - hides provider API keys                 │
│  - normalizes symbols & payloads           │
│  - KV cache + rate limiting               │
│  - provider fallback / abstraction        │
└──────────────────────┬─────────────────────┘
                       │
        ┌──────────────┼──────────────┐
        ▼              ▼              ▼
   Twelve Data    Finnhub       EODHD (EU)
```

**Why a proxy:** hides secrets, solves CORS, normalizes two providers into one internal API, and caches to stay inside free-tier limits.

## 4. Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 18 + TypeScript + Vite | Fast dev, typed, PWA-friendly |
| Styling | Tailwind CSS | Fast UI iteration |
| Charts | TradingView **lightweight-charts** | Purpose-built for OHLC/candlesticks, tiny (~45 KB), smooth live updates |
| Server state | TanStack Query | Caching, retries, background refetch |
| Client state | Zustand | Watchlist, UI prefs |
| Local storage | IndexedDB via Dexie | Offline candle history + last quotes |
| PWA | vite-plugin-pwa (Workbox) | Manifest, precache, runtime caching strategies |
| Backend | Cloudflare Worker + KV | Cheap, fast, colocated with cache |
| Testing | Vitest, Playwright, Lighthouse CI | Unit → E2E → PWA audit |
| Deploy | GitHub Pages (app) + Cloudflare Workers (API) | Free, no extra hosting account for the frontend |

## 5. Data Sources & API Strategy

| Provider | US | Europe | Real-time | Notes |
|---|---|---|---|---|
| Twelve Data | ✅ | ✅ (major exchanges) | WebSocket on paid tiers | Best all-round free option; verify current limits |
| Finnhub | ✅ | Partial | WebSocket (US) | Great quotes/news, weaker EU |
| EODHD | ✅ | ✅ (strong) | Paid | Good EU coverage + fundamentals |

> ⚠️ Free-tier limits and exchange coverage change frequently — verify current pricing/limits at build time. Ship with a provider interface so any one can be replaced.

**Symbol convention:** US = `AAPL`; Europe uses exchange suffixes, e.g. `SAP.DE` (XETRA), `ASML.AS` (Amsterdam), `SHEL.L` (London). The proxy normalizes to one internal format: `EXCHANGE:TICKER`.

**Internal API (served by the Worker):**

| Endpoint | Purpose | Cache TTL |
|---|---|---|
| `GET /api/search?q=apple` | Symbol lookup | 24 h |
| `GET /api/quote?symbols=AAPL,SAP.DE` | Batched latest quotes | 5–15 s |
| `GET /api/candles?symbol=AAPL&interval=1d&range=1y` | OHLC history | 1 min (intraday) / 1 h (daily) |
| `GET /api/stream-token` | Short-lived WS credential | none |
| `WS /api/stream` (or provider socket via token) | Live price ticks | n/a |

## 6. Frontend Design

**Screens / components**
- `WatchlistPage` – grid of symbol cards (price, % change, sparkline)
- `ChartPage` – full candlestick chart, timeframe switcher (1D/1W/1M/1Y), volume, crosshair
- `SearchBar` – debounced symbol search with exchange badges
- `MarketStatusBadge` – open/closed/pre-market per exchange & timezone
- `ConnectionIndicator` – live / delayed / offline state

**Charting:** lightweight-charts for price series; small sparklines can reuse the same lib or plain SVG.

**Live data flow:** WebSocket → tick buffer → batched flush via `requestAnimationFrame` → chart `series.update()`. Reconnect with exponential backoff; pause stream when tab is hidden (`visibilitychange`).

**Market hours:** compute per-exchange session windows in local timezone (`date-fns-tz`), show closed states, and stop polling when all watched markets are closed.

## 7. PWA Capabilities

| Asset / behavior | Strategy |
|---|---|
| App shell (HTML/JS/CSS) | Precache, cache-first |
| Candle history API | Stale-while-revalidate + IndexedDB mirror |
| Quotes API | Network-only, fall back to last known value with "stale" badge |
| Live stream | Network-only (never cached) |
| Offline mode | Browse last-viewed charts and watchlist from IndexedDB |
| Installability | `manifest.webmanifest` (icons 192/512, maskable, standalone display) |
| Push alerts | Web Push via Service Worker + Worker backend (later milestone) |

### Mobile support (Android & iOS)

| Capability | Android (Chrome/Edge) | iOS (Safari 16.4+, installed) |
|---|---|---|
| Run in browser | ✅ | ✅ |
| Install to home screen | ✅ native prompt | ✅ via Share → "Add to Home Screen" (no prompt API) |
| Offline caching (Service Worker) | ✅ | ✅ |
| IndexedDB storage | ✅ | ✅ (installed PWAs are exempt from Safari's 7-day storage eviction) |
| Web Push notifications | ✅ | ✅ (only for home-screen installed PWAs, iOS 16.4+) |
| WebSocket live quotes | ✅ (throttled in background) | ✅ (throttled in background) |

The same codebase covers both. App Store / Play Store distribution is **not planned** for this project, so no native wrapper (e.g. Capacitor) is needed — the PWA installs directly from the browser.

## 8. Data Model (IndexedDB via Dexie)

```ts
watchlist:  { symbol: string; exchange: string; addedAt: number }[]
candles:    { id: string; /* symbol:interval */ symbol: string; interval: string;
              bars: { t: number; o: number; h: number; l: number; c: number; v?: number }[];
              updatedAt: number }[]
lastQuotes: { symbol: string; price: number; changePct: number; ts: number }[]
```

## 9. Milestones

| # | Deliverable | Est. |
|---|---|---|
| M0 | Repo scaffold, PWA shell, Tailwind, deploy pipeline to GitHub Pages | 0.5 day |
| M1 | Worker proxy: provider integration, quote + candles + search endpoints, caching | 1–2 days |
| M2 | Watchlist, symbol search, candlestick chart page with timeframe switcher | 2 days |
| M3 | Live stream, market-hours awareness, connection states, reconnect logic | 1–2 days |
| M4 | Offline support (IndexedDB), install prompt, push price alerts | 1–2 days |
| M5 | Tests (Vitest + Playwright), Lighthouse PWA audit ≥ 90, polish & release | 1 day |

## 10. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Free-tier rate limits | Edge caching, batched requests, polling only during market hours |
| API key / CORS | Backend proxy (never ship keys to client) |
| Delayed vs "live" data confusion | Explicit "Delayed 15 min" / "Real-time" badge from provider metadata |
| Provider outage or API changes | Provider abstraction + fallback source |
| Mobile background throttling kills WS | Reconnect on `visibilitychange`, backoff, last-known-value fallback |
| Data licensing | Personal use only, provider attribution, no redistribution |
| European symbol mapping quirks | Internal `EXCHANGE:TICKER` format + mapping table + tests |

## 11. Testing & Quality

- **Unit:** symbol normalization, market-hours logic, candle transforms (Vitest)
- **E2E:** search → add to watchlist → chart loads → offline reload shows cached data (Playwright)
- **PWA audit:** Lighthouse CI in pipeline (installability, offline, perf)
- **Monitoring:** Worker error rate + provider latency logs

## 12. Open Questions (decided)

1. **Which exchanges matter most beyond US?** → **XETRA** (priority). Other EU exchanges (Euronext, LSE, etc.) can follow later.
2. **Is 15-min delayed data acceptable on free tiers, or is a paid real-time provider in budget?** → **15-min delayed (free tier) is acceptable.** No paid provider/budget.
3. **Do you want price alerts (push notifications) in v1, or later?** → **No, not in v1** (later milestone).
4. **Any preference on UI style?** → **Clean light** default, with an option to switch (light/dark theme toggle).

---

**First step:** start M0 (scaffold) and M1 (proxy + first provider), using XETRA as the initial EU exchange and free-tier delayed data.
