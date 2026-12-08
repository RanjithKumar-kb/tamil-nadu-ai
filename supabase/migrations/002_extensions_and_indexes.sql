-- Migration 002: Geospatial, Full-Text & Semantic Search Indexes for PostgreSQL/Supabase

CREATE INDEX IF NOT EXISTS idx_businesses_city_cat ON businesses (city_id, primary_category);
CREATE INDEX IF NOT EXISTS idx_businesses_mentions ON businesses (mention_count DESC);
CREATE INDEX IF NOT EXISTS idx_social_posts_city_date ON social_posts (city_id, post_date DESC);
CREATE INDEX IF NOT EXISTS idx_social_posts_platform ON social_posts (platform);
CREATE INDEX IF NOT EXISTS idx_mentions_post ON business_post_mentions (post_id);
CREATE INDEX IF NOT EXISTS idx_businesses_fts ON businesses USING GIN (
    to_tsvector('english', canonical_name || ' ' || signature_items_summary || ' ' || area_location)
);
CREATE INDEX IF NOT EXISTS idx_business_locations_geom ON business_locations USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_business_embeddings_hnsw ON business_embeddings USING hnsw (embedding vector_cosine_ops);
