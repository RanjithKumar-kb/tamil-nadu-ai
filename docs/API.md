# REST API Reference (`/api/v1`)

All endpoints return JSON and use parameterized SQLite queries. Authenticated endpoints require `Authorization: Bearer <token>`.

## Public Discovery Endpoints
- `GET /api/v1/health` — Database connection, row counts, and active AI provider status.
- `GET /api/v1/cities` — Lists all 25 cities with live business, post, and verified counts.
- `GET /api/v1/cities/:cityId` — Returns city metadata, category breakdown, businesses, and recent social posts.
- `GET /api/v1/categories` — Lists business categories and top 30 extracted regional specialities.
- `GET /api/v1/businesses` — Supports `q`, `cityId`, `category`, `speciality`, `platform`, `location`, `verifiedOnly`, `hiddenGems`, `sort`, `page`, `limit`.
- `GET /api/v1/businesses/:businessId` — Full dossier including verification, verified GPS coordinates (or null), AI summary, specialities, and linked social sources.
- `GET /api/v1/businesses/:businessId/sources` — Linked social evidence for a single business.
- `GET /api/v1/social-posts` — Paginated archive filterable by `cityId`, `platform`, and `q`, including linked business IDs.
- `GET /api/v1/nearby?lat=<lat>&lng=<lng>&radiusKm=<km>` — Haversine proximity search strictly separating verified individual businesses from city hubs.

## Search & AI Endpoints (Rate Limited)
- `POST /api/v1/search` — Hybrid keyword + FTS5 + SQL + semantic vector search.
- `POST /api/v1/ai/search` — Multilingual NLU intent extraction (English/Tamil/Tanglish) followed by hybrid retrieval.
- `POST /api/v1/ai/assistant` — Source-grounded AI Local Guide returning answer, parsed intent, retrieved businesses, and cited social posts.
- `POST /api/v1/ai/recommendations` — Personalized ranking incorporating user preferences, feedback history, social density, and optional proximity.

## Reader Auth & Personalization
- `POST /api/v1/auth/register` — Creates a user account (`scrypt` salted password hash) and returns an HMAC-SHA256 Bearer token.
- `POST /api/v1/auth/login` — Verifies credentials and issues a Bearer token.
- `GET /api/v1/users/me` — Returns profile and preferences (`requireAuth`).
- `PATCH /api/v1/users/me/preferences` — Updates preferred cities, categories, language, and budget (`requireAuth`).
- `GET /api/v1/users/me/saved-businesses` — Lists user bookmarks (`requireAuth`).
- `POST /api/v1/saved-businesses` / `DELETE /api/v1/saved-businesses/:businessId` — Bookmark management (`requireAuth`).
- `POST /api/v1/feedback` — Submits community corrections, missing info, or duplicate reports (`optionalAuth`).

## Admin & Curator Operations (`requireAdmin`)
- `GET /api/v1/admin/status` — Checks whether admin credentials are configured via env, claimed in DB, or awaiting first-run claim.
- `POST /api/v1/admin/bootstrap` — First-run curator password claim when `ADMIN_PASSCODE` is unset.
- `POST /api/v1/admin/login` — Issues an admin Bearer token.
- `GET /api/v1/admin/overview` — Catalog, GPS verification, AI indexing, and feedback summary metrics.
- `POST /api/v1/admin/businesses` / `PATCH /api/v1/admin/businesses/:id` / `DELETE /api/v1/admin/businesses/:id` — Full catalog CRUD with audit logging and FTS rebuild.
- `POST /api/v1/admin/businesses/:id/verify` — Updates verification status, hours, phone, notes, and verified GPS coordinates.
- `GET /api/v1/admin/data-quality` & `GET /api/v1/admin/duplicates` — Detects malformed names, generic labels, missing coordinates, and candidate duplicates.
- `GET /api/v1/admin/summaries` & `PATCH /api/v1/admin/summaries/:businessId` — AI summary inspection and approval/rejection.
- `POST /api/v1/admin/ai/process` — Batch generates grounded summaries (`task: "summarize"`) or Gemini embeddings (`task: "embed"`).
- `GET /api/v1/admin/feedback` / `PATCH /api/v1/admin/feedback/:feedbackId` — Community feedback triage.
- `GET /api/v1/admin/audit-logs` & `PATCH /api/v1/admin/settings` — Immutable audit log viewer and system settings.
