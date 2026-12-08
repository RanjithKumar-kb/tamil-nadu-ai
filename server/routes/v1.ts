import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { isGeminiConfigured, getGeminiClient } from '../ai/client.ts';
import { detectDuplicates, generateDataQualityReport } from '../ai/dataQuality.ts';
import { parseNaturalLanguageQuery } from '../ai/queryParser.ts';
import { getHybridRecommendations, haversineKm } from '../ai/recommender.ts';
import { hybridSearch } from '../ai/searchEngine.ts';
import { generateGroundedBusinessSummary, runGroundedAssistant } from '../ai/summarizer.ts';
import { getDb } from '../db/client.ts';
import { computeLocalVector, extractSpecialities, rebuildFtsIndex } from '../db/importer.ts';
import {
  hashPassword,
  optionalAuth,
  requireAdmin,
  requireAuth,
  signSessionToken,
  verifyPassword,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';

const ALLOWED_CATEGORIES = new Set(['Roadside Eatery', 'Traditional Item Shop', 'Iconic Business']);
const ALLOWED_VERIFICATION_STATUS = new Set(['unverified', 'pending_review', 'verified', 'flagged']);
const ALLOWED_FEEDBACK_TYPES = new Set([
  'correction',
  'recommendation_helpful',
  'missing_info',
  'duplicate_report',
  'general',
]);

function recordAudit(
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  details: Record<string, unknown> = {}
) {
  const db = getDb();
  db.prepare(
    `INSERT INTO admin_audit_logs (actor_id, action, target_type, target_id, details_json)
     VALUES (?, ?, ?, ?, ?)`
  ).run(actorId, action, targetType, targetId, JSON.stringify(details));
}

function isEnvAdminConfigured(): boolean {
  const pass = process.env.ADMIN_PASSCODE?.trim();
  return Boolean(pass && pass.length >= 4);
}

export function createV1Router(): Router {
  const router = Router();
  const aiLimiter = createRateLimiter(30, 60_000);
  const authLimiter = createRateLimiter(20, 60_000);

  // =========================================================================
  // HEALTH CHECK
  // =========================================================================
  router.get('/health', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const row = db.prepare('SELECT COUNT(*) as cities FROM cities').get() as { cities: number };
      const bizRow = db.prepare('SELECT COUNT(*) as businesses FROM businesses').get() as {
        businesses: number;
      };
      res.json({
        status: 'ok',
        database: 'connected',
        counts: { cities: row.cities, businesses: bizRow.businesses },
        aiProvider: isGeminiConfigured() ? 'gemini-configured' : 'fallback-keyword-tfidf',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Health check error:', err);
      res.status(503).json({ status: 'error', database: 'unavailable' });
    }
  });

  // =========================================================================
  // PUBLIC DISCOVERY APIS
  // =========================================================================
  router.get('/cities', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const rows = db
        .prepare(
          `SELECT c.*,
             (SELECT COUNT(*) FROM businesses b WHERE b.city_id = c.city_id) AS actual_businesses,
             (SELECT COUNT(*) FROM social_posts p WHERE p.city_id = c.city_id) AS actual_posts,
             (SELECT COUNT(*) FROM businesses b
              JOIN business_verifications v ON v.business_id = b.business_id
              WHERE b.city_id = c.city_id AND v.status = 'verified') AS verified_businesses
           FROM cities c
           ORDER BY actual_businesses DESC, c.city_name ASC`
        )
        .all();
      res.json({ cities: rows });
    } catch (err) {
      console.error('GET /cities failed:', err);
      res.status(500).json({ error: 'Failed to load cities.' });
    }
  });

  router.get('/cities/:cityId', (req: Request, res: Response) => {
    try {
      const db = getDb();
      const city = db
        .prepare('SELECT * FROM cities WHERE city_id = ?')
        .get(req.params.cityId);
      if (!city) {
        res.status(404).json({ error: 'City not found.' });
        return;
      }

      const businesses = db
        .prepare(
          `SELECT b.*, COALESCE(v.status, 'unverified') AS verification_status,
                  l.latitude, l.longitude
           FROM businesses b
           LEFT JOIN business_verifications v ON v.business_id = b.business_id
           LEFT JOIN business_locations l ON l.business_id = b.business_id
           WHERE b.city_id = ?
           ORDER BY b.mention_count DESC, b.latest_post_date DESC`
        )
        .all(req.params.cityId);

      const categoryBreakdown = db
        .prepare(
          `SELECT primary_category, COUNT(*) AS count
           FROM businesses WHERE city_id = ?
           GROUP BY primary_category`
        )
        .all(req.params.cityId);

      const recentPosts = db
        .prepare(
          `SELECT * FROM social_posts WHERE city_id = ? ORDER BY post_date DESC LIMIT 12`
        )
        .all(req.params.cityId);

      res.json({ city, businesses, categoryBreakdown, recentPosts });
    } catch (err) {
      console.error('GET /cities/:cityId failed:', err);
      res.status(500).json({ error: 'Failed to load city details.' });
    }
  });

  router.get('/categories', (_req: Request, res: Response) => {
    try {
      const db = getDb();
      const categories = db
        .prepare(
          `SELECT c.*,
             (SELECT COUNT(*) FROM businesses b WHERE b.primary_category = c.display_name) AS business_count
           FROM business_categories c
           ORDER BY business_count DESC`
        )
        .all();

      const specialities = db
        .prepare(
          `SELECT speciality_name, COUNT(*) AS business_count
           FROM business_specialities
           GROUP BY speciality_name
           ORDER BY business_count DESC
           LIMIT 30`
        )
        .all();

      res.json({ categories, specialities });
    } catch (err) {
      console.error('GET /categories failed:', err);
      res.status(500).json({ error: 'Failed to load categories.' });
    }
  });

  router.get('/businesses', (req: Request, res: Response) => {
    try {
      const db = getDb();
      const q = String(req.query.q ?? '').trim();
      const cityId = String(req.query.cityId ?? '').trim();
      const category = String(req.query.category ?? '').trim();
      const speciality = String(req.query.speciality ?? '').trim();
      const platform = String(req.query.platform ?? '').trim();
      const locationFilter = String(req.query.location ?? '').trim();
      const verifiedOnly = req.query.verifiedOnly === 'true';
      const hiddenGemsOnly = req.query.hiddenGems === 'true';
      const sort = String(req.query.sort ?? 'mentions_desc');
      const page = Math.max(Number(req.query.page ?? 1) || 1, 1);
      const limit = Math.min(Math.max(Number(req.query.limit ?? 24) || 24, 1), 100);
      const offset = (page - 1) * limit;

      const where: string[] = [];
      const params: (string | number)[] = [];

      if (q) {
        where.push(
          '(LOWER(b.canonical_name) LIKE LOWER(?) OR LOWER(b.signature_items_summary) LIKE LOWER(?) OR LOWER(b.area_location) LIKE LOWER(?) OR LOWER(b.city_name) LIKE LOWER(?))'
        );
        const like = `%${q}%`;
        params.push(like, like, like, like);
      }
      if (cityId) {
        where.push('b.city_id = ?');
        params.push(cityId);
      }
      if (category) {
        where.push('b.primary_category = ?');
        params.push(category);
      }
      if (speciality) {
        where.push(`(
          LOWER(b.signature_items_summary) LIKE LOWER(?)
          OR EXISTS (SELECT 1 FROM business_specialities s WHERE s.business_id = b.business_id AND LOWER(s.speciality_name) LIKE LOWER(?))
        )`);
        params.push(`%${speciality}%`, `%${speciality}%`);
      }
      if (platform) {
        where.push('b.platforms_seen LIKE ?');
        params.push(`%${platform}%`);
      }
      if (locationFilter) {
        where.push('LOWER(b.area_location) LIKE LOWER(?)');
        params.push(`%${locationFilter}%`);
      }
      if (verifiedOnly) {
        where.push("COALESCE(v.status, 'unverified') = 'verified'");
      }
      if (hiddenGemsOnly) {
        where.push('b.mention_count = 1');
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      let orderSql = 'ORDER BY b.mention_count DESC, b.latest_post_date DESC';
      if (sort === 'latest') orderSql = 'ORDER BY b.latest_post_date DESC, b.mention_count DESC';
      else if (sort === 'name_asc') orderSql = 'ORDER BY b.canonical_name ASC';
      else if (sort === 'earliest') orderSql = 'ORDER BY b.earliest_post_date ASC';

      const totalRow = db
        .prepare(
          `SELECT COUNT(*) AS total
           FROM businesses b
           LEFT JOIN business_verifications v ON v.business_id = b.business_id
           ${whereSql}`
        )
        .get(...params) as { total: number };

      const items = db
        .prepare(
          `SELECT b.*,
                  COALESCE(v.status, 'unverified') AS verification_status,
                  v.last_verified_at,
                  v.opening_hours,
                  v.contact_phone,
                  l.latitude,
                  l.longitude,
                  l.neighbourhood,
                  c.district,
                  c.region
           FROM businesses b
           JOIN cities c ON c.city_id = b.city_id
           LEFT JOIN business_verifications v ON v.business_id = b.business_id
           LEFT JOIN business_locations l ON l.business_id = b.business_id
           ${whereSql}
           ${orderSql}
           LIMIT ? OFFSET ?`
        )
        .all(...params, limit, offset) as Array<Record<string, unknown>>;

      // Attach specialities without N+1
      const ids = items.map((i) => String(i.business_id));
      const specMap = new Map<string, string[]>();
      if (ids.length > 0) {
        const ph = ids.map(() => '?').join(',');
        const specRows = db
          .prepare(`SELECT business_id, speciality_name FROM business_specialities WHERE business_id IN (${ph})`)
          .all(...ids) as Array<{ business_id: string; speciality_name: string }>;
        for (const r of specRows) {
          const list = specMap.get(r.business_id) ?? [];
          list.push(r.speciality_name);
          specMap.set(r.business_id, list);
        }
      }

      const enriched = items.map((item) => ({
        ...item,
        specialities: specMap.get(String(item.business_id)) ?? [],
      }));

      res.json({
        businesses: enriched,
        pagination: {
          page,
          limit,
          total: totalRow.total,
          totalPages: Math.max(Math.ceil(totalRow.total / limit), 1),
        },
      });
    } catch (err) {
      console.error('GET /businesses failed:', err);
      res.status(500).json({ error: 'Failed to load businesses.' });
    }
  });

  router.get('/businesses/:businessId', (req: Request, res: Response) => {
    try {
      const db = getDb();
      const biz = db
        .prepare(
          `SELECT b.*,
                  c.district, c.region, c.city_center_lat, c.city_center_lng,
                  COALESCE(v.status, 'unverified') AS verification_status,
                  v.contact_phone, v.opening_hours, v.price_tier, v.editorial_notes,
                  v.verified_by, v.last_verified_at,
                  l.address_line, l.neighbourhood, l.latitude, l.longitude, l.coord_source,
                  s.summary_text AS ai_summary_text, s.highlights_json AS ai_highlights_json,
                  s.model_provider AS ai_model_provider, s.source_post_ids AS ai_source_post_ids,
                  s.review_status AS ai_review_status, s.generated_at AS ai_generated_at
           FROM businesses b
           JOIN cities c ON c.city_id = b.city_id
           LEFT JOIN business_verifications v ON v.business_id = b.business_id
           LEFT JOIN business_locations l ON l.business_id = b.business_id
           LEFT JOIN business_summaries s ON s.business_id = b.business_id
           WHERE b.business_id = ?`
        )
        .get(req.params.businessId) as Record<string, unknown> | undefined;

      if (!biz) {
        res.status(404).json({ error: 'Business not found.' });
        return;
      }

      const specialities = db
        .prepare('SELECT speciality_name, source FROM business_specialities WHERE business_id = ?')
        .all(req.params.businessId);

      const sources = db
        .prepare(
          `SELECT m.mention_id, m.extracted_name_in_post, p.*
           FROM business_post_mentions m
           JOIN social_posts p ON p.post_id = m.post_id
           WHERE m.business_id = ?
           ORDER BY p.post_date DESC`
        )
        .all(req.params.businessId);

      res.json({ business: biz, specialities, sources });
    } catch (err) {
      console.error('GET /businesses/:businessId failed:', err);
      res.status(500).json({ error: 'Failed to load business profile.' });
    }
  });

  router.get('/businesses/:businessId/sources', (req: Request, res: Response) => {
    try {
      const db = getDb();
      const exists = db
        .prepare('SELECT business_id FROM businesses WHERE business_id = ?')
        .get(req.params.businessId);
      if (!exists) {
        res.status(404).json({ error: 'Business not found.' });
        return;
      }
      const sources = db
        .prepare(
          `SELECT m.mention_id, m.extracted_name_in_post, p.*
           FROM business_post_mentions m
           JOIN social_posts p ON p.post_id = m.post_id
           WHERE m.business_id = ?
           ORDER BY p.post_date DESC`
        )
        .all(req.params.businessId);
      res.json({ sources });
    } catch (err) {
      console.error('GET /businesses/:businessId/sources failed:', err);
      res.status(500).json({ error: 'Failed to load social sources.' });
    }
  });

  router.get('/social-posts', (req: Request, res: Response) => {
    try {
      const db = getDb();
      const cityId = String(req.query.cityId ?? '').trim();
      const platform = String(req.query.platform ?? '').trim();
      const q = String(req.query.q ?? '').trim();
      const page = Math.max(Number(req.query.page ?? 1) || 1, 1);
      const limit = Math.min(Math.max(Number(req.query.limit ?? 20) || 20, 1), 100);
      const offset = (page - 1) * limit;

      const where: string[] = [];
      const params: (string | number)[] = [];
      if (cityId) {
        where.push('p.city_id = ?');
        params.push(cityId);
      }
      if (platform) {
        where.push('p.platform = ?');
        params.push(platform);
      }
      if (q) {
        where.push(
          '(LOWER(p.actual_post_content) LIKE LOWER(?) OR LOWER(p.account_name_handle) LIKE LOWER(?) OR LOWER(p.city_name) LIKE LOWER(?))'
        );
        const like = `%${q}%`;
        params.push(like, like, like);
      }

      const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const totalRow = db
        .prepare(`SELECT COUNT(*) AS total FROM social_posts p ${whereSql}`)
        .get(...params) as { total: number };

      const posts = db
        .prepare(
          `SELECT p.* FROM social_posts p ${whereSql} ORDER BY p.post_date DESC LIMIT ? OFFSET ?`
        )
        .all(...params, limit, offset) as Array<Record<string, unknown>>;

      const postIds = posts.map((p) => String(p.post_id));
      const bizMap = new Map<string, Array<{ business_id: string; canonical_name: string }>>();
      if (postIds.length > 0) {
        const ph = postIds.map(() => '?').join(',');
        const links = db
          .prepare(
            `SELECT m.post_id, b.business_id, b.canonical_name
             FROM business_post_mentions m
             JOIN businesses b ON b.business_id = m.business_id
             WHERE m.post_id IN (${ph})`
          )
          .all(...postIds) as Array<{
          post_id: string;
          business_id: string;
          canonical_name: string;
        }>;
        for (const l of links) {
          const arr = bizMap.get(l.post_id) ?? [];
          arr.push({ business_id: l.business_id, canonical_name: l.canonical_name });
          bizMap.set(l.post_id, arr);
        }
      }

      res.json({
        posts: posts.map((p) => ({
          ...p,
          linked_businesses: bizMap.get(String(p.post_id)) ?? [],
        })),
        pagination: {
          page,
          limit,
          total: totalRow.total,
          totalPages: Math.max(Math.ceil(totalRow.total / limit), 1),
        },
      });
    } catch (err) {
      console.error('GET /social-posts failed:', err);
      res.status(500).json({ error: 'Failed to load social media posts.' });
    }
  });

  router.get('/nearby', (req: Request, res: Response) => {
    try {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      const radiusKm = Math.min(Math.max(Number(req.query.radiusKm ?? 50) || 50, 1), 500);

      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
        return;
      }

      const db = getDb();
      const verifiedLocations = db
        .prepare(
          `SELECT b.*, l.latitude, l.longitude, l.address_line, l.coord_source,
                  COALESCE(v.status, 'unverified') AS verification_status
           FROM businesses b
           JOIN business_locations l ON l.business_id = b.business_id
           LEFT JOIN business_verifications v ON v.business_id = b.business_id
           WHERE l.latitude IS NOT NULL AND l.longitude IS NOT NULL`
        )
        .all() as Array<{
        business_id: string;
        canonical_name: string;
        city_id: string;
        city_name: string;
        primary_category: string;
        area_location: string;
        latitude: number;
        longitude: number;
        coord_source: string;
        verification_status: string;
      }>;

      const nearbyBusinesses = verifiedLocations
        .map((b) => ({
          ...b,
          distance_km: Number(haversineKm(lat, lng, b.latitude, b.longitude).toFixed(2)),
        }))
        .filter((b) => b.distance_km <= radiusKm)
        .sort((a, b) => a.distance_km - b.distance_km);

      const cities = db.prepare('SELECT * FROM cities').all() as Array<{
        city_id: string;
        city_name: string;
        district: string;
        region: string;
        city_center_lat: number;
        city_center_lng: number;
        total_businesses: number;
        total_posts: number;
      }>;

      const nearbyCities = cities
        .map((c) => ({
          ...c,
          distance_km: Number(haversineKm(lat, lng, c.city_center_lat, c.city_center_lng).toFixed(2)),
        }))
        .filter((c) => c.distance_km <= Math.max(radiusKm, 120))
        .sort((a, b) => a.distance_km - b.distance_km);

      res.json({
        query: { lat, lng, radiusKm },
        verified_businesses: nearbyBusinesses,
        nearby_city_hubs: nearbyCities,
        note:
          nearbyBusinesses.length === 0
            ? 'No individual businesses in this radius have verified GPS coordinates yet. Nearby city hubs are shown separately.'
            : undefined,
      });
    } catch (err) {
      console.error('GET /nearby failed:', err);
      res.status(500).json({ error: 'Failed to calculate nearby places.' });
    }
  });

  // =========================================================================
  // SEARCH & AI ENDPOINTS
  // =========================================================================
  router.post('/search', async (req: Request, res: Response) => {
    try {
      const db = getDb();
      const { query, cityId, cityName, category, speciality, platform, verifiedOnly, limit } =
        req.body ?? {};
      const out = await hybridSearch(db, {
        query: typeof query === 'string' ? query : undefined,
        cityId: typeof cityId === 'string' ? cityId : undefined,
        cityName: typeof cityName === 'string' ? cityName : undefined,
        category: typeof category === 'string' ? category : undefined,
        speciality: typeof speciality === 'string' ? speciality : undefined,
        platform: typeof platform === 'string' ? platform : undefined,
        verifiedOnly: Boolean(verifiedOnly),
        limit: typeof limit === 'number' ? limit : 24,
      });
      res.json(out);
    } catch (err) {
      console.error('POST /search failed:', err);
      res.status(500).json({ error: 'Search failed.' });
    }
  });

  router.post('/ai/search', aiLimiter, async (req: Request, res: Response) => {
    try {
      const query = String(req.body?.query ?? '').trim();
      if (!query) {
        res.status(400).json({ error: 'A natural-language query string is required.' });
        return;
      }
      const db = getDb();
      const parsedIntent = await parseNaturalLanguageQuery(query, db);
      const effectiveQuery =
        parsedIntent.keywords.length > 0 ? parsedIntent.keywords.join(' ') : query;

      const searchRes = await hybridSearch(db, {
        query: effectiveQuery,
        cityName: parsedIntent.city ?? undefined,
        category: parsedIntent.category ?? undefined,
        limit: 24,
      });

      res.json({
        parsedIntent,
        aiStatus: parsedIntent.aiStatus,
        statusNote: parsedIntent.statusNote,
        ...searchRes,
      });
    } catch (err) {
      console.error('POST /ai/search failed:', err);
      res.status(500).json({ error: 'AI search failed.' });
    }
  });

  router.post('/ai/assistant', aiLimiter, async (req: Request, res: Response) => {
    try {
      const message = String(req.body?.message ?? '').trim();
      if (!message || message.length > 1200) {
        res.status(400).json({ error: 'Please provide a question between 1 and 1200 characters.' });
        return;
      }
      const history = Array.isArray(req.body?.history)
        ? req.body.history
            .filter(
              (h: unknown): h is { role: 'user' | 'assistant'; content: string } =>
                Boolean(
                  h &&
                    typeof h === 'object' &&
                    ('role' in h && (h.role === 'user' || h.role === 'assistant')) &&
                    'content' in h &&
                    typeof h.content === 'string'
                )
            )
            .slice(-6)
        : [];

      const db = getDb();
      const reply = await runGroundedAssistant(db, message, history);
      res.json(reply);
    } catch (err) {
      console.error('POST /ai/assistant failed:', err);
      res.status(500).json({ error: 'AI Local Guide encountered an error.' });
    }
  });

  router.post('/ai/recommendations', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      const { query, cityId, category, lat, lng, limit } = req.body ?? {};
      const out = await getHybridRecommendations(db, {
        query: typeof query === 'string' ? query : undefined,
        cityId: typeof cityId === 'string' ? cityId : undefined,
        category: typeof category === 'string' ? category : undefined,
        userId: req.auth?.userId,
        lat: typeof lat === 'number' ? lat : undefined,
        lng: typeof lng === 'number' ? lng : undefined,
        limit: typeof limit === 'number' ? limit : 12,
      });
      res.json(out);
    } catch (err) {
      console.error('POST /ai/recommendations failed:', err);
      res.status(500).json({ error: 'Failed to compute recommendations.' });
    }
  });

  // =========================================================================
  // USER AUTHENTICATION & PERSONALIZED ROUTES
  // =========================================================================
  router.post('/auth/register', authLimiter, (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const displayName = String(req.body?.displayName ?? '').trim();
      const password = String(req.body?.password ?? '');

      if (!email || !email.includes('@') || email.length > 180) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (!displayName || displayName.length < 2 || displayName.length > 80) {
        res.status(400).json({ error: 'Display name must be between 2 and 80 characters.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const db = getDb();
      const existing = db.prepare('SELECT user_id FROM users WHERE email = ?').get(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const userId = `usr_${crypto.randomUUID()}`;
      const passwordHash = hashPassword(password);

      db.prepare(
        `INSERT INTO users (user_id, email, display_name, password_hash, role)
         VALUES (?, ?, ?, ?, 'user')`
      ).run(userId, email, displayName, passwordHash);

      db.prepare(
        `INSERT INTO user_preferences (user_id, preferred_cities, preferred_categories, preferred_language, budget_preference)
         VALUES (?, '[]', '[]', 'en', 'any')`
      ).run(userId);

      const token = signSessionToken({ userId, email, displayName, role: 'user' });
      res.status(201).json({
        token,
        user: { userId, email, displayName, role: 'user' },
      });
    } catch (err) {
      console.error('POST /auth/register failed:', err);
      res.status(500).json({ error: 'Registration failed.' });
    }
  });

  router.post('/auth/login', authLimiter, (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const db = getDb();
      const user = db
        .prepare('SELECT user_id, email, display_name, password_hash, role FROM users WHERE email = ?')
        .get(email) as
        | {
            user_id: string;
            email: string;
            display_name: string;
            password_hash: string;
            role: 'user' | 'admin';
          }
        | undefined;

      if (!user || !verifyPassword(password, user.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = signSessionToken({
        userId: user.user_id,
        email: user.email,
        displayName: user.display_name,
        role: user.role,
      });

      res.json({
        token,
        user: {
          userId: user.user_id,
          email: user.email,
          displayName: user.display_name,
          role: user.role,
        },
      });
    } catch (err) {
      console.error('POST /auth/login failed:', err);
      res.status(500).json({ error: 'Login failed.' });
    }
  });

  router.get('/users/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      const prefs = db
        .prepare('SELECT * FROM user_preferences WHERE user_id = ?')
        .get(req.auth!.userId) as
        | {
            preferred_cities: string;
            preferred_categories: string;
            preferred_language: string;
            budget_preference: string;
          }
        | undefined;

      res.json({
        user: req.auth,
        preferences: prefs
          ? {
              preferredCities: JSON.parse(prefs.preferred_cities),
              preferredCategories: JSON.parse(prefs.preferred_categories),
              preferredLanguage: prefs.preferred_language,
              budgetPreference: prefs.budget_preference,
            }
          : {
              preferredCities: [],
              preferredCategories: [],
              preferredLanguage: 'en',
              budgetPreference: 'any',
            },
      });
    } catch (err) {
      console.error('GET /users/me failed:', err);
      res.status(500).json({ error: 'Failed to load profile.' });
    }
  });

  router.patch('/users/me/preferences', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      const preferredCities = Array.isArray(req.body?.preferredCities)
        ? req.body.preferredCities.map(String).slice(0, 25)
        : [];
      const preferredCategories = Array.isArray(req.body?.preferredCategories)
        ? req.body.preferredCategories.filter((c: unknown) => ALLOWED_CATEGORIES.has(String(c)))
        : [];
      const preferredLanguage = ['en', 'ta', 'tanglish'].includes(String(req.body?.preferredLanguage))
        ? String(req.body.preferredLanguage)
        : 'en';
      const budgetPreference = ['any', 'budget', 'mid', 'premium'].includes(
        String(req.body?.budgetPreference)
      )
        ? String(req.body.budgetPreference)
        : 'any';

      db.prepare(
        `INSERT INTO user_preferences (user_id, preferred_cities, preferred_categories, preferred_language, budget_preference, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(user_id) DO UPDATE SET
           preferred_cities = excluded.preferred_cities,
           preferred_categories = excluded.preferred_categories,
           preferred_language = excluded.preferred_language,
           budget_preference = excluded.budget_preference,
           updated_at = datetime('now')`
      ).run(
        req.auth!.userId,
        JSON.stringify(preferredCities),
        JSON.stringify(preferredCategories),
        preferredLanguage,
        budgetPreference
      );

      res.json({
        preferences: {
          preferredCities,
          preferredCategories,
          preferredLanguage,
          budgetPreference,
        },
      });
    } catch (err) {
      console.error('PATCH /users/me/preferences failed:', err);
      res.status(500).json({ error: 'Failed to update preferences.' });
    }
  });

  router.get('/users/me/saved-businesses', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      const rows = db
        .prepare(
          `SELECT s.id, s.note, s.created_at AS saved_at, b.*,
                  COALESCE(v.status, 'unverified') AS verification_status
           FROM saved_businesses s
           JOIN businesses b ON b.business_id = s.business_id
           LEFT JOIN business_verifications v ON v.business_id = b.business_id
           WHERE s.user_id = ?
           ORDER BY s.created_at DESC`
        )
        .all(req.auth!.userId);
      res.json({ saved: rows });
    } catch (err) {
      console.error('GET /users/me/saved-businesses failed:', err);
      res.status(500).json({ error: 'Failed to load saved businesses.' });
    }
  });

  router.post('/saved-businesses', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const businessId = String(req.body?.businessId ?? '').trim();
      const note = typeof req.body?.note === 'string' ? req.body.note.slice(0, 500) : null;
      if (!businessId) {
        res.status(400).json({ error: 'businessId is required.' });
        return;
      }

      const db = getDb();
      const biz = db.prepare('SELECT business_id FROM businesses WHERE business_id = ?').get(businessId);
      if (!biz) {
        res.status(404).json({ error: 'Business not found.' });
        return;
      }

      db.prepare(
        `INSERT INTO saved_businesses (user_id, business_id, note)
         VALUES (?, ?, ?)
         ON CONFLICT(user_id, business_id) DO UPDATE SET note = excluded.note`
      ).run(req.auth!.userId, businessId, note);

      res.status(201).json({ saved: true, businessId });
    } catch (err) {
      console.error('POST /saved-businesses failed:', err);
      res.status(500).json({ error: 'Failed to save business.' });
    }
  });

  router.delete(
    '/saved-businesses/:businessId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const db = getDb();
        db.prepare('DELETE FROM saved_businesses WHERE user_id = ? AND business_id = ?').run(
          req.auth!.userId,
          req.params.businessId
        );
        res.json({ removed: true, businessId: req.params.businessId });
      } catch (err) {
        console.error('DELETE /saved-businesses/:businessId failed:', err);
        res.status(500).json({ error: 'Failed to remove saved business.' });
      }
    }
  );

  router.post('/feedback', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const businessId =
        typeof req.body?.businessId === 'string' && req.body.businessId.trim()
          ? req.body.businessId.trim()
          : null;
      const feedbackType = String(req.body?.feedbackType ?? 'general');
      const rating =
        typeof req.body?.rating === 'number' && req.body.rating >= 1 && req.body.rating <= 5
          ? Math.round(req.body.rating)
          : null;
      const comment = String(req.body?.comment ?? '').trim();

      if (!ALLOWED_FEEDBACK_TYPES.has(feedbackType)) {
        res.status(400).json({ error: 'Invalid feedbackType.' });
        return;
      }
      if (!comment || comment.length > 1500) {
        res.status(400).json({ error: 'Feedback comment must be 1 to 1500 characters.' });
        return;
      }

      const db = getDb();
      if (businessId) {
        const exists = db
          .prepare('SELECT business_id FROM businesses WHERE business_id = ?')
          .get(businessId);
        if (!exists) {
          res.status(404).json({ error: 'Referenced business not found.' });
          return;
        }
      }

      const result = db
        .prepare(
          `INSERT INTO user_feedback (business_id, user_id, feedback_type, rating, comment)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(businessId, req.auth?.userId ?? null, feedbackType, rating, comment);

      res.status(201).json({
        feedbackId: Number(result.lastInsertRowid),
        status: 'open',
      });
    } catch (err) {
      console.error('POST /feedback failed:', err);
      res.status(500).json({ error: 'Failed to submit feedback.' });
    }
  });

  // =========================================================================
  // ADMIN AUTH & DASHBOARD APIS
  // =========================================================================
  router.get('/admin/status', (_req: Request, res: Response) => {
    const db = getDb();
    const envConfigured = isEnvAdminConfigured();
    const claimed = db.prepare('SELECT claimed_by, claimed_at FROM admin_credentials WHERE id = 1').get() as
      | { claimed_by: string; claimed_at: string }
      | undefined;

    res.json({
      configured: envConfigured || Boolean(claimed),
      mode: envConfigured ? 'env_passcode' : claimed ? 'claimed_password' : 'needs_claim',
    });
  });

  router.post('/admin/bootstrap', authLimiter, (req: Request, res: Response) => {
    try {
      if (isEnvAdminConfigured()) {
        res.status(409).json({
          error: 'Admin passcode is already configured via environment variables.',
        });
        return;
      }
      const db = getDb();
      const existing = db.prepare('SELECT id FROM admin_credentials WHERE id = 1').get();
      if (existing) {
        res.status(409).json({ error: 'Admin password has already been claimed.' });
        return;
      }

      const password = String(req.body?.password ?? '');
      const adminLabel = String(req.body?.adminName ?? 'Primary Curator').trim() || 'Primary Curator';
      if (password.length < 8) {
        res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
        return;
      }

      const hash = hashPassword(password);
      db.prepare(
        'INSERT INTO admin_credentials (id, password_hash, claimed_by) VALUES (1, ?, ?)'
      ).run(hash, adminLabel);

      recordAudit(adminLabel, 'ADMIN_CLAIMED', 'system', 'admin_credentials', {});
      const token = signSessionToken({
        userId: 'admin_1',
        email: 'curator@tn-gazetteer.local',
        displayName: adminLabel,
        role: 'admin',
      });

      res.status(201).json({
        token,
        admin: { displayName: adminLabel, role: 'admin' },
      });
    } catch (err) {
      console.error('POST /admin/bootstrap failed:', err);
      res.status(500).json({ error: 'Failed to claim admin credentials.' });
    }
  });

  router.post('/admin/login', authLimiter, (req: Request, res: Response) => {
    try {
      const password = String(req.body?.password ?? '');
      if (!password) {
        res.status(400).json({ error: 'Admin passcode is required.' });
        return;
      }

      if (isEnvAdminConfigured()) {
        const expected = process.env.ADMIN_PASSCODE!.trim();
        const a = Buffer.from(password);
        const b = Buffer.from(expected);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          res.status(401).json({ error: 'Invalid admin passcode.' });
          return;
        }
        const token = signSessionToken({
          userId: 'admin_env',
          email: 'curator@tn-gazetteer.local',
          displayName: 'Lead Curator',
          role: 'admin',
        });
        res.json({ token, admin: { displayName: 'Lead Curator', role: 'admin' } });
        return;
      }

      const db = getDb();
      const row = db
        .prepare('SELECT password_hash, claimed_by FROM admin_credentials WHERE id = 1')
        .get() as { password_hash: string; claimed_by: string } | undefined;

      if (!row) {
        res.status(403).json({ error: 'Admin credentials have not been claimed yet.' });
        return;
      }

      if (!verifyPassword(password, row.password_hash)) {
        res.status(401).json({ error: 'Invalid admin password.' });
        return;
      }

      const token = signSessionToken({
        userId: 'admin_1',
        email: 'curator@tn-gazetteer.local',
        displayName: row.claimed_by,
        role: 'admin',
      });
      res.json({ token, admin: { displayName: row.claimed_by, role: 'admin' } });
    } catch (err) {
      console.error('POST /admin/login failed:', err);
      res.status(500).json({ error: 'Admin login failed.' });
    }
  });

  router.get('/admin/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      const quality = generateDataQualityReport(db);
      const counts = {
        cities: (db.prepare('SELECT COUNT(*) as c FROM cities').get() as { c: number }).c,
        businesses: (db.prepare('SELECT COUNT(*) as c FROM businesses').get() as { c: number }).c,
        posts: (db.prepare('SELECT COUNT(*) as c FROM social_posts').get() as { c: number }).c,
        mentions: (db.prepare('SELECT COUNT(*) as c FROM business_post_mentions').get() as { c: number }).c,
        summaries: (db.prepare('SELECT COUNT(*) as c FROM business_summaries').get() as { c: number }).c,
        geminiEmbeddings: (
          db
            .prepare("SELECT COUNT(*) as c FROM business_embeddings WHERE provider = 'gemini-embedding-2'")
            .get() as { c: number }
        ).c,
        openFeedback: (
          db.prepare("SELECT COUNT(*) as c FROM user_feedback WHERE status = 'open'").get() as { c: number }
        ).c,
      };
      const settingsRows = db.prepare('SELECT key, value_json FROM system_settings').all() as Array<{
        key: string;
        value_json: string;
      }>;
      const settings: Record<string, unknown> = {};
      for (const s of settingsRows) {
        settings[s.key] = JSON.parse(s.value_json);
      }
      res.json({
        counts,
        qualitySummary: quality.summary,
        aiProviderConfigured: isGeminiConfigured(),
        settings,
      });
    } catch (err) {
      console.error('GET /admin/overview failed:', err);
      res.status(500).json({ error: 'Failed to load admin overview.' });
    }
  });

  router.post('/admin/businesses', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    try {
      const { canonicalName, cityId, primaryCategory, signatureItemsSummary, areaLocation } =
        req.body ?? {};
      if (
        !canonicalName ||
        !cityId ||
        !ALLOWED_CATEGORIES.has(String(primaryCategory)) ||
        !signatureItemsSummary ||
        !areaLocation
      ) {
        res.status(400).json({
          error:
            'canonicalName, valid cityId, valid primaryCategory, signatureItemsSummary, and areaLocation are required.',
        });
        return;
      }

      const db = getDb();
      const city = db
        .prepare('SELECT city_id, city_name FROM cities WHERE city_id = ?')
        .get(String(cityId)) as { city_id: string; city_name: string } | undefined;
      if (!city) {
        res.status(404).json({ error: 'City not found.' });
        return;
      }

      const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const businessId = `BIZ-ADM-${suffix}`;
      const today = new Date().toISOString().slice(0, 10);

      db.exec('BEGIN TRANSACTION;');
      try {
        db.prepare(
          `INSERT INTO businesses (
            business_id, canonical_name, city_id, city_name, primary_category,
            signature_items_summary, area_location, mention_count, earliest_post_date,
            latest_post_date, platforms_seen
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'Admin Curated')`
        ).run(
          businessId,
          String(canonicalName).trim(),
          city.city_id,
          city.city_name,
          String(primaryCategory),
          String(signatureItemsSummary).trim(),
          String(areaLocation).trim(),
          today,
          today
        );

        db.prepare(
          `INSERT INTO business_locations (business_id, address_line, neighbourhood, latitude, longitude, coord_source)
           VALUES (?, ?, ?, NULL, NULL, 'unverified_text_only')`
        ).run(
          businessId,
          String(areaLocation).trim(),
          String(areaLocation).split(',')[0]?.trim() || null
        );

        db.prepare(
          `INSERT INTO business_verifications (business_id, status, verified_by, last_verified_at)
           VALUES (?, 'pending_review', ?, datetime('now'))`
        ).run(businessId, req.auth!.displayName);

        for (const spec of extractSpecialities(`${canonicalName} ${signatureItemsSummary}`)) {
          db.prepare(
            `INSERT OR IGNORE INTO business_specialities (business_id, speciality_name, source)
             VALUES (?, ?, 'admin_created')`
          ).run(businessId, spec);
        }

        const corpusText = `${canonicalName} ${city.city_name} ${primaryCategory} ${signatureItemsSummary} ${areaLocation}`;
        const hash = crypto.createHash('sha256').update(corpusText).digest('hex').slice(0, 16);
        db.prepare(
          `INSERT INTO business_embeddings (business_id, provider, dimensions, vector_json, source_text_hash)
           VALUES (?, 'local-tfidf-v1', 64, ?, ?)`
        ).run(businessId, JSON.stringify(computeLocalVector(corpusText, 64)), hash);

        rebuildFtsIndex(db);
        recordAudit(req.auth!.displayName, 'CREATE_BUSINESS', 'business', businessId, {
          canonicalName,
          cityId,
        });
        db.exec('COMMIT;');
      } catch (e) {
        db.exec('ROLLBACK;');
        throw e;
      }

      res.status(201).json({ businessId });
    } catch (err) {
      console.error('POST /admin/businesses failed:', err);
      res.status(500).json({ error: 'Failed to create business.' });
    }
  });

  router.patch(
    '/admin/businesses/:businessId',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const db = getDb();
        const existing = db
          .prepare('SELECT * FROM businesses WHERE business_id = ?')
          .get(req.params.businessId) as Record<string, unknown> | undefined;
        if (!existing) {
          res.status(404).json({ error: 'Business not found.' });
          return;
        }

        const canonicalName =
          typeof req.body?.canonicalName === 'string' && req.body.canonicalName.trim()
            ? req.body.canonicalName.trim()
            : String(existing.canonical_name);
        const primaryCategory =
          typeof req.body?.primaryCategory === 'string' &&
          ALLOWED_CATEGORIES.has(req.body.primaryCategory)
            ? req.body.primaryCategory
            : String(existing.primary_category);
        const signatureItemsSummary =
          typeof req.body?.signatureItemsSummary === 'string' &&
          req.body.signatureItemsSummary.trim()
            ? req.body.signatureItemsSummary.trim()
            : String(existing.signature_items_summary);
        const areaLocation =
          typeof req.body?.areaLocation === 'string' && req.body.areaLocation.trim()
            ? req.body.areaLocation.trim()
            : String(existing.area_location);

        db.prepare(
          `UPDATE businesses
           SET canonical_name = ?, primary_category = ?, signature_items_summary = ?, area_location = ?
           WHERE business_id = ?`
        ).run(
          canonicalName,
          primaryCategory,
          signatureItemsSummary,
          areaLocation,
          req.params.businessId
        );

        if (
          typeof req.body?.latitude === 'number' ||
          typeof req.body?.longitude === 'number' ||
          typeof req.body?.addressLine === 'string'
        ) {
          const lat = typeof req.body?.latitude === 'number' ? req.body.latitude : null;
          const lng = typeof req.body?.longitude === 'number' ? req.body.longitude : null;
          if (
            (lat !== null && (lat < -90 || lat > 90)) ||
            (lng !== null && (lng < -180 || lng > 180))
          ) {
            res.status(400).json({ error: 'Invalid latitude or longitude.' });
            return;
          }
          db.prepare(
            `UPDATE business_locations
             SET address_line = ?,
                 latitude = COALESCE(?, latitude),
                 longitude = COALESCE(?, longitude),
                 coord_source = CASE WHEN ? IS NOT NULL AND ? IS NOT NULL THEN 'admin_verified' ELSE coord_source END,
                 updated_at = datetime('now')
             WHERE business_id = ?`
          ).run(
            typeof req.body?.addressLine === 'string' ? req.body.addressLine : areaLocation,
            lat,
            lng,
            lat,
            lng,
            req.params.businessId
          );
        }

        rebuildFtsIndex(db);
        recordAudit(req.auth!.displayName, 'UPDATE_BUSINESS', 'business', req.params.businessId, {
          canonicalName,
          primaryCategory,
        });
        res.json({ updated: true, businessId: req.params.businessId });
      } catch (err) {
        console.error('PATCH /admin/businesses/:businessId failed:', err);
        res.status(500).json({ error: 'Failed to update business.' });
      }
    }
  );

  router.delete(
    '/admin/businesses/:businessId',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const db = getDb();
        const existing = db
          .prepare('SELECT canonical_name FROM businesses WHERE business_id = ?')
          .get(req.params.businessId) as { canonical_name: string } | undefined;
        if (!existing) {
          res.status(404).json({ error: 'Business not found.' });
          return;
        }
        db.prepare('DELETE FROM businesses WHERE business_id = ?').run(req.params.businessId);
        rebuildFtsIndex(db);
        recordAudit(req.auth!.displayName, 'DELETE_BUSINESS', 'business', req.params.businessId, {
          canonicalName: existing.canonical_name,
        });
        res.json({ deleted: true, businessId: req.params.businessId });
      } catch (err) {
        console.error('DELETE /admin/businesses/:businessId failed:', err);
        res.status(500).json({ error: 'Failed to delete business.' });
      }
    }
  );

  router.post(
    '/admin/businesses/:businessId/verify',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const status = String(req.body?.status ?? 'verified');
        if (!ALLOWED_VERIFICATION_STATUS.has(status)) {
          res.status(400).json({ error: 'Invalid verification status.' });
          return;
        }
        const db = getDb();
        const exists = db
          .prepare('SELECT business_id FROM businesses WHERE business_id = ?')
          .get(req.params.businessId);
        if (!exists) {
          res.status(404).json({ error: 'Business not found.' });
          return;
        }

        const contactPhone =
          typeof req.body?.contactPhone === 'string' ? req.body.contactPhone.trim() : null;
        const openingHours =
          typeof req.body?.openingHours === 'string' ? req.body.openingHours.trim() : null;
        const priceTier = typeof req.body?.priceTier === 'string' ? req.body.priceTier.trim() : null;
        const editorialNotes =
          typeof req.body?.editorialNotes === 'string' ? req.body.editorialNotes.trim() : null;

        db.prepare(
          `INSERT INTO business_verifications (
            business_id, status, contact_phone, opening_hours, price_tier, editorial_notes,
            verified_by, last_verified_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
          ON CONFLICT(business_id) DO UPDATE SET
            status = excluded.status,
            contact_phone = COALESCE(excluded.contact_phone, business_verifications.contact_phone),
            opening_hours = COALESCE(excluded.opening_hours, business_verifications.opening_hours),
            price_tier = COALESCE(excluded.price_tier, business_verifications.price_tier),
            editorial_notes = COALESCE(excluded.editorial_notes, business_verifications.editorial_notes),
            verified_by = excluded.verified_by,
            last_verified_at = datetime('now'),
            updated_at = datetime('now')`
        ).run(
          req.params.businessId,
          status,
          contactPhone,
          openingHours,
          priceTier,
          editorialNotes,
          req.auth!.displayName
        );

        if (typeof req.body?.latitude === 'number' && typeof req.body?.longitude === 'number') {
          const lat = req.body.latitude;
          const lng = req.body.longitude;
          if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
            db.prepare(
              `UPDATE business_locations
               SET latitude = ?, longitude = ?, coord_source = 'admin_verified', updated_at = datetime('now')
               WHERE business_id = ?`
            ).run(lat, lng, req.params.businessId);
          }
        }

        recordAudit(req.auth!.displayName, 'VERIFY_BUSINESS', 'business', req.params.businessId, {
          status,
        });
        res.json({ verified: status === 'verified', status, businessId: req.params.businessId });
      } catch (err) {
        console.error('POST /admin/businesses/:businessId/verify failed:', err);
        res.status(500).json({ error: 'Verification update failed.' });
      }
    }
  );

  router.get('/admin/data-quality', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      res.json(generateDataQualityReport(db));
    } catch (err) {
      console.error('GET /admin/data-quality failed:', err);
      res.status(500).json({ error: 'Failed to generate data quality report.' });
    }
  });

  router.get('/admin/duplicates', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      res.json({ duplicates: detectDuplicates(db) });
    } catch (err) {
      console.error('GET /admin/duplicates failed:', err);
      res.status(500).json({ error: 'Failed to detect duplicates.' });
    }
  });

  router.get('/admin/feedback', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      const rows = db
        .prepare(
          `SELECT f.*, b.canonical_name, b.city_name
           FROM user_feedback f
           LEFT JOIN businesses b ON b.business_id = f.business_id
           ORDER BY f.created_at DESC
           LIMIT 100`
        )
        .all();
      res.json({ feedback: rows });
    } catch (err) {
      console.error('GET /admin/feedback failed:', err);
      res.status(500).json({ error: 'Failed to load feedback.' });
    }
  });

  router.patch(
    '/admin/feedback/:feedbackId',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const status = String(req.body?.status ?? 'reviewed');
        if (!['open', 'reviewed', 'resolved'].includes(status)) {
          res.status(400).json({ error: 'Invalid feedback status.' });
          return;
        }
        const db = getDb();
        db.prepare('UPDATE user_feedback SET status = ? WHERE feedback_id = ?').run(
          status,
          Number(req.params.feedbackId)
        );
        recordAudit(
          req.auth!.displayName,
          'UPDATE_FEEDBACK',
          'feedback',
          req.params.feedbackId,
          { status }
        );
        res.json({ updated: true, status });
      } catch (err) {
        console.error('PATCH /admin/feedback/:feedbackId failed:', err);
        res.status(500).json({ error: 'Failed to update feedback.' });
      }
    }
  );

  router.get('/admin/audit-logs', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      const logs = db
        .prepare('SELECT * FROM admin_audit_logs ORDER BY log_id DESC LIMIT 100')
        .all();
      res.json({ logs });
    } catch (err) {
      console.error('GET /admin/audit-logs failed:', err);
      res.status(500).json({ error: 'Failed to load audit logs.' });
    }
  });

  router.get('/admin/summaries', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      const summaries = db
        .prepare(
          `SELECT s.*, b.canonical_name, b.city_name, b.primary_category
           FROM business_summaries s
           JOIN businesses b ON b.business_id = s.business_id
           ORDER BY s.generated_at DESC
           LIMIT 100`
        )
        .all();
      res.json({ summaries });
    } catch (err) {
      console.error('GET /admin/summaries failed:', err);
      res.status(500).json({ error: 'Failed to load AI summaries.' });
    }
  });

  router.patch(
    '/admin/summaries/:businessId',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const reviewStatus = String(req.body?.reviewStatus ?? '');
        if (!['pending', 'approved', 'rejected'].includes(reviewStatus)) {
          res.status(400).json({ error: 'Invalid reviewStatus.' });
          return;
        }
        const db = getDb();
        db.prepare(
          `UPDATE business_summaries
           SET review_status = ?, reviewed_by = ?, reviewed_at = datetime('now')
           WHERE business_id = ?`
        ).run(reviewStatus, req.auth!.displayName, req.params.businessId);
        recordAudit(
          req.auth!.displayName,
          'REVIEW_AI_SUMMARY',
          'business_summary',
          req.params.businessId,
          { reviewStatus }
        );
        res.json({ updated: true, reviewStatus });
      } catch (err) {
        console.error('PATCH /admin/summaries/:businessId failed:', err);
        res.status(500).json({ error: 'Failed to review summary.' });
      }
    }
  );

  router.post('/admin/ai/process', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const task = String(req.body?.task ?? 'summarize');
      const businessId = typeof req.body?.businessId === 'string' ? req.body.businessId : undefined;
      const limit = Math.min(Math.max(Number(req.body?.limit ?? 5) || 5, 1), 15);
      const db = getDb();

      if (task === 'summarize') {
        if (businessId) {
          const summary = await generateGroundedBusinessSummary(db, businessId);
          recordAudit(req.auth!.displayName, 'AI_SUMMARIZE', 'business', businessId, {
            model: summary.model_provider,
          });
          res.json({ processed: 1, summaries: [summary] });
          return;
        }

        const targets = db
          .prepare(
            `SELECT b.business_id
             FROM businesses b
             LEFT JOIN business_summaries s ON s.business_id = b.business_id
             WHERE s.business_id IS NULL
             ORDER BY b.mention_count DESC
             LIMIT ?`
          )
          .all(limit) as Array<{ business_id: string }>;

        const generated = [];
        for (const t of targets) {
          generated.push(await generateGroundedBusinessSummary(db, t.business_id));
        }
        recordAudit(req.auth!.displayName, 'AI_BATCH_SUMMARIZE', 'system', 'batch', {
          count: generated.length,
        });
        res.json({ processed: generated.length, summaries: generated });
        return;
      }

      if (task === 'embed') {
        const ai = getGeminiClient();
        if (!ai) {
          res.status(400).json({
            error:
              'GEMINI_API_KEY is not configured. Local TF-IDF semantic vectors remain active for search.',
          });
          return;
        }

        const targets = db
          .prepare(
            `SELECT b.business_id, b.canonical_name, b.city_name, b.primary_category,
                    b.signature_items_summary, b.area_location
             FROM businesses b
             LEFT JOIN business_embeddings e ON e.business_id = b.business_id
             WHERE e.provider IS NULL OR e.provider != 'gemini-embedding-2'
             ORDER BY b.mention_count DESC
             LIMIT ?`
          )
          .all(limit) as Array<{
          business_id: string;
          canonical_name: string;
          city_name: string;
          primary_category: string;
          signature_items_summary: string;
          area_location: string;
        }>;

        let count = 0;
        for (const b of targets) {
          const text = `${b.canonical_name} | ${b.city_name} | ${b.primary_category} | ${b.signature_items_summary} | ${b.area_location}`;
          const embRes = await ai.models.embedContent({
            model: 'gemini-embedding-2',
            contents: text,
          });
          const vec = embRes.embeddings?.[0]?.values;
          if (Array.isArray(vec) && vec.length > 0) {
            const hash = crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
            db.prepare(
              `INSERT INTO business_embeddings (business_id, provider, dimensions, vector_json, source_text_hash, updated_at)
               VALUES (?, 'gemini-embedding-2', ?, ?, ?, datetime('now'))
               ON CONFLICT(business_id) DO UPDATE SET
                 provider = 'gemini-embedding-2',
                 dimensions = excluded.dimensions,
                 vector_json = excluded.vector_json,
                 source_text_hash = excluded.source_text_hash,
                 updated_at = datetime('now')`
            ).run(b.business_id, vec.length, JSON.stringify(vec), hash);
            count++;
          }
        }
        recordAudit(req.auth!.displayName, 'AI_BATCH_EMBED', 'system', 'batch', { count });
        res.json({ processed: count, provider: 'gemini-embedding-2' });
        return;
      }

      res.status(400).json({ error: 'Unknown AI task. Use "summarize" or "embed".' });
    } catch (err) {
      console.error('POST /admin/ai/process failed:', err);
      res.status(500).json({ error: 'AI batch processing failed.' });
    }
  });

  router.patch('/admin/settings', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = getDb();
      const allowedKeys = ['ai_primary_model', 'ai_embedding_model', 'rate_limit_rpm'];
      const updates: Record<string, unknown> = {};
      for (const k of allowedKeys) {
        if (req.body && k in req.body) {
          db.prepare(
            `INSERT INTO system_settings (key, value_json, updated_at)
             VALUES (?, ?, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`
          ).run(k, JSON.stringify(req.body[k]));
          updates[k] = req.body[k];
        }
      }
      recordAudit(req.auth!.displayName, 'UPDATE_SETTINGS', 'system', 'settings', updates);
      res.json({ updated: updates });
    } catch (err) {
      console.error('PATCH /admin/settings failed:', err);
      res.status(500).json({ error: 'Failed to update settings.' });
    }
  });

  return router;
}
