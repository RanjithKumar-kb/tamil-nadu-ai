# Tamil Nadu Gazetteer — AI Regional Local Discovery Platform

A full-stack, database-connected regional discovery application covering **25 cities**, **343 local businesses**, **302 social media posts** (YouTube & Reddit), and **425 business-post citations** across Tamil Nadu.

## Architecture Overview
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Leaflet + OpenStreetMap (`src/`).
- **Backend**: Express 4 + Node.js (`server.ts`, `server/routes/v1.ts`), providing a versioned REST API under `/api/v1/*`.
- **Database**: Embedded WAL SQLite (`node:sqlite`, `data/tn_discovery.db`) with FTS5 full-text search and stored semantic vectors, plus PostgreSQL / PostGIS / `pgvector` reference migrations (`supabase/migrations/`).
- **AI Intelligence**: Server-side `@google/genai` (`gemini-4-hydrogen` + `gemini-embedding-2`) with deterministic local keyword/TF-IDF fallbacks for multilingual English/Tamil/Tanglish NLU parsing, hybrid reciprocal rank fusion search, source-grounded summarization, and personalized recommendations.

## Quick Start
1. Install dependencies:
   ```bash
   npm install
   ```
2. Import the authentic CSV dataset (`public/assets/aistudio/`):
   ```bash
   npm run db:import
   ```
3. Configure optional environment variables (never commit real secrets):
   - `GEMINI_API_KEY` (optional — enables Gemini NLU, grounded summaries, and embeddings; deterministic fallback remains active without it)
   - `ADMIN_PASSCODE` (optional — if unset, the first curator can claim an admin password via `/api/v1/admin/bootstrap` on the Admin tab)
   - `AUTH_SECRET` (optional — random ephemeral signing key generated per process if omitted)
4. Run development server (port 3000):
   ```bash
   npm run dev
   ```
5. Run automated tests, typecheck, and production build:
   ```bash
   npm test
   npm run lint
   npm run build
   ```

## Documentation
- [Repository & Dataset Audit](docs/PROJECT_AUDIT.md)
- [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Database Schema & Migrations](docs/DATABASE.md)
- [REST API Reference](docs/API.md)
- [AI & Multilingual Search Pipelines](docs/AI_PIPELINES.md)
- [Deployment & Operations](docs/DEPLOYMENT.md)
