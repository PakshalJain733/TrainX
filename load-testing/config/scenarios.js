/**
 * TrainX Load Testing - Workload Scenarios
 *
 * Supports 7 standard performance testing profiles:
 * 1. baseline_30     - 30 Virtual Users (Smoke/Baseline verification)
 * 2. initial_100     - 100 Virtual Users (Initial load)
 * 3. medium_200      - 200 Virtual Users (50% expected peak)
 * 4. expected_400    - 400 Virtual Users (Target student onboarding peak)
 * 5. capacity_500    - 500 Virtual Users (Capacity boundary test)
 * 6. stress_700      - 700 Virtual Users (Breaking point / stress test)
 * 7. spike_400       - Sudden burst to 400 VUs within 30 seconds
 */

export const SCENARIO_PROFILES = {
  // Baseline Test: 30 VUs
  baseline_30: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '30s', target: 30 },
      { duration: '3m', target: 30 },
      { duration: '30s', target: 0 },
    ],
    gracefulRampDown: '30s',
  },

  // Initial Load Test: 100 VUs
  initial_100: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '1m', target: 50 },
      { duration: '2m', target: 100 },
      { duration: '5m', target: 100 },
      { duration: '1m', target: 0 },
    ],
    gracefulRampDown: '30s',
  },

  // Medium Load Test: 200 VUs
  medium_200: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '2m', target: 100 },
      { duration: '2m', target: 200 },
      { duration: '5m', target: 200 },
      { duration: '1m', target: 0 },
    ],
    gracefulRampDown: '30s',
  },

  // Expected Peak Load Test: 400 VUs (Core onboarding benchmark)
  expected_400: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '2m', target: 150 },
      { duration: '3m', target: 300 },
      { duration: '2m', target: 400 },
      { duration: '7m', target: 400 }, // Sustained target load
      { duration: '2m', target: 0 },
    ],
    gracefulRampDown: '45s',
  },

  // Capacity Test: 500 VUs
  capacity_500: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '2m', target: 200 },
      { duration: '3m', target: 400 },
      { duration: '2m', target: 500 },
      { duration: '5m', target: 500 },
      { duration: '2m', target: 0 },
    ],
    gracefulRampDown: '45s',
  },

  // Stress Test: 700 VUs (Push system beyond capacity to measure degradation)
  stress_700: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '3m', target: 300 },
      { duration: '3m', target: 500 },
      { duration: '3m', target: 700 },
      { duration: '5m', target: 700 }, // Sustained maximum stress
      { duration: '2m', target: 0 },
    ],
    gracefulRampDown: '1m',
  },

  // Spike Test: Sudden surge to 400 VUs
  spike_400: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '10s', target: 20 },   // Normal trickle
      { duration: '30s', target: 400 },  // Instant spike
      { duration: '3m', target: 400 },   // Hold spike
      { duration: '30s', target: 20 },   // Rapid drop-off
      { duration: '30s', target: 0 },
    ],
    gracefulRampDown: '30s',
  },

  // Quick Sanity Check: 5 VUs for 30s (for local script verification)
  sanity_quick: {
    executor: 'constant-vus',
    vus: 5,
    duration: '30s',
  },
};

/**
 * Resolves the chosen scenario from environment flag or default.
 * Usage: k6 run -e SCENARIO=expected_400 script.js
 */
export function getSelectedScenario() {
  const chosen = (__ENV.SCENARIO || 'baseline_30').toLowerCase();
  const profile = SCENARIO_PROFILES[chosen] || SCENARIO_PROFILES.baseline_30;
  return {
    scenarios: {
      default_scenario: profile,
    },
  };
}
