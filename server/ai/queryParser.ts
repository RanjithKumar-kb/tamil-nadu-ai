import { ThinkingLevel, Type } from '@google/genai';
import type { DatabaseSync } from 'node:sqlite';
import { classifyGeminiError, getGeminiClient, withGeminiRetry } from './client.ts';
import { normalizeMultilingualQuery, type DetectedLanguage } from './multilingual.ts';

export interface StructuredQueryIntent {
  city: string | null;
  category: 'Roadside Eatery' | 'Traditional Item Shop' | 'Iconic Business' | null;
  speciality: string | null;
  budget: 'budget' | 'mid' | 'premium' | null;
  neighborhood: string | null;
  language: DetectedLanguage;
  intent: 'discover_food' | 'discover_crafts' | 'heritage_places' | 'hidden_gems' | 'city_guide' | 'specific_business';
  keywords: string[];
  usedLlm: boolean;
  aiStatus: 'live' | 'fallback';
  statusNote?: string;
}

const ALLOWED_CATEGORIES = new Set([
  'Roadside Eatery',
  'Traditional Item Shop',
  'Iconic Business',
]);

export function fallbackParseQuery(rawQuery: string, db: DatabaseSync): StructuredQueryIntent {
  const norm = normalizeMultilingualQuery(rawQuery);
  const lower = `${rawQuery.toLowerCase()} ${norm.normalizedText}`;

  const cities = db.prepare('SELECT city_name FROM cities').all() as { city_name: string }[];
  let detectedCity: string | null = null;
  for (const c of cities) {
    if (lower.includes(c.city_name.toLowerCase())) {
      detectedCity = c.city_name;
      break;
    }
  }

  let category: StructuredQueryIntent['category'] = null;
  if (/(street|roadside|stall|cart|tiffin|night|chaat|kaalan|bajji|parotta)/i.test(lower)) {
    category = 'Roadside Eatery';
  } else if (/(saree|silk|brass|lamp|handloom|craft|market|shop|pottery|mat|silver|jaggery|oil|honey|spice)/i.test(lower)) {
    category = 'Traditional Item Shop';
  } else if (/(iconic|heritage|century|old|famous|legacy|historic|restaurant|mess)/i.test(lower)) {
    category = 'Iconic Business';
  }

  let budget: StructuredQueryIntent['budget'] = null;
  if (/(cheap|budget|affordable|low price|rupees|₹|under)/i.test(lower)) {
    budget = 'budget';
  } else if (/(wedding|heirloom|pure silk|premium|gold)/i.test(lower)) {
    budget = 'premium';
  }

  let intent: StructuredQueryIntent['intent'] = 'city_guide';
  if (/(hidden|lesser|secret|underrated)/i.test(lower)) intent = 'hidden_gems';
  else if (category === 'Traditional Item Shop') intent = 'discover_crafts';
  else if (/(eat|food|snack|sweet|biryani|parotta|dosa|idli|coffee|halwa)/i.test(lower)) intent = 'discover_food';
  else if (category === 'Iconic Business') intent = 'heritage_places';

  const stopWords = new Set([
    'find', 'show', 'me', 'the', 'best', 'good', 'in', 'near', 'around', 'for',
    'to', 'and', 'of', 'places', 'local', 'businesses', 'shops', 'suggest',
    'what', 'are', 'where', 'can', 'i', 'buy', 'eat', 'authentic', 'traditional',
    'tamil', 'nadu', 'with', 'under', 'my', 'budget', 'help', 'explore', 'a', 'city',
  ]);
  const keywords = norm.expandedTerms.filter(
    (t) => t.length > 2 && !stopWords.has(t) && t.toLowerCase() !== detectedCity?.toLowerCase()
  );

  return {
    city: detectedCity,
    category,
    speciality: keywords[0] ?? null,
    budget,
    neighborhood: null,
    language: norm.language,
    intent,
    keywords: Array.from(new Set(keywords)).slice(0, 8),
    usedLlm: false,
    aiStatus: 'fallback',
    statusNote: classifyGeminiError(null),
  };
}

export async function parseNaturalLanguageQuery(
  rawQuery: string,
  db: DatabaseSync
): Promise<StructuredQueryIntent> {
  const baseline = fallbackParseQuery(rawQuery, db);
  const ai = getGeminiClient();
  if (!ai) return baseline;

  try {
    const cityRows = db.prepare('SELECT city_name FROM cities ORDER BY city_name').all() as {
      city_name: string;
    }[];
    const validCities = cityRows.map((c) => c.city_name).join(', ');

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Parse this regional discovery query for Tamil Nadu into structured search parameters.
Query: "${rawQuery}"
Normalized terms: "${normalizeMultilingualQuery(rawQuery).normalizedText}"
Valid Cities: ${validCities}
Valid Categories: Roadside Eatery, Traditional Item Shop, Iconic Business`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You extract structured search filters for a Tamil Nadu business directory. Never invent city names outside the Valid Cities list. Return null if a field is not mentioned.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              city: { type: Type.STRING, nullable: true },
              category: { type: Type.STRING, nullable: true },
              speciality: { type: Type.STRING, nullable: true },
              budget: { type: Type.STRING, nullable: true },
              neighborhood: { type: Type.STRING, nullable: true },
              intent: { type: Type.STRING },
              keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['intent', 'keywords'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const validCitySet = new Set(cityRows.map((c) => c.city_name.toLowerCase()));
    const matchedCity =
      parsed.city && validCitySet.has(String(parsed.city).toLowerCase())
        ? cityRows.find((c) => c.city_name.toLowerCase() === String(parsed.city).toLowerCase())?.city_name ?? null
        : baseline.city;

    const matchedCategory =
      parsed.category && ALLOWED_CATEGORIES.has(parsed.category)
        ? (parsed.category as StructuredQueryIntent['category'])
        : baseline.category;

    const matchedBudget =
      parsed.budget === 'budget' || parsed.budget === 'mid' || parsed.budget === 'premium'
        ? parsed.budget
        : baseline.budget;

    const keywords = Array.isArray(parsed.keywords)
      ? parsed.keywords.map((k: unknown) => String(k).trim()).filter(Boolean)
      : baseline.keywords;

    return {
      city: matchedCity,
      category: matchedCategory,
      speciality: parsed.speciality ? String(parsed.speciality) : baseline.speciality,
      budget: matchedBudget,
      neighborhood: parsed.neighborhood ? String(parsed.neighborhood) : null,
      language: baseline.language,
      intent: (parsed.intent as StructuredQueryIntent['intent']) || baseline.intent,
      keywords: Array.from(new Set([...keywords, ...baseline.keywords])).slice(0, 10),
      usedLlm: true,
      aiStatus: 'live',
    };
  } catch (err) {
    console.warn('Gemini query parser failed, using deterministic fallback:', err);
    return {
      ...baseline,
      aiStatus: 'fallback',
      statusNote: classifyGeminiError(err),
    };
  }
}
