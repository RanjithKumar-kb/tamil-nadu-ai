import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tn-ai-test-'));
process.env.SQLITE_DB_PATH = path.join(tempDir, 'ai-test.db');
delete process.env.GEMINI_API_KEY;

const { getDb, closeDb } = await import('../server/db/client.ts');
const { importDatasetIfEmpty } = await import('../server/db/importer.ts');
const { normalizeMultilingualQuery } = await import('../server/ai/multilingual.ts');
const { parseNaturalLanguageQuery } = await import('../server/ai/queryParser.ts');
const { hybridSearch } = await import('../server/ai/searchEngine.ts');
const { generateGroundedBusinessSummary, runGroundedAssistant } = await import('../server/ai/summarizer.ts');
const { getHybridRecommendations } = await import('../server/ai/recommender.ts');

before(() => {
  const db = getDb();
  importDatasetIfEmpty(db, false);
});

after(() => {
  closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Multilingual NLU & Grounded AI Engines (Deterministic Fallback)', () => {
  it('detects English, Tamil Unicode, and Tanglish queries accurately', () => {
    const en = normalizeMultilingualQuery('Best silk saree weavers in Kanchipuram');
    assert.equal(en.language, 'en');
    assert.ok(en.expandedTerms.includes('kanchipuram'));

    const tanglish = normalizeMultilingualQuery('Madurai la nalla halwa enga kedaikum?');
    assert.equal(tanglish.language, 'tanglish');
    assert.ok(tanglish.expandedTerms.includes('madurai'));
    assert.ok(tanglish.expandedTerms.includes('halwa'));

    const tamil = normalizeMultilingualQuery('மதுரை அல்வா');
    assert.equal(tamil.language, 'ta');
    assert.ok(tamil.expandedTerms.includes('madurai'));
    assert.ok(tamil.expandedTerms.includes('halwa'));
  });

  it('parses natural language queries into structured intent without an external API key', async () => {
    const db = getDb();
    const parsed = await parseNaturalLanguageQuery('Kumbakonam brass vilakku shop', db);
    assert.equal(parsed.city, 'Kumbakonam');
    assert.equal(parsed.usedLlm, false);
    assert.equal(parsed.aiStatus, 'fallback');
    assert.ok(parsed.statusNote && parsed.statusNote.length > 10);
    assert.ok(parsed.keywords.includes('brass'));
  });

  it('retrieves relevant businesses via hybrid search', async () => {
    const db = getDb();
    const res = await hybridSearch(db, {
      query: 'jigarthanda',
      cityName: 'Madurai',
      limit: 5,
    });
    assert.ok(res.results.length > 0);
    assert.equal(res.results[0].city_name, 'Madurai');
  });

  it('generates source-grounded summaries and assistant answers citing real posts', async () => {
    const db = getDb();
    const summary = await generateGroundedBusinessSummary(db, 'BIZ-MDU-001');
    assert.equal(summary.business_id, 'BIZ-MDU-001');
    assert.equal(summary.aiStatus, 'fallback');
    assert.ok(summary.summary_text.length > 20);
    assert.ok(Array.isArray(summary.source_post_ids));

    const reply = await runGroundedAssistant(db, 'Madurai traditional jigarthanda places');
    assert.equal(reply.aiStatus, 'fallback');
    assert.ok(reply.statusNote && reply.statusNote.length > 10);
    assert.ok(reply.answer.length > 20);
    assert.ok(reply.businesses.length > 0);
    assert.ok(reply.sources.length > 0);
  });

  it('produces ranked recommendations using hybrid signals', async () => {
    const db = getDb();
    const recs = await getHybridRecommendations(db, {
      query: 'silk sarees',
      limit: 5,
    });
    assert.ok(recs.items.length > 0);
    assert.ok(recs.items[0].recommendation_reasons.length > 0);
  });
});
