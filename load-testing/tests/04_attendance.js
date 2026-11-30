/**
 * Test D: Attendance Testing
 *
 * Objective:
 * Simulates high concurrency when students check attendance percentage, scan records, session logs, and leave statuses.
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
import { GLOBAL_THRESHOLDS } from '../config/thresholds.js';
import { login } from '../utils/auth.js';
import { generateTestReport } from '../utils/reporter.js';

// Custom Metrics
const attendanceSummaryLatency = new Trend('attendance_summary_latency_ms');
const attendanceHistoryLatency = new Trend('attendance_history_latency_ms');
const attendanceSuccessRate = new Rate('attendance_success_rate');

export const options = {
  ...getSelectedScenario(),
  thresholds: {
    ...GLOBAL_THRESHOLDS,
    attendance_summary_latency_ms: ['p(95)<450'],
    attendance_history_latency_ms: ['p(95)<500'],
    attendance_success_rate: ['rate>0.99'],
  },
};

export function setup() {
  validateEnvironmentSafety();
  console.log(`[SETUP] Authenticating student for Attendance Load Test...`);
  const token = login('aarav.patil@pvppcoe.ac.in', ENV.DEFAULT_TEST_PASSWORD);
  if (!token) {
    throw new Error('Authentication failed for attendance load test.');
  }
  return { token };
}

export default function (data) {
  const headers = getStandardHeaders(data.token);

  // 1. Overall Attendance Summary & Percentage
  const summaryRes = http.get(`${ENV.BASE_URL}/attendance/summary`, {
    headers,
    tags: { name: 'GET /attendance/summary' },
  });
  attendanceSummaryLatency.add(summaryRes.timings.duration);

  const summaryOk = check(summaryRes, {
    'summary returned HTTP 200': (r) => r.status === 200,
    'summary response has success true': (r) => {
      try { return r.json().success === true && typeof r.json().data === 'object'; } catch (_) { return false; }
    },
  });
  attendanceSuccessRate.add(summaryOk);

  // 2. Attendance History Records
  const historyRes = http.get(`${ENV.BASE_URL}/attendance/history`, {
    headers,
    tags: { name: 'GET /attendance/history' },
  });
  attendanceHistoryLatency.add(historyRes.timings.duration);
  check(historyRes, {
    'history returned HTTP 200': (r) => r.status === 200,
    'history payload is array': (r) => {
      try { return r.json().success === true && Array.isArray(r.json().data); } catch (_) { return false; }
    },
  });

  // 3. QR Code & Session Scans
  const scansRes = http.get(`${ENV.BASE_URL}/attendance/scans`, {
    headers,
    tags: { name: 'GET /attendance/scans' },
  });
  check(scansRes, {
    'scans returned HTTP 200': (r) => r.status === 200,
    'scans success is true': (r) => {
      try { return r.json().success === true; } catch (_) { return false; }
    },
  });

  // 4. Student Module Attendance View
  const studentAttRes = http.get(`${ENV.BASE_URL}/student/attendance`, {
    headers,
    tags: { name: 'GET /student/attendance' },
  });
  check(studentAttRes, {
    'student attendance returned HTTP 200': (r) => r.status === 200,
    'student attendance success is true': (r) => {
      try { return r.json().success === true; } catch (_) { return false; }
    },
  });

  sleep(Math.random() * (ENV.USER_THINK_TIME_MAX - ENV.USER_THINK_TIME_MIN) + ENV.USER_THINK_TIME_MIN);
}

export function handleSummary(data) {
  return generateTestReport(data, '04_attendance');
}
