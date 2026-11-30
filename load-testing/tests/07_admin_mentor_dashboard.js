/**
 * Test G: Admin and Mentor Dashboard Testing
 *
 * Objective:
 * Simulates institutional administrators and faculty mentors monitoring student batches,
 * viewing roster statistics, reports, and real-time performance analytics while 400 students are active.
 *
 * Strict Validation Rules:
 * Every endpoint must return HTTP 200 and success: true with appropriate data structures.
 * 401, 403, 404, or 429 strictly fail the test.
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';
import { ENV, validateEnvironmentSafety, getStandardHeaders } from '../config/environments.js';
import { getSelectedScenario } from '../config/scenarios.js';
import { DASHBOARD_THRESHOLDS } from '../config/thresholds.js';
import { login } from '../utils/auth.js';
import { generateTestReport } from '../utils/reporter.js';

// Custom Metrics
const adminStatsDuration = new Trend('admin_stats_latency_ms');
const adminUsersDuration = new Trend('admin_users_latency_ms');
const adminPerformanceDuration = new Trend('admin_performance_latency_ms');
const mentorBatchesDuration = new Trend('mentor_batches_latency_ms');
const adminSuccessRate = new Rate('admin_mentor_success_rate');

export const options = {
  ...getSelectedScenario(),
  thresholds: {
    ...DASHBOARD_THRESHOLDS,
    admin_stats_latency_ms: ['p(95)<700'],
    admin_users_latency_ms: ['p(95)<800'],
    admin_mentor_success_rate: ['rate>0.99'],
  },
};

export function setup() {
  validateEnvironmentSafety();
  console.log(`[SETUP] Authenticating Admin credentials for staff dashboard load test...`);

  // Use Super Admin or College Admin account
  const adminToken = login('admin@trainingportal.com', ENV.DEFAULT_TEST_PASSWORD) ||
                     login('rahul12@kjs12.ac.in', ENV.DEFAULT_TEST_PASSWORD);

  if (!adminToken) {
    throw new Error('Could not authenticate admin account. Check Backend/.env and local database.');
  }

  return { adminToken };
}

export default function (data) {
  const headers = getStandardHeaders(data.adminToken);

  // 1. Core Administrator High-Level Statistics
  const statsRes = http.get(`${ENV.BASE_URL}/admin/stats`, {
    headers,
    tags: { name: 'GET /admin/stats' },
  });
  adminStatsDuration.add(statsRes.timings.duration);

  const statsOk = check(statsRes, {
    'admin stats returned HTTP 200': (r) => r.status === 200,
    'admin stats response has success true': (r) => {
      try { return r.json().success === true && typeof r.json().data === 'object'; } catch (_) { return false; }
    },
  });
  adminSuccessRate.add(statsOk);

  // 2. Admin User Directory & Filtering
  const usersRes = http.get(`${ENV.BASE_URL}/admin/users?page=1&limit=25`, {
    headers,
    tags: { name: 'GET /admin/users' },
  });
  adminUsersDuration.add(usersRes.timings.duration);

  check(usersRes, {
    'admin users returned HTTP 200': (r) => r.status === 200,
    'admin users payload has user list': (r) => {
      try {
        const json = r.json();
        return json.success === true && (Array.isArray(json.data?.users) || Array.isArray(json.data));
      } catch (_) {
        return false;
      }
    },
  });

  // 3. Admin Institution Performance Aggregates
  const perfRes = http.get(`${ENV.BASE_URL}/admin/performance`, {
    headers,
    tags: { name: 'GET /admin/performance' },
  });
  adminPerformanceDuration.add(perfRes.timings.duration);

  check(perfRes, {
    'admin performance returned HTTP 200': (r) => r.status === 200,
    'admin performance has success true': (r) => {
      try { return r.json().success === true; } catch (_) { return false; }
    },
  });

  // 4. Batch Rosters
  const batchesRes = http.get(`${ENV.BASE_URL}/batches`, {
    headers,
    tags: { name: 'GET /batches' },
  });
  mentorBatchesDuration.add(batchesRes.timings.duration);

  check(batchesRes, {
    'batches returned HTTP 200': (r) => r.status === 200,
    'batches payload is an array': (r) => {
      try { return r.json().success === true && Array.isArray(r.json().data); } catch (_) { return false; }
    },
  });

  sleep(Math.random() * (ENV.USER_THINK_TIME_MAX - ENV.USER_THINK_TIME_MIN) + ENV.USER_THINK_TIME_MIN);
}

export function handleSummary(data) {
  return generateTestReport(data, '07_admin_mentor_dashboard');
}
