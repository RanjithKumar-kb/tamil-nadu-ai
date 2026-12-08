import type { DatabaseSync } from 'node:sqlite';

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    -- Core Source Tables (Preserved from schema_2b21528b.sql)
    CREATE TABLE IF NOT EXISTS cities (
      city_id           TEXT PRIMARY KEY,
      city_name         TEXT NOT NULL UNIQUE,
      district          TEXT NOT NULL,
      region            TEXT NOT NULL,
      city_center_lat   REAL NOT NULL,
      city_center_lng   REAL NOT NULL,
      total_businesses  INTEGER NOT NULL DEFAULT 0,
      total_posts       INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS businesses (
      business_id              TEXT PRIMARY KEY,
      canonical_name           TEXT NOT NULL,
      city_id                  TEXT NOT NULL REFERENCES cities(city_id) ON DELETE CASCADE,
      city_name                TEXT NOT NULL,
      primary_category         TEXT NOT NULL CHECK (
                                 primary_category IN ('Roadside Eatery', 'Traditional Item Shop', 'Iconic Business')
                               ),
      signature_items_summary  TEXT NOT NULL,
      area_location            TEXT NOT NULL,
      mention_count            INTEGER NOT NULL DEFAULT 1,
      earliest_post_date       TEXT NOT NULL,
      latest_post_date         TEXT NOT NULL,
      platforms_seen           TEXT NOT NULL,
      UNIQUE (city_id, canonical_name)
    );

    CREATE TABLE IF NOT EXISTS social_posts (
      post_id              TEXT PRIMARY KEY,
      city_id              TEXT NOT NULL REFERENCES cities(city_id) ON DELETE CASCADE,
      city_name            TEXT NOT NULL,
      platform             TEXT NOT NULL CHECK (
                             platform IN ('Reddit', 'YouTube', 'Instagram', 'Facebook', 'X')
                           ),
      post_url             TEXT NOT NULL,
      account_name_handle  TEXT NOT NULL,
      post_date            TEXT NOT NULL,
      actual_post_content  TEXT NOT NULL,
      raw_category         TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS business_post_mentions (
      mention_id              TEXT PRIMARY KEY,
      business_id             TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
      post_id                 TEXT NOT NULL REFERENCES social_posts(post_id) ON DELETE CASCADE,
      city_id                 TEXT NOT NULL REFERENCES cities(city_id) ON DELETE CASCADE,
      extracted_name_in_post  TEXT NOT NULL,
      UNIQUE (business_id, post_id)
    );

    -- Extended Normalized Discovery & Verification Tables
    CREATE TABLE IF NOT EXISTS business_categories (
      category_slug   TEXT PRIMARY KEY,
      display_name    TEXT NOT NULL UNIQUE,
      description     TEXT NOT NULL,
      is_source_core  INTEGER NOT NULL DEFAULT 1,
      created_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS business_specialities (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id     TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
      speciality_name TEXT NOT NULL,
      source          TEXT NOT NULL DEFAULT 'extracted',
      created_at      TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (business_id, speciality_name)
    );

    CREATE TABLE IF NOT EXISTS business_locations (
      business_id     TEXT PRIMARY KEY REFERENCES businesses(business_id) ON DELETE CASCADE,
      address_line    TEXT NOT NULL,
      neighbourhood   TEXT,
      latitude        REAL CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
      longitude       REAL CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
      coord_source    TEXT NOT NULL DEFAULT 'unverified_text_only',
      updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS business_verifications (
      business_id       TEXT PRIMARY KEY REFERENCES businesses(business_id) ON DELETE CASCADE,
      status            TEXT NOT NULL DEFAULT 'unverified' CHECK (
                          status IN ('unverified', 'pending_review', 'verified', 'flagged')
                        ),
      contact_phone     TEXT,
      opening_hours     TEXT,
      price_tier        TEXT,
      editorial_notes   TEXT,
      verified_by       TEXT,
      last_verified_at  TEXT,
      updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS business_summaries (
      business_id       TEXT PRIMARY KEY REFERENCES businesses(business_id) ON DELETE CASCADE,
      summary_text      TEXT NOT NULL,
      highlights_json   TEXT NOT NULL DEFAULT '[]',
      model_provider    TEXT NOT NULL,
      source_post_ids   TEXT NOT NULL DEFAULT '[]',
      review_status     TEXT NOT NULL DEFAULT 'pending' CHECK (
                          review_status IN ('pending', 'approved', 'rejected')
                        ),
      generated_at      TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_by       TEXT,
      reviewed_at       TEXT
    );

    CREATE TABLE IF NOT EXISTS business_embeddings (
      business_id       TEXT PRIMARY KEY REFERENCES businesses(business_id) ON DELETE CASCADE,
      provider          TEXT NOT NULL,
      dimensions        INTEGER NOT NULL,
      vector_json       TEXT NOT NULL,
      source_text_hash  TEXT NOT NULL,
      updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Users, Preferences, Saved Places & Feedback
    CREATE TABLE IF NOT EXISTS users (
      user_id       TEXT PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      display_name  TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id              TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
      preferred_cities     TEXT NOT NULL DEFAULT '[]',
      preferred_categories TEXT NOT NULL DEFAULT '[]',
      preferred_language   TEXT NOT NULL DEFAULT 'en',
      budget_preference    TEXT NOT NULL DEFAULT 'any',
      updated_at           TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS saved_businesses (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      business_id  TEXT NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
      note         TEXT,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, business_id)
    );

    CREATE TABLE IF NOT EXISTS user_feedback (
      feedback_id   INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id   TEXT REFERENCES businesses(business_id) ON DELETE SET NULL,
      user_id       TEXT REFERENCES users(user_id) ON DELETE SET NULL,
      feedback_type TEXT NOT NULL CHECK (
                      feedback_type IN ('correction', 'recommendation_helpful', 'missing_info', 'duplicate_report', 'general')
                    ),
      rating        INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
      comment       TEXT NOT NULL,
      status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Admin Security & Governance
    CREATE TABLE IF NOT EXISTS admin_credentials (
      id            INTEGER PRIMARY KEY CHECK (id = 1),
      password_hash TEXT NOT NULL,
      claimed_by    TEXT NOT NULL,
      claimed_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      log_id       INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id     TEXT NOT NULL,
      action       TEXT NOT NULL,
      target_type  TEXT NOT NULL,
      target_id    TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key         TEXT PRIMARY KEY,
      value_json  TEXT NOT NULL,
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Performance Indexes
    CREATE INDEX IF NOT EXISTS idx_businesses_city_cat ON businesses (city_id, primary_category);
    CREATE INDEX IF NOT EXISTS idx_businesses_mentions ON businesses (mention_count DESC);
    CREATE INDEX IF NOT EXISTS idx_social_posts_city_date ON social_posts (city_id, post_date DESC);
    CREATE INDEX IF NOT EXISTS idx_social_posts_platform ON social_posts (platform);
    CREATE INDEX IF NOT EXISTS idx_mentions_post ON business_post_mentions (post_id);
    CREATE INDEX IF NOT EXISTS idx_mentions_biz ON business_post_mentions (business_id);
    CREATE INDEX IF NOT EXISTS idx_specialities_name ON business_specialities (speciality_name);
    CREATE INDEX IF NOT EXISTS idx_verifications_status ON business_verifications (status);
    CREATE INDEX IF NOT EXISTS idx_locations_coords ON business_locations (latitude, longitude);
    CREATE INDEX IF NOT EXISTS idx_saved_user ON saved_businesses (user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_feedback_status ON user_feedback (status, created_at DESC);

    -- Full-Text Search (FTS5)
    CREATE VIRTUAL TABLE IF NOT EXISTS businesses_fts USING fts5(
      business_id UNINDEXED,
      canonical_name,
      city_name,
      primary_category,
      signature_items_summary,
      area_location
    );
  `);
}
