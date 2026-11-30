/**
 * Test A: Login Load Testing
 *
 * Objective:
 * Measures TrainX authentication throughput, response latency, and failure rates under concurrent student logins.
 *
 * Strict Validation Rules:
 * 1. Valid login must return HTTP 200, success: true, and a non-empty JWT token string.
 * 2. Invalid login must return HTTP 401 and success: false. Any other status (200, 400, 500) fails the test.
 * 3. Uses k6 responseCallback: http.expectedStatuses(401) on intentional negative login tests so
 *    expected 401s do not falsely inflate the global http_req_failed metric.
 * 4. Session validation via /auth/me must return HTTP 200, success: true, and match the 'student' role.
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';
import { ENV, validateEnvironmentSafety, getStandardHeaders } from '../config/environments.js';
import { getSelectedScenario } from '../config/scenarios.js';
import { AUTH_THRESHOLDS } from '../config/thresholds.js';
import { generateTestReport } from '../utils/reporter.js';

// Custom Metrics
const validLoginSuccess = new Rate('valid_login_success_rate');
const invalidLoginHandled = new Rate('invalid_login_handled_rate');
const authMeDuration = new Trend('auth_me_latency_ms');

export const options = {
  ...getSelectedScenario(),
  thresholds: {
    ...AUTH_THRESHOLDS,
    valid_login_success_rate: ['rate>0.98'],
    invalid_login_handled_rate: ['rate>0.99'],
  },
};

export function setup() {
  validateEnvironmentSafety();
  console.log(`[SETUP] Initializing Login Load Test against: ${ENV.BASE_URL}`);
}

export default function () {
  const isInvalidAttempt = Math.random() < 0.10; // 10% intentional invalid credential tests

  if (isInvalidAttempt) {
    // Negative test: Invalid credentials must return exactly 401 with success: false
    const payload = JSON.stringify({
      email: 'aarav.patil@pvppcoe.ac.in',
      password: 'IncorrectPassword!999',
      rememberMe: false,
    });

    const res = http.post(`${ENV.BASE_URL}/auth/login-password`, payload, {
      headers: getStandardHeaders(),
      responseCallback: http.expectedStatuses(401), // Informs k6 that 401 is expected, preventing http_req_failed inflation
      tags: { name: 'POST /auth/login-password (Invalid)' },
    });

    const handled = check(res, {
      'invalid login rejected with HTTP 401': (r) => r.status === 401,
      'invalid login response body has success false': (r) => {
        try {
          const json = r.json();
          return json.success === false;
        } catch (_) {
          return false;
        }
      },
    });
    invalidLoginHandled.add(handled);

  } else {
    // Positive test: Valid login must return exactly 200 with JWT token
    const payload = JSON.stringify({
      email: 'aarav.patil@pvppcoe.ac.in',
      password: ENV.DEFAULT_TEST_PASSWORD,
      rememberMe: false,
    });

    const res = http.post(`${ENV.BASE_URL}/auth/login-password`, payload, {
      headers: getStandardHeaders(),
      responseCallback: http.expectedStatuses(200),
      tags: { name: 'POST /auth/login-password (Valid)' },
    });

    let token = null;
    const ok = check(res, {
      'login status exactly 200': (r) => r.status === 200,
      'login response has success true': (r) => {
        try { return r.json().success === true; } catch (_) { return false; }
      },
      'valid JWT token received in payload': (r) => {
        try {
          const json = r.json();
          if (json.success && json.data && typeof json.data.token === 'string' && json.data.token.length > 20) {
            token = json.data.token;
            return true;
          }
          return false;
        } catch (_) {
          return false;
        }
      },
    });
    validLoginSuccess.add(ok);

    // Verify session state using returned token
    if (token) {
      const meRes = http.get(`${ENV.BASE_URL}/auth/me`, {
        headers: getStandardHeaders(token),
        responseCallback: http.expectedStatuses(200),
        tags: { name: 'GET /auth/me' },
      });
      authMeDuration.add(meRes.timings.duration);

      check(meRes, {
        'auth/me returned HTTP 200': (r) => r.status === 200,
        'auth/me success is true': (r) => {
          try { return r.json().success === true; } catch (_) { return false; }
        },
        'user matches student role': (r) => {
          try {
            return r.json().data && r.json().data.role === 'student';
          } catch (_) {
            return false;
          }
        },
      });
    }
  }

  sleep(Math.random() * (ENV.USER_THINK_TIME_MAX - ENV.USER_THINK_TIME_MIN) + ENV.USER_THINK_TIME_MIN);
}

export function handleSummary(data) {
  return generateTestReport(data, '01_login_load');
}
