# Project Audit — Tamil Nadu AI Local Discovery Platform

**Audit Date**: December 7, 2026  
**Source Directory**: `public/assets/aistudio/`

---

## 1. Repository & Runtime Inspection

- **Active Runtime**: Node.js `v22.23.5` (with built-in `node:sqlite`), React `19.0.1`, Vite `8.3.0`, Express `4.21.2`, Tailwind CSS `4.3.3`, `@google/genai` `2.32.0`, TypeScript `7.0.2`.
- **Database Decision**: Cloud SQL was declined during setup; the active full-stack runtime uses a persistent relational SQLite database (`data/tn_discovery.db`) with FTS5 full-text indexing, relational foreign keys, and vector embedding storage, while preserving complete PostgreSQL/PostGIS/pgvector migration scripts under `supabase/migrations/` for external deployment.

---

## 2. Dataset Inventory & Count Validation

| Source File | Expected Count | Actual Validated Rows | Status |
| :--- | :--- | :--- | :--- |
| `cities_ba02d68f.csv` | 25 | **25** | Verified |
| `businesses_a4bf6774.csv` | 343 | **343** | Verified |
| `social_posts_93eb95a2.csv` | 302 | **302** | Verified |
| `business_post_mentions_5424fe93.csv` | 425 | **425** | Verified |
| `schema_2b21528b.sql` | 4 core tables | **4 core tables** + 6 indexes | Verified |

---

## 3. Schema & Column Audit

1. **`cities`**: `city_id` (PK), `city_name` (UNIQUE), `district`, `region`, `city_center_lat`, `city_center_lng`, `total_businesses`, `total_posts`.
2. **`businesses`**: `business_id` (PK), `canonical_name`, `city_id` (FK → `cities`), `city_name`, `primary_category` (`Roadside Eatery` | `Traditional Item Shop` | `Iconic Business`), `signature_items_summary`, `area_location`, `mention_count`, `earliest_post_date`, `latest_post_date`, `platforms_seen`.
3. **`social_posts`**: `post_id` (PK), `city_id` (FK → `cities`), `city_name`, `platform` (`Reddit` | `YouTube` | `Instagram` | `Facebook` | `X`), `post_url`, `account_name_handle`, `post_date`, `actual_post_content`, `raw_category`.
4. **`business_post_mentions`**: `mention_id` (PK), `business_id` (FK → `businesses`), `post_id` (FK → `social_posts`), `city_id` (FK → `cities`), `extracted_name_in_post`.

### Category & Platform Breakdown
- **Businesses by Category**:
  - `Roadside Eatery`: 122
  - `Iconic Business`: 115
  - `Traditional Item Shop`: 106
- **Social Posts by Platform**:
  - `YouTube`: 208
  - `Reddit`: 94

---

## 4. Data Integrity, Missing Fields & Anomaly Findings

1. **Referential Integrity**:
   - 0 orphan `city_id` references in `businesses` or `social_posts`.
   - 0 orphan `business_id` or `post_id` references in `business_post_mentions`.
   - 0 count mismatches between `cities.total_businesses`/`total_posts` and actual grouped row counts.
   - 0 empty required strings across all 4 CSV files.
2. **Missing Individual Business GPS Coordinates**:
   - `cities.csv` includes `city_center_lat` and `city_center_lng` for all 25 cities.
   - `businesses.csv` contains **0 individual latitude/longitude coordinates** (only descriptive `area_location` text).
   - **Rule Enforced**: Individual business coordinates remain `NULL` in `business_locations` until verified by an administrator. City center coordinates are never mislabeled as individual business locations.
3. **Malformed / Split Canonical Names (8 Records)**:
   - `BIZ-CHE-012`: `Golden Chaat (Mint Street` & `BIZ-CHE-029`: `Sowcarpet Street Food)` (split across comma inside parentheses)
   - `BIZ-KMB-001`: `Anandha Vilas (Retail` & `BIZ-KMB-009`: `Wholesale)` (same establishment split into two rows)
   - `BIZ-MDU-047`: `TM Court Corner)` (location fragment)
   - `BIZ-TRY-014`: `Bejo)` & `BIZ-TRY-042`: `Singarathope Burmese Food Stalls (Atho` (split across dish list)
   - `BIZ-TRY-033`: `Murukku Manohar)` (duplicate/fragment of `BIZ-TRY-030` `Manohar Murukku Kadai (Manapparai)`)
4. **Near-Duplicate / Ambiguous Candidates**:
   - `BIZ-TNV-012` (`Santhi Sweets`) vs `BIZ-TNV-013` (`Shanthi Sweets`)
   - `BIZ-NGP-005` (`Rafeek Halwa`) vs `BIZ-NGP-006` (`Sweets Shop`)
   - `BIZ-ERD-003` (`100-Year-Old Parotta`) vs `BIZ-ERD-009` (`Mutton Shop`)
   - Generic names needing disambiguation: `BIZ-KPM-005` (`Filter Coffee`), `BIZ-HSR-007` (`Kaalan Cart`), `BIZ-TRY-016` (`Burma Food Stalls`).

All original source records are preserved untouched, and all anomalies are automatically surfaced in the Admin Data Quality & Duplicate Review Queue.
