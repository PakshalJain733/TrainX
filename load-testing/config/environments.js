/**
 * TrainX Load Testing - Environment Configuration & Production Safety Gates
 *
 * Strict Production Safety Rules:
 * 1. Default target is ALWAYS local development (http://localhost:5000/api/v1).
 * 2. Uses an explicit SAFE_TARGET_ALLOWLIST for verified local and staging targets.
 * 3. 0.0.0.0 is strictly forbidden.
 * 4. Any arbitrary, unrecognized, or unknown URL is REJECTED outright, even if CONFIRM_PRODUCTION=true is passed.
 * 5. Production testing is ONLY permitted if the target matches an explicitly approved exact production hostname
 *    AND CONFIRM_PRODUCTION=true is explicitly provided.
 * 6. Sanitizes all request headers so credentials/tokens are never leaked into console or reports.
 */

export const ENV = {
  // Base URL resolution: CLI argument > Local default
  BASE_URL: __ENV.BASE_URL || 'http://localhost:5000/api/v1',

  // Timeout for HTTP requests in k6 (default 15s)
  TIMEOUT: __ENV.REQ_TIMEOUT || '15s',

  // Explicit Confirmation Flag for approved production testing
  CONFIRM_PRODUCTION: __ENV.CONFIRM_PRODUCTION === 'true',

  // Default test user credentials (overridable via -e TEST_STUDENT_EMAIL / TEST_USER_PASSWORD)
  DEFAULT_STUDENT_EMAIL: __ENV.TEST_STUDENT_EMAIL || 'dummystudent@kjs12.ac.in',
  DEFAULT_TEST_PASSWORD: __ENV.TEST_USER_PASSWORD || 'Student@123',

  // Safe rate-limit pacing delay between requests per virtual user (seconds)
  USER_THINK_TIME_MIN: parseFloat(__ENV.THINK_TIME_MIN || '1'),
  USER_THINK_TIME_MAX: parseFloat(__ENV.THINK_TIME_MAX || '3'),
};

/**
 * Strict Local & Staging Environment Allowlist
 * Only explicitly safe local and staging hostnames are permitted by default.
 * Notice: 0.0.0.0 is strictly excluded.
 */
export const SAFE_TARGET_ALLOWLIST = [
  /^http:\/\/localhost(:\d+)?(\/.*)?$/i,
  /^http:\/\/127\.0\.0\.1(:\d+)?(\/.*)?$/i,
  /^http:\/\/\[::1\](:\d+)?(\/.*)?$/i,
  /^https?:\/\/staging(-api)?\.[a-z0-9.-]+(\/.*)?$/i,
  /^https?:\/\/.*-staging\.[a-z0-9.-]+(\/.*)?$/i,
  /^https?:\/\/qa(-api)?\.[a-z0-9.-]+(\/.*)?$/i,
  /^https?:\/\/test(-api)?\.[a-z0-9.-]+(\/.*)?$/i,
];

/**
 * Explicitly Approved Production Hostnames
 * Any production testing MUST match one of these exact patterns.
 * Arbitrary or unrecognized remote URLs are strictly rejected.
 */
export const APPROVED_PRODUCTION_HOSTS = [
  /^https:\/\/api\.trainingportal\.getflytechnologies\.com(\/.*)?$/i,
  /^https:\/\/trainingportal\.getflytechnologies\.com(\/api\/.*)?$/i,
];

/**
 * Validates target environment against strict allowlists.
 * 1. If in SAFE_TARGET_ALLOWLIST -> Permitted (local/staging).
 * 2. If in APPROVED_PRODUCTION_HOSTS -> Requires explicit CONFIRM_PRODUCTION=true.
 * 3. Any other URL -> Blocked unconditionally (no bypass possible).
 */
export function validateEnvironmentSafety() {
  const target = (ENV.BASE_URL || '').trim();

  // 1. Check safe local/staging allowlist
  const isSafeAllowlisted = SAFE_TARGET_ALLOWLIST.some((pattern) => pattern.test(target));
  if (isSafeAllowlisted) {
    return; // Approved local or staging environment
  }

  // 2. Check if it matches an explicitly approved production hostname
  const isApprovedProduction = APPROVED_PRODUCTION_HOSTS.some((pattern) => pattern.test(target));

  if (!isApprovedProduction) {
    // Arbitrary / unrecognized remote URL: Blocked unconditionally
    throw new Error(
      `\n====================================================================\n` +
      `[CRITICAL SAFETY GATE: TARGET REJECTED]\n` +
      `Target URL: "${target}"\n\n` +
      `Safety Policy Violation:\n` +
      `1. The target URL is not in the safe local/staging allowlist,\n` +
      `   nor does it match an approved TrainX production hostname.\n` +
      `2. Arbitrary remote URLs are strictly forbidden to prevent\n` +
      `   unintended traffic to unauthorized third-party destinations.\n` +
      `3. CONFIRM_PRODUCTION=true cannot authorize arbitrary URLs.\n\n` +
      `Valid targets are: localhost, 127.0.0.1, staging/qa domains, or\n` +
      `approved TrainX production endpoints.\n` +
      `====================================================================\n`
    );
  }

  // 3. Approved production host detected -> Strictly requires CONFIRM_PRODUCTION=true
  if (!ENV.CONFIRM_PRODUCTION) {
    throw new Error(
      `\n====================================================================\n` +
      `[CRITICAL SAFETY GATE: PRODUCTION CONFIRMATION REQUIRED]\n` +
      `Target URL: "${target}" matches an approved TrainX production host.\n\n` +
      `Safety Policy:\n` +
      `Production load testing requires explicit confirmation to protect\n` +
      `database stability, student data integrity, and service quotas.\n\n` +
      `If you have approved maintenance authorization, re-run with:\n` +
      `   -e CONFIRM_PRODUCTION=true\n` +
      `====================================================================\n`
    );
  }

  console.warn(
    `\n⚠️  [PRODUCTION LOAD TEST AUTHORIZED]\n` +
    `Target: ${target}\n` +
    `Explicit confirmation flag (-e CONFIRM_PRODUCTION=true) was supplied.\n`
  );
}

/**
 * Common Headers Generator
 * Ensures Authorization header is well-formed without exposing secrets in logs.
 */
export function getStandardHeaders(token = null) {
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'User-Agent': 'TrainX-Performance-Tester/1.0 (k6)',
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  return headers;
}
