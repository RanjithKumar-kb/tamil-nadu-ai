import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tn-api-test-'));
process.env.SQLITE_DB_PATH = path.join(tempDir, 'test.db');
process.env.AUTH_SECRET = 'test-secret-key-for-tn-gazetteer-only';
delete process.env.ADMIN_PASSCODE;

const { createServer } = await import('../server.ts');
const { closeDb } = await import('../server/db/client.ts');

let server: Server;
let baseUrl = '';
let userToken = '';
let adminToken = '';

before(async () => {
  const app = await createServer();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr !== 'string') {
        baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
      }
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Tamil Nadu Gazetteer REST API', () => {
  it('verifies CSV dataset counts via health and cities endpoints', async () => {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as {
      status: string;
      counts: { cities: number; businesses: number };
    };
    assert.equal(health.status, 'ok');
    assert.equal(health.counts.cities, 25);
    assert.equal(health.counts.businesses, 343);

    const citiesRes = await fetch(`${baseUrl}/cities`);
    assert.equal(citiesRes.status, 200);
    const citiesData = (await citiesRes.json()) as { cities: Array<{ city_id: string }> };
    assert.equal(citiesData.cities.length, 25);
  });

  it('supports business directory filters, pagination, and 404 on invalid ID', async () => {
    const listRes = await fetch(`${baseUrl}/businesses?cityId=TN-MDU&category=Roadside%20Eatery&limit=10`);
    assert.equal(listRes.status, 200);
    const listData = (await listRes.json()) as {
      businesses: Array<{ business_id: string; city_id: string; primary_category: string }>;
      pagination: { total: number };
    };
    assert.ok(listData.businesses.length > 0);
    for (const b of listData.businesses) {
      assert.equal(b.city_id, 'TN-MDU');
      assert.equal(b.primary_category, 'Roadside Eatery');
    }

    const firstId = listData.businesses[0].business_id;
    const detailRes = await fetch(`${baseUrl}/businesses/${firstId}`);
    assert.equal(detailRes.status, 200);
    const detail = (await detailRes.json()) as {
      business: { business_id: string; latitude: number | null };
      sources: unknown[];
    };
    assert.equal(detail.business.business_id, firstId);
    assert.equal(detail.business.latitude, null);
    assert.ok(Array.isArray(detail.sources));

    const notFound = await fetch(`${baseUrl}/businesses/BIZ-DOES-NOT-EXIST`);
    assert.equal(notFound.status, 404);
  });

  it('handles nearby coordinate search cleanly without fabricating business GPS', async () => {
    const res = await fetch(`${baseUrl}/nearby?lat=9.9252&lng=78.1198&radiusKm=40`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      verified_businesses: unknown[];
      nearby_city_hubs: Array<{ city_name: string }>;
    };
    assert.equal(data.verified_businesses.length, 0);
    assert.ok(data.nearby_city_hubs.some((c) => c.city_name === 'Madurai'));
  });

  it('registers, authenticates, saves bookmarks, and updates preferences', async () => {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'kavya@example.com',
        displayName: 'Kavya',
        password: 'securePassword123',
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = (await regRes.json()) as { token: string; user: { role: string } };
    assert.ok(regData.token);
    assert.equal(regData.user.role, 'user');
    userToken = regData.token;

    // Require auth on protected route
    const unauthSaved = await fetch(`${baseUrl}/users/me/saved-businesses`);
    assert.equal(unauthSaved.status, 401);

    // Save a business
    const saveRes = await fetch(`${baseUrl}/saved-businesses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ businessId: 'BIZ-MDU-001', note: 'Must try jigarthanda' }),
    });
    assert.equal(saveRes.status, 201);

    const savedListRes = await fetch(`${baseUrl}/users/me/saved-businesses`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const savedList = (await savedListRes.json()) as { saved: Array<{ business_id: string }> };
    assert.equal(savedList.saved.length, 1);
    assert.equal(savedList.saved[0].business_id, 'BIZ-MDU-001');

    // Update preferences
    const prefRes = await fetch(`${baseUrl}/users/me/preferences`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        preferredCities: ['TN-MDU'],
        preferredCategories: ['Roadside Eatery'],
        preferredLanguage: 'tanglish',
        budgetPreference: 'budget',
      }),
    });
    assert.equal(prefRes.status, 200);
  });

  it('enforces RBAC on admin routes, supports first-run bootstrap, verification, and audit logs', async () => {
    // Normal user token must be rejected from admin endpoints
    const forbiddenRes = await fetch(`${baseUrl}/admin/overview`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(forbiddenRes.status, 403);

    // Check admin status -> needs_claim
    const statusRes = await fetch(`${baseUrl}/admin/status`);
    const statusData = (await statusRes.json()) as { mode: string };
    assert.equal(statusData.mode, 'needs_claim');

    // Bootstrap curator password
    const bootRes = await fetch(`${baseUrl}/admin/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminName: 'Test Curator', password: 'curatorPass999' }),
    });
    assert.equal(bootRes.status, 201);
    const bootData = (await bootRes.json()) as { token: string };
    adminToken = bootData.token;

    // Verify a business and assign verified GPS coordinates
    const verifyRes = await fetch(`${baseUrl}/admin/businesses/BIZ-MDU-001/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        status: 'verified',
        latitude: 9.9195,
        longitude: 78.1193,
        openingHours: '09:00 AM - 10:30 PM',
      }),
    });
    assert.equal(verifyRes.status, 200);

    // Confirm verified business now appears in /nearby
    const nearbyRes = await fetch(`${baseUrl}/nearby?lat=9.92&lng=78.12&radiusKm=5`);
    const nearby = (await nearbyRes.json()) as {
      verified_businesses: Array<{ business_id: string }>;
    };
    assert.ok(nearby.verified_businesses.some((b) => b.business_id === 'BIZ-MDU-001'));

    // Data quality flags unbalanced parenthesis records
    const dqRes = await fetch(`${baseUrl}/admin/data-quality`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(dqRes.status, 200);
    const dq = (await dqRes.json()) as {
      summary: { malformed_names: number; duplicate_candidates: number };
    };
    assert.equal(dq.summary.malformed_names, 8);
    assert.ok(dq.summary.duplicate_candidates > 0);

    // Audit logs recorded the verification action
    const auditRes = await fetch(`${baseUrl}/admin/audit-logs`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const audit = (await auditRes.json()) as { logs: Array<{ action: string }> };
    assert.ok(audit.logs.some((l) => l.action === 'VERIFY_BUSINESS'));
  });

  it('returns structured JSON 400 for malformed JSON payloads and 404 for unknown API paths', async () => {
    const badJsonRes = await fetch(`${baseUrl}/ai/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"query": invalid',
    });
    assert.equal(badJsonRes.status, 400);
    const badJson = (await badJsonRes.json()) as { error: string };
    assert.ok(badJson.error.includes('JSON'));

    const unknownRes = await fetch(`${baseUrl}/does-not-exist`);
    assert.equal(unknownRes.status, 404);
    const unknown = (await unknownRes.json()) as { error: string };
    assert.ok(unknown.error);
  });
});
