import type { DatabaseSync } from 'node:sqlite';
import { computeLocalVector } from '../db/importer.ts';
import { getGeminiClient, withGeminiRetry } from './client.ts';
import { normalizeMultilingualQuery } from './multilingual.ts';

export interface SearchFilters {
  query?: string;
  cityId?: string;
  cityName?: string;
  category?: string;
  speciality?: string;
  platform?: string;
  verifiedOnly?: boolean;
  limit?: number;
}

export interface SearchResultRow {
  business_id: string;
  canonical_name: string;
  city_id: string;
  city_name: string;
  primary_category: string;
  signature_items_summary: string;
  area_location: string;
  mention_count: number;
  earliest_post_date: string;
  latest_post_date: string;
  platforms_seen: string;
  verification_status: string;
  latitude: number | null;
  longitude: number | null;
  specialities: string[];
  score: number;
  matchReasons: string[];
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

async function embedQueryIfAvailable(text: string): Promise<{ provider: string; vector: number[] }> {
  const ai = getGeminiClient();
  if (ai) {
    try {
      const res = await withGeminiRetry(() =>
        ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: text,
        })
      );
      const values = res.embeddings?.[0]?.values;
      if (Array.isArray(values) && values.length > 0) {
        return { provider: 'gemini-embedding-2', vector: values };
      }
    } catch (err) {
      console.warn('Gemini query embedding failed, falling back to local TF-IDF vector:', err);
    }
  }
  return { provider: 'local-tfidf-v1', vector: computeLocalVector(text, 64) };
}

