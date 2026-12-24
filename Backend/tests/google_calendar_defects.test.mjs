import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  validateAssignedFaculty,
  resolveRetryNotificationType,
  queueAndSendDeliveryRows,
} from '../src/controllers/adminSessions.controller.js';
import {
  escapeEmailHtml,
  buildSessionInviteEmailContent,
} from '../src/services/email.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('D1 — Mentor/Trainer College Isolation & Role Eligibility', () => {
  it('accepts active mentor from the same college', async () => {
    const queryFn = async () => [{ id: 10, name: 'Mentor A', email: 'm@c1.edu', role: 'mentor', college_id: 1, is_active: 1 }];
    const res = await validateAssignedFaculty({ userId: 10, allowedRoles: ['mentor', 'coordinator'], collegeId: 1, isSuperAdmin: false, label: 'Mentor', queryFn });
    assert.equal(res.id, 10);
  });

  it('rejects cross-college mentor with 403', async () => {
    const queryFn = async () => [{ id: 20, name: 'Other Mentor', email: 'm@c2.edu', role: 'mentor', college_id: 2, is_active: 1 }];
    await assert.rejects(
      () => validateAssignedFaculty({ userId: 20, allowedRoles: ['mentor', 'coordinator'], collegeId: 1, isSuperAdmin: false, label: 'Mentor', queryFn }),
      (err) => err.statusCode === 403 && /another college/i.test(err.message)
    );
  });

  it('rejects ineligible role (student assigned as trainer) with 400', async () => {
    const queryFn = async () => [{ id: 30, name: 'Student X', email: 's@c1.edu', role: 'student', college_id: 1, is_active: 1 }];
    await assert.rejects(
      () => validateAssignedFaculty({ userId: 30, allowedRoles: ['trainer', 'mentor'], collegeId: 1, isSuperAdmin: false, label: 'Trainer', queryFn }),
      (err) => err.statusCode === 400 && /not eligible/i.test(err.message)
    );
  });

  it('rejects inactive faculty with 404', async () => {
    const queryFn = async () => [{ id: 40, name: 'Inactive', email: 'i@c1.edu', role: 'mentor', college_id: 1, is_active: 0 }];
    await assert.rejects(
      () => validateAssignedFaculty({ userId: 40, allowedRoles: ['mentor'], collegeId: 1, isSuperAdmin: false, label: 'Mentor', queryFn }),
      (err) => err.statusCode === 404
    );
  });

  it('allows super_admin to assign across colleges', async () => {
    const queryFn = async () => [{ id: 20, name: 'Other Mentor', email: 'm@c2.edu', role: 'mentor', college_id: 2, is_active: 1 }];
    const res = await validateAssignedFaculty({ userId: 20, allowedRoles: ['mentor'], collegeId: 1, isSuperAdmin: true, label: 'Mentor', queryFn });
    assert.equal(res.id, 20);
  });
});

describe('D2 — Email Retry Logic (No Stale Invites)', () => {
  it('retries only invite when session is Upcoming and only invite exists', () => {
    assert.equal(resolveRetryNotificationType('Upcoming', ['invite']), 'invite');
  });

  it('retries only reschedule after session has been rescheduled (never stale invite)', () => {
    assert.equal(resolveRetryNotificationType('Upcoming', ['invite', 'reschedule']), 'reschedule');
  });

  it('retries only cancel once session is Cancelled (never stale invite/reschedule)', () => {
    assert.equal(resolveRetryNotificationType('Cancelled', ['invite', 'reschedule', 'cancel']), 'cancel');
  });
});

describe('D3 — Google OAuth Route Authentication Guard', () => {
  it('requires authenticateToken and role guard on /initiate and /login (no query userId trust)', () => {
    const src = fs.readFileSync(path.join(__dirname, '../src/routes/googleAuth.routes.js'), 'utf8');
    assert.match(src, /router\.post\(['"]\/initiate['"],\s*authenticateToken,\s*requireGoogleOAuthRole/);
    assert.match(src, /router\.get\(['"]\/login['"],\s*authenticateToken,\s*requireGoogleOAuthRole/);
    assert.doesNotMatch(src, /req\.query\.userId/);
  });
});

describe('D4 — Email HTML Injection Escaping', () => {
  it('escapes all HTML special characters', () => {
    assert.equal(escapeEmailHtml('<script>"alert(\'x\')" & more</script>'), '&lt;script&gt;&quot;alert(&#39;x&#39;)&quot; &amp; more&lt;/script&gt;');
  });

  it('escapes malicious strings in title, description, department, batch, faculty, and notes', () => {
    const { htmlContent } = buildSessionInviteEmailContent({
      toName: '<img src=x onerror=alert(1)>',
      title: '<script>alert("t")</script>',
      subject: '<b>desc</b>',
      department: '<svg onload=1>',
      batch: '<iframe src=x>',
      mentorName: 'M<1>',
      trainerName: 'T"2"',
      notes: '<script>steal()</script>',
      organizerName: '<a href=evil>Admin</a>',
      meetingLink: 'javascript:alert(1)',
    });
    assert.ok(!htmlContent.includes('<script>'));
    assert.ok(!htmlContent.includes('<img src=x'));
    assert.ok(!htmlContent.includes('<svg onload'));
    assert.ok(!htmlContent.includes('<iframe'));
    assert.ok(!htmlContent.includes('javascript:alert'));
    assert.ok(htmlContent.includes('&lt;script&gt;alert(&quot;t&quot;)&lt;/script&gt;'));
  });
});

describe('D5 — Email Batching Concurrency & Duplicate Prevention', () => {
  it('sends pending rows in parallel batches and skips already-Sent duplicates', async () => {
    let active = 0;
    let peak = 0;
    const sentTo = [];
    const dbRows = Array.from({ length: 12 }, (_, i) => ({
      id: i + 1,
      notification_type: 'invite',
      recipient_id: i + 1,
      recipient_email: `s${i + 1}@college.edu`,
      recipient_name: `Student ${i + 1}`,
      recipient_role: 'student',
      status: i < 2 ? 'Sent' : 'Pending', // rows 1 & 2 already Sent
    }));

    const queryFn = async (sql, params) => {
      if (/SELECT \* FROM session_email_deliveries/i.test(sql)) {
        return dbRows.filter((r) => r.status === 'Failed' || r.status === 'Pending');
      }
      if (/UPDATE session_email_deliveries/i.test(sql)) {
        const target = dbRows.find((r) => r.id === params[params.length - 1]);
        if (target) target.status = /SET status = 'Sent'/.test(sql) ? 'Sent' : 'Failed';
      }
      return { affectedRows: 1 };
    };

    const sendEmailFn = async ({ to }) => {
      active += 1;
      if (active > peak) peak = active;
      await new Promise((r) => setTimeout(r, 15));
      sentTo.push(to);
      active -= 1;
    };

    const result = await queueAndSendDeliveryRows({
      sessionId: 99,
      notificationType: 'invite',
      isRetryOnly: true,
      queryFn,
      sendEmailFn,
    });

    assert.equal(result.attempted, 10);
    assert.equal(result.sent, 10);
    assert.equal(result.failed, 0);
    assert.ok(!sentTo.includes('s1@college.edu'));
    assert.ok(!sentTo.includes('s2@college.edu'));
    assert.ok(peak > 1 && peak <= 5, `expected bounded parallel peak in (1, 5], got ${peak}`);
  });
});
