import type { DatabaseSync } from 'node:sqlite';

export interface DataQualityIssue {
  issue_type: 'malformed_name' | 'missing_coordinates' | 'unverified_record' | 'missing_ai_summary' | 'generic_name';
  severity: 'high' | 'medium' | 'low';
  business_id: string;
  canonical_name: string;
  city_id: string;
  city_name: string;
  detail: string;
}

export interface DuplicateCandidate {
  city_id: string;
  city_name: string;
  business_a_id: string;
  business_a_name: string;
  business_b_id: string;
  business_b_name: string;
  similarity: number;
  reason: string;
}

function normalizeNameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !['hotel', 'mess', 'shop', 'stall', 'store', 'stores', 'kadai', 'sweets'].includes(w));
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function detectDuplicates(db: DatabaseSync): DuplicateCandidate[] {
  const rows = db
    .prepare('SELECT business_id, canonical_name, city_id, city_name, signature_items_summary FROM businesses ORDER BY city_id, business_id')
    .all() as Array<{
    business_id: string;
    canonical_name: string;
    city_id: string;
    city_name: string;
    signature_items_summary: string;
  }>;

  const byCity = new Map<string, typeof rows>();
  for (const r of rows) {
    const arr = byCity.get(r.city_id) ?? [];
    arr.push(r);
    byCity.set(r.city_id, arr);
  }

  const candidates: DuplicateCandidate[] = [];
  for (const [, list] of byCity) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const na = a.canonical_name.toLowerCase().replace(/[^a-z0-9]/g, '');
        const nb = b.canonical_name.toLowerCase().replace(/[^a-z0-9]/g, '');

        const maxLen = Math.max(na.length, nb.length);
        const dist = levenshtein(na, nb);
        const charSim = maxLen > 0 ? 1 - dist / maxLen : 0;

        const ta = new Set(normalizeNameTokens(a.canonical_name));
        const tb = new Set(normalizeNameTokens(b.canonical_name));
        const overlap = [...ta].filter((x) => tb.has(x)).length;
        const union = new Set([...ta, ...tb]).size;
        const tokenSim = union > 0 ? overlap / union : 0;

        const sameSummary =
          a.signature_items_summary.slice(0, 60) === b.signature_items_summary.slice(0, 60) &&
          a.signature_items_summary.length > 20;

        const sim = Math.max(charSim, tokenSim);
        if (sim >= 0.72) {
          candidates.push({
            city_id: a.city_id,
            city_name: a.city_name,
            business_a_id: a.business_id,
            business_a_name: a.canonical_name,
            business_b_id: b.business_id,
            business_b_name: b.canonical_name,
            similarity: Number(sim.toFixed(2)),
            reason:
              charSim >= 0.78
                ? 'Near-identical spelling or phonetic variant'
                : 'Shared core name tokens within the same city',
          });
        } else if (
          sameSummary &&
          ((a.canonical_name.includes('(') && !a.canonical_name.includes(')')) ||
            (b.canonical_name.includes(')') && !b.canonical_name.includes('(')))
        ) {
          candidates.push({
            city_id: a.city_id,
            city_name: a.city_name,
            business_a_id: a.business_id,
            business_a_name: a.canonical_name,
            business_b_id: b.business_id,
            business_b_name: b.canonical_name,
            similarity: 0.9,
            reason: 'Split CSV entity across parenthesis boundary sharing identical source summary',
          });
        }
      }
    }
  }

  candidates.sort((a, b) => b.similarity - a.similarity);
  return candidates;
}

export function generateDataQualityReport(db: DatabaseSync) {
  const businesses = db
    .prepare(
      `SELECT b.business_id, b.canonical_name, b.city_id, b.city_name,
              l.latitude, l.longitude,
              COALESCE(v.status, 'unverified') AS verification_status,
              s.business_id AS has_summary
       FROM businesses b
       LEFT JOIN business_locations l ON l.business_id = b.business_id
       LEFT JOIN business_verifications v ON v.business_id = b.business_id
       LEFT JOIN business_summaries s ON s.business_id = b.business_id`
    )
    .all() as Array<{
    business_id: string;
    canonical_name: string;
    city_id: string;
    city_name: string;
    latitude: number | null;
    longitude: number | null;
    verification_status: string;
    has_summary: string | null;
  }>;

  const issues: DataQualityIssue[] = [];
  let missingCoordsCount = 0;
  let unverifiedCount = 0;
  let malformedNamesCount = 0;
  let missingSummariesCount = 0;

  const genericNames = new Set([
    'filter coffee', 'mutton shop', 'sweets shop', 'kaalan cart', 'handicraft makers',
    'wholesale)', 'beauty', 'elango', 'burma food stalls',
  ]);

  for (const b of businesses) {
    const hasOpenOnly = b.canonical_name.includes('(') && !b.canonical_name.includes(')');
    const hasCloseOnly = b.canonical_name.includes(')') && !b.canonical_name.includes('(');
    if (hasOpenOnly || hasCloseOnly) {
      malformedNamesCount++;
      issues.push({
        issue_type: 'malformed_name',
        severity: 'high',
        business_id: b.business_id,
        canonical_name: b.canonical_name,
        city_id: b.city_id,
        city_name: b.city_name,
        detail: 'Unbalanced parentheses detected from CSV extraction split.',
      });
    } else if (genericNames.has(b.canonical_name.toLowerCase())) {
      issues.push({
        issue_type: 'generic_name',
        severity: 'medium',
        business_id: b.business_id,
        canonical_name: b.canonical_name,
        city_id: b.city_id,
        city_name: b.city_name,
        detail: 'Generic or ambiguous business label requires editorial disambiguation.',
      });
    }

    if (b.latitude === null || b.longitude === null) {
      missingCoordsCount++;
    }
    if (b.verification_status !== 'verified') {
      unverifiedCount++;
    }
    if (!b.has_summary) {
      missingSummariesCount++;
    }
  }

  const duplicates = detectDuplicates(db);

  return {
    summary: {
      total_businesses: businesses.length,
      missing_coordinates: missingCoordsCount,
      verified_coordinates: businesses.length - missingCoordsCount,
      unverified_businesses: unverifiedCount,
      verified_businesses: businesses.length - unverifiedCount,
      malformed_names: malformedNamesCount,
      missing_ai_summaries: missingSummariesCount,
      duplicate_candidates: duplicates.length,
    },
    flagged_records: issues,
    duplicates,
  };
}
