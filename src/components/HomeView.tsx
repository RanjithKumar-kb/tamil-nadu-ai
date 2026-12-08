import React, { useState } from 'react';
import { ArrowRight, Compass, ExternalLink, Map, Search, Sparkles } from 'lucide-react';
import { CATEGORY_IMAGES, HERO_IMAGE, REGION_IMAGE } from '../lib/api';
import type { Business, CategoryInfo, City, SocialPost } from '../types/api';
import { BusinessCard } from './BusinessCard';
import { EditorialImage } from './EditorialImage';

interface HomeViewProps {
  cities: City[];
  categories: CategoryInfo[];
  featuredBusinesses: Business[];
  hiddenGems: Business[];
  recentPosts: SocialPost[];
  savedIds: Set<string>;
  onSearchSubmit: (query: string) => void;
  onSelectCity: (cityId: string) => void;
  onSelectCategory: (categoryName: string) => void;
  onSelectBusiness: (businessId: string) => void;
  onToggleSave: (businessId: string) => void;
  onNavigate: (tab: 'discover' | 'cities' | 'map' | 'guide' | 'evidence') => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  cities,
  categories,
  featuredBusinesses,
  hiddenGems,
  recentPosts,
  savedIds,
  onSearchSubmit,
  onSelectCity,
  onSelectCategory,
  onSelectBusiness,
  onToggleSave,
  onNavigate,
}) => {
  const [heroQuery, setHeroQuery] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (heroQuery.trim()) {
      onSearchSubmit(heroQuery.trim());
    } else {
      onNavigate('discover');
    }
  };

  const totalBusinesses = cities.reduce((s, c) => s + (c.actual_businesses ?? c.total_businesses), 0);
  const totalPosts = cities.reduce((s, c) => s + (c.actual_posts ?? c.total_posts), 0);

  return (
    <div className="space-y-16 pb-16">
      {/* 1. Editorial Hero Split */}
      <section className="border-b border-stone-200 bg-[#F3EFE6]/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="text-xs font-medium tracking-wider uppercase text-[#9A3412]">
                Tamil Nadu Regional Gazetteer · {cities.length || 25} Cities Documented
              </div>
              <h1 className="font-serif text-4xl sm:text-5xl lg:text-[3.25rem] font-semibold text-[#1C1917] leading-[1.1] text-balance">
                Discover Tamil Nadu&apos;s Living Culinary &amp; Craft Heritage
              </h1>
              <p className="text-base text-stone-700 leading-relaxed max-w-2xl">
                Search verified neighborhood eateries, century-old brass and silk houses, and
                community-documented street stalls across {cities.length || 25} districts—grounded
                directly in local YouTube and Reddit evidence.
              </p>

              {/* AI-Powered Multilingual Search Bar */}
              <form onSubmit={handleSubmit} className="space-y-3 max-w-2xl">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={heroQuery}
                      onChange={(e) => setHeroQuery(e.target.value)}
                      placeholder="Try: 'Madurai traditional snacks' or 'Kanchipuram pattu saree weavers'"
                      className="w-full pl-10 pr-4 py-3 bg-white border border-stone-300 rounded-lg text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-6 py-3 bg-[#1E3A8A] text-white text-sm font-medium rounded-lg hover:bg-[#1E3A8A]/90 transition-colors whitespace-nowrap shrink-0"
                  >
                    AI Search
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-stone-600">
                  <span>Quick queries:</span>
                  {[
                    'Madurai jigarthanda',
                    'Coimbatore roadside kaalan',
                    'Kumbakonam brass vilakku',
                    'Tirunelveli halwa',
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => onSearchSubmit(sample)}
                      className="text-[#9A3412] hover:underline font-medium"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </form>
            </div>

            <div className="lg:col-span-5">
              <div className="h-72 lg:h-full min-h-[300px] rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
                <EditorialImage
                  src={HERO_IMAGE}
                  alt="Heritage street in Tamil Nadu with sandstone temple gopuram, brass lamps, and handloom textiles"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Full-width Operational Facts Strip below split */}
          <div className="mt-10 pt-6 border-t border-stone-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <div className="font-mono tabular-nums text-2xl font-semibold text-[#1C1917]">
                {cities.length || 25}
              </div>
              <div className="text-xs text-stone-600 mt-0.5">Tamil Nadu Cities &amp; Towns</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-2xl font-semibold text-[#1C1917]">
                {totalBusinesses || 343}
              </div>
              <div className="text-xs text-stone-600 mt-0.5">Documented Local Businesses</div>
            </div>
            <div>
              <div className="font-mono tabular-nums text-2xl font-semibold text-[#1C1917]">
                {totalPosts || 302}
              </div>
              <div className="text-xs text-stone-600 mt-0.5">YouTube &amp; Reddit Source Posts</div>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-[#1C1917]">English · தமிழ் · Tanglish</div>
                <div className="text-xs text-stone-600 mt-0.5">Multilingual Query Support</div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('guide')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-stone-300 rounded-lg text-stone-900 hover:border-stone-500 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#9A3412]" />
                Ask AI Guide
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Category Explorer */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1C1917]">
              Explore by Tradition &amp; Format
            </h2>
            <p className="text-sm text-stone-600 mt-1">
              Three verified regional classifications grounded in the Tamil Nadu archive.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('discover')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
          >
            Browse all {totalBusinesses || 343} places <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {categories.map((cat) => (
            <button
              key={cat.category_slug}
              type="button"
              onClick={() => onSelectCategory(cat.display_name)}
              className="group text-left bg-white border border-stone-200 rounded-xl overflow-hidden hover:border-stone-400 transition-colors flex flex-col"
            >
              <div className="h-48 w-full overflow-hidden bg-stone-100">
                <EditorialImage
                  src={CATEGORY_IMAGES[cat.display_name] || HERO_IMAGE}
                  alt={cat.display_name}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <div className="font-mono tabular-nums text-xs text-[#9A3412] mb-1">
                    {cat.business_count} documented places
                  </div>
                  <h3 className="font-serif text-xl font-semibold text-[#1C1917] mb-2">
                    {cat.display_name}
                  </h3>
                  <p className="text-sm text-stone-600 leading-relaxed">{cat.description}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-stone-100 text-xs font-medium text-[#1E3A8A] inline-flex items-center gap-1">
                  Explore category <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3. City Exploration Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1C1917]">
              Cities Across Tamil Nadu
            </h2>
            <p className="text-sm text-stone-600 mt-1">
              From Pandya and Kongu hubs to the Cauvery Delta and Nilgiris hills.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-700 hover:text-[#1C1917] whitespace-nowrap shrink-0"
            >
              <Map className="w-4 h-4" /> Open Map Explorer
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cities')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
            >
              All 25 cities <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {cities.slice(0, 10).map((city) => (
            <button
              key={city.city_id}
              type="button"
              onClick={() => onSelectCity(city.city_id)}
              className="text-left bg-white border border-stone-200 rounded-xl p-4 hover:border-stone-400 transition-colors"
            >
              <div className="text-xs text-stone-500 truncate">{city.region}</div>
              <div className="font-serif text-lg font-semibold text-[#1C1917] mt-0.5 truncate">
                {city.city_name}
              </div>
              <div className="font-mono tabular-nums text-xs text-stone-600 mt-2">
                {city.actual_businesses ?? city.total_businesses} places · {city.actual_posts ?? city.total_posts} posts
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 4. Widely Cited Heritage Establishments */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1C1917]">
              Most Referenced Local Institutions
            </h2>
            <p className="text-sm text-stone-600 mt-1">
              Ordered strictly by actual source mention count across documented threads and vlogs.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {featuredBusinesses.slice(0, 6).map((biz) => (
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

      {/* 5. Regional Feature & Hidden Gems */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch mb-10">
          <div className="lg:col-span-5 h-64 lg:h-auto">
            <EditorialImage
              src={REGION_IMAGE}
              alt="Misty Nilgiris hills and heritage stone architecture in Tamil Nadu"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-4">
            <div className="text-xs uppercase tracking-wider font-medium text-[#14532D]">
              Hidden Local Gems
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1C1917]">
              Single-Mention Neighborhood Crafts &amp; Stalls
            </h2>
            <p className="text-sm text-stone-600 leading-relaxed max-w-2xl">
              Beyond famous landmarks, local residents highlight hundreds of single-source stalls—from
              Pattamadai korai mat weavers and Woraiyur handlooms to midnight parotta carts in Erode
              and Tiruchirappalli.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('discover')}
                className="px-4 py-2 text-sm font-medium bg-[#1C1917] text-white rounded-lg hover:bg-stone-800 whitespace-nowrap shrink-0"
              >
                Explore Hidden Gems
              </button>
              <button
                type="button"
                onClick={() => onNavigate('guide')}
                className="px-4 py-2 text-sm font-medium border border-stone-300 text-stone-800 rounded-lg hover:border-stone-500 whitespace-nowrap shrink-0"
              >
                Ask AI Local Guide
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {hiddenGems.slice(0, 3).map((biz) => (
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

      {/* 6. Social Media Evidence Spotlight */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1C1917]">
              Recent Social Media Evidence
            </h2>
            <p className="text-sm text-stone-600 mt-1">
              Every listing traces back to original YouTube documentaries and Reddit local threads.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('evidence')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
          >
            Browse all {totalPosts || 302} posts <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recentPosts.slice(0, 4).map((post) => (
            <div
              key={post.post_id}
              className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col justify-between space-y-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-stone-500 mb-2">
                  <span>
                    <strong className="text-[#1E3A8A] font-medium">{post.platform}</strong> ·{' '}
                    {post.city_name} · {post.account_name_handle}
                  </span>
                  <span className="font-mono tabular-nums shrink-0">{post.post_date}</span>
                </div>
                <p className="text-sm text-stone-700 leading-relaxed line-clamp-3">
                  {post.actual_post_content}
                </p>
              </div>
              <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-xs">
                <span className="text-stone-500">{post.raw_category}</span>
                <a
                  href={post.post_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#9A3412] hover:underline"
                >
                  Open {post.platform} source <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
