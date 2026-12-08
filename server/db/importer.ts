import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { initializeSchema } from './schema.ts';

export function parseCsv(content: string): Record<string, string>[] {
  const cleaned = content.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmptyRows.length === 0) return [];

  const headers = nonEmptyRows[0].map((h) => h.trim());
  const records: Record<string, string>[] = [];
  for (let i = 1; i < nonEmptyRows.length; i++) {
    const row = nonEmptyRows[i];
    const obj: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = (row[j] ?? '').trim();
    }
    records.push(obj);
  }
  return records;
}

const KNOWN_SPECIALITIES = [
  'biryani', 'biriyani', 'parotta', 'bun parotta', 'kothu parotta', 'poricha parotta',
  'kari dosa', 'dosa', 'dosai', 'idli', 'idly', 'sambar', 'pongal', 'filter coffee',
  'degree coffee', 'jigarthanda', 'halwa', 'mysore pak', 'mysurpa', 'makkan peda',
  'macaroon', 'varkey', 'murukku', 'thattuvadai', 'kaalan', 'paniyaram', 'appam',
  'kuthuvilakku', 'brass', 'bronze', 'panchaloha', 'kanchipuram silk', 'sungudi',
  'handloom', 'saree', 'korai mat', 'silver anklet', 'kolusu', 'karupatti',
  'turmeric', 'rose milk', 'seafood', 'mutton chukka', 'kola urundai', 'atho',
  'chaat', 'buhari', 'chicken 65', 'chocolate', 'eucalyptus', 'honey', 'toda embroidery',
  'thalayatti bommai', 'appalam', 'damroot', 'mutta paya', 'jamakkalam', 'coir'
];

export function extractSpecialities(summary: string): string[] {
  const lower = summary.toLowerCase();
  const found = new Set<string>();
  for (const term of KNOWN_SPECIALITIES) {
    if (lower.includes(term)) {
      const normalized = term
        .replace('biriyani', 'biryani')
        .replace('idly', 'idli')
        .replace('dosai', 'dosa')
        .replace('mysurpa', 'mysore pak');
      found.add(
        normalized
          .split(' ')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ')
      );
    }
  }
  return Array.from(found).slice(0, 6);
}

export function computeLocalVector(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\u0B80-\u0BFF\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);

  for (const tok of tokens) {
    // Unigram + character trigram hashing for lightweight multilingual/Tanglish resilience
    const grams = [tok];
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3; i++) {
        grams.push(tok.slice(i, i + 3));
      }
    }
    for (const gram of grams) {
      let h = 2166136261;
      for (let i = 0; i < gram.length; i++) {
        h ^= gram.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      const idx = Math.abs(h) % dims;
      const sign = (h & 1) === 0 ? 1 : -1;
      vec[idx] += sign * (gram === tok ? 1.5 : 0.45);
    }
  }

  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  if (norm > 0) {
    for (let i = 0; i < dims; i++) {
      vec[i] = Number((vec[i] / norm).toFixed(6));
    }
  }
  return vec;
}

export function rebuildFtsIndex(db: DatabaseSync): void {
  db.exec('DELETE FROM businesses_fts;');
  db.exec(`
    INSERT INTO businesses_fts (business_id, canonical_name, city_name, primary_category, signature_items_summary, area_location)
    SELECT business_id, canonical_name, city_name, primary_category, signature_items_summary, area_location
    FROM businesses;
  `);
}

export interface ImportReport {
  citiesImported: number;
  businessesImported: number;
  postsImported: number;
  mentionsImported: number;
  alreadyPopulated: boolean;
}

