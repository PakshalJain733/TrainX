/**
 * Test C: Study Materials Testing
 *
 * Objective:
 * Simulates multiple students concurrently listing course materials and streaming/downloading document PDFs.
 *
 * Strict Validation Rules:
 * 1. GET /student/materials must return HTTP 200, success: true, and an array of materials.
 * 2. If a valid uploaded document exists, downloading it via /uploads/:filename must return HTTP 200 and a non-empty body.
 * 3. 401, 403, 404, or 429 strictly fail the test.
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { ENV, validateEnvironmentSafety, getStandardHeaders } from '../config/environments.js';
import { getSelectedScenario } from '../config/scenarios.js';
import { GLOBAL_THRESHOLDS } from '../config/thresholds.js';
import { login } from '../utils/auth.js';
import { generateTestReport } from '../utils/reporter.js';

// Custom Metrics
const materialListDuration = new Trend('materials_list_duration_ms');
const docDownloadDuration = new Trend('doc_download_duration_ms');
const downloadBytes = new Counter('downloaded_bytes_total');
const downloadSuccessRate = new Rate('download_success_rate');

export const options = {
  ...getSelectedScenario(),
  thresholds: {
    ...GLOBAL_THRESHOLDS,
    materials_list_duration_ms: ['p(95)<400'],
    doc_download_duration_ms: ['p(95)<1500'],
    download_success_rate: ['rate>0.98'],
  },
};

export function setup() {
  validateEnvironmentSafety();
  console.log(`[SETUP] Authenticating student for Study Materials Load Test...`);
  const token = login('aarav.patil@pvppcoe.ac.in', ENV.DEFAULT_TEST_PASSWORD);
  if (!token) {
    throw new Error('Authentication failed for study materials load test.');
  }

  // Probe available materials to extract a real uploaded filename if present
  let sampleFilename = null;
  const probeRes = http.get(`${ENV.BASE_URL}/student/materials`, {
    headers: getStandardHeaders(token),
  });

  try {
    const list = probeRes.json().data || [];
    for (const item of list) {
      const urlCandidate = item.file_url || item.document_url || item.file_path;
      if (urlCandidate && typeof urlCandidate === 'string' && urlCandidate.length > 0) {
        const parts = urlCandidate.split('/');
        sampleFilename = parts[parts.length - 1];
        break;
      }
    }
  } catch (_) {}

  return { token, sampleFilename };
}

export default function (data) {
  const headers = getStandardHeaders(data.token);

  // 1. Fetch Materials Listing
  const listRes = http.get(`${ENV.BASE_URL}/student/materials`, {
    headers,
    tags: { name: 'GET /student/materials' },
  });
  materialListDuration.add(listRes.timings.duration);

  const listOk = check(listRes, {
    'materials list returned HTTP 200': (r) => r.status === 200,
    'materials response has success true': (r) => {
      try { return r.json().success === true; } catch (_) { return false; }
    },
    'materials data is an array': (r) => {
      try { return Array.isArray(r.json().data); } catch (_) { return false; }
    },
  });
  downloadSuccessRate.add(listOk);

  // 2. Download Real Uploaded File (if present in database)
  if (data.sampleFilename) {
    const downloadUrl = `${ENV.BASE_URL.replace('/api/v1', '')}/uploads/${data.sampleFilename}`;
    const fileRes = http.get(downloadUrl, {
      headers: { 'Accept': 'application/pdf,application/octet-stream,*/*' },
      tags: { name: 'GET /uploads/:filename' },
    });
    docDownloadDuration.add(fileRes.timings.duration);

    check(fileRes, {
      'file download returned HTTP 200': (r) => r.status === 200,
      'downloaded file body is non-empty': (r) => Boolean(r.body && r.body.length > 0),
    });

    if (fileRes.body) {
      downloadBytes.add(fileRes.body.length);
    }
  }

  sleep(Math.random() * (ENV.USER_THINK_TIME_MAX - ENV.USER_THINK_TIME_MIN) + ENV.USER_THINK_TIME_MIN);
}

export function handleSummary(data) {
  return generateTestReport(data, '03_study_materials');
}
