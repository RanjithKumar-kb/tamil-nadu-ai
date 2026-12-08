import React from 'react';
import { Bookmark, CheckCircle2, MapPin } from 'lucide-react';
import type { Business } from '../types/api';

interface BusinessCardProps {
  business: Business;
  isSaved?: boolean;
  onSelect: (businessId: string) => void;
  onToggleSave?: (businessId: string) => void;
}

export const BusinessCard: React.FC<BusinessCardProps> = ({
  business,
  isSaved = false,
  onSelect,
  onToggleSave,
}) => {
  const summaryText = business.signature_items_summary.split('|')[0]?.trim() || business.signature_items_summary;

  return (
    <article className="group flex flex-col justify-between bg-white border border-stone-200 rounded-xl p-5 transition-colors hover:border-stone-400">
      <div>
        {/* Zero-pill quiet inline metadata kicker */}
        <div className="flex items-center justify-between gap-3 text-xs text-stone-500 mb-2">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="font-medium text-[#9A3412] whitespace-nowrap">{business.city_name}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{business.primary_category}</span>
          </div>
          {business.verification_status === 'verified' && (
            <span className="inline-flex items-center gap-1 text-[#14532D] font-medium whitespace-nowrap shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Verified
            </span>
          )}
        </div>

        {/* Title */}
        <h3 className="font-serif text-xl font-semibold text-[#1C1917] leading-snug mb-2 group-hover:text-[#1E3A8A] transition-colors">
          <button
            type="button"
            onClick={() => onSelect(business.business_id)}
            className="text-left focus:outline-none focus-visible:underline"
          >
            {business.canonical_name}
          </button>
        </h3>

        {/* Description / Signature Items */}
        <p className="text-sm text-stone-600 leading-relaxed line-clamp-3 mb-4">
          {summaryText}
        </p>
      </div>

      <div className="pt-3 border-t border-stone-100 space-y-2.5">
        <div className="flex items-start gap-1.5 text-xs text-stone-500">
          <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-stone-400" />
          <span className="line-clamp-1">{business.area_location}</span>
        </div>

        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-mono tabular-nums text-stone-500">
            {business.mention_count} {business.mention_count === 1 ? 'source' : 'sources'} · {business.platforms_seen}
          </span>

          <div className="flex items-center gap-2 shrink-0">
            {onToggleSave && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSave(business.business_id);
                }}
                aria-label={isSaved ? 'Remove from saved places' : 'Save place'}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isSaved
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                {isSaved ? 'Saved' : 'Save'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelect(business.business_id)}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-[#1E3A8A] hover:bg-[#1E3A8A]/5 transition-colors whitespace-nowrap shrink-0"
            >
              Inspect
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};
