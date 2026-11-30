/**
 * TrainX Load Testing - Performance Thresholds & SLA Criteria
 *
 * Formal Performance SLA Gates:
 * 1. Global API error rate: < 1% (99%+ success rate)
 * 2. Global p95 latency:    < 500ms
 * 3. Global p99 latency:    < 1200ms
 * 4. Dashboard p95 latency: < 1000ms (1.0s)
 * 5. Auth Login p95:        < 800ms (due to bcrypt computation)
 */

export const GLOBAL_THRESHOLDS = {
  // HTTP failure rate must stay under 1%
  http_req_failed: ['rate<0.01'],

  // 95% of all requests must complete within 500ms; 90% within 350ms
  http_req_duration: [
    'p(90)<350',
    'p(95)<500',
    'p(99)<1200',
  ],
};

export const DASHBOARD_THRESHOLDS = {
  http_req_failed: ['rate<0.01'],
  http_req_duration: [
    'p(90)<700',
    'p(95)<1000', // Dashboard SLA: p95 < 1s
  ],
};

export const AUTH_THRESHOLDS = {
  http_req_failed: ['rate<0.01'],
  http_req_duration: [
    'p(90)<600',
    'p(95)<800', // Bcrypt password hashing requires CPU time
  ],
};

export const CODING_THRESHOLDS = {
  http_req_failed: ['rate<0.02'], // Allow up to 2% under peak docker load
  http_req_duration: [
    'p(95)<2500', // Code execution container spinning allowance
  ],
};
