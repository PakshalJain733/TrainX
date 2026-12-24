import { query } from '../config/db.js';
import { sendSuccess, sendError } from '../utils/response.js';
import {
  createGoogleCalendarMeetEvent,
  updateGoogleCalendarMeetEvent,
  deleteGoogleCalendarEvent,
  isUserGoogleConfigured,
  isGoogleCalendarConfigured,
} from '../utils/googleMeet.js';
import { sendSessionInviteEmail } from '../services/email.service.js';
import { createNotification } from '../services/notification.service.js';
import { getISTDateString, parseDurationMinutes, parseScheduleDateTime, PORTAL_TIMEZONE } from '../utils/dateTime.js';

let schemaEnsured = false;

async function ensureSessionSchema() {
  if (schemaEnsured) return;
  const alters = [
    `ALTER TABLE live_sessions ADD COLUMN student_id VARCHAR(100) NULL`,
    `ALTER TABLE live_sessions ADD COLUMN student_name VARCHAR(255) NULL`,
    `ALTER TABLE live_sessions ADD COLUMN notes TEXT NULL`,
    `ALTER TABLE live_sessions ADD COLUMN college_id INT NULL`,
    `ALTER TABLE live_sessions ADD COLUMN target_type VARCHAR(50) DEFAULT 'batch'`,
    `ALTER TABLE live_sessions ADD COLUMN target_department VARCHAR(100) NULL`,
    `ALTER TABLE live_sessions ADD COLUMN google_event_id VARCHAR(255) NULL`,
    `ALTER TABLE live_sessions ADD COLUMN send_calendar_invite TINYINT(1) DEFAULT 0`,
    `ALTER TABLE live_sessions ADD COLUMN emailed_count INT DEFAULT 0`,
    `ALTER TABLE live_sessions ADD COLUMN email_failed_count INT DEFAULT 0`,
    `ALTER TABLE live_sessions ADD COLUMN created_by_role VARCHAR(30) DEFAULT 'mentor'`,
    `ALTER TABLE live_sessions ADD COLUMN batch_id INT NULL`,
    `ALTER TABLE live_sessions ADD COLUMN department_id INT NULL`,
    `ALTER TABLE live_sessions ADD COLUMN end_time VARCHAR(50) NULL`,
    `ALTER TABLE live_sessions ADD COLUMN assigned_mentor_id INT NULL`,
    `ALTER TABLE live_sessions ADD COLUMN assigned_trainer_id INT NULL`,
    `ALTER TABLE live_sessions ADD COLUMN calendar_sync_status VARCHAR(30) DEFAULT 'PENDING'`,
    `ALTER TABLE live_sessions ADD COLUMN calendar_sync_error TEXT NULL`,
    `ALTER TABLE live_sessions ADD COLUMN meet_status VARCHAR(30) DEFAULT 'PENDING'`,
    `ALTER TABLE live_sessions ADD COLUMN cancelled_at DATETIME NULL`,
    `ALTER TABLE live_sessions MODIFY COLUMN status ENUM('Upcoming', 'Live', 'Completed', 'Cancelled') DEFAULT 'Upcoming'`,
  ];
  for (const sql of alters) {
    try { await query(sql); } catch (_) {}
  }

  try {
    await query(`
      CREATE TABLE IF NOT EXISTS session_email_deliveries (
        id INT AUTO_INCREMENT PRIMARY KEY,
        session_id INT NOT NULL,
        notification_type VARCHAR(30) NOT NULL DEFAULT 'invite',
        recipient_id INT NOT NULL,
        recipient_email VARCHAR(255) NOT NULL,
        recipient_name VARCHAR(255) NULL,
        recipient_role VARCHAR(30) NOT NULL DEFAULT 'student',
        status ENUM('Pending', 'Sent', 'Failed') NOT NULL DEFAULT 'Pending',
        sent_at DATETIME NULL,
        failure_reason TEXT NULL,
        retry_count INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_session_type_recipient (session_id, notification_type, recipient_id),
        INDEX idx_sed_session_status (session_id, status),
        FOREIGN KEY (session_id) REFERENCES live_sessions(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  } catch (_) {}

  try {
    await query(`
      CREATE TABLE IF NOT EXISTS session_audit_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        session_id INT NOT NULL,
        action VARCHAR(50) NOT NULL,
        actor_user_id INT NULL,
        actor_name VARCHAR(255) NULL,
        previous_values TEXT NULL,
        new_values TEXT NULL,
        notes TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_sal_session (session_id),
        FOREIGN KEY (session_id) REFERENCES live_sessions(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  } catch (_) {}

  schemaEnsured = true;
}

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());

const extractMeetCode = (link = '') => {
  const m = String(link).match(/meet\.google\.com\/([a-z0-9-]+)/i) || String(link).match(/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
  return m ? m[1].replace(/[^a-zA-Z0-9-]/g, '') : '';
};

const computeEndTimeStr = (dateStr, timeStr, durationMinutes) => {
  try {
    const start = parseScheduleDateTime(dateStr, timeStr);
    if (Number.isNaN(start.getTime())) return '';
    const end = new Date(start.getTime() + parseDurationMinutes(durationMinutes, 60) * 60 * 1000);
    return new Intl.DateTimeFormat('en-US', {
      timeZone: PORTAL_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(end);
  } catch (_) {
    return '';
  }
};

const getCallerContext = (req) => {
  const userId = req.user?.userId || req.user?.id || null;
  const role = String(req.user?.role || req.user?.role_name || '').toLowerCase();
  const isSuperAdmin = role === 'super_admin';
  const collegeId = req.user?.college_id ? Number(req.user.college_id) : null;
  const organizerName = req.user?.name || 'TrainX Admin';
  return { userId, role, isSuperAdmin, collegeId, organizerName };
};

async function writeAuditLog({ sessionId, action, actorUserId, actorName, previousValues = null, newValues = null, notes = null }) {
  try {
    await query(
      `INSERT INTO session_audit_logs (session_id, action, actor_user_id, actor_name, previous_values, new_values, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        sessionId,
        action,
        actorUserId || null,
        actorName || 'Admin',
        previousValues ? JSON.stringify(previousValues) : null,
        newValues ? JSON.stringify(newValues) : null,
        notes || null,
      ]
    );
  } catch (err) {
    console.warn('[AdminSessions] Audit log warning:', err.message);
  }
}

async function refreshSessionEmailCounts(sessionId) {
  try {
    const rows = await query(
      `SELECT
         SUM(CASE WHEN status = 'Sent' THEN 1 ELSE 0 END) AS sent_cnt,
         SUM(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END) AS failed_cnt
       FROM session_email_deliveries
       WHERE session_id = ?`,
      [sessionId]
    );
    const sent = Number(rows?.[0]?.sent_cnt || 0);
    const failed = Number(rows?.[0]?.failed_cnt || 0);
    await query(`UPDATE live_sessions SET emailed_count = ?, email_failed_count = ? WHERE id = ?`, [sent, failed, sessionId]);
  } catch (_) {}
}

/**
 * D2: Determine the only notification_type eligible for retry based on current session state
 * so stale 'invite' emails are never resent after rescheduling or cancellation.
 */
export function resolveRetryNotificationType(sessionStatus, existingTypes = []) {
  const status = String(sessionStatus || '').trim();
  const typeSet = new Set((existingTypes || []).map((t) => String(t || '').toLowerCase()));
  if (status === 'Cancelled') return 'cancel';
  if (typeSet.has('reschedule')) return 'reschedule';
  return 'invite';
}

/**
 * D1: Validate assigned mentor / trainer belongs to the target college, is active,
 * and holds an appropriate role.
 */
export async function validateAssignedFaculty({
  userId,
  allowedRoles,
  collegeId,
  isSuperAdmin = false,
  label = 'Mentor',
  queryFn = query,
}) {
  if (!userId) return null;
  const cleanId = parseInt(String(userId).replace(/[^0-9]/g, ''), 10);
  if (!cleanId) {
    const err = new Error(`Invalid ${label} ID.`);
    err.statusCode = 400;
    throw err;
  }

  const rows = await queryFn(
    `SELECT id, name, email, role, college_id, COALESCE(is_active, 1) AS is_active
     FROM users WHERE id = ? LIMIT 1`,
    [cleanId]
  );
  const user = rows && rows[0];
  if (!user || !user.is_active) {
    const err = new Error(`Selected ${label} not found or inactive.`);
    err.statusCode = 404;
    throw err;
  }

  const userRole = String(user.role || '').toLowerCase();
  if (!allowedRoles.includes(userRole)) {
    const err = new Error(`Selected user is not eligible to be assigned as ${label} (role: ${userRole}).`);
    err.statusCode = 400;
    throw err;
  }

  if (!isSuperAdmin && collegeId && Number(user.college_id) !== Number(collegeId)) {
    const err = new Error(`Access denied. Selected ${label} belongs to another college.`);
    err.statusCode = 403;
    throw err;
  }

  return user;
}

const EMAIL_BATCH_CONCURRENCY = Math.max(1, Math.min(5, parseInt(process.env.EMAIL_MAX_CONCURRENT || '5', 10)));

/**
 * Insert delivery rows (ignoring duplicates via UNIQUE KEY) and process Pending/Failed rows
 * in bounded parallel batches (default 5) respecting email.service concurrency limits.
 */
export async function queueAndSendDeliveryRows({ sessionId, notificationType = 'invite', recipients = [], sessionMeta = {}, isRetryOnly = false, queryFn = query, sendEmailFn = sendSessionInviteEmail }) {
  if (!isRetryOnly && Array.isArray(recipients) && recipients.length > 0) {
    for (const r of recipients) {
      const rid = Number(r.id);
      const remail = String(r.email || '').trim();
      if (!rid || !remail) continue;
      await queryFn(
        `INSERT IGNORE INTO session_email_deliveries
           (session_id, notification_type, recipient_id, recipient_email, recipient_name, recipient_role, status)
         VALUES (?, ?, ?, ?, ?, ?, 'Pending')`,
        [sessionId, notificationType, rid, remail, r.name || 'User', r.role || 'student']
      );
    }
  }

  const whereType = notificationType ? ' AND notification_type = ?' : '';
  const whereStatus = isRetryOnly ? `AND status IN ('Failed', 'Pending')` : `AND status = 'Pending'`;
  const params = notificationType ? [sessionId, notificationType] : [sessionId];

  const rowsToSend = (await queryFn(
    `SELECT * FROM session_email_deliveries
     WHERE session_id = ? ${whereType} ${whereStatus}
     ORDER BY id ASC`,
    params
  )) || [];

  let sent = 0;
  let failed = 0;

  const processSingleRow = async (row) => {
    if (!isValidEmail(row.recipient_email)) {
      failed += 1;
      await queryFn(
        `UPDATE session_email_deliveries
         SET status = 'Failed', failure_reason = 'Invalid email address', retry_count = retry_count + 1
         WHERE id = ?`,
        [row.id]
      );
      return;
    }

    try {
      await sendEmailFn({
        to: row.recipient_email,
        toName: row.recipient_name || 'User',
        title: sessionMeta.title,
        subject: sessionMeta.subject,
        department: sessionMeta.department,
        batch: sessionMeta.batch,
        mentorName: sessionMeta.mentorName,
        trainerName: sessionMeta.trainerName,
        date: sessionMeta.date,
        time: sessionMeta.time,
        endTime: sessionMeta.endTime,
        duration: sessionMeta.duration,
        meetingLink: sessionMeta.meetingLink,
        meetingCode: sessionMeta.meetingCode,
        notes: sessionMeta.notes,
        organizerName: sessionMeta.organizerName,
        notificationType: row.notification_type || notificationType,
        isCancellation: (row.notification_type || notificationType) === 'cancel',
      });
      sent += 1;
      await queryFn(
        `UPDATE session_email_deliveries
         SET status = 'Sent', sent_at = NOW(), failure_reason = NULL, retry_count = retry_count + 1
         WHERE id = ?`,
        [row.id]
      );
    } catch (err) {
      failed += 1;
      await queryFn(
        `UPDATE session_email_deliveries
         SET status = 'Failed', failure_reason = ?, retry_count = retry_count + 1
         WHERE id = ?`,
        [String(err?.message || 'Email delivery failed').slice(0, 500), row.id]
      );
    }
  };

  // D5: Bounded batch concurrency (never exceeds EMAIL_BATCH_CONCURRENCY / SMTP limits)
  for (let i = 0; i < rowsToSend.length; i += EMAIL_BATCH_CONCURRENCY) {
    const batch = rowsToSend.slice(i, i + EMAIL_BATCH_CONCURRENCY);
    await Promise.allSettled(batch.map((row) => processSingleRow(row)));
  }

  if (queryFn === query) {
    await refreshSessionEmailCounts(sessionId);
  }
  return { sent, failed, attempted: rowsToSend.length };
}

/**
 * Strictly resolve students belonging to a batch (+ college) plus assigned mentor & trainer.
 */
async function resolveBatchAndRecipients({
  batchId,
  targetType = 'batch',
  studentIds = [],
  assignedMentorId = null,
  assignedTrainerId = null,
  collegeId = null,
  isSuperAdmin = false,
}) {
  const cleanBatchId = parseInt(String(batchId || '').replace(/[^0-9]/g, ''), 10);
  if (!cleanBatchId) {
    const err = new Error('A valid batch is required.');
    err.statusCode = 400;
    throw err;
  }

  const [batchRow] = await query(
    `SELECT b.id, b.name, b.college_id, b.department_id, COALESCE(d.name, '') AS department_name
     FROM batches b
     LEFT JOIN departments d ON b.department_id = d.id
     WHERE b.id = ? LIMIT 1`,
    [cleanBatchId]
  );
  if (!batchRow) {
    const err = new Error('Selected batch not found.');
    err.statusCode = 404;
    throw err;
  }
  if (!isSuperAdmin && collegeId && batchRow.college_id && Number(batchRow.college_id) !== collegeId) {
    const err = new Error('Access denied. This batch belongs to another college.');
    err.statusCode = 403;
    throw err;
  }

  const collegeFilter = !isSuperAdmin && collegeId ? ' AND u.college_id = ?' : '';
  const params = [cleanBatchId, cleanBatchId, ...(!isSuperAdmin && collegeId ? [collegeId] : [])];

  let studentRows = await query(
    `SELECT DISTINCT u.id, u.name, u.email, 'student' AS role
     FROM users u
     LEFT JOIN student_batches sb ON sb.user_id = u.id
     LEFT JOIN students s ON s.user_id = u.id
     WHERE (sb.batch_id = ? OR s.batch_id = ?)
       AND u.role = 'student'
       AND COALESCE(u.is_active, 1) = 1${collegeFilter}`,
    params
  );

  // Strict enforcement: when targeting specific students, intersect with students of THIS batch & college
  if (targetType === 'students') {
    const allowedSet = new Set((studentIds || []).map((v) => parseInt(v, 10)).filter((v) => v > 0));
    studentRows = (studentRows || []).filter((s) => allowedSet.has(Number(s.id)));
  }

  const recipientsMap = new Map();
  for (const s of studentRows || []) {
    recipientsMap.set(Number(s.id), { id: Number(s.id), name: s.name || 'Student', email: String(s.email || '').trim(), role: 'student' });
  }

  let mentorName = '';
  const effectiveCollegeId = batchRow.college_id || collegeId;
  if (assignedMentorId) {
    const m = await validateAssignedFaculty({
      userId: assignedMentorId,
      allowedRoles: ['mentor', 'coordinator'],
      collegeId: effectiveCollegeId,
      isSuperAdmin,
      label: 'Mentor',
    });
    if (m) {
      mentorName = m.name || '';
      recipientsMap.set(Number(m.id), { id: Number(m.id), name: m.name || 'Mentor', email: String(m.email || '').trim(), role: 'mentor' });
    }
  }

  let trainerName = '';
  if (assignedTrainerId) {
    const t = await validateAssignedFaculty({
      userId: assignedTrainerId,
      allowedRoles: ['trainer', 'mentor'],
      collegeId: effectiveCollegeId,
      isSuperAdmin,
      label: 'Trainer',
    });
    if (t) {
      trainerName = t.name || '';
      recipientsMap.set(Number(t.id), { id: Number(t.id), name: t.name || 'Trainer', email: String(t.email || '').trim(), role: 'trainer' });
    }
  }

  return {
    batchRow,
    students: studentRows || [],
    recipients: Array.from(recipientsMap.values()),
    mentorName,
    trainerName,
  };
}

/**
 * GET /api/admin/live-sessions
 */
export const getAdminLiveSessions = async (req, res, next) => {
  try {
    await ensureSessionSchema();
    const { userId, isSuperAdmin, collegeId } = getCallerContext(req);
    const statusFilter = String(req.query.status || 'all').trim();

    const conditions = [];
    const params = [];
    if (!isSuperAdmin && collegeId) {
      conditions.push('(ls.college_id = ? OR u.college_id = ?)');
      params.push(collegeId, collegeId);
    }

    const baseWhere = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const allRows = await query(
      `SELECT ls.*,
              u.name AS creator_name,
              m.name AS mentor_name,
              tr.name AS trainer_name,
              COALESCE(d.name, ls.target_department, '') AS department_name,
              (SELECT COUNT(*) FROM session_email_deliveries d1 WHERE d1.session_id = ls.id AND d1.status = 'Sent') AS delivery_sent_count,
              (SELECT COUNT(*) FROM session_email_deliveries d2 WHERE d2.session_id = ls.id AND d2.status = 'Failed') AS delivery_failed_count,
              (SELECT COUNT(*) FROM session_email_deliveries d3 WHERE d3.session_id = ls.id AND d3.status = 'Pending') AS delivery_pending_count,
              (SELECT COUNT(DISTINCT d4.recipient_id) FROM session_email_deliveries d4 WHERE d4.session_id = ls.id AND d4.recipient_role = 'student') AS targeted_student_count
       FROM live_sessions ls
       LEFT JOIN users u ON ls.mentor_id = u.id
       LEFT JOIN users m ON ls.assigned_mentor_id = m.id
       LEFT JOIN users tr ON ls.assigned_trainer_id = tr.id
       LEFT JOIN departments d ON ls.department_id = d.id
       ${baseWhere}
       ORDER BY ls.id DESC
       LIMIT 300`,
      params
    );

    const rows = Array.isArray(allRows) ? allRows : [];
    const summary = {
      total: rows.length,
      upcoming: rows.filter((s) => s.status === 'Upcoming' || s.status === 'Live').length,
      completed: rows.filter((s) => s.status === 'Completed').length,
      cancelled: rows.filter((s) => s.status === 'Cancelled').length,
      failedEmails: rows.reduce((acc, s) => acc + Number(s.delivery_failed_count ?? s.email_failed_count ?? 0), 0),
    };

    const filtered = statusFilter && statusFilter.toLowerCase() !== 'all'
      ? rows.filter((s) => String(s.status || '').toLowerCase() === statusFilter.toLowerCase())
      : rows;

    const googleUserStatus = userId ? await isUserGoogleConfigured(userId) : { connected: false, email: null };
    const googleSystemStatus = isGoogleCalendarConfigured();

    return sendSuccess(res, 'Online sessions retrieved', {
      sessions: filtered,
      summary,
      googleStatus: {
        connected: googleUserStatus.connected,
        email: googleUserStatus.email,
        hasSystemToken: googleSystemStatus.hasSystemToken,
        hasCredentials: googleSystemStatus.hasCredentials,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/live-sessions/targets?batchId=...
 */
export const getAdminSessionTargets = async (req, res, next) => {
  try {
    await ensureSessionSchema();
    const { isSuperAdmin, collegeId } = getCallerContext(req);
    const collegeWhere = !isSuperAdmin && collegeId ? 'WHERE college_id = ?' : '';
    const params = !isSuperAdmin && collegeId ? [collegeId] : [];
    const userCollegeAnd = !isSuperAdmin && collegeId ? ' AND u.college_id = ?' : '';

    // If a specific batchId is requested, return ONLY students strictly in that batch & college
    if (req.query.batchId) {
      const cleanBatchId = parseInt(String(req.query.batchId).replace(/[^0-9]/g, ''), 10);
      const [batchRow] = await query(`SELECT id, college_id FROM batches WHERE id = ? LIMIT 1`, [cleanBatchId]);
      if (!batchRow) return sendError(res, 'Batch not found', 404);
      if (!isSuperAdmin && collegeId && batchRow.college_id && Number(batchRow.college_id) !== collegeId) {
        return sendError(res, 'Access denied to this batch', 403);
      }
      const students = await query(
        `SELECT DISTINCT u.id, u.name, u.email, COALESCE(s.roll_number, '') AS roll_number, COALESCE(s.department, '') AS department
         FROM users u
         LEFT JOIN student_batches sb ON sb.user_id = u.id
         LEFT JOIN students s ON s.user_id = u.id
         WHERE (sb.batch_id = ? OR s.batch_id = ?)
           AND u.role = 'student'
           AND COALESCE(u.is_active, 1) = 1${userCollegeAnd}
         ORDER BY u.name ASC`,
        [cleanBatchId, cleanBatchId, ...params]
      );
      return sendSuccess(res, 'Batch students retrieved', { students: students || [] });
    }

    const departments = await query(
      `SELECT id, name, code FROM departments ${collegeWhere} ORDER BY name ASC`,
      params
    );

    const batches = await query(
      `SELECT b.id, b.name, b.department_id, COALESCE(d.name, '') AS department_name,
              (SELECT COUNT(DISTINCT uid) FROM (
                 SELECT sb.user_id AS uid FROM student_batches sb WHERE sb.batch_id = b.id
                 UNION
                 SELECT s.user_id AS uid FROM students s WHERE s.batch_id = b.id
               ) x) AS student_count
       FROM batches b
       LEFT JOIN departments d ON b.department_id = d.id
       ${!isSuperAdmin && collegeId ? 'WHERE b.college_id = ?' : ''}
       ORDER BY b.name ASC`,
      params
    );

    const mentors = await query(
      `SELECT u.id, u.name, u.email, u.role
       FROM users u
       WHERE u.role IN ('mentor', 'coordinator')
         AND COALESCE(u.is_active, 1) = 1${userCollegeAnd}
       ORDER BY u.name ASC`,
      params
    );

    const trainers = await query(
      `SELECT u.id, u.name, u.email, u.role
       FROM users u
       WHERE u.role IN ('trainer', 'mentor')
         AND COALESCE(u.is_active, 1) = 1${userCollegeAnd}
       ORDER BY u.name ASC`,
      params
    );

    return sendSuccess(res, 'Session target options retrieved', {
      departments: departments || [],
      batches: batches || [],
      mentors: mentors || [],
      trainers: trainers || [],
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/live-sessions/:id
 * Full session details, per-recipient delivery tracking, and audit logs.
 */
export const getAdminSessionById = async (req, res, next) => {
  try {
    await ensureSessionSchema();
    const { isSuperAdmin, collegeId } = getCallerContext(req);
    const sessionId = parseInt(req.params.id, 10);
    if (!sessionId) return sendError(res, 'Invalid session ID', 400);

    const [session] = await query(
      `SELECT ls.*,
              u.name AS creator_name,
              m.name AS mentor_name, m.email AS mentor_email,
              tr.name AS trainer_name, tr.email AS trainer_email,
              COALESCE(d.name, ls.target_department, '') AS department_name
       FROM live_sessions ls
       LEFT JOIN users u ON ls.mentor_id = u.id
       LEFT JOIN users m ON ls.assigned_mentor_id = m.id
       LEFT JOIN users tr ON ls.assigned_trainer_id = tr.id
       LEFT JOIN departments d ON ls.department_id = d.id
       WHERE ls.id = ? LIMIT 1`,
      [sessionId]
    );
    if (!session) return sendError(res, 'Session not found', 404);
    if (!isSuperAdmin && collegeId && session.college_id && Number(session.college_id) !== collegeId) {
      return sendError(res, 'Access denied', 403);
    }

    const deliveries = await query(
      `SELECT * FROM session_email_deliveries WHERE session_id = ? ORDER BY FIELD(status, 'Failed', 'Pending', 'Sent'), id DESC`,
      [sessionId]
    );

    const auditLogs = await query(
      `SELECT * FROM session_audit_logs WHERE session_id = ? ORDER BY id DESC`,
      [sessionId]
    );

    return sendSuccess(res, 'Session details retrieved', {
      session,
      deliveries: deliveries || [],
      auditLogs: (auditLogs || []).map((a) => ({
        ...a,
        previous_values: a.previous_values ? (() => { try { return JSON.parse(a.previous_values); } catch { return a.previous_values; } })() : null,
        new_values: a.new_values ? (() => { try { return JSON.parse(a.new_values); } catch { return a.new_values; } })() : null,
      })),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/live-sessions
 */
export const createAdminLiveSession = async (req, res, next) => {
  try {
    await ensureSessionSchema();
    const { userId, isSuperAdmin, collegeId, organizerName } = getCallerContext(req);
    if (!userId) return sendError(res, 'Authentication required', 401);

    const {
      title,
      description = '',
      subject = '',
      departmentId = null,
      batchId = null,
      targetType = 'batch', // 'batch' | 'students'
      studentIds = [],
      assignedMentorId = null,
      assignedTrainerId = null,
      date,
      time,
      duration = '60 mins',
      notes = '',
      autoCreateMeet = true,
      meetingLink = '',
    } = req.body || {};

    const finalTitle = String(title || '').trim();
    if (!finalTitle) return sendError(res, 'Session title is required.', 400);

    const finalDate = date && String(date).trim() ? getISTDateString(String(date).trim()) : getISTDateString();
    const finalTime = time && String(time).trim() ? String(time).trim() : '11:00 AM';
    const parsedDurationMins = parseDurationMinutes(duration, 60);
    const finalDuration = `${parsedDurationMins} mins`;
    const endTime = computeEndTimeStr(finalDate, finalTime, parsedDurationMins);
    const finalSubject = String(description || subject || 'Online Training Session').trim();

    const { batchRow, students, recipients, mentorName, trainerName } = await resolveBatchAndRecipients({
      batchId,
      targetType,
      studentIds,
      assignedMentorId,
      assignedTrainerId,
      collegeId,
      isSuperAdmin,
    });

    if (students.length === 0) {
      return sendError(res, 'No active students selected from the chosen batch.', 400);
    }

    // Create REAL Google Calendar Meet event (Asia/Kolkata, NO bulk native attendees!)
    let finalLink = String(meetingLink || '').trim();
    let googleEventId = null;
    let calendarSyncStatus = 'MANUAL';
    let meetStatus = 'MANUAL';

    if (autoCreateMeet || !finalLink) {
      try {
        const gcalRes = await createGoogleCalendarMeetEvent({
          summary: finalTitle,
          description: `${finalSubject}\nDepartment: ${batchRow.department_name || 'N/A'}\nBatch: ${batchRow.name}${mentorName ? `\nMentor: ${mentorName}` : ''}${trainerName ? `\nTrainer: ${trainerName}` : ''}${notes ? `\n\nNotes:\n${notes}` : ''}`,
          startDateTime: finalDate,
          timeStr: finalTime,
          durationMinutes: parsedDurationMins,
          userId,
          attendees: [], // Explicit decision: do NOT add hundreds of students as native calendar attendees
          sendUpdates: 'none',
        });
        finalLink = gcalRes.hangoutLink;
        googleEventId = gcalRes.eventId;
        calendarSyncStatus = 'SYNCED';
        meetStatus = 'GENERATED';
      } catch (gErr) {
        return sendError(
          res,
          `Google Calendar event / Meet link creation failed (${gErr.message}). Connect Google Calendar or enter a valid Meet link manually.`,
          400
        );
      }
    } else if (!/^https?:\/\//i.test(finalLink)) {
      return sendError(res, 'Please provide a valid meeting link starting with https://', 400);
    }

    const meetingCode = extractMeetCode(finalLink);
    const resolvedDeptId = departmentId ? Number(departmentId) : (batchRow.department_id || null);

    const insertRes = await query(
      `INSERT INTO live_sessions
         (mentor_id, college_id, department_id, batch_id, assigned_mentor_id, assigned_trainer_id,
          title, subject, batch, target_type, target_department, student_id, student_name,
          date, time, end_time, duration, meeting_link, google_event_id, calendar_sync_status,
          meet_status, send_calendar_invite, notes, status, emailed_count, email_failed_count, created_by_role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'Upcoming', 0, 0, 'admin')`,
      [
        userId,
        batchRow.college_id || collegeId || 1,
        resolvedDeptId,
        batchRow.id,
        assignedMentorId ? Number(assignedMentorId) : null,
        assignedTrainerId ? Number(assignedTrainerId) : null,
        finalTitle,
        finalSubject,
        batchRow.name,
        targetType === 'students' ? 'students' : 'batch',
        batchRow.department_name || null,
        targetType === 'students' ? students.map((s) => s.id).slice(0, 50).join(',') : String(batchRow.id),
        targetType === 'students' ? `${students.length} Selected Student(s)` : batchRow.name,
        finalDate,
        finalTime,
        endTime || null,
        finalDuration,
        finalLink,
        googleEventId,
        calendarSyncStatus,
        meetStatus,
        notes || null,
      ]
    );

    const sessionId = insertRes.insertId;

    await writeAuditLog({
      sessionId,
      action: 'CREATED',
      actorUserId: userId,
      actorName: organizerName,
      newValues: {
        title: finalTitle,
        batch: batchRow.name,
        department: batchRow.department_name,
        date: finalDate,
        time: finalTime,
        endTime,
        duration: finalDuration,
        recipients: recipients.length,
        googleEventId,
        meetingLink: finalLink,
      },
    });

    // Non-blocking in-app notifications
    Promise.resolve().then(async () => {
      for (const r of recipients) {
        if (Number(r.id) === Number(userId)) continue;
        await createNotification({
          user_id: r.id,
          actor_user_id: userId,
          college_id: batchRow.college_id || collegeId || 1,
          title: `Online Session: ${finalTitle}`,
          message: `${finalDate}, ${finalTime}${endTime ? ` – ${endTime}` : ''} (IST). Join Meet: ${finalLink}`,
          type: 'session',
          category: 'Session',
          priority: 'High Priority',
          target: batchRow.name,
          created_by: userId,
          created_by_name: organizerName,
          sender_role: 'Admin',
          action_url: finalLink,
          action_label: 'Join Meet',
          action_color: 'primary',
        }).catch(() => {});
      }
    });

    // Background batch email dispatch (non-blocking for 150+ students!)
    queueAndSendDeliveryRows({
      sessionId,
      notificationType: 'invite',
      recipients,
      sessionMeta: {
        title: finalTitle,
        subject: finalSubject,
        department: batchRow.department_name,
        batch: batchRow.name,
        mentorName,
        trainerName,
        date: finalDate,
        time: finalTime,
        endTime,
        duration: finalDuration,
        meetingLink: finalLink,
        meetingCode,
        notes,
        organizerName,
      },
      isRetryOnly: false,
    }).catch((err) => console.warn('[AdminSessions] Background invite dispatch warning:', err.message));

    const [created] = await query(`SELECT * FROM live_sessions WHERE id = ?`, [sessionId]);
    return sendSuccess(
      res,
      `Session scheduled! Google Meet link generated and individual emails are being sent to ${recipients.length} recipient(s).`,
      { ...created, targetedCount: recipients.length },
      201
    );
  } catch (error) {
    if (error.statusCode) return sendError(res, error.message, error.statusCode);
    next(error);
  }
};

/**
 * PUT /api/admin/live-sessions/:id/reschedule
 */
export const rescheduleAdminSession = async (req, res, next) => {
  try {
    await ensureSessionSchema();
    const { userId, isSuperAdmin, collegeId, organizerName } = getCallerContext(req);
    const sessionId = parseInt(req.params.id, 10);
    if (!sessionId) return sendError(res, 'Invalid session ID', 400);

    const [session] = await query(`SELECT * FROM live_sessions WHERE id = ? LIMIT 1`, [sessionId]);
    if (!session) return sendError(res, 'Session not found', 404);
    if (!isSuperAdmin && collegeId && session.college_id && Number(session.college_id) !== collegeId) {
      return sendError(res, 'Access denied', 403);
    }
    if (session.status === 'Cancelled') {
      return sendError(res, 'Cannot reschedule a cancelled session.', 400);
    }

    const { date, time, duration, notes, assignedMentorId, assignedTrainerId } = req.body || {};
    const newDate = date ? getISTDateString(String(date).trim()) : session.date;
    const newTime = time ? String(time).trim() : session.time;
    const durMins = duration ? parseDurationMinutes(duration, 60) : parseDurationMinutes(session.duration, 60);
    const newDuration = `${durMins} mins`;
    const newEndTime = computeEndTimeStr(newDate, newTime, durMins);
    const newNotes = notes !== undefined ? notes : session.notes;

    // D1: Re-validate faculty assignment if provided on reschedule
    let resolvedMentorId = session.assigned_mentor_id;
    let resolvedTrainerId = session.assigned_trainer_id;
    const targetCollegeId = session.college_id || collegeId;
    if (assignedMentorId !== undefined) {
      if (assignedMentorId) {
        const validMentor = await validateAssignedFaculty({
          userId: assignedMentorId,
          allowedRoles: ['mentor', 'coordinator'],
          collegeId: targetCollegeId,
          isSuperAdmin,
          label: 'Mentor',
        });
        resolvedMentorId = validMentor.id;
      } else {
        resolvedMentorId = null;
      }
    }
    if (assignedTrainerId !== undefined) {
      if (assignedTrainerId) {
        const validTrainer = await validateAssignedFaculty({
          userId: assignedTrainerId,
          allowedRoles: ['trainer', 'mentor'],
          collegeId: targetCollegeId,
          isSuperAdmin,
          label: 'Trainer',
        });
        resolvedTrainerId = validTrainer.id;
      } else {
        resolvedTrainerId = null;
      }
    }

    const prevSnapshot = {
      date: session.date,
      time: session.time,
      end_time: session.end_time,
      duration: session.duration,
      notes: session.notes,
    };

    let calendarSyncStatus = session.calendar_sync_status;
    let calendarSyncError = null;
    let preservedLink = session.meeting_link;

    if (session.google_event_id) {
      try {
        const updated = await updateGoogleCalendarMeetEvent({
          eventId: session.google_event_id,
          summary: session.title,
          description: `${session.subject || ''}${newNotes ? `\n\nNotes:\n${newNotes}` : ''}`,
          startDateTime: newDate,
          timeStr: newTime,
          durationMinutes: durMins,
          userId: session.mentor_id || userId,
        });
        calendarSyncStatus = 'SYNCED';
        if (updated.hangoutLink) preservedLink = updated.hangoutLink;
      } catch (gErr) {
        calendarSyncStatus = 'FAILED';
        calendarSyncError = gErr.message;
        return sendError(res, `Failed to update Google Calendar event (${gErr.message}). Session was not rescheduled.`, 400);
      }
    }

    await query(
      `UPDATE live_sessions
       SET date = ?, time = ?, end_time = ?, duration = ?, notes = ?,
           assigned_mentor_id = ?, assigned_trainer_id = ?,
           meeting_link = ?, calendar_sync_status = ?, calendar_sync_error = ?, status = 'Upcoming'
       WHERE id = ?`,
      [newDate, newTime, newEndTime || null, newDuration, newNotes || null, resolvedMentorId, resolvedTrainerId, preservedLink, calendarSyncStatus, calendarSyncError, sessionId]
    );

    await writeAuditLog({
      sessionId,
      action: 'RESCHEDULED',
      actorUserId: userId,
      actorName: organizerName,
      previousValues: prevSnapshot,
      newValues: { date: newDate, time: newTime, end_time: newEndTime, duration: newDuration, notes: newNotes },
    });

    // Notify all original recipients (students + mentor + trainer)
    const priorRecipients = await query(
      `SELECT DISTINCT recipient_id AS id, recipient_email AS email, recipient_name AS name, recipient_role AS role
       FROM session_email_deliveries WHERE session_id = ?`,
      [sessionId]
    );

    const [m] = session.assigned_mentor_id ? await query(`SELECT name FROM users WHERE id = ?`, [session.assigned_mentor_id]) : [null];
    const [tr] = session.assigned_trainer_id ? await query(`SELECT name FROM users WHERE id = ?`, [session.assigned_trainer_id]) : [null];

    if (Array.isArray(priorRecipients) && priorRecipients.length > 0) {
      queueAndSendDeliveryRows({
        sessionId,
        notificationType: 'reschedule',
        recipients: priorRecipients,
        sessionMeta: {
          title: session.title,
          subject: session.subject,
          department: session.target_department,
          batch: session.batch,
          mentorName: m?.name || '',
          trainerName: tr?.name || '',
          date: newDate,
          time: newTime,
          endTime: newEndTime,
          duration: newDuration,
          meetingLink: preservedLink,
          meetingCode: extractMeetCode(preservedLink),
          notes: newNotes,
          organizerName,
        },
        isRetryOnly: false,
      }).catch((e) => console.warn('[AdminSessions] Reschedule email warning:', e.message));
    }

    const [updatedRow] = await query(`SELECT * FROM live_sessions WHERE id = ?`, [sessionId]);
    return sendSuccess(res, 'Session rescheduled! Existing Meet link preserved and notifications are being sent.', updatedRow);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/live-sessions/:id/cancel
 */
export const cancelAdminSession = async (req, res, next) => {
  try {
    await ensureSessionSchema();
    const { userId, isSuperAdmin, collegeId, organizerName } = getCallerContext(req);
    const sessionId = parseInt(req.params.id, 10);
    if (!sessionId) return sendError(res, 'Invalid session ID', 400);

    const [session] = await query(`SELECT * FROM live_sessions WHERE id = ? LIMIT 1`, [sessionId]);
    if (!session) return sendError(res, 'Session not found', 404);
    if (!isSuperAdmin && collegeId && session.college_id && Number(session.college_id) !== collegeId) {
      return sendError(res, 'Access denied', 403);
    }

    let calendarSyncStatus = session.calendar_sync_status;
    let calendarSyncError = null;
    if (session.google_event_id && session.calendar_sync_status !== 'CANCELLED') {
      const delRes = await deleteGoogleCalendarEvent({
        eventId: session.google_event_id,
        userId: session.mentor_id || userId,
      });
      if (delRes.ok) {
        calendarSyncStatus = 'CANCELLED';
      } else {
        calendarSyncStatus = 'FAILED';
        calendarSyncError = delRes.error || 'Failed to delete Google Calendar event';
      }
    }

    const alreadyCancelled = session.status === 'Cancelled';
    await query(
      `UPDATE live_sessions
       SET status = 'Cancelled',
           cancelled_at = COALESCE(cancelled_at, NOW()),
           calendar_sync_status = ?,
           calendar_sync_error = ?
       WHERE id = ?`,
      [calendarSyncStatus, calendarSyncError, sessionId]
    );

    await writeAuditLog({
      sessionId,
      action: calendarSyncStatus === 'FAILED' ? 'CANCEL_SYNC_FAILED' : 'CANCELLED',
      actorUserId: userId,
      actorName: organizerName,
      previousValues: { status: session.status, calendar_sync_status: session.calendar_sync_status },
      newValues: { status: 'Cancelled', calendar_sync_status: calendarSyncStatus, calendar_sync_error: calendarSyncError },
    });

    // Only dispatch cancellation emails if not already sent (UNIQUE KEY also protects against dupes)
    if (!alreadyCancelled) {
      const priorRecipients = await query(
        `SELECT DISTINCT recipient_id AS id, recipient_email AS email, recipient_name AS name, recipient_role AS role
         FROM session_email_deliveries WHERE session_id = ?`,
        [sessionId]
      );
      if (Array.isArray(priorRecipients) && priorRecipients.length > 0) {
        queueAndSendDeliveryRows({
          sessionId,
          notificationType: 'cancel',
          recipients: priorRecipients,
          sessionMeta: {
            title: session.title,
            subject: session.subject,
            department: session.target_department,
            batch: session.batch,
            date: session.date,
            time: session.time,
            endTime: session.end_time,
            duration: session.duration,
            notes: session.notes,
            organizerName,
          },
          isRetryOnly: false,
        }).catch(() => {});
      }
    }

    const [updated] = await query(`SELECT * FROM live_sessions WHERE id = ?`, [sessionId]);
    const msg = calendarSyncStatus === 'FAILED'
      ? `Session marked Cancelled in TrainX, but Google Calendar deletion failed (${calendarSyncError}). Use "Retry Calendar Sync" to try again.`
      : 'Session cancelled, Google Calendar event removed, and cancellation emails queued.';
    return sendSuccess(res, msg, updated);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/live-sessions/:id/retry-calendar-cancel
 */
export const retryCalendarCancelSync = async (req, res, next) => {
  try {
    await ensureSessionSchema();
    const { userId, isSuperAdmin, collegeId, organizerName } = getCallerContext(req);
    const sessionId = parseInt(req.params.id, 10);
    const [session] = await query(`SELECT * FROM live_sessions WHERE id = ? LIMIT 1`, [sessionId]);
    if (!session) return sendError(res, 'Session not found', 404);
    if (!isSuperAdmin && collegeId && session.college_id && Number(session.college_id) !== collegeId) {
      return sendError(res, 'Access denied', 403);
    }
    if (!session.google_event_id) {
      return sendSuccess(res, 'No external Google Calendar event attached.', session);
    }

    const delRes = await deleteGoogleCalendarEvent({
      eventId: session.google_event_id,
      userId: session.mentor_id || userId,
    });
    if (!delRes.ok) {
      await query(`UPDATE live_sessions SET calendar_sync_status = 'FAILED', calendar_sync_error = ? WHERE id = ?`, [delRes.error, sessionId]);
      return sendError(res, `Google Calendar cancellation retry failed: ${delRes.error}`, 400);
    }

    await query(`UPDATE live_sessions SET calendar_sync_status = 'CANCELLED', calendar_sync_error = NULL WHERE id = ?`, [sessionId]);
    await writeAuditLog({
      sessionId,
      action: 'CANCELLED',
      actorUserId: userId,
      actorName: organizerName,
      notes: 'Google Calendar event deletion succeeded on retry.',
    });
    const [updated] = await query(`SELECT * FROM live_sessions WHERE id = ?`, [sessionId]);
    return sendSuccess(res, 'Google Calendar event successfully cancelled.', updated);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/live-sessions/:id/retry-emails
 * Strictly retries ONLY Failed/Pending deliveries (never sends duplicates to Sent recipients).
 */
export const retryFailedSessionEmails = async (req, res, next) => {
  try {
    await ensureSessionSchema();
    const { userId, isSuperAdmin, collegeId, organizerName } = getCallerContext(req);
    const sessionId = parseInt(req.params.id, 10);
    const [session] = await query(`SELECT * FROM live_sessions WHERE id = ? LIMIT 1`, [sessionId]);
    if (!session) return sendError(res, 'Session not found', 404);
    if (!isSuperAdmin && collegeId && session.college_id && Number(session.college_id) !== collegeId) {
      return sendError(res, 'Access denied', 403);
    }

    const [m] = session.assigned_mentor_id ? await query(`SELECT name FROM users WHERE id = ?`, [session.assigned_mentor_id]) : [null];
    const [tr] = session.assigned_trainer_id ? await query(`SELECT name FROM users WHERE id = ?`, [session.assigned_trainer_id]) : [null];

    // D2: Retry ONLY the notification type matching current session state
    // (never resend stale 'invite' emails after reschedule or cancellation).
    const existingTypeRows = await query(
      `SELECT DISTINCT notification_type FROM session_email_deliveries WHERE session_id = ?`,
      [sessionId]
    );
    const retryType = resolveRetryNotificationType(
      session.status,
      (existingTypeRows || []).map((r) => r.notification_type)
    );

    const stats = await queueAndSendDeliveryRows({
      sessionId,
      notificationType: retryType,
      sessionMeta: {
        title: session.title,
        subject: session.subject,
        department: session.target_department,
        batch: session.batch,
        mentorName: m?.name || '',
        trainerName: tr?.name || '',
        date: session.date,
        time: session.time,
        endTime: session.end_time,
        duration: session.duration,
        meetingLink: session.meeting_link,
        meetingCode: extractMeetCode(session.meeting_link),
        notes: session.notes,
        organizerName,
      },
      isRetryOnly: true,
    });

    await writeAuditLog({
      sessionId,
      action: 'EMAIL_RETRY',
      actorUserId: userId,
      actorName: organizerName,
      newValues: { ...stats, notificationType: retryType },
    });

    return sendSuccess(res, `Retried ${stats.attempted} pending/failed '${retryType}' email(s): ${stats.sent} sent, ${stats.failed} failed.`, { ...stats, notificationType: retryType });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/admin/live-sessions/:id/status
 */
export const updateAdminSessionStatus = async (req, res, next) => {
  try {
    await ensureSessionSchema();
    const { isSuperAdmin, collegeId } = getCallerContext(req);
    const sessionId = parseInt(req.params.id, 10);
    const { status } = req.body || {};
    if (!['Upcoming', 'Live', 'Completed', 'Cancelled'].includes(status)) {
      return sendError(res, 'Invalid status.', 400);
    }

    const [session] = await query(`SELECT id, college_id FROM live_sessions WHERE id = ? LIMIT 1`, [sessionId]);
    if (!session) return sendError(res, 'Session not found', 404);
    if (!isSuperAdmin && collegeId && session.college_id && Number(session.college_id) !== collegeId) {
      return sendError(res, 'Access denied', 403);
    }

    await query(`UPDATE live_sessions SET status = ? WHERE id = ?`, [status, sessionId]);
    return sendSuccess(res, 'Session status updated', { id: sessionId, status });
  } catch (error) {
    next(error);
  }
};
