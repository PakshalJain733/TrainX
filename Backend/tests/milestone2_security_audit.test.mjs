import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/app.js';
import {
  getAllCodingSubmissionsAdmin,
  updateSubmissionFeedbackController,
} from '../src/controllers/codingSubmission.controller.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

async function request(server, method, path, body = null) {
  const { port } = server.address();
  const payload = body ? JSON.stringify(body) : null;
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : {},
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('TX-AUD-001: Roadmap AI and video endpoints reject unauthenticated requests with 401', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());

  const endpoints = [
    ['GET', '/api/v1/roadmaps/video?q=arrays'],
    ['POST', '/api/v1/roadmaps/theory/generate', { topic: 'Arrays' }],
    ['POST', '/api/v1/roadmaps/practice/generate', { topic: 'Arrays' }],
    ['POST', '/api/v1/roadmaps/quiz/generate', { topic: 'Arrays' }],
  ];

  for (const [method, path, body] of endpoints) {
    const res = await request(server, method, path, body);
    assert.equal(res.status, 401, `${method} ${path} should return 401 when unauthenticated`);
  }
});

test('TX-AUD-003: /auth/registration-status rejects unauthenticated enumeration with 401', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());

  const res = await request(server, 'GET', '/api/v1/auth/registration-status?email=nobody@example.com');
  assert.equal(res.status, 401);
});

test('TX-AUD-002: Non-superadmin staff without college_id are rejected (fail-closed) on coding submissions', async () => {
  const reqList = { query: {}, user: { id: 10, role: 'college_admin', college_id: null } };
  const resList = createMockRes();
  await getAllCodingSubmissionsAdmin(reqList, resList, () => {});
  assert.equal(resList.statusCode, 403);

  const reqFb = { params: { id: 1 }, body: { feedback: 'ok' }, user: { id: 10, role: 'mentor', college_id: null } };
  const resFb = createMockRes();
  await updateSubmissionFeedbackController(reqFb, resFb, () => {});
  assert.equal(resFb.statusCode, 403);
});
