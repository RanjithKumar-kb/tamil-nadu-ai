import React, { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, MapPin, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Business, City, SocialPost } from '../types/api';
import { BusinessCard } from './BusinessCard';
import { LeafletMap } from './LeafletMap';

interface CitiesViewProps {
  cities: City[];
  selectedCityId: string | null;
  savedIds: Set<string>;
  onSelectCity: (cityId: string | null) => void;
  onSelectBusiness: (businessId: string) => void;
  onToggleSave: (businessId: string) => void;
}

export const CitiesView: React.FC<CitiesViewProps> = ({
  cities,
  selectedCityId,
  savedIds,
  onSelectCity,
  onSelectBusiness,
  onToggleSave,
}) => {
  const [citySearch, setCitySearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('');
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    city: City;
    businesses: Business[];
    categoryBreakdown: Array<{ primary_category: string; count: number }>;
    recentPosts: SocialPost[];
  } | null>(null);

  useEffect(() => {
    if (!selectedCityId) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    setDetailError(null);
    apiFetch<{
      city: City;
      businesses: Business[];
      categoryBreakdown: Array<{ primary_category: string; count: number }>;
      recentPosts: SocialPost[];
    }>(`/cities/${encodeURIComponent(selectedCityId)}`)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err) => {
        if (active) {
          setDetail(null);
          setDetailError(err instanceof Error ? err.message : 'Unable to load city dossier.');
        }
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCityId]);

  const regions = Array.from(new Set(cities.map((c) => c.region))).sort();
  const filteredCities = cities.filter((c) => {
    const matchesText =
      !citySearch.trim() ||
      c.city_name.toLowerCase().includes(citySearch.toLowerCase()) ||
      c.district.toLowerCase().includes(citySearch.toLowerCase()) ||
      c.region.toLowerCase().includes(citySearch.toLowerCase());
    const matchesRegion = !regionFilter || c.region === regionFilter;
    return matchesText && matchesRegion;
  });

  if (selectedCityId && detail) {
    const verifiedBizCoords = detail.businesses.filter(
      (b) => b.latitude !== null && b.longitude !== null
    );
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <button
          type="button"
          onClick={() => onSelectCity(null)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E3A8A] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" /> Back to all 25 Tamil Nadu cities
        </button>

        {/* City Header + Map */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 bg-white border border-stone-200 rounded-xl p-6 flex flex-col justify-between space-y-6">
            <div>
              <div className="text-xs font-medium text-[#9A3412] mb-1">
                {detail.city.region} · {detail.city.district} District
              </div>
              <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1917] mb-3">
                {detail.city.city_name}
              </h1>
              <p className="text-sm text-stone-600 leading-relaxed">
                City discovery hub centered at{' '}
                <span className="font-mono tabular-nums text-stone-800">
                  {detail.city.city_center_lat.toFixed(4)}, {detail.city.city_center_lng.toFixed(4)}
                </span>
                . Individual business pins appear on the map only when exact establishment
                coordinates are verified.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-stone-200 pt-4">
              {detail.categoryBreakdown.map((cb) => (
                <div key={cb.primary_category}>
                  <div className="font-mono tabular-nums text-xl font-semibold text-[#1C1917]">
                    {cb.count}
                  </div>
                  <div className="text-xs text-stone-500">{cb.primary_category}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 h-72 lg:h-auto min-h-[280px] border border-stone-200 rounded-xl overflow-hidden">
            <LeafletMap
              center={[detail.city.city_center_lat, detail.city.city_center_lng]}
              zoom={12}
              cities={[detail.city]}
              businesses={verifiedBizCoords}
              onSelectBusiness={onSelectBusiness}
            />
          </div>
        </div>

        {/* Businesses in City */}
        <section className="space-y-4">
          <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
            Documented Places in {detail.city.city_name} ({detail.businesses.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {detail.businesses.map((biz) => (
              <BusinessCard
                key={biz.business_id}
                business={biz}
                isSaved={savedIds.has(biz.business_id)}
                onSelect={onSelectBusiness}
                onToggleSave={onToggleSave}
              />
            ))}
          </div>
        </section>

        {/* Recent Social Posts for City */}
        <section className="space-y-4 border-t border-stone-200 pt-8">
          <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
            Social Media Evidence for {detail.city.city_name} ({detail.recentPosts.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {detail.recentPosts.map((post) => (
              <div key={post.post_id} className="bg-white border border-stone-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-stone-500">
                  <span>
                    <strong className="text-[#1E3A8A]">{post.platform}</strong> · {post.account_name_handle}
                  </span>
                  <span className="font-mono tabular-nums">{post.post_date}</span>
                </div>
                <p className="text-sm text-stone-700 leading-relaxed">{post.actual_post_content}</p>
                <div className="flex justify-end">
                  <a
                    href={post.post_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#9A3412] hover:underline"
                  >
                    Open source <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1917]">
            Tamil Nadu City Explorer
          </h1>
          <p className="text-sm text-stone-600 mt-1">
            Browse all {cities.length} covered cities, districts, and regional craft &amp; food clusters.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={citySearch}
              onChange={(e) => setCitySearch(e.target.value)}
              placeholder="Search city or district..."
              className="pl-9 pr-3 py-2 text-sm bg-white border border-stone-300 rounded-lg"
            />
          </div>
          <select
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg"
          >
            <option value="">All Regions</option>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      </div>

      {detailError && (
        <div className="p-4 border border-red-200 bg-red-50 text-red-900 rounded-xl text-sm">
          {detailError}
        </div>
      )}

      {loadingDetail && (
        <div className="p-6 text-sm text-stone-600">Loading city dossier...</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredCities.map((c) => (
          <button
            key={c.city_id}
            type="button"
            onClick={() => onSelectCity(c.city_id)}
            className="text-left bg-white border border-stone-200 rounded-xl p-5 hover:border-stone-400 transition-colors flex flex-col justify-between space-y-4"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
                <span>{c.region}</span>
                <span className="font-mono">{c.city_id}</span>
              </div>
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">{c.city_name}</h2>
              <p className="text-xs text-stone-600 mt-0.5">{c.district} District</p>
            </div>

            <div className="pt-3 border-t border-stone-100 flex items-center justify-between text-xs">
              <span className="font-mono tabular-nums text-stone-700">
                {c.actual_businesses ?? c.total_businesses} businesses · {c.actual_posts ?? c.total_posts} posts
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-stone-500">
                <MapPin className="w-3.5 h-3.5 text-[#9A3412]" />
                {c.city_center_lat.toFixed(2)}, {c.city_center_lng.toFixed(2)}
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
