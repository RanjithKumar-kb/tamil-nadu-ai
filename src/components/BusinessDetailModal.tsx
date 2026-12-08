import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  MessageSquarePlus,
  Phone,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Business, SocialPost } from '../types/api';

interface BusinessDetailModalProps {
  businessId: string | null;
  token: string | null;
  savedIds: Set<string>;
  onClose: () => void;
  onToggleSave: (businessId: string) => void;
}

export const BusinessDetailModal: React.FC<BusinessDetailModalProps> = ({
  businessId,
  token,
  savedIds,
  onClose,
  onToggleSave,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [specialities, setSpecialities] = useState<Array<{ speciality_name: string }>>([]);
  const [sources, setSources] = useState<SocialPost[]>([]);

  // Feedback form
  const [feedbackType, setFeedbackType] = useState('correction');
  const [feedbackComment, setFeedbackComment] = useState('');
  const [feedbackStatus, setFeedbackStatus] = useState<string | null>(null);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  useEffect(() => {
    if (!businessId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setFeedbackStatus(null);

    apiFetch<{
      business: Business;
      specialities: Array<{ speciality_name: string }>;
      sources: SocialPost[];
    }>(`/businesses/${encodeURIComponent(businessId)}`)
      .then((res) => {
        if (!active) return;
        setBusiness(res.business);
        setSpecialities(res.specialities);
        setSources(res.sources);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load business profile.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [businessId]);

  if (!businessId) return null;

  const isSaved = savedIds.has(businessId);

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackComment.trim()) return;
    setSubmittingFeedback(true);
    setFeedbackStatus(null);
    try {
      await apiFetch(
        '/feedback',
        {
          method: 'POST',
          body: JSON.stringify({
            businessId,
            feedbackType,
            comment: feedbackComment.trim(),
          }),
        },
        token
      );
      setFeedbackComment('');
      setFeedbackStatus('Thank you. Your note has been logged for editorial review.');
    } catch (err) {
      setFeedbackStatus(err instanceof Error ? err.message : 'Could not submit feedback.');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  let aiHighlights: string[] = [];
  if (business?.ai_highlights_json) {
    try {
      aiHighlights = JSON.parse(business.ai_highlights_json);
    } catch {
      aiHighlights = [];
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Business dossier"
    >
      <div className="bg-[#FBF9F5] border border-stone-300 rounded-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-xl">
        {/* Top Modal Header */}
        <div className="sticky top-0 z-10 bg-[#FBF9F5]/95 backdrop-blur-sm border-b border-stone-200 px-6 py-4 flex items-center justify-between gap-4">
          <div className="text-xs font-mono text-stone-500">
            Record {businessId}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleSave(businessId)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                isSaved
                  ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                  : 'bg-white text-stone-800 border-stone-300 hover:border-stone-500'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              {isSaved ? 'Saved Place' : 'Save Place'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dossier"
              className="p-2 rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-8">
          {loading && (
            <div className="space-y-4 animate-pulse">
              <div className="h-4 w-48 bg-stone-200 rounded" />
              <div className="h-9 w-3/4 bg-stone-200 rounded" />
              <div className="h-24 w-full bg-stone-200 rounded" />
            </div>
          )}

          {error && (
            <div className="p-4 border border-red-200 bg-red-50 text-red-900 rounded-lg text-sm">
              {error}
            </div>
          )}

          {!loading && business && (
            <>
              {/* Header Block */}
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 mb-2">
                  <span className="font-semibold text-[#9A3412]">{business.city_name}</span>
                  <span aria-hidden="true">·</span>
                  <span>{business.district} District</span>
                  <span aria-hidden="true">·</span>
                  <span>{business.region}</span>
                  <span aria-hidden="true">·</span>
                  <span>{business.primary_category}</span>
                </div>

                <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1917] leading-tight mb-4">
                  {business.canonical_name}
                </h2>

                <p className="text-base text-stone-700 leading-relaxed max-w-3xl">
                  {business.signature_items_summary}
                </p>
              </div>

              {/* Accession Metadata Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-y border-stone-200 py-6">
                <dl className="space-y-3 text-sm">
                  <div className="flex justify-between gap-4 border-b border-stone-100 pb-2">
                    <dt className="text-stone-500">Area / Address</dt>
                    <dd className="text-right text-stone-900 font-medium">
                      {business.address_line || business.area_location}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-stone-100 pb-2">
                    <dt className="text-stone-500">Neighbourhood</dt>
                    <dd className="text-right text-stone-900">
                      {business.neighbourhood || 'Not specified separately'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-stone-100 pb-2">
                    <dt className="text-stone-500">Verified Coordinates</dt>
                    <dd className="text-right font-mono tabular-nums text-stone-800">
                      {business.latitude !== null && business.longitude !== null
                        ? `${business.latitude.toFixed(4)}, ${business.longitude.toFixed(4)}`
                        : 'Awaiting GPS verification'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-stone-500">Signature Items</dt>
                    <dd className="text-right text-stone-900">
                      {specialities.length > 0
                        ? specialities.map((s) => s.speciality_name).join(' · ')
                        : 'See summary above'}
                    </dd>
                  </div>
                </dl>

                <dl className="space-y-3 text-sm">
                  <div className="flex justify-between gap-4 border-b border-stone-100 pb-2">
                    <dt className="text-stone-500">Verification Status</dt>
                    <dd className="text-right font-medium flex items-center gap-1.5">
                      {business.verification_status === 'verified' ? (
                        <span className="inline-flex items-center gap-1 text-[#14532D]">
                          <CheckCircle2 className="w-4 h-4" />
                          Verified {business.last_verified_at ? `(${business.last_verified_at.slice(0, 10)})` : ''}
                        </span>
                      ) : (
                        <span className="text-stone-600 capitalize">
                          {business.verification_status.replace('_', ' ')}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-stone-100 pb-2">
                    <dt className="text-stone-500 inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> Opening Hours
                    </dt>
                    <dd className="text-right text-stone-900">
                      {business.opening_hours || 'Not yet verified'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-stone-100 pb-2">
                    <dt className="text-stone-500 inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5" /> Contact
                    </dt>
                    <dd className="text-right font-mono tabular-nums text-stone-900">
                      {business.contact_phone || 'Not yet verified'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-stone-500">Evidence Span</dt>
                    <dd className="text-right font-mono tabular-nums text-stone-700">
                      {business.earliest_post_date} → {business.latest_post_date}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Grounded AI Summary if generated */}
              {business.ai_summary_text && (
                <section className="bg-[#F2EDE4] border border-stone-200 rounded-xl p-5">
                  <div className="flex items-center justify-between gap-4 mb-2">
                    <h3 className="text-sm font-semibold text-[#1C1917] inline-flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#9A3412]" />
                      Source-Grounded Summary
                    </h3>
                    <span className="text-xs font-mono text-stone-500">
                      {business.ai_model_provider} · Review: {business.ai_review_status}
                    </span>
                  </div>
                  <p className="text-sm text-stone-800 leading-relaxed mb-3">
                    {business.ai_summary_text}
                  </p>
                  {aiHighlights.length > 0 && (
                    <ul className="text-xs text-stone-700 space-y-1 list-disc list-inside">
                      {aiHighlights.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {/* Social Media Evidence */}
              <section>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
                    Social Media Evidence ({sources.length})
                  </h3>
                  <span className="text-xs text-stone-500">
                    Original community & creator references
                  </span>
                </div>

                {sources.length === 0 ? (
                  <p className="text-sm text-stone-500 border border-stone-200 rounded-lg p-4 bg-white">
                    No social media posts are currently linked to this record.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {sources.map((src) => (
                      <div
                        key={src.post_id}
                        className="bg-white border border-stone-200 rounded-xl p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#1E3A8A]">{src.platform}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-stone-800">{src.account_name_handle}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{src.post_date}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{src.post_id}</span>
                          </div>
                          <a
                            href={src.post_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#9A3412] hover:underline"
                          >
                            View Original Post <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>

                        {src.extracted_name_in_post && (
                          <p className="text-xs text-stone-500">
                            Mentioned as: <span className="text-stone-800 font-medium">{src.extracted_name_in_post}</span>
                          </p>
                        )}

                        <p className="text-sm text-stone-700 leading-relaxed">
                          {src.actual_post_content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Community Feedback / Correction Form */}
              <section className="border-t border-stone-200 pt-6">
                <h3 className="font-serif text-lg font-semibold text-[#1C1917] mb-2 inline-flex items-center gap-2">
                  <MessageSquarePlus className="w-4 h-4 text-[#1E3A8A]" />
                  Suggest a Correction or Missing Coordinate
                </h3>
                <p className="text-xs text-stone-600 mb-4">
                  Help curators verify opening hours, exact street address, or report duplicate listings.
                </p>
                <form onSubmit={handleFeedbackSubmit} className="space-y-3">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <select
                      value={feedbackType}
                      onChange={(e) => setFeedbackType(e.target.value)}
                      className="px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg text-stone-800"
                    >
                      <option value="correction">Address / Detail Correction</option>
                      <option value="missing_info">Missing Hours / Contact / GPS</option>
                      <option value="duplicate_report">Duplicate Listing Report</option>
                      <option value="recommendation_helpful">Helpful Recommendation</option>
                    </select>
                    <input
                      type="text"
                      value={feedbackComment}
                      onChange={(e) => setFeedbackComment(e.target.value)}
                      placeholder="Share verified hours, street landmark, or correction..."
                      className="flex-1 px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg text-stone-900"
                    />
                    <button
                      type="submit"
                      disabled={submittingFeedback || !feedbackComment.trim()}
                      className="px-4 py-2 text-sm font-medium bg-[#1C1917] text-white rounded-lg hover:bg-stone-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {submittingFeedback ? 'Sending...' : 'Submit Note'}
                    </button>
                  </div>
                  {feedbackStatus && (
                    <p className="text-xs text-[#14532D] font-medium">{feedbackStatus}</p>
                  )}
                </form>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
