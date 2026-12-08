import { ThinkingLevel, Type } from '@google/genai';
import type { DatabaseSync } from 'node:sqlite';
import { classifyGeminiError, getGeminiClient, withGeminiRetry } from './client.ts';
import { parseNaturalLanguageQuery } from './queryParser.ts';
import { hybridSearch, type SearchResultRow } from './searchEngine.ts';

export interface GeneratedSummary {
  business_id: string;
  summary_text: string;
  highlights: string[];
  model_provider: string;
  source_post_ids: string[];
  review_status: 'pending' | 'approved' | 'rejected';
  generated_at: string;
  aiStatus: 'live' | 'fallback';
  statusNote?: string;
}

export async function generateGroundedBusinessSummary(
  db: DatabaseSync,
  businessId: string
): Promise<GeneratedSummary> {
  const biz = db
    .prepare(
      `SELECT b.*, v.status AS verification_status, v.opening_hours, v.contact_phone
       FROM businesses b
       LEFT JOIN business_verifications v ON v.business_id = b.business_id
       WHERE b.business_id = ?`
    )
    .get(businessId) as
    | {
        business_id: string;
        canonical_name: string;
        city_name: string;
        primary_category: string;
        signature_items_summary: string;
        area_location: string;
        mention_count: number;
        platforms_seen: string;
        verification_status: string | null;
        opening_hours: string | null;
        contact_phone: string | null;
      }
    | undefined;

  if (!biz) {
    throw new Error(`Business not found: ${businessId}`);
  }

  const posts = db
    .prepare(
      `SELECT p.post_id, p.platform, p.account_name_handle, p.post_date, p.actual_post_content, m.extracted_name_in_post
       FROM business_post_mentions m
       JOIN social_posts p ON p.post_id = m.post_id
       WHERE m.business_id = ?
       ORDER BY p.post_date DESC`
    )
    .all(businessId) as Array<{
    post_id: string;
    platform: string;
    account_name_handle: string;
    post_date: string;
    actual_post_content: string;
    extracted_name_in_post: string;
  }>;

  const sourcePostIds = posts.map((p) => p.post_id);
  const ai = getGeminiClient();

  let summaryText = '';
  let highlights: string[] = [];
  let modelProvider = 'source-extractive-fallback';
  let aiStatus: 'live' | 'fallback' = 'fallback';
  let statusNote: string | undefined = ai ? undefined : classifyGeminiError(null);

  if (ai) {
    try {
      const evidenceBlock = posts
        .map(
          (p) =>
            `[${p.post_id} | ${p.platform} | ${p.account_name_handle} | ${p.post_date}]: ${p.actual_post_content}`
        )
        .join('\n');

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Generate a concise, factual profile summary strictly grounded in these verified fields and social post excerpts.
Business: ${biz.canonical_name} (${biz.city_name} - ${biz.primary_category})
Area: ${biz.area_location}
Recorded Signature Items: ${biz.signature_items_summary}
Verification Status: ${biz.verification_status ?? 'unverified'}
Opening Hours: ${biz.opening_hours ?? 'Not verified'}

Social Media Evidence:
${evidenceBlock || 'No social post excerpts linked.'}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are a factual regional archivist for Tamil Nadu. Every claim MUST come strictly from the provided fields or social excerpts. Do NOT invent prices, opening hours, or customer reviews. Cite post IDs in brackets like [TN-MDU-001] when stating claims from posts.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['summary', 'highlights'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      if (parsed.summary) {
        summaryText = String(parsed.summary);
        highlights = Array.isArray(parsed.highlights)
          ? parsed.highlights.map((h: unknown) => String(h)).slice(0, 5)
          : [];
        modelProvider = 'gemini-4-hydrogen';
        aiStatus = 'live';
        statusNote = undefined;
      }
    } catch (err) {
      console.warn('Gemini summary generation failed, falling back to source extractive summary:', err);
      statusNote = classifyGeminiError(err);
    }
  }

  if (!summaryText) {
    summaryText = `${biz.canonical_name} is listed as a ${biz.primary_category} in ${biz.area_location}, ${biz.city_name}. Documented across ${biz.mention_count} social reference(s) on ${biz.platforms_seen}, it is noted for: ${biz.signature_items_summary}.`;
    highlights = biz.signature_items_summary
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3);
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO business_summaries (
      business_id, summary_text, highlights_json, model_provider, source_post_ids, review_status, generated_at
    ) VALUES (?, ?, ?, ?, ?, 'pending', ?)
    ON CONFLICT(business_id) DO UPDATE SET
      summary_text = excluded.summary_text,
      highlights_json = excluded.highlights_json,
      model_provider = excluded.model_provider,
      source_post_ids = excluded.source_post_ids,
      review_status = 'pending',
      generated_at = excluded.generated_at`
  ).run(
    businessId,
    summaryText,
    JSON.stringify(highlights),
    modelProvider,
    JSON.stringify(sourcePostIds),
    now
  );

  return {
    business_id: businessId,
    summary_text: summaryText,
    highlights,
    model_provider: modelProvider,
    source_post_ids: sourcePostIds,
    review_status: 'pending',
    generated_at: now,
    aiStatus,
    statusNote,
  };
}

export interface AssistantReply {
  answer: string;
  parsedIntent: Awaited<ReturnType<typeof parseNaturalLanguageQuery>>;
  businesses: SearchResultRow[];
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
  aiStatus: 'live' | 'fallback';
  statusNote?: string;
}

export async function runGroundedAssistant(
  db: DatabaseSync,
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }> = []
): Promise<AssistantReply> {
  const parsedIntent = await parseNaturalLanguageQuery(message, db);
  const queryTerms =
    parsedIntent.keywords.length > 0 ? parsedIntent.keywords.join(' ') : message;

  const { results } = await hybridSearch(db, {
    query: queryTerms,
    cityName: parsedIntent.city ?? undefined,
    category: parsedIntent.category ?? undefined,
    limit: 8,
  });

  // If city+category was too narrow, relax category to still help user
  let finalResults = results;
  if (finalResults.length === 0 && parsedIntent.city) {
    const relaxed = await hybridSearch(db, {
      query: queryTerms,
      cityName: parsedIntent.city,
      limit: 8,
    });
    finalResults = relaxed.results;
  }
  if (finalResults.length === 0) {
    const globalFallback = await hybridSearch(db, {
      query: message,
      limit: 6,
    });
    finalResults = globalFallback.results;
  }

  const bizIds = finalResults.map((b) => b.business_id);
  const sources: AssistantReply['sources'] = [];
  if (bizIds.length > 0) {
    const placeholders = bizIds.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT m.business_id, p.post_id, p.platform, p.account_name_handle, p.post_date, p.post_url, p.actual_post_content
         FROM business_post_mentions m
         JOIN social_posts p ON p.post_id = m.post_id
         WHERE m.business_id IN (${placeholders})
         ORDER BY p.post_date DESC
         LIMIT 12`
      )
      .all(...bizIds) as Array<{
      business_id: string;
      post_id: string;
      platform: string;
      account_name_handle: string;
      post_date: string;
      post_url: string;
      actual_post_content: string;
    }>;

    for (const r of rows) {
      sources.push({
        post_id: r.post_id,
        business_id: r.business_id,
        platform: r.platform,
        account_name_handle: r.account_name_handle,
        post_date: r.post_date,
        post_url: r.post_url,
        excerpt: r.actual_post_content.slice(0, 260),
      });
    }
  }

  const ai = getGeminiClient();
  let answer = '';
  let modelUsed = 'retrieval-fallback';
  let aiStatus: 'live' | 'fallback' = 'fallback';
  let statusNote: string | undefined = ai ? undefined : classifyGeminiError(null);

  if (ai) {
    try {
      const contextRecords = finalResults
        .map(
          (b) =>
            `- [${b.business_id}] ${b.canonical_name} (${b.city_name} · ${b.primary_category})\n  Area: ${b.area_location}\n  Items: ${b.signature_items_summary}\n  Mentions: ${b.mention_count} (${b.platforms_seen}) | Verification: ${b.verification_status}`
        )
        .join('\n');

      const evidenceSnippets = sources
        .slice(0, 8)
        .map((s) => `- [${s.post_id} for ${s.business_id} via ${s.platform}]: ${s.excerpt}`)
        .join('\n');

      const priorContext = history
        .slice(-4)
        .map((h) => `${h.role === 'user' ? 'Traveler' : 'Guide'}: ${h.content}`)
        .join('\n');

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `${priorContext ? `Recent conversation:\n${priorContext}\n\n` : ''}Traveler question: "${message}"

Retrieved Verified & Archival Records:
${contextRecords || 'No matching records found in the database.'}

Linked Social Media Evidence:
${evidenceSnippets || 'No linked posts.'}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are the Tamil Nadu Gazetteer Local Guide. Answer strictly from the Retrieved Records and Linked Social Media Evidence. Cite business names and cities accurately, state when opening hours or exact GPS coordinates are not yet verified, and never fabricate shops, ratings, or prices not present in the retrieved records. Respond warmly in clear prose (if user asks in Tanglish or Tamil, acknowledge warmly in clear English with relevant Tamil terms).',
          },
        })
      );

      if (response.text) {
        answer = response.text.trim();
        modelUsed = 'gemini-4-hydrogen';
        aiStatus = 'live';
        statusNote = undefined;
      }
    } catch (err) {
      console.warn('Gemini assistant call failed, using grounded fallback:', err);
      statusNote = classifyGeminiError(err);
    }
  }

  if (!answer) {
    if (finalResults.length === 0) {
      answer =
        'No businesses in the Tamil Nadu Gazetteer matched that exact query. Try specifying a city (such as Madurai, Chennai, Coimbatore, Tiruchirappalli, or Kanchipuram) or a dish/craft like parotta, jigarthanda, halwa, silk sarees, or brass lamps.';
    } else {
      const lines = finalResults.slice(0, 5).map(
        (b) =>
          `• **${b.canonical_name}** (${b.city_name} · ${b.primary_category}) — ${b.area_location}. Known for: ${b.signature_items_summary.split('|')[0].trim()} (${b.mention_count} social reference${b.mention_count > 1 ? 's' : ''}).`
      );
      answer = `Here are the top matching places from the Tamil Nadu Gazetteer${parsedIntent.city ? ` in ${parsedIntent.city}` : ''}:\n\n${lines.join('\n')}`;
    }
  }

  return {
    answer,
    parsedIntent,
    businesses: finalResults,
    sources,
    modelUsed,
    aiStatus,
    statusNote,
  };
}
