# AI & Multilingual Search Pipelines

## 1. Multilingual Normalization (`server/ai/multilingual.ts`)
Supports English, Tamil Unicode script (`\u0B80-\u0BFF`), and Romanized Tamil (Tanglish):
- Maps Tamil script and Tanglish city names (e.g., `மதுரை`, `சென்னை`, `kovai`, `madurai la`, `trichy`) to canonical Tamil Nadu city records.
- Normalizes regional culinary and craft terms (`அல்வா` -> `halwa`, `பட்டு` -> `silk`, `பரோட்டா` -> `parotta`, `கடை` -> `shop`, `nalla` -> `good`, `enga` -> `where`).

## 2. Structured NLU Query Parser (`server/ai/queryParser.ts`)
- When `GEMINI_API_KEY` is present, invokes `gemini-4-hydrogen` with a JSON schema (`city`, `category`, `speciality`, `budget`, `neighborhood`, `language`, `intent`, `keywords`).
- Falls back deterministically to city-dictionary + category-keyword + multilingual token extraction when running offline or without an API key.

## 3. Hybrid Search (`server/ai/searchEngine.ts`)
Combines four retrieval signals using weighted fusion:
1. Exact / prefix name and city matches.
2. SQLite FTS5 full-text search across business profiles.
3. Normalized SQL `LIKE` matching across signature items, locations, and specialities.
4. Cosine similarity over stored semantic embeddings (`gemini-embedding-2` or deterministic `local-tfidf-v1`).

## 4. Grounded Summarization & AI Local Guide (`server/ai/summarizer.ts`)
- Summarizer and conversational AI Local Guide restrict answers strictly to retrieved database rows and linked YouTube/Reddit excerpts, attaching source `post_id` citations and original URLs.
- Data quality & duplicate detector (`server/ai/dataQuality.ts`) identifies unbalanced CSV extraction splits (8 confirmed records) and Levenshtein/token-overlap duplicates per city.
