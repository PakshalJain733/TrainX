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

test('Milestone 4 Batch 3: Coding Practice, Assessments & AI Roadmap (isolated temp records)', async (t) => {
  const tag = `m4b3_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  t.after(async () => {
    server.close();
    await pool.end().catch(() => {});
  });

  let colAId, colBId, deptAId, batchAId, adminAId, stuA1Id, stuA2Id, stuBId;
  let problemId, submissionId, assessmentId, roadmapId, roadmapItemId;

  try {
    // ── Seed isolated test data ──
    colAId = (await query(
      `INSERT INTO colleges (name, code, contact_email, status) VALUES (?, ?, ?, 'Active')`,
      [`B3 Col A ${tag}`, `B3A${tag.slice(-5)}`, `b3a_${tag}@example.test`]
    )).insertId;
    colBId = (await query(
      `INSERT INTO colleges (name, code, contact_email, status) VALUES (?, ?, ?, 'Active')`,
      [`B3 Col B ${tag}`, `B3B${tag.slice(-5)}`, `b3b_${tag}@example.test`]
    )).insertId;
    deptAId = (await query(
      `INSERT INTO departments (college_id, name, code) VALUES (?, ?, ?)`,
      [colAId, `Dept ${tag}`, `D3${tag.slice(-4)}`]
    )).insertId;
    batchAId = (await query(
      `INSERT INTO batches (college_id, department_id, name, join_code, status) VALUES (?, ?, ?, ?, 'active')`,
      [colAId, deptAId, `Batch ${tag}`, `J3${tag.slice(-5)}`]
    )).insertId;

    adminAId = (await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'college_admin', ?, 1, 1)`,
      [`AdminA ${tag}`, `a_${tag}@example.test`, colAId]
    )).insertId;
    stuA1Id = (await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'student', ?, 1, 1)`,
      [`StuA1 ${tag}`, `sa1_${tag}@example.test`, colAId]
    )).insertId;
    stuA2Id = (await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'student', ?, 1, 1)`,
      [`StuA2 ${tag}`, `sa2_${tag}@example.test`, colAId]
    )).insertId;
    stuBId = (await query(
      `INSERT INTO users (name, email, password_hash, role, college_id, is_active, is_approved) VALUES (?, ?, 'x', 'student', ?, 1, 1)`,
      [`StuB ${tag}`, `sb_${tag}@example.test`, colBId]
    )).insertId;

    await query(`INSERT INTO students (user_id, college_id, batch_id, roll_number, department, year, division) VALUES (?, ?, ?, ?, 'CS', 'BE', 'A')`, [stuA1Id, colAId, batchAId, `R1${tag.slice(-5)}`]);
    await query(`INSERT INTO students (user_id, college_id, batch_id, roll_number, department, year, division) VALUES (?, ?, ?, ?, 'CS', 'BE', 'A')`, [stuA2Id, colAId, batchAId, `R2${tag.slice(-5)}`]);
    await query(`INSERT INTO students (user_id, college_id, roll_number, department, year, division) VALUES (?, ?, ?, 'CS', 'BE', 'A')`, [stuBId, colBId, `RB${tag.slice(-5)}`]);

    const adminATok = sign({ id: adminAId, role: 'college_admin', college_id: colAId });
    const stuA1Tok = sign({ id: stuA1Id, role: 'student', college_id: colAId });
    const stuA2Tok = sign({ id: stuA2Id, role: 'student', college_id: colAId });
    const stuBTok = sign({ id: stuBId, role: 'student', college_id: colBId });

    // ── MODULE 1: CODING PRACTICE & SUBMISSIONS ──
    problemId = (await query(
      `INSERT INTO practice_problems (college_id, batch_id, title, description, difficulty, category, created_by) VALUES (?, ?, ?, 'Return sum', 'Easy', 'DSA', ?)`,
      [colAId, batchAId, `Sum Prob ${tag}`, adminAId]
    )).insertId;
    await query(
      `INSERT INTO coding_problems (id, title, description, difficulty, category) VALUES (?, ?, 'Return sum', 'Easy', 'DSA')`,
      [problemId, `Sum Prob ${tag}`]
    );
    submissionId = (await query(
      `INSERT INTO coding_submissions (student_id, problem_id, submitted_code, language, passed_test_cases, total_test_cases, score, marks, percentage, status) VALUES (?, ?, 'print(2)', 'python', 2, 2, 100, 100, 100, 'accepted')`,
      [stuA1Id, problemId]
    )).insertId;

    const listProbs = await req(port, 'GET', '/api/v1/students/practice-problems', stuA1Tok);
    assert.equal(listProbs.status, 200);

    const invalidProb = await req(port, 'GET', '/api/v1/students/practice-problems/99999999', stuA1Tok);
    assert.ok([403, 404].includes(invalidProb.status), `Invalid problem expected 403/404, got ${invalidProb.status}`);

    // Code run validation: unsupported language & empty code must return 400
    const badLang = await req(port, 'POST', '/api/v1/code/run', stuA1Tok, { language: 'brainfuck_invalid', code: 'x' });
    assert.equal(badLang.status, 400, `Unsupported language expected 400, got ${badLang.status}`);

    const emptyCode = await req(port, 'POST', '/api/v1/code/run', stuA1Tok, { language: 'python', code: '   ' });
    assert.equal(emptyCode.status, 400, `Empty code expected 400, got ${emptyCode.status}`);

    // Submission ownership: Student A1 can read own, Student A2 & Student B CANNOT
    const ownSub = await req(port, 'GET', `/api/v1/coding-submissions/${submissionId}`, stuA1Tok);
    assert.equal(ownSub.status, 200, `Owner should read own submission, got ${ownSub.status}`);

    const otherStuSub = await req(port, 'GET', `/api/v1/coding-submissions/${submissionId}`, stuA2Tok);
    assert.equal(otherStuSub.status, 403, `Other student must get 403, got ${otherStuSub.status}`);

    const otherColSub = await req(port, 'GET', `/api/v1/coding-submissions/${submissionId}`, stuBTok);
    assert.equal(otherColSub.status, 403, `Cross-college student must get 403, got ${otherColSub.status}`);

    const mySubs = await req(port, 'GET', '/api/v1/code/submissions/my', stuA1Tok);
    assert.equal(mySubs.status, 200);

    // ── MODULE 2: ASSESSMENTS & QUIZZES ──
    const createAss = await req(port, 'POST', '/api/v1/assessments', adminATok, {
      title: `Audit Quiz ${tag}`,
      description: 'Milestone 4 Batch 3 test quiz',
      batch_id: batchAId,
      duration_minutes: 30,
      total_marks: 20,
      pass_marks: 10,
      status: 'published',
    });
    assert.ok([200, 201].includes(createAss.status), `createAssessment failed: ${createAss.status} ${JSON.stringify(createAss.body)}`);
    assessmentId = createAss.body?.data?.id;
    assert.ok(assessmentId, 'Expected created assessment id');

    const q1 = await req(port, 'POST', `/api/v1/assessments/${assessmentId}/questions`, adminATok, {
      question_text: '2 + 2 = ?',
      option_a: '3',
      option_b: '4',
      option_c: '5',
      option_d: '6',
      correct_option: 'b',
      marks: 10,
    });
    assert.equal(q1.status, 201, `add q1 failed: ${q1.status}`);

    const q2 = await req(port, 'POST', `/api/v1/assessments/${assessmentId}/questions`, adminATok, {
      question_text: '3 + 3 = ?',
      option_a: '4',
      option_b: '5',
      option_c: '6',
      option_d: '7',
      correct_option: 'c',
      marks: 10,
    });
    assert.equal(q2.status, 201, `add q2 failed: ${q2.status}`);

    const q1Id = q1.body?.data?.id;
    const q2Id = q2.body?.data?.id;

    // Cross-college student CANNOT view College A assessment
    const crossAss = await req(port, 'GET', `/api/v1/assessments/${assessmentId}`, stuBTok);
    assert.equal(crossAss.status, 403, `Cross-college student getAssessment expected 403, got ${crossAss.status}`);

    // Student A1 reads assessment BEFORE completing → answer keys MUST NOT be leaked
    const assBefore = await req(port, 'GET', `/api/v1/assessments/${assessmentId}`, stuA1Tok);
    assert.equal(assBefore.status, 200, `stuA1 getAssessment failed: ${assBefore.status}`);
    const beforeQs = assBefore.body?.data?.questions || [];
    assert.equal(beforeQs.length, 2, 'Expected 2 questions');
    for (const q of beforeQs) {
      assert.equal(q.correct_option, undefined, 'correct_option MUST NOT be exposed before completion');
      assert.equal(q.correct_answer, undefined, 'correct_answer MUST NOT be exposed before completion');
    }

    // Start assessment
    const startRes = await req(port, 'POST', `/api/v1/assessments/${assessmentId}/start`, stuA1Tok);
    assert.ok([200, 201].includes(startRes.status), `startAssessment failed: ${startRes.status} ${JSON.stringify(startRes.body)}`);

    // Submit with 1 correct ('b') + 1 wrong ('a') → expect server-side score 10/20 (50%)
    const submitRes = await req(port, 'POST', `/api/v1/assessments/${assessmentId}/submit`, stuA1Tok, {
      answers: {
        [q1Id]: 'b',
        [q2Id]: 'a',
      },
    });
    assert.ok([200, 201].includes(submitRes.status), `submitAssessment failed: ${submitRes.status} ${JSON.stringify(submitRes.body)}`);

    const [attemptDb] = await query(
      `SELECT score, marks_obtained, total_marks, percentage, status FROM assessment_attempts WHERE assessment_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1`,
      [assessmentId, stuA1Id]
    );
    assert.ok(attemptDb, 'Expected assessment_attempts row persisted in MySQL');
    assert.equal(Number(attemptDb.marks_obtained), 10, `Expected 10 marks, got ${attemptDb.marks_obtained}`);
    assert.equal(Number(attemptDb.total_marks), 20, `Expected 20 total_marks, got ${attemptDb.total_marks}`);
    assert.equal(Number(attemptDb.percentage), 50, `Expected 50%, got ${attemptDb.percentage}`);
    assert.equal(attemptDb.status, 'completed');

    // Duplicate submit must not crash with 500
    const dupSub = await req(port, 'POST', `/api/v1/assessments/${assessmentId}/submit`, stuA1Tok, {
      answers: { [q1Id]: 'b', [q2Id]: 'c' },
    });
    assert.ok(dupSub.status < 500, `Duplicate submit must not 500, got ${dupSub.status}`);

    // Admin A can read results
    const resultsRes = await req(port, 'GET', `/api/v1/assessments/${assessmentId}/results`, adminATok);
    assert.equal(resultsRes.status, 200);

    // ── MODULE 3: AI ROADMAP STATE & PROGRESS PERSISTENCE ──
    const lockRes = await req(port, 'GET', '/api/v1/roadmaps/lock-status', stuA1Tok);
    assert.equal(lockRes.status, 200, `lock-status failed: ${lockRes.status}`);

    const myRmEmpty = await req(port, 'GET', '/api/v1/roadmaps/my', stuA1Tok);
    assert.equal(myRmEmpty.status, 200, `roadmaps/my failed: ${myRmEmpty.status}`);

    // Create temp roadmap + item & verify PATCH /roadmaps/items/:itemId persists in MySQL
    roadmapId = (await query(
      `INSERT INTO roadmaps (student_id, target_role, career_track) VALUES (?, 'Backend Engineer', 'Node.js')`,
      [stuA1Id]
    )).insertId;
    roadmapItemId = (await query(
      `INSERT INTO roadmap_items (roadmap_id, sequence_order, title, status, progress) VALUES (?, 1, 'REST APIs', 'pending', 0)`,
      [roadmapId]
    )).insertId;

    const patchItem = await req(port, 'PATCH', `/api/v1/roadmaps/items/${roadmapItemId}`, stuA1Tok, {
      status: 'completed',
      progress: 100,
    });
    assert.equal(patchItem.status, 200, `PATCH roadmap item failed: ${patchItem.status} ${JSON.stringify(patchItem.body)}`);

    const [itemDb] = await query(`SELECT status, progress FROM roadmap_items WHERE id = ?`, [roadmapItemId]);
    assert.equal(itemDb?.status, 'completed', 'Roadmap item status not persisted in MySQL');
  } finally {
    if (roadmapItemId) await query(`DELETE FROM roadmap_items WHERE id = ?`, [roadmapItemId]).catch(() => {});
    if (roadmapId) await query(`DELETE FROM roadmaps WHERE id = ?`, [roadmapId]).catch(() => {});
    if (assessmentId) {
      await query(`DELETE FROM assessment_attempts WHERE assessment_id = ?`, [assessmentId]).catch(() => {});
      await query(`DELETE FROM assessment_questions WHERE assessment_id = ?`, [assessmentId]).catch(() => {});
      await query(`DELETE FROM assessments WHERE id = ?`, [assessmentId]).catch(() => {});
    }
    if (submissionId) await query(`DELETE FROM coding_submissions WHERE id = ?`, [submissionId]).catch(() => {});
    if (problemId) {
      await query(`DELETE FROM coding_problems WHERE id = ?`, [problemId]).catch(() => {});
      await query(`DELETE FROM practice_problems WHERE id = ?`, [problemId]).catch(() => {});
    }
    for (const uid of [adminAId, stuA1Id, stuA2Id, stuBId]) {
      if (uid) {
        await query(`DELETE FROM students WHERE user_id = ?`, [uid]).catch(() => {});
        await query(`DELETE FROM users WHERE id = ?`, [uid]).catch(() => {});
      }
    }
    if (batchAId) await query(`DELETE FROM batches WHERE id = ?`, [batchAId]).catch(() => {});
    if (deptAId) await query(`DELETE FROM departments WHERE id = ?`, [deptAId]).catch(() => {});
    for (const cid of [colAId, colBId]) {
      if (cid) await query(`DELETE FROM colleges WHERE id = ?`, [cid]).catch(() => {});
    }
  }
});
