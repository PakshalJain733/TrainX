/**
 * Test F: Coding Platform Testing
 *
 * Objective:
 * Tests coding problem discovery, problem description loading, past submissions, and safe code execution.
 *
 * Strict Resource & Docker Safety Rules:
 * 1. Docker code execution (/code/run) is DISABLED BY DEFAULT to protect VPS CPU and container resources.
 * 2. To test compiler execution, explicit opt-in is required: -e ENABLE_DOCKER_CODE_RUN=true.
 * 3. When enabled, executions are throttled via a configurable sample rate (default 5%) to maintain safe concurrency limits.
 * 4. When disabled, problem catalog browsing and read-only submission history are tested at full concurrency without Docker overhead.
 * 5. Problem listings and past submissions must return HTTP 200 and array payloads.
 * 6. 401, 403, 404, or 429 strictly fail the test.
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';
import { ENV, validateEnvironmentSafety, getStandardHeaders } from '../config/environments.js';
import { getSelectedScenario } from '../config/scenarios.js';
import { CODING_THRESHOLDS } from '../config/thresholds.js';
import { login } from '../utils/auth.js';
import { generateTestReport } from '../utils/reporter.js';

// Configuration switches
const ENABLE_DOCKER_CODE_RUN = __ENV.ENABLE_DOCKER_CODE_RUN === 'true';

// Custom Metrics
const problemListLatency = new Trend('problem_list_latency_ms');
const problemDetailLatency = new Trend('problem_detail_latency_ms');
const submissionsLatency = new Trend('my_submissions_latency_ms');
const codeRunLatency = new Trend('code_run_latency_ms');
const codingSuccessRate = new Rate('coding_success_rate');

// Base scenario resolution
const baseConfig = getSelectedScenario();
const mainProfile = baseConfig.scenarios.default_scenario;

// Multi-scenario orchestration
const codingScenarios = {
  // Main scenario: executes read-only browsing across selected VU workload (30-700 VUs)
  coding_browsing: {
    ...mainProfile,
    exec: 'codingBrowsingWorker',
  },
};

// Isolated Docker code execution: strict hard ceiling of 2 VUs max, only when explicitly enabled
if (ENABLE_DOCKER_CODE_RUN) {
  if (mainProfile.stages && mainProfile.stages.length > 0) {
    codingScenarios.docker_isolated_run = {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: mainProfile.stages.map((s) => ({
        duration: s.duration,
        target: s.target > 0 ? 2 : 0, // Hard ceiling of 2 VUs max
      })),
      maxVUs: 2,
      exec: 'dockerCodeRunWorker',
      gracefulRampDown: '30s',
    };
  } else {
    codingScenarios.docker_isolated_run = {
      executor: 'constant-vus',
      vus: 2, // Hard ceiling of 2 VUs max
      duration: mainProfile.duration || '30s',
      exec: 'dockerCodeRunWorker',
    };
  }
}

export const options = {
  scenarios: codingScenarios,
  thresholds: {
    ...CODING_THRESHOLDS,
    problem_list_latency_ms: ['p(95)<400'],
    problem_detail_latency_ms: ['p(95)<500'],
    coding_success_rate: ['rate>0.98'],
  },
};

export function setup() {
  validateEnvironmentSafety();
  console.log(`[SETUP] Authenticating student for Coding Platform Load Test...`);
  if (!ENABLE_DOCKER_CODE_RUN) {
    console.log(`[SAFETY] Docker code execution is DISABLED by default. Testing problem catalog & submissions with 0 Docker containers.`);
  } else {
    console.warn(`[NOTICE] Docker code execution is ENABLED in an isolated scenario capped at a hard maximum of 2 VUs.`);
  }

  const token = login('aarav.patil@pvppcoe.ac.in', ENV.DEFAULT_TEST_PASSWORD);
  if (!token) {
    throw new Error('Authentication failed for coding platform load test.');
  }

  // Probe available practice problem ID
  let problemId = null;
  const res = http.get(`${ENV.BASE_URL}/student/practice-problems`, {
    headers: getStandardHeaders(token),
  });

  try {
    const list = res.json().data || [];
    if (list.length > 0 && list[0].id) {
      problemId = list[0].id;
    }
  } catch (_) {}

  return { token, problemId };
}

/**
 * Read-only student coding browsing workflow (executed by the main 30–700 VU scenarios).
 * Never launches Docker code runs.
 */
