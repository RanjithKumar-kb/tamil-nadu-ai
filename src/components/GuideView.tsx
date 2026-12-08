import React, { useEffect, useState } from 'react';
import { ExternalLink, Send, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Business, ParsedIntent } from '../types/api';
import { BusinessCard } from './BusinessCard';

interface GuideViewProps {
  token: string | null;
  savedIds: Set<string>;
  onSelectBusiness: (businessId: string) => void;
  onToggleSave: (businessId: string) => void;
}

interface AssistantResponse {
  answer: string;
  parsedIntent: ParsedIntent;
  businesses: Business[];
  sources: Array<{
    post_id: string;
    business_id: string;
    platform: string;
    account_name_handle: string;
    post_date: string;
    post_url: string;
    excerpt: string;
  }>;
  modelUsed: string;
  aiStatus?: 'live' | 'fallback';
  statusNote?: string;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  meta?: AssistantResponse;
}

const SAMPLE_PROMPTS = [
  'Where can I try authentic Madurai jigarthanda and kari dosai?',
  'Kanchipuram la traditional pattu saree weavers enga irukanga?',
  'Best heritage sweet shops in Tirunelveli and Kumbakonam',
  'Madurai இரவு உணவு parotta கடைகள்',
];

export const GuideView: React.FC<GuideViewProps> = ({
  token,
  savedIds,
  onSelectBusiness,
  onToggleSave,
}) => {
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [recommendations, setRecommendations] = useState<Business[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);
  const [recsError, setRecsError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingRecs(true);
    setRecsError(null);
    apiFetch<{ items: Business[] }>(
      '/ai/recommendations',
      {
        method: 'POST',
        body: JSON.stringify({ limit: 6 }),
      },
      token
    )
      .then((res) => {
        if (active) setRecommendations(res.items);
      })
      .catch((err) => {
        if (active) {
          setRecsError(err instanceof Error ? err.message : 'Unable to load recommendations.');
        }
      })
      .finally(() => {
        if (active) setLoadingRecs(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const askGuide = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    setInput('');
    setError(null);
    const historyPayload = turns.slice(-6).map((t) => ({ role: t.role, content: t.content }));
    setTurns((prev) => [...prev, { role: 'user', content: trimmed }]);
    setLoading(true);

    try {
      const reply = await apiFetch<AssistantResponse>('/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ message: trimmed, history: historyPayload }),
      });

      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: reply.answer,
          meta: reply,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Local Guide.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-12">
      {/* Header */}
      <div className="border-b border-stone-200 pb-6">
        <div className="text-xs font-medium uppercase tracking-wider text-[#9A3412] mb-1">
          Source-Grounded Discovery Assistant
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1917]">
          Tamil Nadu AI Local Guide
        </h1>
        <p className="text-sm text-stone-600 mt-1 max-w-2xl">
          Ask questions in English, Tamil script, or Tanglish. Every answer is retrieved strictly from
          documented businesses and linked YouTube/Reddit sources.
        </p>
      </div>

      {/* Assistant Conversation Panel */}
      <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-stone-200 bg-[#F3EFE6]/50 space-y-3">
          <div className="text-xs font-medium text-stone-600">Sample regional prompts:</div>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => askGuide(prompt)}
                className="text-left text-xs px-3 py-1.5 bg-white border border-stone-300 rounded-lg text-stone-800 hover:border-[#1E3A8A] transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-6 max-h-[680px] overflow-y-auto">
          {turns.length === 0 && (
            <div className="py-8 text-center space-y-2">
              <Sparkles className="w-6 h-6 text-[#9A3412] mx-auto" />
              <p className="font-serif text-xl text-[#1C1917]">
                Ask about regional foods, heritage craft houses, or a specific town
              </p>
              <p className="text-xs text-stone-500 max-w-md mx-auto">
                The guide identifies your city, language, and craft or dish intent, retrieves matching records,
                and attaches the original community citations below its reply.
              </p>
            </div>
          )}

          {turns.map((turn, idx) => (
            <div
              key={idx}
              className={`space-y-4 ${
                turn.role === 'user'
                  ? 'bg-[#F3EFE6] border border-stone-200 rounded-xl p-4 ml-auto max-w-2xl'
                  : 'border border-stone-200 rounded-xl p-5 bg-[#FBF9F5]'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-stone-500">
                <span className="font-semibold text-[#1C1917]">
                  {turn.role === 'user' ? 'Traveler Inquiry' : 'Gazetteer Guide'}
                </span>
                {turn.meta && (
                  <span className="font-mono text-stone-500">
                    {turn.meta.modelUsed} · lang: {turn.meta.parsedIntent.language}
                  </span>
                )}
              </div>

              <div className="text-sm text-stone-800 leading-relaxed whitespace-pre-line">
                {turn.content}
              </div>

              {turn.meta?.aiStatus === 'fallback' && turn.meta.statusNote && (
                <div className="bg-[#F3EFE6] border border-stone-200 rounded-lg px-3 py-2 text-xs text-[#9A3412]">
                  {turn.meta.statusNote}
                </div>
              )}

              {turn.meta && turn.meta.businesses.length > 0 && (
                <div className="pt-3 border-t border-stone-200 space-y-2.5">
                  <div className="text-xs font-semibold text-stone-700">
                    Referenced Establishments ({turn.meta.businesses.length})
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {turn.meta.businesses.slice(0, 4).map((b) => (
                      <button
                        key={b.business_id}
                        type="button"
                        onClick={() => onSelectBusiness(b.business_id)}
                        className="text-left bg-white border border-stone-200 rounded-lg p-3 hover:border-stone-400 transition-colors"
                      >
                        <div className="text-[11px] text-[#9A3412] font-medium">
                          {b.city_name} · {b.primary_category}
                        </div>
                        <div className="font-serif text-base font-semibold text-[#1C1917]">
                          {b.canonical_name}
                        </div>
                        <div className="text-xs text-stone-600 mt-0.5 line-clamp-1">
                          {b.area_location}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {turn.meta && turn.meta.sources.length > 0 && (
                <div className="pt-3 border-t border-stone-200 space-y-2">
                  <div className="text-xs font-semibold text-stone-700">
                    Cited Social Evidence ({turn.meta.sources.length})
                  </div>
                  <div className="space-y-1.5">
                    {turn.meta.sources.slice(0, 4).map((s) => (
                      <div
                        key={s.post_id}
                        className="flex items-center justify-between gap-3 text-xs bg-white border border-stone-200 rounded-md px-3 py-2"
                      >
                        <span className="truncate text-stone-700">
                          <strong className="text-[#1E3A8A]">{s.platform}</strong> · {s.account_name_handle}:{' '}
                          {s.excerpt}
                        </span>
                        <a
                          href={s.post_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#9A3412] font-medium shrink-0 hover:underline"
                        >
                          Source <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="p-4 border border-stone-200 rounded-xl bg-[#FBF9F5] text-sm text-stone-600 animate-pulse">
              Retrieving matching records and social citations...
            </div>
          )}

          {error && (
            <div className="p-3 border border-red-200 bg-red-50 text-red-900 rounded-lg text-xs">
              {error}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askGuide(input);
          }}
          className="p-4 border-t border-stone-200 bg-[#FBF9F5] flex gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask in English, Tamil, or Tanglish..."
            className="flex-1 px-4 py-2.5 bg-white border border-stone-300 rounded-lg text-sm text-stone-900 focus:outline-none focus:border-[#1E3A8A]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#1E3A8A] text-white text-sm font-medium rounded-lg hover:bg-[#1E3A8A]/90 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" /> Ask Guide
          </button>
        </form>
      </section>

      {/* Personalized / Hybrid Recommendations */}
      <section className="space-y-4">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
            {token ? 'Recommended for Your Preferences' : 'Highlighted Regional Picks'}
          </h2>
          <p className="text-sm text-stone-600 mt-1">
            {token
              ? 'Weighted by your saved city and category preferences alongside source density.'
              : 'Sign in on the Account tab to personalize these picks to your preferred cities and dishes.'}
          </p>
        </div>

        {recsError ? (
          <div className="p-4 border border-red-200 bg-red-50 text-red-900 rounded-xl text-sm">
            {recsError}
          </div>
        ) : loadingRecs ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="bg-white border border-stone-200 rounded-xl h-44 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {recommendations.map((biz) => (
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
      </section>
    </div>
  );
};
