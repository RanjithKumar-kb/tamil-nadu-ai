import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Filter, Search, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Business, City, ParsedIntent, SpecialityCount } from '../types/api';
import { BusinessCard } from './BusinessCard';

interface DiscoverViewProps {
  cities: City[];
  specialities: SpecialityCount[];
  initialQuery?: string;
  initialCityId?: string;
  initialCategory?: string;
  savedIds: Set<string>;
  onSelectBusiness: (businessId: string) => void;
  onToggleSave: (businessId: string) => void;
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  cities,
  specialities,
  initialQuery = '',
  initialCityId = '',
  initialCategory = '',
  savedIds,
  onSelectBusiness,
  onToggleSave,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [aiMode, setAiMode] = useState(Boolean(initialQuery));
  const [cityId, setCityId] = useState(initialCityId);
  const [category, setCategory] = useState(initialCategory);
  const [speciality, setSpeciality] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [platform, setPlatform] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [hiddenGemsOnly, setHiddenGemsOnly] = useState(false);
  const [sort, setSort] = useState('mentions_desc');
  const [page, setPage] = useState(1);

  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsedIntent, setParsedIntent] = useState<ParsedIntent | null>(null);
  const [searchModeLabel, setSearchModeLabel] = useState<string | null>(null);

  useEffect(() => {
    setQuery(initialQuery);
    if (initialQuery) setAiMode(true);
  }, [initialQuery]);

  useEffect(() => {
    setCityId(initialCityId);
    setPage(1);
  }, [initialCityId]);

  useEffect(() => {
    setCategory(initialCategory);
    setPage(1);
  }, [initialCategory]);

  useEffect(() => {
    let active = true;
    const fetchResults = async () => {
      setLoading(true);
      setError(null);
      try {
        if (aiMode && query.trim()) {
          const res = await apiFetch<{
            parsedIntent: ParsedIntent;
            results: Business[];
            searchMode: string;
          }>('/ai/search', {
            method: 'POST',
            body: JSON.stringify({ query: query.trim() }),
          });
          if (!active) return;
          setParsedIntent(res.parsedIntent);
          setSearchModeLabel(res.searchMode);
          setBusinesses(res.results);
          setTotal(res.results.length);
          setTotalPages(1);
        } else {
          setParsedIntent(null);
          setSearchModeLabel(null);
          const params = new URLSearchParams();
          if (query.trim()) params.set('q', query.trim());
          if (cityId) params.set('cityId', cityId);
          if (category) params.set('category', category);
          if (speciality) params.set('speciality', speciality);
          if (locationFilter.trim()) params.set('location', locationFilter.trim());
          if (platform) params.set('platform', platform);
          if (verifiedOnly) params.set('verifiedOnly', 'true');
          if (hiddenGemsOnly) params.set('hiddenGems', 'true');
          params.set('sort', sort);
          params.set('page', String(page));
          params.set('limit', '18');

          const res = await apiFetch<{
            businesses: Business[];
            pagination: { page: number; total: number; totalPages: number };
          }>(`/businesses?${params.toString()}`);

          if (!active) return;
          setBusinesses(res.businesses);
          setTotal(res.pagination.total);
          setTotalPages(res.pagination.totalPages);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Search failed.');
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchResults();
    return () => {
      active = false;
    };
  }, [
    aiMode,
    query,
    cityId,
    category,
    speciality,
    locationFilter,
    platform,
    verifiedOnly,
    hiddenGemsOnly,
    sort,
    page,
  ]);

  const clearAllFilters = () => {
    setQuery('');
    setAiMode(false);
    setCityId('');
    setCategory('');
    setSpeciality('');
    setLocationFilter('');
    setPlatform('');
    setVerifiedOnly(false);
    setHiddenGemsOnly(false);
    setSort('mentions_desc');
    setPage(1);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1917]">
            Discover Local Businesses
          </h1>
          <p className="text-sm text-stone-600 mt-1">
            Filter across all 25 cities or switch on AI Semantic Search for English, Tamil, and Tanglish queries.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-[#F2EDE4] rounded-lg border border-stone-200 shrink-0 self-start">
          <button
            type="button"
            onClick={() => {
              setAiMode(false);
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              !aiMode ? 'bg-white text-[#1C1917] shadow-sm' : 'text-stone-600 hover:text-[#1C1917]'
            }`}
          >
            Directory Filters
          </button>
          <button
            type="button"
            onClick={() => setAiMode(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              aiMode ? 'bg-white text-[#1E3A8A] shadow-sm' : 'text-stone-600 hover:text-[#1C1917]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI Hybrid Search
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={
                aiMode
                  ? "Ask naturally in English, Tamil, or Tanglish (e.g. 'Madurai la nalla halwa enga kedaikum?')"
                  : 'Search business name, signature food, craft, or street...'
              }
              className="w-full pl-10 pr-4 py-2.5 bg-[#FBF9F5] border border-stone-300 rounded-lg text-sm text-stone-900 focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>
          <button
            type="button"
            onClick={clearAllFilters}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium border border-stone-300 rounded-lg text-stone-700 hover:bg-stone-50 whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" /> Reset
          </button>
        </div>

        {!aiMode && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-1">
            <select
              value={cityId}
              onChange={(e) => {
                setCityId(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by city"
              className="px-3 py-2 text-xs bg-[#FBF9F5] border border-stone-200 rounded-lg text-stone-800"
            >
              <option value="">All 25 Cities</option>
              {cities.map((c) => (
                <option key={c.city_id} value={c.city_id}>
                  {c.city_name} ({c.actual_businesses ?? c.total_businesses})
                </option>
              ))}
            </select>

            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by category"
              className="px-3 py-2 text-xs bg-[#FBF9F5] border border-stone-200 rounded-lg text-stone-800"
            >
              <option value="">All Categories</option>
              <option value="Iconic Business">Iconic Business</option>
              <option value="Roadside Eatery">Roadside Eatery</option>
              <option value="Traditional Item Shop">Traditional Item Shop</option>
            </select>

            <select
              value={speciality}
              onChange={(e) => {
                setSpeciality(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by speciality"
              className="px-3 py-2 text-xs bg-[#FBF9F5] border border-stone-200 rounded-lg text-stone-800"
            >
              <option value="">All Specialities</option>
              {specialities.map((sp) => (
                <option key={sp.speciality_name} value={sp.speciality_name}>
                  {sp.speciality_name} ({sp.business_count})
                </option>
              ))}
            </select>

            <input
              type="text"
              value={locationFilter}
              onChange={(e) => {
                setLocationFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Area / Street (e.g. Mylapore)"
              className="px-3 py-2 text-xs bg-[#FBF9F5] border border-stone-200 rounded-lg text-stone-800"
            />

            <select
              value={platform}
              onChange={(e) => {
                setPlatform(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by social platform"
              className="px-3 py-2 text-xs bg-[#FBF9F5] border border-stone-200 rounded-lg text-stone-800"
            >
              <option value="">All Platforms</option>
              <option value="YouTube">YouTube</option>
              <option value="Reddit">Reddit</option>
            </select>

            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              aria-label="Sort results"
              className="px-3 py-2 text-xs bg-[#FBF9F5] border border-stone-200 rounded-lg text-stone-800"
            >
              <option value="mentions_desc">Most Referenced</option>
              <option value="latest">Latest Social Mention</option>
              <option value="name_asc">Name (A → Z)</option>
              <option value="earliest">Earliest Documented</option>
            </select>
          </div>
        )}

        {!aiMode && (
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-stone-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => {
                  setVerifiedOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-stone-300 text-[#1E3A8A]"
              />
              Verified businesses only
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hiddenGemsOnly}
                onChange={(e) => {
                  setHiddenGemsOnly(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-stone-300 text-[#1E3A8A]"
              />
              Hidden gems (single-source discoveries)
            </label>
          </div>
        )}

        {/* Parsed NLU Feedback Strip */}
        {parsedIntent && (
          <div className="bg-[#F2EDE4] border border-stone-200 rounded-lg p-3 text-xs text-stone-700 space-y-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-[#1E3A8A] inline-flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" /> Extracted Query Intent:
              </span>
              <span>Language: {parsedIntent.language}</span>
              {parsedIntent.city && <span>· City: {parsedIntent.city}</span>}
              {parsedIntent.category && <span>· Category: {parsedIntent.category}</span>}
              {parsedIntent.keywords.length > 0 && (
                <span>· Keywords: {parsedIntent.keywords.join(', ')}</span>
              )}
              {searchModeLabel && (
                <span className="ml-auto font-mono text-stone-500">{searchModeLabel}</span>
              )}
            </div>
            {parsedIntent.aiStatus === 'fallback' && parsedIntent.statusNote && (
              <div className="text-[11px] text-[#9A3412] border-t border-stone-300/70 pt-1.5">
                {parsedIntent.statusNote}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs text-stone-600">
        <span className="font-mono tabular-nums">
          {loading ? 'Searching...' : `${total} matching business${total === 1 ? '' : 'es'}`}
        </span>
        {!aiMode && totalPages > 1 && (
          <span className="font-mono tabular-nums">
            Page {page} of {totalPages}
          </span>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="p-4 border border-red-200 bg-red-50 text-red-900 rounded-xl text-sm">
          {error}
        </div>
      )}

      {/* Loading Skeletons */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="bg-white border border-stone-200 rounded-xl p-5 space-y-3 animate-pulse">
              <div className="h-3 w-32 bg-stone-200 rounded" />
              <div className="h-6 w-3/4 bg-stone-200 rounded" />
              <div className="h-14 w-full bg-stone-100 rounded" />
              <div className="h-4 w-1/2 bg-stone-100 rounded" />
            </div>
          ))}
        </div>
      ) : businesses.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-3">
          <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
            No matching businesses found
          </h3>
          <p className="text-sm text-stone-600 max-w-md mx-auto">
            Try clearing a filter, switching to AI Hybrid Search, or searching by dish (such as
            parotta, halwa, silk, or brass).
          </p>
          <button
            type="button"
            onClick={clearAllFilters}
            className="px-4 py-2 text-xs font-medium bg-[#1C1917] text-white rounded-lg"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {businesses.map((biz) => (
            <BusinessCard
              key={biz.business_id}
              business={biz}
              isSaved={savedIds.has(biz.business_id)}
              onSelect={onSelectBusiness}
              onToggleSave={onToggleSave}
            />
          ))}
        </div>
      )}

      {/* Pagination */}
      {!aiMode && totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-4">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium bg-white border border-stone-300 rounded-lg text-stone-800 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" /> Previous
          </button>
          <span className="font-mono tabular-nums text-xs text-stone-600">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium bg-white border border-stone-300 rounded-lg text-stone-800 disabled:opacity-40"
          >
            Next <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
