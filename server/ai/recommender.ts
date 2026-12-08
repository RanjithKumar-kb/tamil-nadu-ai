import type { DatabaseSync } from 'node:sqlite';
import { hybridSearch, type SearchResultRow } from './searchEngine.ts';

export interface RecommendationRequest {
  query?: string;
  cityId?: string;
  category?: string;
  userId?: string;
  lat?: number;
  lng?: number;
  limit?: number;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function getHybridRecommendations(
  db: DatabaseSync,
  req: RecommendationRequest
): Promise<{
  items: Array<SearchResultRow & { recommendation_reasons: string[]; distance_km: number | null }>;
}> {
  const limit = Math.min(Math.max(req.limit ?? 12, 1), 50);

  let preferredCities: string[] = [];
  let preferredCategories: string[] = [];
  const helpfulSet = new Set<string>();

  if (req.userId) {
    const pref = db
      .prepare('SELECT preferred_cities, preferred_categories FROM user_preferences WHERE user_id = ?')
      .get(req.userId) as { preferred_cities: string; preferred_categories: string } | undefined;
    if (pref) {
      try {
        preferredCities = JSON.parse(pref.preferred_cities);
        preferredCategories = JSON.parse(pref.preferred_categories);
      } catch {
        // ignore malformed json
      }
    }
    const fbRows = db
      .prepare(
        "SELECT business_id FROM user_feedback WHERE user_id = ? AND feedback_type = 'recommendation_helpful' AND business_id IS NOT NULL"
      )
      .all(req.userId) as Array<{ business_id: string }>;
    fbRows.forEach((r) => helpfulSet.add(r.business_id));
  }

  const { results } = await hybridSearch(db, {
    query: req.query,
    cityId: req.cityId,
    category: req.category,
    limit: 80,
  });

  const enriched = results.map((item) => {
    let rankScore = item.score;
    const reasons: string[] = [...item.matchReasons];

    if (preferredCities.includes(item.city_id) || preferredCities.includes(item.city_name)) {
      rankScore += 18;
      reasons.push('Matches your preferred city');
    }
    if (preferredCategories.includes(item.primary_category)) {
      rankScore += 15;
      reasons.push('Matches your preferred category');
    }
    if (helpfulSet.has(item.business_id)) {
      rankScore += 8;
      reasons.push('Previously marked helpful');
    }

    // Social evidence count
    rankScore += Math.min(item.mention_count, 5) * 3;
    if (item.mention_count >= 2) {
      reasons.push(`${item.mention_count} documented social references`);
    }

    // Verified coordinates proximity if user coordinates provided
    let distanceKm: number | null = null;
    if (
      typeof req.lat === 'number' &&
      typeof req.lng === 'number' &&
      item.latitude !== null &&
      item.longitude !== null
    ) {
      distanceKm = Number(haversineKm(req.lat, req.lng, item.latitude, item.longitude).toFixed(2));
      if (distanceKm < 25) {
        rankScore += Math.max(0, 25 - distanceKm);
        reasons.push(`${distanceKm} km from selected point`);
      }
    }

    return {
      ...item,
      score: Number(rankScore.toFixed(3)),
      recommendation_reasons: Array.from(new Set(reasons)),
      distance_km: distanceKm,
    };
  });

  enriched.sort((a, b) => b.score - a.score || b.mention_count - a.mention_count);
  return { items: enriched.slice(0, limit) };
}