export async function hybridSearch(
  db: DatabaseSync,
  filters: SearchFilters
): Promise<{ results: SearchResultRow[]; searchMode: string }> {
  const limit = Math.min(Math.max(filters.limit ?? 24, 1), 100);
  const rawQuery = (filters.query ?? '').trim();
  const normalized = normalizeMultilingualQuery(rawQuery);

  // 1. Structured SQL filtering
  const whereClauses: string[] = [];
  const params: (string | number)[] = [];

  if (filters.cityId) {
    whereClauses.push('b.city_id = ?');
    params.push(filters.cityId);
  }
  if (filters.cityName) {
    whereClauses.push('LOWER(b.city_name) = LOWER(?)');
    params.push(filters.cityName);
  }
  if (filters.category) {
    whereClauses.push('b.primary_category = ?');
    params.push(filters.category);
  }
  if (filters.platform) {
    whereClauses.push('b.platforms_seen LIKE ?');
    params.push(`%${filters.platform}%`);
  }
  if (filters.verifiedOnly) {
    whereClauses.push("COALESCE(v.status, 'unverified') = 'verified'");
  }
  if (filters.speciality) {
    whereClauses.push(`(
      LOWER(b.signature_items_summary) LIKE LOWER(?)
      OR EXISTS (
        SELECT 1 FROM business_specialities s
        WHERE s.business_id = b.business_id AND LOWER(s.speciality_name) LIKE LOWER(?)
      )
    )`);
    params.push(`%${filters.speciality}%`, `%${filters.speciality}%`);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const candidates = db
    .prepare(
      `
      SELECT
        b.*,
        COALESCE(v.status, 'unverified') AS verification_status,
        l.latitude,
        l.longitude,
        e.provider AS embed_provider,
        e.vector_json AS embed_vector_json
      FROM businesses b
      LEFT JOIN business_verifications v ON v.business_id = b.business_id
      LEFT JOIN business_locations l ON l.business_id = b.business_id
      LEFT JOIN business_embeddings e ON e.business_id = b.business_id
      ${whereSql}
      ORDER BY b.mention_count DESC, b.latest_post_date DESC
    `
    )
    .all(...params) as Array<{
    business_id: string;
    canonical_name: string;
    city_id: string;
    city_name: string;
    primary_category: string;
    signature_items_summary: string;
    area_location: string;
    mention_count: number;
    earliest_post_date: string;
    latest_post_date: string;
    platforms_seen: string;
    verification_status: string;
    latitude: number | null;
    longitude: number | null;
    embed_provider: string | null;
    embed_vector_json: string | null;
  }>;

  // Fetch specialities in one batched query (avoid N+1)
  const specRows = db
    .prepare('SELECT business_id, speciality_name FROM business_specialities')
    .all() as Array<{ business_id: string; speciality_name: string }>;
  const specMap = new Map<string, string[]>();
  for (const row of specRows) {
    const arr = specMap.get(row.business_id) ?? [];
    arr.push(row.speciality_name);
    specMap.set(row.business_id, arr);
  }

  if (!rawQuery) {
    return {
      searchMode: 'structured_sql',
      results: candidates.slice(0, limit).map((c) => ({
        business_id: c.business_id,
        canonical_name: c.canonical_name,
        city_id: c.city_id,
        city_name: c.city_name,
        primary_category: c.primary_category,
        signature_items_summary: c.signature_items_summary,
        area_location: c.area_location,
        mention_count: c.mention_count,
        earliest_post_date: c.earliest_post_date,
        latest_post_date: c.latest_post_date,
        platforms_seen: c.platforms_seen,
        verification_status: c.verification_status,
        latitude: c.latitude,
        longitude: c.longitude,
        specialities: specMap.get(c.business_id) ?? [],
        score: c.mention_count * 10,
        matchReasons: ['Matched directory filters'],
      })),
    };
  }

  // 2. FTS5 Full-Text Ranks
  const ftsRankMap = new Map<string, number>();
  const ftsTerms = normalized.expandedTerms
    .map((t) => t.replace(/[^a-z0-9]/gi, ''))
    .filter((t) => t.length >= 2)
    .slice(0, 12);

  if (ftsTerms.length > 0) {
    const ftsQuery = ftsTerms.map((t) => `${t}*`).join(' OR ');
    try {
      const ftsRows = db
        .prepare(
          `SELECT business_id, bm25(businesses_fts) AS rank
           FROM businesses_fts
           WHERE businesses_fts MATCH ?
           ORDER BY rank
           LIMIT 150`
        )
        .all(ftsQuery) as Array<{ business_id: string; rank: number }>;
      ftsRows.forEach((row, idx) => {
        ftsRankMap.set(row.business_id, idx + 1);
      });
    } catch (err) {
      console.warn('FTS5 query fallback:', err);
    }
  }

  // 3. Semantic Vector Similarity
  const queryVec = await embedQueryIfAvailable(normalized.normalizedText || rawQuery);
  const localQueryVec = computeLocalVector(normalized.normalizedText || rawQuery, 64);

  const semanticScores: Array<{ id: string; sim: number }> = [];
  for (const c of candidates) {
    let sim = 0;
    if (c.embed_vector_json && c.embed_provider === queryVec.provider) {
      try {
        const vec = JSON.parse(c.embed_vector_json) as number[];
        sim = cosineSimilarity(queryVec.vector, vec);
      } catch {
        sim = 0;
      }
    } else if (c.embed_vector_json && c.embed_provider === 'local-tfidf-v1') {
      try {
        const vec = JSON.parse(c.embed_vector_json) as number[];
        sim = cosineSimilarity(localQueryVec, vec);
      } catch {
        sim = 0;
      }
    }
    semanticScores.push({ id: c.business_id, sim });
  }
  semanticScores.sort((a, b) => b.sim - a.sim);
  const semanticRankMap = new Map<string, { rank: number; sim: number }>();
  semanticScores.forEach((item, idx) => {
    semanticRankMap.set(item.id, { rank: idx + 1, sim: item.sim });
  });

  // 4. Reciprocal Rank Fusion + Exact Name Boost + Evidence Weighting
  const qLower = rawQuery.toLowerCase();
  const scored: SearchResultRow[] = candidates.map((c) => {
    const reasons: string[] = [];
    let score = 0;

    const nameLower = c.canonical_name.toLowerCase();
    if (nameLower === qLower) {
      score += 120;
      reasons.push('Exact name match');
    } else if (nameLower.includes(qLower)) {
      score += 65;
      reasons.push('Name match');
    }

    const ftsRank = ftsRankMap.get(c.business_id);
    if (ftsRank !== undefined) {
      score += 60 / (15 + ftsRank);
      reasons.push('Full-text keyword match');
    }

    const sem = semanticRankMap.get(c.business_id);
    if (sem && sem.sim > 0.08) {
      score += 50 / (15 + sem.rank) + sem.sim * 20;
      reasons.push('Semantic context match');
    }

    // Term overlap in summary/area
    let tokenHits = 0;
    const combinedLower = `${nameLower} ${c.signature_items_summary.toLowerCase()} ${c.area_location.toLowerCase()} ${c.city_name.toLowerCase()}`;
    for (const term of normalized.expandedTerms) {
      if (term.length > 2 && combinedLower.includes(term)) {
        tokenHits++;
      }
    }
    if (tokenHits > 0) {
      score += tokenHits * 8;
      if (reasons.length === 0) reasons.push('Signature items & locality match');
    }

    // Evidence & verification bonus (only boosts matching items)
    if (score > 0) {
      score += Math.min(c.mention_count, 5) * 1.5;
      if (c.verification_status === 'verified') score += 3;
    }

    return {
      business_id: c.business_id,
      canonical_name: c.canonical_name,
      city_id: c.city_id,
      city_name: c.city_name,
      primary_category: c.primary_category,
      signature_items_summary: c.signature_items_summary,
      area_location: c.area_location,
      mention_count: c.mention_count,
      earliest_post_date: c.earliest_post_date,
      latest_post_date: c.latest_post_date,
      platforms_seen: c.platforms_seen,
      verification_status: c.verification_status,
      latitude: c.latitude,
      longitude: c.longitude,
      specialities: specMap.get(c.business_id) ?? [],
      score: Number(score.toFixed(3)),
      matchReasons: reasons.length > 0 ? reasons : ['Directory record'],
    };
  });

  const filtered = scored.filter((r) => r.score > 0);
  filtered.sort((a, b) => b.score - a.score || b.mention_count - a.mention_count);

  return {
    searchMode: `hybrid_fts_vector (${queryVec.provider})`,
    results: filtered.slice(0, limit),
  };
}
