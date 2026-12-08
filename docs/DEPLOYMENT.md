# Deployment & Operations Guide

## Environment Variables
Define these on your server host (never expose `GEMINI_API_KEY`, `AUTH_SECRET`, or `ADMIN_PASSCODE` to the browser):
- `PORT` (default `3000`)
- `GEMINI_API_KEY` (optional; enables Gemini NLU, grounded summaries, and `gemini-embedding-2`)
- `ADMIN_PASSCODE` (optional; pre-sets the Curator Console passcode; if omitted, claim it once in the Admin UI)
- `AUTH_SECRET` (recommended in production for persistent HMAC-SHA256 token verification across restarts)
- `SQLITE_DB_PATH` (defaults to `data/tn_discovery.db`)

## Production Build & Launch
```bash
npm install
npm run db:import
npm run build
npm start
```
In production (`NODE_ENV=production`), `server.ts` serves the compiled Vite bundle from `dist/` alongside `/api/v1/*` on port 3000.

## Backup & Re-Import
- `data/tn_discovery.db` runs in WAL mode. Back up the SQLite file atomically when offline or using `.backup`.
- `npm run db:import` is idempotent on initial empty databases; run with `--reset` only if you intentionally want to re-seed source CSVs from `public/assets/aistudio/`.
