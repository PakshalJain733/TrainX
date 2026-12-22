import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { query, pool } from '../src/config/db.js';
import { getJwtSecret, JWT_ISSUER, JWT_AUDIENCE } from '../src/config/jwt.js';
import { invalidateUserAuthCache } from '../src/middleware/auth.middleware.js';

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

function req(port, method, path, token, body = null) {
  const payload = body ? JSON.stringify(body) : null;
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (payload) {
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(payload);
  }
  return new Promise((resolve, reject) => {
    const r = http.request({ hostname: '127.0.0.1', port, path, method, headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

test('Milestone 4: End-to-End CRUD Lifecycle & Persistence (Admin + Student, isolated temp records)', async (t) => {
  const tag = `m4_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  t.after(async () => {
    server.close();
    await pool.end().catch(() => {});
  });

  const admins = await query(
    `SELECT id, role, college_id FROM users WHERE role IN ('college_admin','admin') AND is_active = 1 AND college_id IS NOT NULL LIMIT 1`
  );
  assert.ok(admins.length > 0, 'Need an active college_admin with college_id');
  const admin = admins[0];
  const adminToken = sign(admin);

  let deptId, batchId, testUserId, broadcastId, ticketId;

  try {
    // ── 1. DEPARTMENTS CRUD ──
    const badDept = await req(port, 'POST', '/api/v1/departments', adminToken, {});
    assert.ok(badDept.status >= 400 && badDept.status < 500, `Empty dept create should fail 4xx, got ${badDept.status}`);

    const createDept = await req(port, 'POST', '/api/v1/departments', adminToken, {
      name: `Audit Dept ${tag}`,
      code: `AD${tag.slice(-4)}`,
      college_id: admin.college_id,
    });
    assert.ok([200, 201].includes(createDept.status), `createDept failed: ${createDept.status} ${JSON.stringify(createDept.body)}`);
    deptId = createDept.body?.data?.id || createDept.body?.data?.insertId;
    assert.ok(deptId, 'Expected created department id');

    const [deptDb] = await query(`SELECT id, name, code FROM departments WHERE id = ?`, [deptId]);
    assert.equal(deptDb?.name, `Audit Dept ${tag}`, 'Department not persisted in MySQL');

    const updDept = await req(port, 'PUT', `/api/v1/departments/${deptId}`, adminToken, {
      name: `Audit Dept Updated ${tag}`,
      code: `AU${tag.slice(-4)}`,
    });
    assert.equal(updDept.status, 200, `updDept failed: ${updDept.status} ${JSON.stringify(updDept.body)}`);
    const [deptDb2] = await query(`SELECT name FROM departments WHERE id = ?`, [deptId]);
    assert.equal(deptDb2?.name, `Audit Dept Updated ${tag}`, 'Department update not persisted in MySQL');

    const delDept = await req(port, 'DELETE', `/api/v1/departments/${deptId}`, adminToken);
    assert.equal(delDept.status, 200, `delDept failed: ${delDept.status}`);
    const deptAfter = await query(`SELECT id FROM departments WHERE id = ?`, [deptId]);
    assert.equal(deptAfter.length, 0, 'Department still exists after delete');
    deptId = null;

    // ── 2. BATCHES CRUD ──
    const badBatch = await req(port, 'POST', '/api/v1/batches', adminToken, {});
    assert.ok(badBatch.status >= 400 && badBatch.status < 500, `Empty batch create should fail 4xx, got ${badBatch.status}`);

    const createBatch = await req(port, 'POST', '/api/v1/batches', adminToken, {
      name: `Audit Batch ${tag}`,
      code: `AB${tag.slice(-5)}`,
      collegeId: admin.college_id,
    });
    assert.ok([200, 201].includes(createBatch.status), `createBatch failed: ${createBatch.status} ${JSON.stringify(createBatch.body)}`);
    batchId = createBatch.body?.data?.id || createBatch.body?.data?.insertId;
    assert.ok(batchId, 'Expected created batch id');

    const [batchDb] = await query(`SELECT id, name, join_code FROM batches WHERE id = ?`, [batchId]);
    assert.equal(batchDb?.name, `Audit Batch ${tag}`, 'Batch not persisted in MySQL');

    const updBatch = await req(port, 'PUT', `/api/v1/batches/${batchId}`, adminToken, {
      name: `Audit Batch Updated ${tag}`,
    });
    assert.equal(updBatch.status, 200, `updBatch failed: ${updBatch.status} ${JSON.stringify(updBatch.body)}`);

    const regen = await req(port, 'POST', `/api/v1/batches/${batchId}/regenerate-code`, adminToken);
    assert.equal(regen.status, 200, `regenerate-code failed: ${regen.status} ${JSON.stringify(regen.body)}`);

    const delBatch = await req(port, 'DELETE', `/api/v1/batches/${batchId}`, adminToken);
    assert.equal(delBatch.status, 200, `delBatch failed: ${delBatch.status}`);
    batchId = null;

    // ── 3. USERS CRUD (Create → Dup Check → Update → Delete) ──
    const testEmail = `aud_${tag}@example.test`;
    const createUser = await req(port, 'POST', '/api/v1/admin/users', adminToken, {
      name: `Audit Student ${tag}`,
      email: testEmail,
      role: 'student',
      password: 'TestPassword1!',
      roll_number: `AUD${tag.slice(-6)}`,
      college_id: admin.college_id,
    });
    assert.ok([200, 201].includes(createUser.status), `createUser failed: ${createUser.status} ${JSON.stringify(createUser.body)}`);
    testUserId = createUser.body?.data?.id || createUser.body?.data?.user?.id;
    assert.ok(testUserId, `Expected testUserId, got: ${JSON.stringify(createUser.body)}`);

    // Re-submitting duplicate email must NOT crash with 500 (returns 409/400 or idempotent upsert 200/201)
    const dupUser = await req(port, 'POST', '/api/v1/admin/users', adminToken, {
      name: `Dup Student ${tag}`,
      email: testEmail,
      role: 'student',
      password: 'TestPassword1!',
    });
    assert.ok(dupUser.status < 500, `Duplicate user must NOT return 500, got ${dupUser.status}: ${JSON.stringify(dupUser.body)}`);

    const updUser = await req(port, 'PUT', `/api/v1/admin/users/${testUserId}`, adminToken, {
      name: `Audit Student Updated ${tag}`,
    });
    assert.equal(updUser.status, 200, `updUser failed: ${updUser.status} ${JSON.stringify(updUser.body)}`);
    const [uDb] = await query(`SELECT name, role, college_id FROM users WHERE id = ?`, [testUserId]);
    assert.equal(uDb?.name, `Audit Student Updated ${tag}`, 'User update not persisted in MySQL');

    // ── 4. STUDENT PROFILE PRIVILEGE-ESCALATION DEFENSE & SUPPORT TICKET CRUD ──
    // Simulate completed activation on our dedicated temp student record
    await query(`UPDATE users SET is_active = 1, is_approved = 1 WHERE id = ?`, [testUserId]);
    invalidateUserAuthCache(testUserId);
    const stuToken = sign({ id: testUserId, role: 'student', college_id: admin.college_id });
    const profPatch = await req(port, 'PATCH', '/api/v1/students/profile', stuToken, {
      city: 'Mumbai',
      role: 'super_admin',
      is_approved: 1,
      college_id: 9999,
    });
    assert.equal(profPatch.status, 200, `student profile patch failed: ${profPatch.status} ${JSON.stringify(profPatch.body)}`);
    const [uAfter] = await query(`SELECT role, college_id FROM users WHERE id = ?`, [testUserId]);
    assert.equal(uAfter?.role, 'student', 'Student must NOT escalate role via profile PATCH');
    assert.equal(Number(uAfter?.college_id), Number(admin.college_id), 'Student must NOT change college_id via profile PATCH');

    const createTicket = await req(port, 'POST', '/api/v1/students/support/tickets', stuToken, {
      subject: `Audit Ticket ${tag}`,
      category: 'Technical',
      priority: 'Low',
      description: 'Temporary audit test ticket',
    });
    assert.ok([200, 201].includes(createTicket.status), `createTicket failed: ${createTicket.status} ${JSON.stringify(createTicket.body)}`);
    ticketId = createTicket.body?.data?.id;

    // Delete temp test user
    const delUser = await req(port, 'DELETE', `/api/v1/admin/users/${testUserId}`, adminToken);
    assert.equal(delUser.status, 200, `delUser failed: ${delUser.status}`);
    testUserId = null;

    // ── 5. BROADCAST CRUD ──
    const badBc = await req(port, 'POST', '/api/v1/admin/broadcast', adminToken, {});
    assert.ok(badBc.status >= 400 && badBc.status < 500, `Empty broadcast should fail 4xx, got ${badBc.status}`);

    const createBc = await req(port, 'POST', '/api/v1/admin/broadcast', adminToken, {
      title: `Audit Notice ${tag}`,
      message: 'Temporary audit verification notice',
      target: 'All Batches',
      priority: 'General Announcement',
    });
    assert.ok([200, 201].includes(createBc.status), `createBc failed: ${createBc.status} ${JSON.stringify(createBc.body)}`);
    broadcastId = createBc.body?.data?.id;
    assert.ok(broadcastId, `Expected broadcastId, got: ${JSON.stringify(createBc.body)}`);

    const delBc = await req(port, 'DELETE', `/api/v1/admin/broadcast/${broadcastId}`, adminToken);
    assert.equal(delBc.status, 200, `delBc failed: ${delBc.status}`);
    broadcastId = null;
  } finally {
    if (ticketId) await query(`DELETE FROM support_tickets WHERE id = ?`, [ticketId]).catch(() => {});
    if (broadcastId) await query(`DELETE FROM shared_content WHERE id = ?`, [broadcastId]).catch(() => {});
    if (testUserId) await query(`DELETE FROM users WHERE id = ?`, [testUserId]).catch(() => {});
    if (batchId) await query(`DELETE FROM batches WHERE id = ?`, [batchId]).catch(() => {});
    if (deptId) await query(`DELETE FROM departments WHERE id = ?`, [deptId]).catch(() => {});
  }
});
