# MarketLens

A Progressive Web App for live US & European stock market quotes and charts.

## Status

M0 (scaffold) in place: Vite + React + TypeScript, Tailwind CSS, installable PWA shell, GitHub Pages deploy workflow, clean light default with light/dark theme toggle.
See [plan.md](plan.md) for the full roadmap (M0-M5) and decided constraints (XETRA-first EU, free 15-min delayed data, no price alerts in v1).

## Stack

- React 19 + TypeScript + Vite
- Tailwind CSS v4
- `vite-plugin-pwa` (Workbox service worker, web manifest)
- Planned: TradingView Lightweight Charts, TanStack Query, Zustand, Dexie (IndexedDB)
- Planned backend: Cloudflare Worker as market-data proxy (US + EU providers)

## Getting started

```bash
npm install
npm run dev      # start dev server
npm run build    # type-check + production build (generates service worker)
npm run preview  # preview the production build
npm run lint     # oxlint
```

## Deployment

The PWA is deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`:

- URL: https://kdhavalv.github.io/MarketLens/
- Vite `base` is `/MarketLens/` (see `vite.config.ts`)
- One-time setup: repo **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**
