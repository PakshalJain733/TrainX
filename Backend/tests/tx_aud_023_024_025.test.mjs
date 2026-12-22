import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { query, pool } from '../src/config/db.js';
import { getJwtSecret, JWT_ISSUER, JWT_AUDIENCE } from '../src/config/jwt.js';

function sign(u) {
  return jwt.sign(
    {
      userId: u.id,
      id: u.id,
      role: u.role,
      college_id: u.college_id,
      collegeId: u.college_id,
      iss: JWT_ISSUER,
      aud: JWT_AUDIENCE,
    },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: '5m' }
  );
}

function getJson(port, path, token) {
  return new Promise((resolve, reject) => {
    http.request(
      { hostname: '127.0.0.1', port, path, method: 'GET', headers: { Authorization: `Bearer ${token}` } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, body: data }));
      }
    ).on('error', reject).end();
  });
}

test('TX-AUD-023 & TX-AUD-024: Coordinator GET /broadcast works & Trainer stays blocked from /admin/broadcast', async (t) => {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  t.after(async () => {
    server.close();
    await pool.end().catch(() => {});
  });

  const [coord] = await query(`SELECT id, role, college_id FROM users WHERE email = 'm6.coordinator@test.local' LIMIT 1`);
  const [trainer] = await query(`SELECT id, role, college_id FROM users WHERE email = 'm6.trainer@test.local' LIMIT 1`);
  assert.ok(coord, 'Need m6.coordinator@test.local');
  assert.ok(trainer, 'Need m6.trainer@test.local');

  // TX-AUD-024: Coordinator GET /api/v1/coordinator/broadcast returns 200 (college-scoped)
  const coordBc = await getJson(port, '/api/v1/coordinator/broadcast', sign(coord));
  assert.equal(coordBc.status, 200, `Expected 200 on coordinator GET /broadcast, got ${coordBc.status}`);

  // TX-AUD-023: Trainer stays strictly 403 on /admin/broadcast, while /shared-content?type=broadcast returns 200
  const trAdminBc = await getJson(port, '/api/v1/admin/broadcast', sign(trainer));
  assert.equal(trAdminBc.status, 403, `Trainer MUST remain 403 on /admin/broadcast, got ${trAdminBc.status}`);

  const trSharedBc = await getJson(port, '/api/v1/shared-content?type=broadcast', sign(trainer));
  assert.equal(trSharedBc.status, 200, `Expected 200 on /shared-content?type=broadcast for Trainer, got ${trSharedBc.status}`);
});