export function importDatasetIfEmpty(db: DatabaseSync, force = false): ImportReport {
  initializeSchema(db);

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM cities').get() as { cnt: number };
  if (countRow.cnt > 0 && !force) {
    return {
      citiesImported: countRow.cnt,
      businessesImported: (db.prepare('SELECT COUNT(*) as cnt FROM businesses').get() as { cnt: number }).cnt,
      postsImported: (db.prepare('SELECT COUNT(*) as cnt FROM social_posts').get() as { cnt: number }).cnt,
      mentionsImported: (db.prepare('SELECT COUNT(*) as cnt FROM business_post_mentions').get() as { cnt: number }).cnt,
      alreadyPopulated: true,
    };
  }

  const assetDir = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
  const citiesCsv = fs.readFileSync(path.join(assetDir, 'cities_ba02d68f.csv'), 'utf8');
  const bizCsv = fs.readFileSync(path.join(assetDir, 'businesses_a4bf6774.csv'), 'utf8');
  const postsCsv = fs.readFileSync(path.join(assetDir, 'social_posts_93eb95a2.csv'), 'utf8');
  const mentionsCsv = fs.readFileSync(path.join(assetDir, 'business_post_mentions_5424fe93.csv'), 'utf8');

  const cities = parseCsv(citiesCsv);
  const businesses = parseCsv(bizCsv);
  const posts = parseCsv(postsCsv);
  const mentions = parseCsv(mentionsCsv);

  db.exec('BEGIN TRANSACTION;');
  try {
    const upsertCity = db.prepare(`
      INSERT INTO cities (city_id, city_name, district, region, city_center_lat, city_center_lng, total_businesses, total_posts)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(city_id) DO UPDATE SET
        city_name = excluded.city_name,
        district = excluded.district,
        region = excluded.region,
        city_center_lat = excluded.city_center_lat,
        city_center_lng = excluded.city_center_lng,
        total_businesses = excluded.total_businesses,
        total_posts = excluded.total_posts
    `);

    for (const c of cities) {
      upsertCity.run(
        c.city_id,
        c.city_name,
        c.district,
        c.region,
        Number(c.city_center_lat),
        Number(c.city_center_lng),
        Number(c.total_businesses || 0),
        Number(c.total_posts || 0)
      );
    }

    const upsertBiz = db.prepare(`
      INSERT INTO businesses (
        business_id, canonical_name, city_id, city_name, primary_category,
        signature_items_summary, area_location, mention_count, earliest_post_date,
        latest_post_date, platforms_seen
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(business_id) DO UPDATE SET
        canonical_name = excluded.canonical_name,
        city_id = excluded.city_id,
        city_name = excluded.city_name,
        primary_category = excluded.primary_category,
        signature_items_summary = excluded.signature_items_summary,
        area_location = excluded.area_location,
        mention_count = excluded.mention_count,
        earliest_post_date = excluded.earliest_post_date,
        latest_post_date = excluded.latest_post_date,
        platforms_seen = excluded.platforms_seen
    `);

    const upsertLoc = db.prepare(`
      INSERT INTO business_locations (business_id, address_line, neighbourhood, latitude, longitude, coord_source)
      VALUES (?, ?, ?, NULL, NULL, 'unverified_text_only')
      ON CONFLICT(business_id) DO NOTHING
    `);

    const upsertVerify = db.prepare(`
      INSERT INTO business_verifications (business_id, status)
      VALUES (?, 'unverified')
      ON CONFLICT(business_id) DO NOTHING
    `);

    const insertSpec = db.prepare(`
      INSERT OR IGNORE INTO business_specialities (business_id, speciality_name, source)
      VALUES (?, ?, 'csv_extracted')
    `);

    const upsertEmbed = db.prepare(`
      INSERT INTO business_embeddings (business_id, provider, dimensions, vector_json, source_text_hash)
      VALUES (?, 'local-tfidf-v1', 64, ?, ?)
      ON CONFLICT(business_id) DO NOTHING
    `);

    for (const b of businesses) {
      upsertBiz.run(
        b.business_id,
        b.canonical_name,
        b.city_id,
        b.city_name,
        b.primary_category,
        b.signature_items_summary,
        b.area_location,
        Number(b.mention_count || 1),
        b.earliest_post_date,
        b.latest_post_date,
        b.platforms_seen
      );

      const neighbourhood = b.area_location.split(',')[0]?.trim() || null;
      upsertLoc.run(b.business_id, b.area_location, neighbourhood);
      upsertVerify.run(b.business_id);

      for (const spec of extractSpecialities(b.signature_items_summary + ' ' + b.canonical_name)) {
        insertSpec.run(b.business_id, spec);
      }

      const corpusText = `${b.canonical_name} ${b.city_name} ${b.primary_category} ${b.signature_items_summary} ${b.area_location}`;
      const hash = crypto.createHash('sha256').update(corpusText).digest('hex').slice(0, 16);
      const vec = computeLocalVector(corpusText, 64);
      upsertEmbed.run(b.business_id, JSON.stringify(vec), hash);
    }

    const upsertPost = db.prepare(`
      INSERT INTO social_posts (
        post_id, city_id, city_name, platform, post_url,
        account_name_handle, post_date, actual_post_content, raw_category
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(post_id) DO UPDATE SET
        city_id = excluded.city_id,
        city_name = excluded.city_name,
        platform = excluded.platform,
        post_url = excluded.post_url,
        account_name_handle = excluded.account_name_handle,
        post_date = excluded.post_date,
        actual_post_content = excluded.actual_post_content,
        raw_category = excluded.raw_category
    `);

    for (const p of posts) {
      upsertPost.run(
        p.post_id,
        p.city_id,
        p.city_name,
        p.platform,
        p.post_url,
        p.account_name_handle,
        p.post_date,
        p.actual_post_content,
        p.raw_category
      );
    }

    const upsertMention = db.prepare(`
      INSERT INTO business_post_mentions (mention_id, business_id, post_id, city_id, extracted_name_in_post)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(mention_id) DO UPDATE SET
        business_id = excluded.business_id,
        post_id = excluded.post_id,
        city_id = excluded.city_id,
        extracted_name_in_post = excluded.extracted_name_in_post
    `);

    for (const m of mentions) {
      upsertMention.run(m.mention_id, m.business_id, m.post_id, m.city_id, m.extracted_name_in_post);
    }

    // Seed core categories
    const seedCategory = db.prepare(`
      INSERT INTO business_categories (category_slug, display_name, description, is_source_core)
      VALUES (?, ?, ?, 1)
      ON CONFLICT(category_slug) DO NOTHING
    `);
    seedCategory.run(
      'iconic-business',
      'Iconic Business',
      'Multi-generational restaurants, heritage sweet houses, and landmark institutions across Tamil Nadu.'
    );
    seedCategory.run(
      'roadside-eatery',
      'Roadside Eatery',
      'Late-night parotta stalls, morning tiffin carts, kaalan shops, and beloved neighbourhood street eateries.'
    );
    seedCategory.run(
      'traditional-item-shop',
      'Traditional Item Shop',
      'Handloom silk weavers, brassware artisans, GI-tagged regional crafts, spice markets, and heritage goods.'
    );

    // Default system settings
    const seedSetting = db.prepare(`
      INSERT INTO system_settings (key, value_json)
      VALUES (?, ?)
      ON CONFLICT(key) DO NOTHING
    `);
    seedSetting.run('ai_primary_model', JSON.stringify('gemini-4-hydrogen'));
    seedSetting.run('ai_embedding_model', JSON.stringify('gemini-embedding-2'));
    seedSetting.run('rate_limit_rpm', JSON.stringify(60));

    rebuildFtsIndex(db);
    db.exec('COMMIT;');

    return {
      citiesImported: cities.length,
      businessesImported: businesses.length,
      postsImported: posts.length,
      mentionsImported: mentions.length,
      alreadyPopulated: false,
    };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
