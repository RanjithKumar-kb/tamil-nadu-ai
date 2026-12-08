# Database Design & Migrations

## Core Source Tables (Preserved from `schema_2b21528b.sql`)
1. `cities` (`city_id` PK, `city_name`, `district`, `region`, `city_center_lat`, `city_center_lng`, `total_businesses`, `total_posts`)
2. `businesses` (`business_id` PK, `canonical_name`, `city_id` FK, `city_name`, `primary_category`, `signature_items_summary`, `area_location`, `mention_count`, `earliest_post_date`, `latest_post_date`, `platforms_seen`)
3. `social_posts` (`post_id` PK, `city_id` FK, `city_name`, `platform`, `post_url`, `account_name_handle`, `post_date`, `actual_post_content`, `raw_category`)
4. `business_post_mentions` (`mention_id` PK, `business_id` FK, `post_id` FK, `extracted_name_in_post`)

## Extended Operational & AI Tables
- `business_categories` & `business_specialities` — Normalized category descriptions and keyword/dish taxonomy extracted during CSV import.
- `business_locations` — Stores street/neighbourhood text and `latitude`/`longitude` strictly `NULL` until explicitly verified (`coord_source`). City centers are never copied onto business rows.
- `business_verifications` — Verification status (`unverified`, `pending_review`, `verified`, `flagged`), hours, phone, price tier, editorial notes, verifier, and timestamp.
- `business_summaries` — Grounded AI summaries with cited `source_post_ids`, provider tag, and curator `review_status`.
- `business_embeddings` — Semantic vectors (`local-tfidf-v1` 64-dim baseline at import, upgradeable to `gemini-embedding-2`).
- `businesses_fts` — SQLite FTS5 virtual table indexing name, city, category, signature items, and location.
- `users`, `user_preferences`, `saved_businesses`, `user_feedback` — Reader accounts, preferences, bookmarks, and community correction queue.
- `admin_credentials`, `admin_audit_logs`, `system_settings` — Curator ownership, audit trail, and operational tuning.

## PostgreSQL / Supabase Reference
Production PostgreSQL / PostGIS / `pgvector` schemas are provided in `supabase/migrations/001_initial_schema.sql` and `supabase/migrations/002_extensions_and_indexes.sql`.
