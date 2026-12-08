# System Architecture — Tamil Nadu AI Local Discovery Platform

## High-Level Topology

```
Browser (React 19 + TypeScript + Tailwind v4 + Leaflet)
   │  REST JSON / Bearer Auth (/api/v1/*)
   ▼
Express Server (server.ts, port 3000)
   ├── Auth & RBAC Middleware (scrypt + HMAC-SHA256 Bearer tokens)
   ├── Public Discovery & Hybrid Search Routes
   ├── User Saved Places & Feedback Routes
   ├── Admin Management, Verification & Audit Routes
   ├── AI Intelligence Layer (server/ai/*)
   │     ├── queryParser.ts      (Structured JSON NLU via gemini-4-hydrogen)
   │     ├── multilingual.ts     (English / Tamil / Tanglish normalization)
   │     ├── searchEngine.ts     (Exact + FTS5 + SQL + Vector Cosine RRF)
   │     ├── summarizer.ts       (Source-grounded summaries from social_posts)
   │     ├── recommender.ts      (Hybrid ranking + preference weighting)
   │     └── dataQuality.ts      (Duplicate, split-name & missing-field audit)
   └── Persistence Layer (node:sqlite -> data/tn_discovery.db)
         ├── Core Source Tables: cities, businesses, social_posts, business_post_mentions
         ├── Search Index: businesses_fts (FTS5)
         └── Extended Tables: business_categories, business_specialities, business_locations,
                              business_verifications, business_summaries, business_embeddings,
                              users, user_preferences, saved_businesses, user_feedback,
                              admin_audit_logs, system_settings
```

## Security & Grounding Boundaries

- **Server-Only AI Keys**: `@google/genai` runs exclusively inside Express routes using `process.env.GEMINI_API_KEY`.
- **No Arbitrary LLM SQL**: The NLU engine produces strictly typed JSON filters validated against allowed enums and parameterized SQLite queries.
- **Honest Geospatial Separation**: `cities.city_center_lat/lng` are never copied into `business_locations.latitude/longitude`. Map markers strictly distinguish City Hubs from Verified Business Coordinates.
- **Grounded Generation**: AI business summaries and AI Local Guide responses retrieve top matching records from the database and cite `business_id` and `post_id` evidence.
