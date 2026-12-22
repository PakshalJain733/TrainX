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
    { algorithm: 'HS256', expiresIn: '10m' }
  );
}

function getJson(port, path, token) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path, method: 'GET', headers: { Authorization: `Bearer ${token}` } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data), raw: data });
          } catch {
            resolve({ status: res.statusCode, body: null, raw: data });
          }
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

test('Milestone 6: Remaining 4 Roles API & RBAC Verification (Super Admin, Trainer, temp Coordinator, temp Mentor)', async (t) => {
  const tag = `m6_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  t.after(async () => {
    server.close();
    await pool.end().catch(() => {});
  });

  const findings = [];
  let tempCoordId, tempMentorId, tempColId;

  try {
    // ── 1. SUPER ADMIN (existing active account, READ-ONLY) ──
    const [sa] = await query(`SELECT id, role, college_id FROM users WHERE LOWER(role) = 'super_admin' AND is_active = 1 LIMIT 1`);
    assert.ok(sa, 'Expected existing active super_admin');
    const saTok = sign(sa);
    const saPaths = [
      '/api/v1/superadmin/overview',
      '/api/v1/superadmin/dashboard-summary',
      '/api/v1/superadmin/colleges',
      '/api/v1/superadmin/users',
      '/api/v1/superadmin/batches',
      '/api/v1/superadmin/performance',
      '/api/v1/superadmin/support/tickets',
      '/api/v1/health/detailed',
      '/api/v1/feature-switches',
    ];
    for (const p of saPaths) {
      const r = await getJson(port, p, saTok);
      assert.equal(r.status, 200, `SA GET ${p} expected 200, got ${r.status}`);
      // Ensure no password_hash or JWT secret leaked in response
      assert.equal(/password_hash|JWT_SECRET/i.test(r.raw), false, `Sensitive field leaked on ${p}`);
    }

    // ── 2. TRAINER (existing active account, READ-ONLY) ──
    const [tr] = await query(`SELECT id, role, college_id FROM users WHERE LOWER(role) = 'trainer' AND is_active = 1 LIMIT 1`);
    assert.ok(tr, 'Expected existing active trainer');
    const trTok = sign(tr);
    for (const p of ['/api/v1/batches', '/api/v1/coding-submissions', '/api/v1/assessments', '/api/v1/leaderboards', '/api/v1/notifications', '/api/v1/auth/me']) {
      const r = await getJson(port, p, trTok);
      if (r.status >= 500) findings.push(`TRAINER 500: ${p}`);
      assert.ok(r.status < 500, `Trainer GET ${p} returned 500: ${r.raw}`);
    }
    // Trainer MUST be blocked from Admin, SuperAdmin, Coordinator, Mentor endpoints
    for (const p of ['/api/v1/admin/users', '/api/v1/superadmin/overview', '/api/v1/coordinator/overview', '/api/v1/mentor/overview']) {
      const r = await getJson(port, p, trTok);
      assert.equal(r.status, 403, `Trainer RBAC expected 403 on ${p}, got ${r.status}`);
    }

    // ── 3. TEMP COORDINATOR & MENTOR (0 existing in DB; dedicated temp records, cleaned up) ──
    tempColId = (await query(
      `INSERT INTO colleges (name, code, contact_email, status) VALUES (?, ?, ?, 'Active')`,
      [`M6 Col ${tag}`, `M6${tag.slice(-5)}`, `m6_${tag}@example.test`]
    )).insertId;

    tempCoordId = (await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'coordinator', ?, 1, 1)`,
      [`M6 Coord ${tag}`, `coord_${tag}@example.test`, tempColId]
    )).insertId;
    tempMentorId = (await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'mentor', ?, 1, 1)`,
      [`M6 Mentor ${tag}`, `mentor_${tag}@example.test`, tempColId]
    )).insertId;

    const coordTok = sign({ id: tempCoordId, role: 'coordinator', college_id: tempColId });
    for (const p of [
      '/api/v1/coordinator/overview',
      '/api/v1/coordinator/batches',
      '/api/v1/coordinator/students',
      '/api/v1/coordinator/mentors',
      '/api/v1/coordinator/requests',
      '/api/v1/coordinator/skill-gaps',
      '/api/v1/coordinator/weekly-reports',
      '/api/v1/coordinator/notifications',
      '/api/v1/coordinator/support/tickets',
      '/api/v1/interventions/coordinator',
    ]) {
      const r = await getJson(port, p, coordTok);
      if (r.status >= 400) findings.push(`COORDINATOR ${r.status}: ${p} -> ${r.raw.slice(0, 100)}`);
    }
    for (const p of ['/api/v1/admin/users', '/api/v1/superadmin/overview']) {
      const r = await getJson(port, p, coordTok);
      assert.equal(r.status, 403, `Coordinator RBAC expected 403 on ${p}, got ${r.status}`);
    }

    const mentorTok = sign({ id: tempMentorId, role: 'mentor', college_id: tempColId });
    for (const p of [
      '/api/v1/mentor/overview',
      '/api/v1/mentor/batches',
      '/api/v1/mentor/students',
      '/api/v1/mentor/leaderboard',
      '/api/v1/mentor/defaulters',
      '/api/v1/mentor/weekly-reports',
      '/api/v1/mentor/notifications',
      '/api/v1/mentor/profile',
      '/api/v1/mentor/assignments',
      '/api/v1/mentor/attendance/batches',
      '/api/v1/mentor/live-sessions',
      '/api/v1/mentor/materials',
      '/api/v1/mentor/broadcast',
      '/api/v1/mentor/support/tickets',
      '/api/v1/interventions/mentor',
    ]) {
      const r = await getJson(port, p, mentorTok);
      if (r.status >= 400) findings.push(`MENTOR ${r.status}: ${p} -> ${r.raw.slice(0, 100)}`);
    }
    for (const p of ['/api/v1/admin/users', '/api/v1/superadmin/overview', '/api/v1/coordinator/overview']) {
      const r = await getJson(port, p, mentorTok);
      assert.equal(r.status, 403, `Mentor RBAC expected 403 on ${p}, got ${r.status}`);
    }

    console.log('M6_FINDINGS:', JSON.stringify(findings));
    assert.equal(findings.length, 0, `Unexpected API errors for remaining roles: ${findings.join(' | ')}`);
  } finally {
    if (tempCoordId) await query(`DELETE FROM users WHERE id = ?`, [tempCoordId]).catch(() => {});
    if (tempMentorId) await query(`DELETE FROM users WHERE id = ?`, [tempMentorId]).catch(() => {});
    if (tempColId) await query(`DELETE FROM colleges WHERE id = ?`, [tempColId]).catch(() => {});
  }
});
