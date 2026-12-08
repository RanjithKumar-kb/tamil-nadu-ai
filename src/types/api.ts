export interface City {
  city_id: string;
  city_name: string;
  district: string;
  region: string;
  city_center_lat: number;
  city_center_lng: number;
  total_businesses: number;
  total_posts: number;
  actual_businesses?: number;
  actual_posts?: number;
  verified_businesses?: number;
}

export interface Business {
  business_id: string;
  canonical_name: string;
  city_id: string;
  city_name: string;
  primary_category: 'Roadside Eatery' | 'Traditional Item Shop' | 'Iconic Business';
  signature_items_summary: string;
  area_location: string;
  mention_count: number;
  earliest_post_date: string;
  latest_post_date: string;
  platforms_seen: string;
  verification_status: 'unverified' | 'pending_review' | 'verified' | 'flagged';
  last_verified_at?: string | null;
  opening_hours?: string | null;
  contact_phone?: string | null;
  price_tier?: string | null;
  editorial_notes?: string | null;
  latitude: number | null;
  longitude: number | null;
  neighbourhood?: string | null;
  address_line?: string | null;
  coord_source?: string;
  district?: string;
  region?: string;
  city_center_lat?: number;
  city_center_lng?: number;
  specialities?: string[];
  score?: number;
  matchReasons?: string[];
  recommendation_reasons?: string[];
  distance_km?: number | null;
  ai_summary_text?: string | null;
  ai_highlights_json?: string | null;
  ai_model_provider?: string | null;
  ai_source_post_ids?: string | null;
  ai_review_status?: string | null;
  ai_generated_at?: string | null;
}

export interface SocialPost {
  post_id: string;
  city_id: string;
  city_name: string;
  platform: 'Reddit' | 'YouTube' | 'Instagram' | 'Facebook' | 'X';
  post_url: string;
  account_name_handle: string;
  post_date: string;
  actual_post_content: string;
  raw_category: string;
  extracted_name_in_post?: string;
  mention_id?: string;
  linked_businesses?: Array<{ business_id: string; canonical_name: string }>;
}

export interface CategoryInfo {
  category_slug: string;
  display_name: string;
  description: string;
  business_count: number;
}

export interface SpecialityCount {
  speciality_name: string;
  business_count: number;
}

export interface UserProfile {
  userId: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
}

export interface UserPreferences {
  preferredCities: string[];
  preferredCategories: string[];
  preferredLanguage: 'en' | 'ta' | 'tanglish';
  budgetPreference: 'any' | 'budget' | 'mid' | 'premium';
}

export interface ParsedIntent {
  city: string | null;
  category: string | null;
  speciality: string | null;
  budget: string | null;
  neighborhood: string | null;
  language: 'en' | 'ta' | 'tanglish';
  intent: string;
  keywords: string[];
  usedLlm: boolean;
  aiStatus?: 'live' | 'fallback';
  statusNote?: string;
}
