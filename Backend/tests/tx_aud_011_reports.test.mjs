import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getOverallReport,
  getTaskReports,
  getQuizReports,
  getAttendanceReports,
} from '../src/controllers/adminReports.controller.js';
import { getFeatureSwitches } from '../src/controllers/featureSwitch.controller.js';
import { query, pool } from '../src/config/db.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  };
}

test('TX-AUD-011 & TX-AUD-012: Admin reports overall/tasks/quizzes/attendance & concurrent feature switches', async (t) => {
  t.after(async () => {
    await pool.end().catch(() => {});
  });

  const admins = await query(
    `SELECT id, role, college_id FROM users WHERE role IN ('college_admin','admin','super_admin') AND is_active = 1 LIMIT 5`
  );
  const admin = admins.find((a) => a.college_id) || admins[0];
  assert.ok(admin, 'Expected at least one active admin user in local DB');

  const user = { ...admin, userId: admin.id, collegeId: admin.college_id };

  for (const [label, fn, q] of [
    ['overall(student)', getOverallReport, { page: '1', limit: '25', groupBy: 'student' }],
    ['overall(batch)', getOverallReport, { page: '1', limit: '25', groupBy: 'batch' }],
    ['tasks', getTaskReports, { page: '1', limit: '25' }],
    ['quizzes', getQuizReports, { page: '1', limit: '25' }],
    ['attendance', getAttendanceReports, { page: '1', limit: '25' }],
  ]) {
    let capturedErr = null;
    const res = createMockRes();
    await fn({ query: q, user }, res, (err) => {
      capturedErr = err;
    });
    assert.equal(capturedErr, null, `${label} threw error: ${capturedErr?.message}`);
    assert.equal(res.statusCode, 200, `${label} expected 200, got ${res.statusCode}`);
    assert.equal(res.body?.success, true, `${label} expected success: true`);
  }

  // Verify 10 concurrent feature-switch reads return 200 cleanly
  const fsResults = await Promise.all(
    Array.from({ length: 10 }, async () => {
      let capturedErr = null;
      const res = createMockRes();
      await getFeatureSwitches({}, res, (err) => {
        capturedErr = err;
      });
      return { err: capturedErr, status: res.statusCode, total: res.body?.data?.total };
    })
  );
  for (const r of fsResults) {
    assert.equal(r.err, null);
    assert.equal(r.status, 200);
    assert.ok(r.total > 0);
  }
});
