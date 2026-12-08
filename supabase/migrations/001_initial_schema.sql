-- Migration 001: Core Tamil Nadu Discovery Tables + Extended Normalization
-- Compatible with PostgreSQL 15+ / Supabase

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS vector;

-- Core Source Tables (Preserved from schema_2b21528b.sql)
CREATE TABLE IF NOT EXISTS cities (
    city_id           VARCHAR(10) PRIMARY KEY,
    city_name         VARCHAR(100) NOT NULL UNIQUE,
    district          VARCHAR(100) NOT NULL,
    region            VARCHAR(100) NOT NULL,
    city_center_lat   NUMERIC(8,4) NOT NULL,
    city_center_lng   NUMERIC(8,4) NOT NULL,
    total_businesses  INTEGER NOT NULL DEFAULT 0,
    total_posts       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS businesses (
    business_id              VARCHAR(20) PRIMARY KEY,
    canonical_name           VARCHAR(255) NOT NULL,
    city_id                  VARCHAR(10) NOT NULL REFERENCES cities(city_id) ON DELETE CASCADE,
    city_name                VARCHAR(100) NOT NULL,
    primary_category         VARCHAR(40) NOT NULL CHECK (
                                 primary_category IN ('Roadside Eatery', 'Traditional Item Shop', 'Iconic Business')
                             ),
    signature_items_summary  TEXT NOT NULL,
    area_location            TEXT NOT NULL,
    mention_count            INTEGER NOT NULL DEFAULT 1,
    earliest_post_date       DATE NOT NULL,
    latest_post_date         DATE NOT NULL,
    platforms_seen           VARCHAR(100) NOT NULL,
    UNIQUE (city_id, canonical_name)
);

CREATE TABLE IF NOT EXISTS social_posts (
    post_id              VARCHAR(20) PRIMARY KEY,
    city_id              VARCHAR(10) NOT NULL REFERENCES cities(city_id) ON DELETE CASCADE,
    city_name            VARCHAR(100) NOT NULL,
    platform             VARCHAR(30) NOT NULL CHECK (
                             platform IN ('Reddit', 'YouTube', 'Instagram', 'Facebook', 'X')
                         ),
    post_url             TEXT NOT NULL,
    account_name_handle  VARCHAR(255) NOT NULL,
    post_date            DATE NOT NULL,
    actual_post_content  TEXT NOT NULL,
    raw_category         VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS business_post_mentions (
    mention_id              VARCHAR(20) PRIMARY KEY,
    business_id             VARCHAR(20) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    post_id                 VARCHAR(20) NOT NULL REFERENCES social_posts(post_id) ON DELETE CASCADE,
    city_id                 VARCHAR(10) NOT NULL REFERENCES cities(city_id) ON DELETE CASCADE,
    extracted_name_in_post  VARCHAR(255) NOT NULL,
    UNIQUE (business_id, post_id)
);

-- Extended Tables
CREATE TABLE IF NOT EXISTS business_categories (
    category_slug   VARCHAR(64) PRIMARY KEY,
    display_name    VARCHAR(100) NOT NULL UNIQUE,
    description     TEXT NOT NULL,
    is_source_core  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS business_specialities (
    id              BIGSERIAL PRIMARY KEY,
    business_id     VARCHAR(20) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    speciality_name VARCHAR(120) NOT NULL,
    source          VARCHAR(40) NOT NULL DEFAULT 'extracted',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (business_id, speciality_name)
);

CREATE TABLE IF NOT EXISTS business_locations (
    business_id     VARCHAR(20) PRIMARY KEY REFERENCES businesses(business_id) ON DELETE CASCADE,
    address_line    TEXT NOT NULL,
    neighbourhood   TEXT,
    latitude        DOUBLE PRECISION CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
    longitude       DOUBLE PRECISION CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
    geom            GEOGRAPHY(Point, 4326),
    coord_source    VARCHAR(40) NOT NULL DEFAULT 'unverified_text_only',
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS business_verifications (
    business_id       VARCHAR(20) PRIMARY KEY REFERENCES businesses(business_id) ON DELETE CASCADE,
    status            VARCHAR(20) NOT NULL DEFAULT 'unverified' CHECK (
                          status IN ('unverified', 'pending_review', 'verified', 'flagged')
                      ),
    contact_phone     VARCHAR(64),
    opening_hours     TEXT,
    price_tier        VARCHAR(40),
    editorial_notes   TEXT,
    verified_by       TEXT,
    last_verified_at  TIMESTAMPTZ,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS business_summaries (
    business_id       VARCHAR(20) PRIMARY KEY REFERENCES businesses(business_id) ON DELETE CASCADE,
    summary_text      TEXT NOT NULL,
    highlights_json   JSONB NOT NULL DEFAULT '[]'::jsonb,
    model_provider    VARCHAR(80) NOT NULL,
    source_post_ids   JSONB NOT NULL DEFAULT '[]'::jsonb,
    review_status     VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (
                          review_status IN ('pending', 'approved', 'rejected')
                      ),
    generated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_by       TEXT,
    reviewed_at       TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS business_embeddings (
    business_id       VARCHAR(20) PRIMARY KEY REFERENCES businesses(business_id) ON DELETE CASCADE,
    provider          VARCHAR(80) NOT NULL,
    dimensions        INTEGER NOT NULL,
    embedding         VECTOR(768),
    source_text_hash  VARCHAR(64) NOT NULL,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_preferences (
    user_id              UUID PRIMARY KEY,
    preferred_cities     JSONB NOT NULL DEFAULT '[]'::jsonb,
    preferred_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
    preferred_language   VARCHAR(10) NOT NULL DEFAULT 'en',
    budget_preference    VARCHAR(20) NOT NULL DEFAULT 'any',
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS saved_businesses (
    id           BIGSERIAL PRIMARY KEY,
    user_id      UUID NOT NULL,
    business_id  VARCHAR(20) NOT NULL REFERENCES businesses(business_id) ON DELETE CASCADE,
    note         TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, business_id)
);

CREATE TABLE IF NOT EXISTS user_feedback (
    feedback_id   BIGSERIAL PRIMARY KEY,
    business_id   VARCHAR(20) REFERENCES businesses(business_id) ON DELETE SET NULL,
    user_id       UUID,
    feedback_type VARCHAR(40) NOT NULL,
    rating        INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
    comment       TEXT NOT NULL,
    status        VARCHAR(20) NOT NULL DEFAULT 'open',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
    log_id       BIGSERIAL PRIMARY KEY,
    actor_id     TEXT NOT NULL,
    action       TEXT NOT NULL,
    target_type  VARCHAR(40) NOT NULL,
    target_id    VARCHAR(64) NOT NULL,
    details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
