/**
 * TrainX Load Testing - Authentication Helper
 *
 * Safe Authentication Rules:
 * 1. Uses /auth/login-password to avoid sending real transactional OTP emails (e.g. Brevo/SMTP).
 * 2. Caches and returns Bearer tokens for authenticated module testing.
 * 3. Supports test user pooling for realistic multi-user simulation.
 */

import http from 'k6/http';
import { check } from 'k6';
import { ENV, getStandardHeaders } from '../config/environments.js';

/**
 * Authenticates a single user with email and password.
 * Returns JWT token string or null on failure.
 */
export function login(email, password = ENV.DEFAULT_TEST_PASSWORD) {
  const url = `${ENV.BASE_URL}/auth/login-password`;
  const payload = JSON.stringify({
    email: email.trim().toLowerCase(),
    password: password,
    rememberMe: false,
  });

  const params = {
    headers: getStandardHeaders(),
    timeout: ENV.TIMEOUT,
    tags: { name: 'POST /auth/login-password' },
  };

  const res = http.post(url, payload, params);

  const isSuccess = check(res, {
    'login status 200': (r) => r.status === 200,
    'has token in response': (r) => {
      try {
        const json = r.json();
        return Boolean(json.success && json.data && json.data.token);
      } catch (_) {
        return false;
      }
    },
  });

  if (isSuccess) {
    try {
      return res.json().data.token;
    } catch (_) {
      return null;
    }
  }

  return null;
}

/**
 * Quick token check / validation using /auth/me
 */
export function verifySession(token) {
  if (!token) return false;
  const url = `${ENV.BASE_URL}/auth/me`;
  const params = {
    headers: getStandardHeaders(token),
    timeout: ENV.TIMEOUT,
    tags: { name: 'GET /auth/me' },
  };

  const res = http.get(url, params);
  return check(res, {
    'auth/me status 200': (r) => r.status === 200,
  });
}