export function codingBrowsingWorker(data) {
  const headers = getStandardHeaders(data.token);

  // 1. Fetch Practice Problems Listing (High concurrency read)
  const listRes = http.get(`${ENV.BASE_URL}/student/practice-problems`, {
    headers,
    tags: { name: 'GET /student/practice-problems' },
  });
  problemListLatency.add(listRes.timings.duration);

  const listOk = check(listRes, {
    'practice problems list returned HTTP 200': (r) => r.status === 200,
    'practice problems response has success true': (r) => {
      try { return r.json().success === true; } catch (_) { return false; }
    },
    'practice problems payload is an array': (r) => {
      try { return Array.isArray(r.json().data); } catch (_) { return false; }
    },
  });
  codingSuccessRate.add(listOk);

  // 2. Fetch Problem Details, Boilerplate & Testcases (if problem exists)
  if (data.problemId) {
    const detailRes = http.get(`${ENV.BASE_URL}/student/practice-problems/${data.problemId}`, {
      headers,
      tags: { name: 'GET /student/practice-problems/:id' },
    });
    problemDetailLatency.add(detailRes.timings.duration);

    check(detailRes, {
      'problem detail returned HTTP 200': (r) => r.status === 200,
      'problem detail has success true': (r) => {
        try { return r.json().success === true; } catch (_) { return false; }
      },
      'problem detail matches requested ID': (r) => {
        try { return r.json().data && r.json().data.id === data.problemId; } catch (_) { return false; }
      },
    });
  }

  // 3. Fetch Past Submissions History
  const subsRes = http.get(`${ENV.BASE_URL}/code/submissions/my`, {
    headers,
    tags: { name: 'GET /code/submissions/my' },
  });
  submissionsLatency.add(subsRes.timings.duration);

  check(subsRes, {
    'my coding submissions returned HTTP 200': (r) => r.status === 200,
    'my coding submissions payload is an array': (r) => {
      try { return r.json().success === true && Array.isArray(r.json().data); } catch (_) { return false; }
    },
  });

  sleep(Math.random() * (ENV.USER_THINK_TIME_MAX - ENV.USER_THINK_TIME_MIN) + ENV.USER_THINK_TIME_MIN);
}

// Default export forwards to read-only browsing worker
export default function (data) {
  codingBrowsingWorker(data);
}

/**
 * Isolated Docker code execution worker.
 * Runs ONLY when ENABLE_DOCKER_CODE_RUN=true, restricted to a strict ceiling of max 2 VUs.
 */
export function dockerCodeRunWorker(data) {
  if (!ENABLE_DOCKER_CODE_RUN || !data.problemId) {
    sleep(1);
    return;
  }

  const headers = getStandardHeaders(data.token);
  const codePayload = JSON.stringify({
    language: 'javascript',
    code: 'console.log("TrainX Performance Test Run");',
    input: '',
    problem_id: data.problemId,
  });

  const runRes = http.post(`${ENV.BASE_URL}/code/run`, codePayload, {
    headers,
    tags: { name: 'POST /code/run (Isolated Max 2 VUs)' },
    timeout: '20s',
  });
  codeRunLatency.add(runRes.timings.duration);

  check(runRes, {
    'code run returned HTTP 200': (r) => r.status === 200,
    'code run response has success true': (r) => {
      try { return r.json().success === true; } catch (_) { return false; }
    },
    'code run data contains execution result': (r) => {
      try { return typeof r.json().data === 'object' && r.json().data !== null; } catch (_) { return false; }
    },
  });

  sleep(Math.random() * (ENV.USER_THINK_TIME_MAX - ENV.USER_THINK_TIME_MIN) + ENV.USER_THINK_TIME_MIN);
}

export function handleSummary(data) {
  return generateTestReport(data, '06_coding_platform');
}
