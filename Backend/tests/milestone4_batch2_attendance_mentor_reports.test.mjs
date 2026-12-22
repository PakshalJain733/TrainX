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

test('Milestone 4 Batch 2: Attendance, Mentor Assignments & Report Exports (isolated temp data)', async (t) => {
  const tag = `m4b2_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  t.after(async () => {
    server.close();
    await pool.end().catch(() => {});
  });

  let colAId, colBId, deptAId, adminAId, mentorA1Id, mentorA2Id, stuAId, stuBId, batchAId, leaveId;
  const sessionDate = '2026-12-23';

  try {
    // ── Seed isolated test colleges, users, batch ──
    colAId = (await query(
      `INSERT INTO colleges (name, code, contact_email, status) VALUES (?, ?, ?, 'Active')`,
      [`B2 Col A ${tag}`, `B2A${tag.slice(-5)}`, `b2a_${tag}@example.test`]
    )).insertId;
    colBId = (await query(
      `INSERT INTO colleges (name, code, contact_email, status) VALUES (?, ?, ?, 'Active')`,
      [`B2 Col B ${tag}`, `B2B${tag.slice(-5)}`, `b2b_${tag}@example.test`]
    )).insertId;

    adminAId = (await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'college_admin', ?, 1, 1)`,
      [`AdminA ${tag}`, `adma_${tag}@example.test`, colAId]
    )).insertId;
    mentorA1Id = (await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'mentor', ?, 1, 1)`,
      [`MentorA1 ${tag}`, `ma1_${tag}@example.test`, colAId]
    )).insertId;
    mentorA2Id = (await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'mentor', ?, 1, 1)`,
      [`MentorA2 ${tag}`, `ma2_${tag}@example.test`, colAId]
    )).insertId;
    stuAId = (await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'student', ?, 1, 1)`,
      [`StuA ${tag}`, `stua_${tag}@example.test`, colAId]
    )).insertId;
    stuBId = (await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'student', ?, 1, 1)`,
      [`StuB ${tag}`, `stub_${tag}@example.test`, colBId]
    )).insertId;

    deptAId = (await query(
      `INSERT INTO departments (college_id, name, code) VALUES (?, ?, ?)`,
      [colAId, `DeptA ${tag}`, `DA${tag.slice(-4)}`]
    )).insertId;

    batchAId = (await query(
      `INSERT INTO batches (college_id, department_id, name, join_code, status) VALUES (?, ?, ?, ?, 'active')`,
      [colAId, deptAId, `BatchA ${tag}`, `J${tag.slice(-6)}`]
    )).insertId;

    await query(
      `INSERT INTO students (user_id, college_id, batch_id, roll_number, department, year, division) VALUES (?, ?, ?, ?, 'CS', 'BE', 'A')`,
      [stuAId, colAId, batchAId, `RA${tag.slice(-5)}`]
    );
    await query(
      `INSERT INTO students (user_id, college_id, roll_number, department, year, division) VALUES (?, ?, ?, 'CS', 'BE', 'A')`,
      [stuBId, colBId, `RB${tag.slice(-5)}`]
    );
    await query(`INSERT INTO student_batches (user_id, batch_id) VALUES (?, ?)`, [stuAId, batchAId]).catch(() => {});

    const adminATok = sign({ id: adminAId, role: 'college_admin', college_id: colAId });
    const stuATok = sign({ id: stuAId, role: 'student', college_id: colAId });

    // ── 1. ATTENDANCE WORKFLOW ──
    // Invalid QR code rejected cleanly
    const badMark = await req(port, 'POST', '/api/v1/attendance/mark', stuATok, { code: 'INVALID_CODE_XYZ' });
    assert.ok(badMark.status >= 400 && badMark.status < 500, `Invalid QR mark expected 4xx, got ${badMark.status}`);

    // Start live QR session
    const qrToken = `TXQR_${tag}`;
    const startQr = await req(port, 'POST', '/api/v1/attendance/qr-session', adminATok, {
      batch_id: batchAId,
      session_date: sessionDate,
      qr_payload: qrToken,
    });
    assert.ok([200, 201].includes(startQr.status), `startQr failed: ${startQr.status} ${JSON.stringify(startQr.body)}`);
    const qrCode = startQr.body?.data?.code || startQr.body?.data?.qr_payload || startQr.body?.data?.sessionCode || qrToken;

    if (qrCode) {
      // Student marks present
      const markOk = await req(port, 'POST', '/api/v1/attendance/mark', stuATok, { code: qrCode });
      assert.ok([200, 201].includes(markOk.status), `markOk failed: ${markOk.status} ${JSON.stringify(markOk.body)}`);

      // Duplicate mark handled safely (no 500, no duplicate row)
      const dupMark = await req(port, 'POST', '/api/v1/attendance/mark', stuATok, { code: qrCode });
      assert.ok(dupMark.status < 500, `dupMark must not 500, got ${dupMark.status}`);

      const attRows = await query(`SELECT status FROM attendance WHERE user_id = ? AND session_date = ?`, [stuAId, sessionDate]);
      assert.equal(attRows.length, 1, `Expected 1 attendance row (no duplicates), got ${attRows.length}`);
    }

    // Stop live QR session
    const stopQr = await req(port, 'DELETE', `/api/v1/attendance/qr-session?batchId=${batchAId}`, adminATok);
    assert.ok(stopQr.status < 500, `stopQr must not 500, got ${stopQr.status}`);

    // Student history & summary
    const histRes = await req(port, 'GET', `/api/v1/attendance/history`, stuATok);
    assert.equal(histRes.status, 200);
    const sumRes = await req(port, 'GET', `/api/v1/attendance/summary`, stuATok);
    assert.equal(sumRes.status, 200);

    // Cross-college attendance check: Admin A must receive 403 for Student B summary & history
    const crossAttSum = await req(port, 'GET', `/api/v1/attendance/student/${stuBId}`, adminATok);
    assert.equal(crossAttSum.status, 403, `Cross-college attendance summary expected 403, got ${crossAttSum.status}`);
    const crossAtt = await req(port, 'GET', `/api/v1/attendance/student/${stuBId}/history`, adminATok);
    assert.equal(crossAtt.status, 403, `Cross-college attendance history expected 403, got ${crossAtt.status}`);

    // Leave request lifecycle: create → approve → verify MySQL → delete
    const leaveCreate = await req(port, 'POST', '/api/v1/attendance/leave-requests', stuATok, {
      batch_id: batchAId,
      from_date: sessionDate,
      to_date: sessionDate,
      reason: `Audit leave ${tag}`,
    });
    assert.ok([200, 201].includes(leaveCreate.status), `leaveCreate failed: ${leaveCreate.status} ${JSON.stringify(leaveCreate.body)}`);
    leaveId = leaveCreate.body?.data?.id || leaveCreate.body?.data?.insertId;
    if (leaveId) {
      const leaveApprove = await req(port, 'PATCH', `/api/v1/attendance/leave-requests/${leaveId}/status`, adminATok, { status: 'Approved' });
      assert.equal(leaveApprove.status, 200, `leaveApprove failed: ${leaveApprove.status} ${JSON.stringify(leaveApprove.body)}`);
      const delLeave = await req(port, 'DELETE', `/api/v1/attendance/leave-requests/${leaveId}`, stuATok);
      assert.ok([200, 204].includes(delLeave.status), `delLeave failed: ${delLeave.status}`);
      leaveId = null;
    }

    // ── 2. MENTOR ASSIGNMENTS WORKFLOW ──
    const badAssign = await req(port, 'POST', '/api/v1/admin/assign-mentor', adminATok, {});
    assert.ok(badAssign.status >= 400 && badAssign.status < 500, `Empty assign-mentor expected 4xx, got ${badAssign.status}`);

    // Assign Mentor A1 → Student A
    const assign1 = await req(port, 'POST', '/api/v1/admin/assign-mentor', adminATok, {
      mentorId: mentorA1Id,
      mentorName: `MentorA1 ${tag}`,
      mentorEmail: `ma1_${tag}@example.test`,
      studentIds: [stuAId],
    });
    assert.ok([200, 201].includes(assign1.status), `assign1 failed: ${assign1.status} ${JSON.stringify(assign1.body)}`);
    const [sAfter1] = await query(`SELECT mentor_id FROM students WHERE user_id = ?`, [stuAId]);
    assert.equal(Number(sAfter1?.mentor_id), Number(mentorA1Id), 'Mentor A1 assignment not persisted in MySQL');

    // Duplicate assign (idempotent, no 500)
    const assignDup = await req(port, 'POST', '/api/v1/admin/assign-mentor', adminATok, {
      mentorId: mentorA1Id,
      mentorName: `MentorA1 ${tag}`,
      studentIds: [stuAId],
    });
    assert.ok(assignDup.status < 500, `Duplicate assign-mentor must not 500, got ${assignDup.status}`);

    // Reassign to Mentor A2
    const assign2 = await req(port, 'POST', '/api/v1/admin/assign-mentor', adminATok, {
      mentorId: mentorA2Id,
      mentorName: `MentorA2 ${tag}`,
      studentIds: [stuAId],
      isReassignment: true,
    });
    assert.ok([200, 201].includes(assign2.status), `assign2 failed: ${assign2.status}`);
    const [sAfter2] = await query(`SELECT mentor_id FROM students WHERE user_id = ?`, [stuAId]);
    assert.equal(Number(sAfter2?.mentor_id), Number(mentorA2Id), 'Mentor A2 reassignment not persisted in MySQL');

    // Cross-college assignment: Admin A tries assigning Mentor A1 to College B Student B
    await req(port, 'POST', '/api/v1/admin/assign-mentor', adminATok, {
      mentorId: mentorA1Id,
      mentorName: `MentorA1 ${tag}`,
      studentIds: [stuBId],
    });
    const [sBAfter] = await query(`SELECT mentor_id FROM students WHERE user_id = ?`, [stuBId]);
    assert.equal(sBAfter?.mentor_id ?? null, null, 'Cross-college mentor assignment MUST NOT modify College B student');

    // Unassign Mentor from Student A
    const unassign = await req(port, 'POST', '/api/v1/admin/unassign-mentor', adminATok, { studentIds: [stuAId] });
    assert.equal(unassign.status, 200, `unassign failed: ${unassign.status} ${JSON.stringify(unassign.body)}`);
    const [sAfterUn] = await query(`SELECT mentor_id FROM students WHERE user_id = ?`, [stuAId]);
    assert.equal(sAfterUn?.mentor_id ?? null, null, 'Unassign did not clear students.mentor_id in MySQL');

    // ── 3. REPORT EXPORT DATA ACCURACY & INVALID FILTERS ──
    const expStudent = await req(port, 'GET', `/api/v1/admin/reports/overall?exportAll=true&page=1&groupBy=student`, adminATok);
    assert.equal(expStudent.status, 200);
    const [{ cnt: realStudentCnt }] = await query(
      `SELECT COUNT(DISTINCT u.id) AS cnt FROM users u LEFT JOIN students s ON s.user_id = u.id WHERE LOWER(u.role) = 'student' AND COALESCE(u.is_approved,1) = 1 AND COALESCE(s.college_id, u.college_id) = ?`,
      [colAId]
    );
    assert.equal(Number(expStudent.body?.data?.kpis?.totalStudents), Number(realStudentCnt), 'Report KPI totalStudents must match MySQL');

    const expBatch = await req(port, 'GET', `/api/v1/admin/reports/overall?exportAll=true&page=1&groupBy=batch`, adminATok);
    assert.equal(expBatch.status, 200);

    const emptySearch = await req(port, 'GET', `/api/v1/admin/reports/overall?search=__NO_MATCH_9999__&groupBy=student`, adminATok);
    assert.equal(emptySearch.status, 200);
    assert.equal((emptySearch.body?.data?.rows || []).length, 0, 'Empty search must return 0 rows');

    const badBatchFilter = await req(port, 'GET', `/api/v1/admin/reports/overall?batchId=not_a_number&groupBy=student`, adminATok);
    assert.ok(badBatchFilter.status >= 400 && badBatchFilter.status < 500, `Invalid batchId should return 4xx, got ${badBatchFilter.status}`);

    const crossBatchFilter = await req(port, 'GET', `/api/v1/admin/reports/overall?batchId=${batchAId}&groupBy=student`, sign({ id: stuBId, role: 'college_admin', college_id: colBId }));
    assert.ok([401, 403].includes(crossBatchFilter.status), `Cross-college batchId report filter expected 401/403, got ${crossBatchFilter.status}`);
  } finally {
    if (leaveId) await query(`DELETE FROM leave_requests WHERE id = ?`, [leaveId]).catch(() => {});
    if (stuAId) {
      await query(`DELETE FROM attendance WHERE user_id = ?`, [stuAId]).catch(() => {});
      await query(`DELETE FROM student_batches WHERE user_id = ?`, [stuAId]).catch(() => {});
      await query(`DELETE FROM students WHERE user_id = ?`, [stuAId]).catch(() => {});
    }
    if (stuBId) await query(`DELETE FROM students WHERE user_id = ?`, [stuBId]).catch(() => {});
    if (batchAId) await query(`DELETE FROM batches WHERE id = ?`, [batchAId]).catch(() => {});
    if (deptAId) await query(`DELETE FROM departments WHERE id = ?`, [deptAId]).catch(() => {});
    for (const uid of [adminAId, mentorA1Id, mentorA2Id, stuAId, stuBId]) {
      if (uid) await query(`DELETE FROM users WHERE id = ?`, [uid]).catch(() => {});
    }
    for (const cid of [colAId, colBId]) {
      if (cid) await query(`DELETE FROM colleges WHERE id = ?`, [cid]).catch(() => {});
    }
  }
});
