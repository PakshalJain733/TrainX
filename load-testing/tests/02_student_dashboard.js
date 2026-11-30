/**
 * Test B: Student Dashboard Testing
 *
 * Objective:
 * Simulates up to 400 concurrent students accessing dashboard pages, metrics, batches, and personal profiles.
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
const dashboardDuration = new Trend('student_dashboard_latency_ms');
const batchesDuration = new Trend('student_batches_latency_ms');
const performanceDuration = new Trend('student_performance_latency_ms');
const dashboardSuccess = new Rate('dashboard_success_rate');

export const options = {
  ...getSelectedScenario(),
  thresholds: {
    ...DASHBOARD_THRESHOLDS,
    student_dashboard_latency_ms: ['p(95)<1000'],
    dashboard_success_rate: ['rate>0.99'],
  },
};

export function setup() {
  validateEnvironmentSafety();
  console.log(`[SETUP] Authenticating student account for Dashboard Load Test...`);
  const token = login('aarav.patil@pvppcoe.ac.in', ENV.DEFAULT_TEST_PASSWORD);
  if (!token) {
    throw new Error('Could not authenticate student account. Ensure backend is running and credentials exist.');
  }
  return { token };
}

export default function (data) {
  const headers = getStandardHeaders(data.token);

  // 1. Core Student Dashboard Metrics
  const dashRes = http.get(`${ENV.BASE_URL}/student/dashboard`, {
    headers,
    tags: { name: 'GET /student/dashboard' },
  });
  dashboardDuration.add(dashRes.timings.duration);

  const dashOk = check(dashRes, {
    'dashboard status exactly 200': (r) => r.status === 200,
    'dashboard returned success true with data object': (r) => {
      try {
        const json = r.json();
        return json.success === true && typeof json.data === 'object' && json.data !== null;
      } catch (_) {
        return false;
      }
    },
  });
  dashboardSuccess.add(dashOk);

  // 2. Student Profile Information
  const profileRes = http.get(`${ENV.BASE_URL}/student/profile`, {
    headers,
    tags: { name: 'GET /student/profile' },
  });
  check(profileRes, {
    'profile status exactly 200': (r) => r.status === 200,
    'profile success is true': (r) => {
      try { return r.json().success === true && typeof r.json().data === 'object'; } catch (_) { return false; }
    },
  });

  // 3. Batches Listing
  const batchesRes = http.get(`${ENV.BASE_URL}/student/batches`, {
    headers,
    tags: { name: 'GET /student/batches' },
  });
  batchesDuration.add(batchesRes.timings.duration);
  check(batchesRes, {
    'batches status exactly 200': (r) => r.status === 200,
    'batches payload is array': (r) => {
      try { return r.json().success === true && Array.isArray(r.json().data); } catch (_) { return false; }
    },
  });

  // 4. Performance & Analytics Summary
  const perfRes = http.get(`${ENV.BASE_URL}/student/performance`, {
    headers,
    tags: { name: 'GET /student/performance' },
  });
  performanceDuration.add(perfRes.timings.duration);
  check(perfRes, {
    'performance status exactly 200': (r) => r.status === 200,
    'performance success is true': (r) => {
      try { return r.json().success === true; } catch (_) { return false; }
    },
  });

  // 5. Notifications
  const notifRes = http.get(`${ENV.BASE_URL}/student/notifications`, {
    headers,
    tags: { name: 'GET /student/notifications' },
  });
  check(notifRes, {
    'notifications status exactly 200': (r) => r.status === 200,
    'notifications payload is array': (r) => {
      try { return r.json().success === true && Array.isArray(r.json().data); } catch (_) { return false; }
    },
  });

  sleep(Math.random() * (ENV.USER_THINK_TIME_MAX - ENV.USER_THINK_TIME_MIN) + ENV.USER_THINK_TIME_MIN);
}

export function handleSummary(data) {
  return generateTestReport(data, '02_student_dashboard');
}
