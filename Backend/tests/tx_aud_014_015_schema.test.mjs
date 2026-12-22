import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { query, pool } from '../src/config/db.js';
import { getJwtSecret, JWT_ISSUER, JWT_AUDIENCE } from '../src/config/jwt.js';

function sign(u) {
  return jwt.sign(
    { userId: u.id, id: u.id, role: u.role, college_id: u.college_id, collegeId: u.college_id, iss: JWT_ISSUER, aud: JWT_AUDIENCE },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: '5m' }
  );
}

function getJson(port, path, token) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path, method: 'GET', headers: { Authorization: `Bearer ${token}` } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

test('TX-AUD-014 & TX-AUD-015: superadmin/performance and students/performance succeed cleanly with zero schema errors', async (t) => {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  t.after(async () => {
    server.close();
    await pool.end().catch(() => {});
  });

  const users = await query(`SELECT id, role, college_id FROM users WHERE is_active = 1 AND is_approved = 1`);
  const superU = users.find((u) => ['super_admin', 'superadmin'].includes(String(u.role).toLowerCase()));
  const studentU = users.find((u) => String(u.role).toLowerCase() === 'student');

  if (superU) {
    const res = await getJson(port, '/api/v1/superadmin/performance', sign(superU));
    assert.equal(res.status, 200, `superadmin/performance expected 200, got ${res.status}`);
    assert.equal(res.body?.success, true);
  }

  if (studentU) {
    const res = await getJson(port, '/api/v1/students/performance', sign(studentU));
    assert.equal(res.status, 200, `students/performance expected 200, got ${res.status}`);
    assert.equal(res.body?.success, true);
  }
});
