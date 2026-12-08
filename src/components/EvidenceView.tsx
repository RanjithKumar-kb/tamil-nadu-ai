import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { City, SocialPost } from '../types/api';

interface EvidenceViewProps {
  cities: City[];
  onSelectBusiness: (businessId: string) => void;
}

export const EvidenceView: React.FC<EvidenceViewProps> = ({ cities, onSelectBusiness }) => {
  const [cityId, setCityId] = useState('');
  const [platform, setPlatform] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (cityId) params.set('cityId', cityId);
    if (platform) params.set('platform', platform);
    if (q.trim()) params.set('q', q.trim());
    params.set('page', String(page));
    params.set('limit', '16');

    apiFetch<{
      posts: SocialPost[];
      pagination: { total: number; totalPages: number };
    }>(`/social-posts?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setPosts(res.posts);
        setTotal(res.pagination.total);
        setTotalPages(res.pagination.totalPages);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load social media posts.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [cityId, platform, q, page]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="border-b border-stone-200 pb-6">
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1917]">
          Social Media Evidence Archive
        </h1>
        <p className="text-sm text-stone-600 mt-1">
          Inspect the original YouTube vlogs and Reddit community threads that document businesses in this gazetteer.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white border border-stone-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search post text, dish, or handle..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg"
          />
        </div>

        <select
          value={cityId}
          onChange={(e) => {
            setCityId(e.target.value);
            setPage(1);
          }}
          aria-label="Filter posts by city"
          className="px-3 py-2 text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg"
        >
          <option value="">All 25 Cities</option>
          {cities.map((c) => (
            <option key={c.city_id} value={c.city_id}>
              {c.city_name} ({c.actual_posts ?? c.total_posts})
            </option>
          ))}
        </select>

        <select
          value={platform}
          onChange={(e) => {
            setPlatform(e.target.value);
            setPage(1);
          }}
          aria-label="Filter posts by platform"
          className="px-3 py-2 text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg"
        >
          <option value="">All Platforms (YouTube &amp; Reddit)</option>
          <option value="YouTube">YouTube</option>
          <option value="Reddit">Reddit</option>
        </select>
      </div>

      <div className="text-xs font-mono tabular-nums text-stone-600">
        {loading ? 'Loading evidence...' : `${total} documented source post${total === 1 ? '' : 's'}`}
      </div>

      {error && (
        <div className="p-4 border border-red-200 bg-red-50 text-red-900 rounded-xl text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-white border border-stone-200 rounded-xl p-5 h-36 animate-pulse" />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-xl p-10 text-center text-sm text-stone-600">
          No social posts matched the current filter criteria.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {posts.map((post) => (
            <article
              key={post.post_id}
              className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
                  <span className="truncate">
                    <strong className="text-[#1E3A8A]">{post.platform}</strong> · {post.city_name} ·{' '}
                    {post.account_name_handle}
                  </span>
                  <span className="font-mono tabular-nums shrink-0">{post.post_date}</span>
                </div>

                <p className="text-sm text-stone-800 leading-relaxed">{post.actual_post_content}</p>
              </div>

              <div className="pt-3 border-t border-stone-100 space-y-2">
                {post.linked_businesses && post.linked_businesses.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="text-stone-500">Referenced:</span>
                    {post.linked_businesses.map((lb) => (
                      <button
                        key={lb.business_id}
                        type="button"
                        onClick={() => onSelectBusiness(lb.business_id)}
                        className="font-medium text-[#1E3A8A] hover:underline"
                      >
                        {lb.canonical_name}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs text-stone-500">
                  <span className="font-mono">{post.post_id} · {post.raw_category}</span>
                  <a
                    href={post.post_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#9A3412] hover:underline shrink-0"
                  >
                    Open Source <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium bg-white border border-stone-300 rounded-lg disabled:opacity-40"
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
            className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium bg-white border border-stone-300 rounded-lg disabled:opacity-40"
          >
            Next <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
