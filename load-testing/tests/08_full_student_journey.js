/**
 * Test 08: Full Student End-to-End Concurrency Journey (400 Student Benchmark)
 *
 * Objective:
 * Represents the complete realistic workload when 400 students concurrently enter TrainX:
 * 1. Sign in & authenticate session.
 * 2. Load Dashboard, Batches & Notifications.
 * 3. Inspect Attendance percentage & daily scans.
 * 4. Browse Course Materials.
 * 5. Open Practice Problems & Coding tasks.
 * 6. Review Assessment schedules.
 *
 * Strict Validation Rules:
 * Every endpoint in every stage must return HTTP 200 with success: true.
 * Any 401, 403, 404, or 429 immediately flags a journey failure.
 */

import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';
import { ENV, validateEnvironmentSafety, getStandardHeaders } from '../config/environments.js';
import { getSelectedScenario } from '../config/scenarios.js';
import { GLOBAL_THRESHOLDS } from '../config/thresholds.js';
import { login } from '../utils/auth.js';
import { generateTestReport } from '../utils/reporter.js';

// Custom User Journey Metrics
const fullJourneyDuration = new Trend('full_student_journey_duration_ms');
const journeySuccessRate = new Rate('full_student_journey_success_rate');

export const options = {
  ...getSelectedScenario(),
  thresholds: {
    ...GLOBAL_THRESHOLDS,
    full_student_journey_duration_ms: ['p(95)<3000'],
    full_student_journey_success_rate: ['rate>0.98'],
  },
};

export function setup() {
  validateEnvironmentSafety();
  console.log(`[SETUP] Initializing 400-Student Journey Test against: ${ENV.BASE_URL}`);
  const token = login('aarav.patil@pvppcoe.ac.in', ENV.DEFAULT_TEST_PASSWORD);
  if (!token) {
    throw new Error('Authentication failed in setup for Full Student Journey.');
  }
  return { token };
}

export default function (data) {
  const startTime = Date.now();
  const headers = getStandardHeaders(data.token);
  let journeySuccess = true;

  // Phase 1: Dashboard Landing
  group('01_Student_Dashboard', () => {
    const r1 = http.get(`${ENV.BASE_URL}/student/dashboard`, { headers, tags: { name: 'GET /student/dashboard' } });
    const r2 = http.get(`${ENV.BASE_URL}/student/profile`, { headers, tags: { name: 'GET /student/profile' } });
    const r3 = http.get(`${ENV.BASE_URL}/student/batches`, { headers, tags: { name: 'GET /student/batches' } });

    const ok = check(r1, {
      'dashboard returned 200 with success true': (r) => {
        try { return r.status === 200 && r.json().success === true; } catch (_) { return false; }
      },
    }) && check(r2, {
      'profile returned 200 with success true': (r) => {
        try { return r.status === 200 && r.json().success === true; } catch (_) { return false; }
      },
    }) && check(r3, {
      'batches returned 200 with success true': (r) => {
        try { return r.status === 200 && r.json().success === true; } catch (_) { return false; }
      },
    });

    if (!ok) journeySuccess = false;
  });

  sleep(Math.random() * 2 + 1);

  // Phase 2: Attendance Verification
  group('02_Attendance_Inspection', () => {
    const r1 = http.get(`${ENV.BASE_URL}/attendance/summary`, { headers, tags: { name: 'GET /attendance/summary' } });
    const r2 = http.get(`${ENV.BASE_URL}/attendance/history`, { headers, tags: { name: 'GET /attendance/history' } });

    const ok = check(r1, {
      'att summary returned 200 with success true': (r) => {
        try { return r.status === 200 && r.json().success === true; } catch (_) { return false; }
      },
    }) && check(r2, {
      'att history returned 200 with success true': (r) => {
        try { return r.status === 200 && r.json().success === true; } catch (_) { return false; }
      },
    });

    if (!ok) journeySuccess = false;
  });

  sleep(Math.random() * 2 + 1);

  // Phase 3: Course Materials
  group('03_Study_Materials', () => {
    const r1 = http.get(`${ENV.BASE_URL}/student/materials`, { headers, tags: { name: 'GET /student/materials' } });
    const ok = check(r1, {
      'materials returned 200 with success true': (r) => {
        try { return r.status === 200 && r.json().success === true; } catch (_) { return false; }
      },
    });
    if (!ok) journeySuccess = false;
  });

  sleep(Math.random() * 2 + 1);

  // Phase 4: Coding Tasks & Problems
  group('04_Coding_Platform', () => {
    const r1 = http.get(`${ENV.BASE_URL}/student/practice-problems`, { headers, tags: { name: 'GET /student/practice-problems' } });
    const r2 = http.get(`${ENV.BASE_URL}/code/submissions/my`, { headers, tags: { name: 'GET /code/submissions/my' } });

    const ok = check(r1, {
      'problems returned 200 with success true': (r) => {
        try { return r.status === 200 && r.json().success === true; } catch (_) { return false; }
      },
    }) && check(r2, {
      'submissions returned 200 with success true': (r) => {
        try { return r.status === 200 && r.json().success === true; } catch (_) { return false; }
      },
    });

    if (!ok) journeySuccess = false;
  });

  sleep(Math.random() * 2 + 1);

  // Phase 5: Assessments
  group('05_Assessments', () => {
    const r1 = http.get(`${ENV.BASE_URL}/assessments/available`, { headers, tags: { name: 'GET /assessments/available' } });
    const r2 = http.get(`${ENV.BASE_URL}/assessments/my-attempts`, { headers, tags: { name: 'GET /assessments/my-attempts' } });

    const ok = check(r1, {
      'available assessments returned 200 with success true': (r) => {
        try { return r.status === 200 && r.json().success === true; } catch (_) { return false; }
      },
    }) && check(r2, {
      'my attempts returned 200 with success true': (r) => {
        try { return r.status === 200 && r.json().success === true; } catch (_) { return false; }
      },
    });

    if (!ok) journeySuccess = false;
  });

  const duration = Date.now() - startTime;
  fullJourneyDuration.add(duration);
  journeySuccessRate.add(journeySuccess);

  sleep(Math.random() * (ENV.USER_THINK_TIME_MAX - ENV.USER_THINK_TIME_MIN) + ENV.USER_THINK_TIME_MIN);
}

export function handleSummary(data) {
  return generateTestReport(data, '08_full_student_journey');
}
