import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { query, pool } from '../src/config/db.js';
import { getJwtSecret, JWT_ISSUER, JWT_AUDIENCE } from '../src/config/jwt.js';

function signToken(payload) {
  return jwt.sign(
    { ...payload, iss: JWT_ISSUER, aud: JWT_AUDIENCE },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: '10m' }
  );
}

async function httpReq(server, method, path, token, body = null) {
  const { port } = server.address();
  const payload = body ? JSON.stringify(body) : null;
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (payload) {
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(payload);
  }
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path, method, headers }, (res) => {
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
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('TX-AUD-002: End-to-end two-college tenant isolation (temp test data, cleaned up)', async (t) => {
  const tag = `aud_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const server = app.listen(0);
  t.after(async () => {
    server.close();
    await pool.end().catch(() => {});
  });

  let colAId, colBId, adminAId, studentBId, superId, problemId, submissionBId, assessmentBId;
  try {
    // 1. Create two isolated test colleges
    const colA = await query(
      `INSERT INTO colleges (name, code, contact_email, status) VALUES (?, ?, ?, 'Active')`,
      [`Audit College A ${tag}`, `ACA${tag.slice(-6)}`, `a_${tag}@example.test`]
    );
    const colB = await query(
      `INSERT INTO colleges (name, code, contact_email, status) VALUES (?, ?, ?, 'Active')`,
      [`Audit College B ${tag}`, `ACB${tag.slice(-6)}`, `b_${tag}@example.test`]
    );
    colAId = colA.insertId;
    colBId = colB.insertId;

    // 2. Create College A Admin, College B Student, and Super Admin
    const adminA = await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'college_admin', ?, 1, 1)`,
      [`Admin A ${tag}`, `admin_a_${tag}@example.test`, colAId]
    );
    adminAId = adminA.insertId;

    const studentB = await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'student', ?, 1, 1)`,
      [`Student B ${tag}`, `student_b_${tag}@example.test`, colBId]
    );
    studentBId = studentB.insertId;

    const superU = await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'super_admin', NULL, 1, 1)`,
      [`Super ${tag}`, `super_${tag}@example.test`]
    );
    superId = superU.insertId;

    // 3. Create a practice problem (+ matching coding_problems FK row) + College B coding submission + College B assessment
    const prob = await query(
      `INSERT INTO practice_problems (college_id, title, description, difficulty, category, created_by) VALUES (?, ?, 'd', 'Easy', 'DSA', ?)`,
      [colBId, `Audit Prob ${tag}`, studentBId]
    );
    problemId = prob.insertId;

    await query(
      `INSERT INTO coding_problems (id, title, description, difficulty, category) VALUES (?, ?, 'd', 'Easy', 'DSA')`,
      [problemId, `Audit Prob ${tag}`]
    );

    const subB = await query(
      `INSERT INTO coding_submissions (student_id, problem_id, submitted_code, language, passed_test_cases, total_test_cases, score, marks, percentage, status) VALUES (?, ?, 'print(1)', 'python', 1, 1, 100, 100, 100, 'accepted')`,
      [studentBId, problemId]
    );
    submissionBId = subB.insertId;

    const assB = await query(
      `INSERT INTO assessments (title, description, college_id, created_by) VALUES (?, 'audit', ?, ?)`,
      [`Audit Quiz B ${tag}`, colBId, studentBId]
    );
    assessmentBId = assB.insertId;

    const adminAToken = signToken({ userId: adminAId, id: adminAId, role: 'college_admin', college_id: colAId, collegeId: colAId });
    const superToken = signToken({ userId: superId, id: superId, role: 'super_admin', college_id: null });

    // A. College A Admin cannot see College B submission in list
    const listA = await httpReq(server, 'GET', `/api/v1/coding-submissions?problem_id=${problemId}`, adminAToken);
    assert.equal(listA.status, 200, `listA status expected 200, got ${listA.status}: ${JSON.stringify(listA.body)}`);
    const idsInListA = (listA.body?.data || []).map((r) => Number(r.id));
    assert.equal(idsInListA.includes(submissionBId), false, 'College A Admin must NOT see College B submission in list');

    // B. College A Admin cannot fetch College B submission by ID (403)
    const getSubB = await httpReq(server, 'GET', `/api/v1/coding-submissions/${submissionBId}`, adminAToken);
    assert.equal(getSubB.status, 403, `getSubB expected 403, got ${getSubB.status}`);

    // C. College A Admin cannot fetch College B student submissions by studentId (403)
    const getStuB = await httpReq(server, 'GET', `/api/v1/coding-submissions/student/${studentBId}`, adminAToken);
    assert.equal(getStuB.status, 403, `getStuB expected 403, got ${getStuB.status}`);

    // D. College A Admin cannot modify College B submission feedback (403)
    const patchSubB = await httpReq(server, 'PATCH', `/api/v1/coding-submissions/${submissionBId}/feedback`, adminAToken, { feedback: 'hijack' });
    assert.equal(patchSubB.status, 403, `patchSubB expected 403, got ${patchSubB.status}`);

    // E. College A Admin cannot read College B assessment or results (403)
    const getAssB = await httpReq(server, 'GET', `/api/v1/assessments/${assessmentBId}`, adminAToken);
    assert.equal(getAssB.status, 403, `getAssB expected 403, got ${getAssB.status}`);

    const getAssResB = await httpReq(server, 'GET', `/api/v1/assessments/${assessmentBId}/results`, adminAToken);
    assert.equal(getAssResB.status, 403, `getAssResB expected 403, got ${getAssResB.status}`);

    // F. Super Admin CAN access College B submission, list, and assessment
    const listSuper = await httpReq(server, 'GET', `/api/v1/coding-submissions?problem_id=${problemId}`, superToken);
    assert.equal(listSuper.status, 200);
    assert.equal((listSuper.body?.data || []).some((r) => Number(r.id) === submissionBId), true, 'Super Admin MUST see College B submission in list');

    const getSubSuper = await httpReq(server, 'GET', `/api/v1/coding-submissions/${submissionBId}`, superToken);
    assert.equal(getSubSuper.status, 200, `Super Admin getSubB expected 200, got ${getSubSuper.status}`);

    const getAssSuper = await httpReq(server, 'GET', `/api/v1/assessments/${assessmentBId}`, superToken);
    assert.equal(getAssSuper.status, 200, `Super Admin getAssB expected 200, got ${getAssSuper.status}`);
  } finally {
    // Cleanup ONLY temporary audit rows
    if (submissionBId) await query(`DELETE FROM coding_submissions WHERE id = ?`, [submissionBId]).catch(() => {});
    if (assessmentBId) await query(`DELETE FROM assessments WHERE id = ?`, [assessmentBId]).catch(() => {});
    if (problemId) {
      await query(`DELETE FROM coding_problems WHERE id = ?`, [problemId]).catch(() => {});
      await query(`DELETE FROM practice_problems WHERE id = ?`, [problemId]).catch(() => {});
    }
    for (const uid of [adminAId, studentBId, superId]) {
      if (uid) await query(`DELETE FROM users WHERE id = ?`, [uid]).catch(() => {});
    }
    for (const cid of [colAId, colBId]) {
      if (cid) await query(`DELETE FROM colleges WHERE id = ?`, [cid]).catch(() => {});
    }
  }
});
