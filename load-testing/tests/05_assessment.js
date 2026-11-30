/**
 * Test E: Assessment Testing
 *
 * Objective:
 * Simulates high concurrency when students fetch available exams, retrieve assessment questions, and view their attempts.
 *
 * Strict Validation Rules:
 * 1. Available assessments list must return HTTP 200 and an array payload.
 * 2. Assessment question retrieval must return HTTP 200 and a valid test payload.
 * 3. Previous attempts must return HTTP 200 and an array payload.
 * 4. 401, 403, 404, or 429 strictly fail the test.
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';
import { ENV, validateEnvironmentSafety, getStandardHeaders } from '../config/environments.js';
import { getSelectedScenario } from '../config/scenarios.js';
import { GLOBAL_THRESHOLDS } from '../config/thresholds.js';
import { login } from '../utils/auth.js';
import { generateTestReport } from '../utils/reporter.js';

// Custom Metrics
const availableAssessmentsLatency = new Trend('available_assessments_latency_ms');
const questionFetchLatency = new Trend('assessment_questions_latency_ms');
const attemptsLatency = new Trend('my_attempts_latency_ms');
const assessmentSuccessRate = new Rate('assessment_success_rate');

export const options = {
  ...getSelectedScenario(),
  thresholds: {
    ...GLOBAL_THRESHOLDS,
    available_assessments_latency_ms: ['p(95)<400'],
    assessment_questions_latency_ms: ['p(95)<500'],
    assessment_success_rate: ['rate>0.99'],
  },
};

export function setup() {
  validateEnvironmentSafety();
  console.log(`[SETUP] Authenticating student for Assessment Load Test...`);
  const token = login('aarav.patil@pvppcoe.ac.in', ENV.DEFAULT_TEST_PASSWORD);
  if (!token) {
    throw new Error('Authentication failed for assessment load test.');
  }

  // Find an available assessment ID from active database records
  let assessmentId = null;
  const res = http.get(`${ENV.BASE_URL}/assessments/available`, {
    headers: getStandardHeaders(token),
  });

  try {
    const list = res.json().data || [];
    if (list.length > 0 && list[0].id) {
      assessmentId = list[0].id;
    }
  } catch (_) {}

  return { token, assessmentId };
}

export default function (data) {
  const headers = getStandardHeaders(data.token);

  // 1. Fetch List of Available Assessments
  const availRes = http.get(`${ENV.BASE_URL}/assessments/available`, {
    headers,
    tags: { name: 'GET /assessments/available' },
  });
  availableAssessmentsLatency.add(availRes.timings.duration);

  const availOk = check(availRes, {
    'available assessments returned HTTP 200': (r) => r.status === 200,
    'available assessments response has success true': (r) => {
      try { return r.json().success === true; } catch (_) { return false; }
    },
    'available assessments data is an array': (r) => {
      try { return Array.isArray(r.json().data); } catch (_) { return false; }
    },
  });
  assessmentSuccessRate.add(availOk);

  // 2. Retrieve Specific Assessment Questions & Details (if an assessment exists)
  if (data.assessmentId) {
    const detailRes = http.get(`${ENV.BASE_URL}/assessments/${data.assessmentId}`, {
      headers,
      tags: { name: 'GET /assessments/:id' },
    });
    questionFetchLatency.add(detailRes.timings.duration);

    check(detailRes, {
      'assessment detail returned HTTP 200': (r) => r.status === 200,
      'assessment detail has success true': (r) => {
        try { return r.json().success === true; } catch (_) { return false; }
      },
      'assessment detail has valid ID': (r) => {
        try { return r.json().data && r.json().data.id === data.assessmentId; } catch (_) { return false; }
      },
    });
  }

  // 3. View Previous Attempts & Grades
  const attemptsRes = http.get(`${ENV.BASE_URL}/assessments/my-attempts`, {
    headers,
    tags: { name: 'GET /assessments/my-attempts' },
  });
  attemptsLatency.add(attemptsRes.timings.duration);

  check(attemptsRes, {
    'my-attempts returned HTTP 200': (r) => r.status === 200,
    'my-attempts payload is an array': (r) => {
      try { return r.json().success === true && Array.isArray(r.json().data); } catch (_) { return false; }
    },
  });

  sleep(Math.random() * (ENV.USER_THINK_TIME_MAX - ENV.USER_THINK_TIME_MIN) + ENV.USER_THINK_TIME_MIN);
}

export function handleSummary(data) {
  return generateTestReport(data, '05_assessment');
}
