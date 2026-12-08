-- Tamil Nadu Local Eateries, Traditional Shops & Iconic Businesses
-- Normalized Relational Schema (PostgreSQL 15+ / Supabase Compatible)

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

-- Indexes for fast app filtering, map queries, and full-text search
CREATE INDEX IF NOT EXISTS idx_businesses_city_cat ON businesses (city_id, primary_category);
CREATE INDEX IF NOT EXISTS idx_businesses_mentions ON businesses (mention_count DESC);
CREATE INDEX IF NOT EXISTS idx_social_posts_city_date ON social_posts (city_id, post_date DESC);
CREATE INDEX IF NOT EXISTS idx_social_posts_platform ON social_posts (platform);
CREATE INDEX IF NOT EXISTS idx_mentions_post ON business_post_mentions (post_id);
CREATE INDEX IF NOT EXISTS idx_businesses_fts ON businesses USING GIN (
    to_tsvector('english', canonical_name || ' ' || signature_items_summary || ' ' || area_location)
);

-- Quick psql import commands (run in order):
-- \copy cities FROM 'cities.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8');
-- \copy businesses FROM 'businesses.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8');
-- \copy social_posts FROM 'social_posts.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8');
-- \copy business_post_mentions FROM 'business_post_mentions.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8');
