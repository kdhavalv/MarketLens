# MarketLens API (Cloudflare Worker)

Thin proxy for market data (M1). Hides provider API keys, normalizes symbols, and caches responses.

## Endpoints

- `GET /health`
- `GET /api/search?q=apple&limit=10`
- `GET /api/quote?symbols=AAPL,SAP.DE`
- `GET /api/candles?symbol=XETR:SAP&interval=1d&range=1y`
- `GET /api/stream-token` (stub, planned for M3)

## Symbol format

- US: `AAPL` or `US:AAPL` (also `NASDAQ:AAPL` / `NYSE:AAPL`)
- Europe (suffix): `SAP.DE`, `ASML.AS`, `SHEL.L`
- Internal/canonical: `EXCHANGE:TICKER` (e.g. `XETR:SAP`, `NASDAQ:AAPL`)

## Setup

```bash
cd worker
npm install
cp .dev.vars.example .dev.vars   # add your Twelve Data key
npm run dev
```

## Cloudflare

1. Create KV namespaces and set IDs in `wrangler.toml`:
   ```bash
   wrangler kv namespace create CACHE
   wrangler kv namespace create CACHE --preview
   ```
2. Set the provider secret:
   ```bash
   wrangler secret put TWELVE_DATA_API_KEY
   ```
3. Deploy:
   ```bash
   npm run deploy
   ```

## Notes

- Free-tier data is treated as delayed (15 min) and responses include delay metadata.
- Responses are cached (search 24h, quotes 60s, intraday candles 60s, daily candles 1h). Cloudflare KV requires TTL >= 60s.
- CORS allows `https://kdhavalv.github.io` and localhost origins.
