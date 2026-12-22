import fs from 'node:fs';
import { chromium } from 'playwright';

const credPath = 'C:\\Users\\paksh\\.gemini\\antigravity\\brain\\53a9059c-122e-40ae-b6d5-a561cf6af93e\\scratch\\m6_local_dev_credentials.txt';
const credText = fs.readFileSync(credPath, 'utf8');
const pwdMatch = credText.match(/Shared password for all m6\.\*@test\.local accounts:\s*(\S+)/);
if (!pwdMatch) throw new Error('Could not read local test password from scratch file');
const PASSWORD = pwdMatch[1];

const BASE = 'http://localhost:5173';
const roles = [
  {
    name: 'Trainer',
    email: 'm6.trainer@test.local',
    expectedHome: '/trainer',
    routes: ['/trainer', '/trainer/batches', '/trainer/tasks', '/trainer/submissions', '/trainer/leaderboard', '/trainer/profile', '/trainer/notifications', '/trainer/help'],
    forbidden: ['/admin', '/super-admin'],
    mustSeeOnBatches: ['M6 Test Batch'],
    mustNotSee: ['Dummy Student', 'kj somiya'],
  },
  {
    name: 'Coordinator',
    email: 'm6.coordinator@test.local',
    expectedHome: '/coordinator',
    routes: ['/coordinator', '/coordinator/batches', '/coordinator/students', '/coordinator/mentors', '/coordinator/attendance', '/coordinator/performances', '/coordinator/leaderboard', '/coordinator/improvement', '/coordinator/requests', '/coordinator/broadcast', '/coordinator/help', '/coordinator/profile'],
    forbidden: ['/admin', '/super-admin'],
    mustSeeOnBatches: ['M6 Test Batch'],
    mustNotSee: ['Dummy Student', 'kj somiya'],
  },
  {
    name: 'Mentor',
    email: 'm6.mentor@test.local',
    expectedHome: '/mentor',
    routes: ['/mentor', '/mentor/attendance', '/mentor/batches', '/mentor/students', '/mentor/broadcast', '/mentor/coding-practice', '/mentor/quizzes', '/mentor/study-material', '/mentor/roadmaps', '/mentor/performance', '/mentor/skill-gaps', '/mentor/leaderboard', '/mentor/weekly-reports', '/mentor/defaulters', '/mentor/help', '/mentor/profile'],
    forbidden: ['/admin', '/super-admin'],
    mustSeeOnBatches: ['M6 Test Batch'],
    mustNotSee: ['Dummy Student', 'kj somiya'],
  },
];

const browser = await chromium.launch({ headless: true });
const report = [];

try {
  for (const r of roles) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const consoleErrors = [];
    const failedReqs = [];
    let currentRoute = '/';

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[${currentRoute}] ${msg.text().slice(0, 160)}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && res.url().includes('/api/')) {
        const cleanUrl = res.url().replace(BASE, '').split('?')[0];
        failedReqs.push(`[${currentRoute}] ${res.status()} ${res.request().method()} ${cleanUrl}`);
      }
    });

    // Normal login through UI
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    await page.fill('input[type="email"], input#email, input[name="email"]', r.email);
    await page.fill('input[type="password"], input#password, input[name="password"]', PASSWORD);
    await Promise.all([
      page.waitForURL((url) => url.pathname.startsWith(r.expectedHome), { timeout: 15000 }),
      page.click('button[type="submit"]'),
    ]);
    await page.waitForTimeout(800);
    const loginPath = new URL(page.url()).pathname;

    const routeResults = [];
    let tenantLeakFound = [];
    let expectedDataFound = false;

    for (const rt of r.routes) {
      currentRoute = rt;
      const errStart = consoleErrors.length;
      const reqStart = failedReqs.length;
      await page.goto(BASE + rt, { waitUntil: 'networkidle', timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(600);
      const finalPath = new URL(page.url()).pathname;
      const bodyText = (await page.textContent('body')) || '';
      if (rt.endsWith('/batches') && r.mustSeeOnBatches.some((s) => bodyText.includes(s))) {
        expectedDataFound = true;
      }
      for (const bad of r.mustNotSee) {
        if (bodyText.toLowerCase().includes(bad.toLowerCase())) {
          tenantLeakFound.push(`${rt}: saw "${bad}"`);
        }
      }
      routeResults.push({
        route: rt,
        finalPath,
        ok: finalPath.startsWith(r.expectedHome) && failedReqs.length === reqStart && consoleErrors.length === errStart,
        newErrors: consoleErrors.length - errStart,
        newHttpErrors: failedReqs.length - reqStart,
      });
    }

    const forbiddenResults = [];
    for (const fb of r.forbidden) {
      currentRoute = fb;
      await page.goto(BASE + fb, { waitUntil: 'networkidle', timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(500);
      const finalPath = new URL(page.url()).pathname;
      forbiddenResults.push({
        attempted: fb,
        redirectedTo: finalPath,
        blocked: !finalPath.startsWith(fb),
      });
    }

    report.push({
      role: r.name,
      email: r.email,
      loginPath,
      routesTested: routeResults.length,
      routesPassed: routeResults.filter((x) => x.ok).length,
      routeFailures: routeResults.filter((x) => !x.ok),
      forbiddenResults,
      expectedDataFound,
      tenantLeakFound,
      consoleErrors: consoleErrors.slice(0, 12),
      failedReqs: failedReqs.slice(0, 12),
    });

    await context.close();
  }
} finally {
  await browser.close();
}

console.log('M6_PLAYWRIGHT_REPORT:', JSON.stringify(report, null, 2));
