  import { sendSuccess, sendError } from '../utils/response.js';
import { query } from '../config/db.js';
import { getISTDateString, formatISTDateTime } from '../utils/dateTime.js';
import { appCache } from '../utils/simpleCache.js';
import { createNotification } from '../services/notification.service.js';
import {
  findOrCreateAttendanceSession,
  logAttendanceScan,
  getStudentAttendanceScans,
} from '../models/attendance.model.js';
import {
  getStudentAttendanceSummaryService,
  getStudentAttendanceHistoryService,
  getFilteredStudentsAttendanceService,
  getDepartmentSummaryService,
  getBatchSummaryService,
  getAttendanceDashboardSummaryService,
} from '../services/attendance.service.js';

/**
 * GET /api/v1/attendance/summary
 * Fetch logged-in student's attendance summary.
 */
export const getMyAttendanceSummary = async (req, res, next) => {
  try {
    const studentId = req.user.id || req.user.userId;
    const data = await getStudentAttendanceSummaryService(studentId);
    return sendSuccess(res, 'Student attendance summary retrieved successfully', data);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/attendance/student/:studentId
 * Fetch specific student's attendance summary.
 */
const isSuperAdminRole = (role) => {
  const r = String(role || '').toLowerCase().trim();
  return r === 'super_admin' || r === 'superadmin';
};

const verifyStaffCollegeAccess = async (req, targetUserId) => {
  const callerRole = String(req.user?.role || '').toLowerCase().trim();
  if (isSuperAdminRole(callerRole) || callerRole === 'student') return { ok: true };
  const callerCollegeId = req.user?.college_id || req.user?.collegeId || null;
  if (!callerCollegeId) {
    return { ok: false, message: 'Access denied: Staff college scope is missing' };
  }
  const targetRows = await query(
    `SELECT COALESCE(s.college_id, u.college_id) AS college_id
     FROM users u
     LEFT JOIN students s ON s.user_id = u.id
     WHERE u.id = ? LIMIT 1`,
    [targetUserId]
  );
  const targetCollegeId = targetRows?.[0]?.college_id ?? null;
  if (!targetCollegeId || Number(targetCollegeId) !== Number(callerCollegeId)) {
    return { ok: false, message: 'Access denied: Cross-college attendance access is forbidden' };
  }
  return { ok: true };
};

export const getStudentAttendanceById = async (req, res, next) => {
  try {
    const studentId = Number(req.params.studentId);
    if (!studentId || isNaN(studentId)) {
      return sendError(res, 'Invalid student ID provided', 400);
    }
    const callerId = req.user?.userId || req.user?.id;
    const callerRole = (req.user?.role || '').toLowerCase();
    if (callerRole === 'student' && Number(callerId) !== studentId) {
      return sendError(res, 'Access denied: You can only view your own attendance', 403);
    }
    const access = await verifyStaffCollegeAccess(req, studentId);
    if (!access.ok) {
      return sendError(res, access.message, 403);
    }
    const data = await getStudentAttendanceSummaryService(studentId);
    return sendSuccess(res, 'Student attendance summary retrieved successfully', data);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/attendance/student/:studentId/history
 * Fetch student attendance session logs.
 */
export const getStudentAttendanceHistory = async (req, res, next) => {
  try {
    const callerId = req.user?.userId || req.user?.id;
    const callerRole = (req.user?.role || '').toLowerCase();
    const studentId = req.params.studentId ? Number(req.params.studentId) : callerId;
    if (!studentId || isNaN(studentId)) {
      return sendError(res, 'Invalid student ID provided', 400);
    }
    if (callerRole === 'student' && Number(callerId) !== Number(studentId)) {
      return sendError(res, 'Access denied: You can only view your own attendance history', 403);
    }
    if (req.params.studentId) {
      const access = await verifyStaffCollegeAccess(req, studentId);
      if (!access.ok) {
        return sendError(res, access.message, 403);
      }
    }
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const data = await getStudentAttendanceHistoryService(studentId, limit);
    return sendSuccess(res, 'Student attendance history retrieved successfully', data);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/attendance/low-attendance
 * Fetch low-attendance students (supports department, batch, threshold filter).
 */
export const getLowAttendanceStudents = async (req, res, next) => {
  try {
    const { department, batch, threshold } = req.query;
    const collegeId = req.user?.college_id || req.user?.collegeId || null;

    const data = await getFilteredStudentsAttendanceService({
      collegeId,
      department: department || null,
      batchName: batch || null,
      threshold: threshold ? Number(threshold) : 75,
      onlyLowAttendance: true,
    });

    return sendSuccess(res, 'Low attendance students retrieved successfully', data);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/attendance/list
 * Fetch all students with attendance metrics (supports search/filter).
 */
export const getAllStudentsAttendance = async (req, res, next) => {
  try {
    const { department, batch, batch_id, threshold, date, session_date, include_all } = req.query;
    const includeAllStudents = include_all === '1' || include_all === 'true';
    const collegeId = req.user?.college_id || req.user?.collegeId || null;
    const targetDate = date || session_date || getISTDateString();

    // Resolve target batch ID to enforce strict batch isolation
    let resolvedBatchId = batch_id ? parseInt(String(batch_id).replace(/[^0-9]/g, ''), 10) : null;
    if (!resolvedBatchId && batch && String(batch).trim()) {
      const cleanTerm = String(batch).trim();
      if (cleanTerm.toUpperCase().startsWith('BATCH-')) {
        resolvedBatchId = parseInt(cleanTerm.toUpperCase().replace('BATCH-', ''), 10) || null;
      } else if (!isNaN(parseInt(cleanTerm, 10)) && /^\d+$/.test(cleanTerm)) {
        resolvedBatchId = parseInt(cleanTerm, 10);
      } else {
        const bRows = await query(
          'SELECT id FROM batches WHERE UPPER(code) = UPPER(?) OR UPPER(join_code) = UPPER(?) OR UPPER(name) = UPPER(?) LIMIT 1',
          [cleanTerm, cleanTerm, cleanTerm]
        );
        if (bRows && bRows.length > 0) {
          resolvedBatchId = bRows[0].id;
        }
      }
    }

    const rawData = await getFilteredStudentsAttendanceService({
      collegeId,
      department: department || null,
      batchId: includeAllStudents ? null : (resolvedBatchId || null),
      batchName: includeAllStudents ? null : (batch || null),
      threshold: threshold ? Number(threshold) : 75,
      onlyLowAttendance: false,
    });

    // Deduplicate by student/user ID so multi-batch students appear once
    const dedupMap = new Map();
    if (Array.isArray(rawData)) {
      rawData.forEach((st) => {
        const uId = Number(st.userId || st.user_id || st.studentId || st.student_id || st.id);
        if (uId && !dedupMap.has(uId)) {
          dedupMap.set(uId, st);
        }
      });
    }
    const data = Array.from(dedupMap.values());

    // Enrich with specific date attendance and scan records strictly scoped to this batch
    try {
      let dayRecords = [];
      let dayScans = [];

      if (resolvedBatchId) {
        dayRecords = await query(
          'SELECT user_id, batch_id, status FROM attendance WHERE DATE(session_date) = DATE(?) AND batch_id = ?',
          [targetDate, resolvedBatchId]
        );
        dayScans = await query(
          'SELECT DISTINCT user_id, batch_id FROM attendance_scans WHERE DATE(session_date) = DATE(?) AND batch_id = ?',
          [targetDate, resolvedBatchId]
        );
      } else {
        dayRecords = await query(
          'SELECT user_id, batch_id, status FROM attendance WHERE DATE(session_date) = DATE(?)',
          [targetDate]
        );
        dayScans = await query(
          'SELECT DISTINCT user_id, batch_id FROM attendance_scans WHERE DATE(session_date) = DATE(?)',
          [targetDate]
        );
      }

      const statusMap = new Map();
      (dayRecords || []).forEach(r => {
        statusMap.set(Number(r.user_id), r.status);
        if (r.batch_id) statusMap.set(`${r.user_id}_${r.batch_id}`, r.status);
      });

      const scanSet = new Set();
      (dayScans || []).forEach(s => {
        scanSet.add(Number(s.user_id));
        if (s.batch_id) scanSet.add(`${s.user_id}_${s.batch_id}`);
      });

      if (Array.isArray(data)) {
        data.forEach(st => {
          const uId = Number(st.userId || st.user_id || st.studentId || st.student_id || st.id);
          const stBatchId = resolvedBatchId || st.batch_id || st.batchId || null;

          let dayStat = null;
          let isScanned = false;

          if (stBatchId) {
            dayStat = statusMap.get(`${uId}_${stBatchId}`) || (resolvedBatchId ? statusMap.get(uId) : null);
            isScanned = scanSet.has(`${uId}_${stBatchId}`) || (resolvedBatchId ? scanSet.has(uId) : false);
          } else {
            dayStat = statusMap.get(uId) || null;
            isScanned = scanSet.has(uId);
          }

          st.today_status = dayStat || (isScanned ? 'present' : null);
          st.todayStatus = st.today_status;
          st.is_scanned = Boolean(isScanned) && String(st.today_status || '').toLowerCase() !== 'absent';
          st.isScanned = st.is_scanned;
          st.id = uId;
          st.userId = uId;
          st.studentId = uId;
        });
      }
    } catch (e) {
      console.warn('[getAllStudentsAttendance date enrich fallback]', e.message);
    }

    return sendSuccess(res, 'Students attendance list retrieved successfully', data);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/attendance/department
 * Department-wise attendance breakdown.
 */
export const getDepartmentSummary = async (req, res, next) => {
  try {
    const collegeId = req.user?.college_id || req.user?.collegeId || null;
    const data = await getDepartmentSummaryService(collegeId);
    return sendSuccess(res, 'Department attendance summary retrieved successfully', data);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/attendance/batch
 * Batch-wise attendance breakdown.
 */
export const getBatchSummary = async (req, res, next) => {
  try {
    const collegeId = req.user?.college_id || req.user?.collegeId || null;
    const data = await getBatchSummaryService(collegeId);
    return sendSuccess(res, 'Batch attendance summary retrieved successfully', data);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/attendance/dashboard-summary
 * Full attendance analytics dashboard summary for Coordinators/Admins.
 */
export const getDashboardSummary = async (req, res, next) => {
  try {
    const collegeId = req.user?.college_id || req.user?.collegeId || null;
    const threshold = req.query.threshold ? Number(req.query.threshold) : 75;
    const data = await getAttendanceDashboardSummaryService(collegeId, threshold);
    return sendSuccess(res, 'Attendance dashboard summary retrieved successfully', data);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/attendance/mark
 * Student marks their attendance Present via QR code scan or manual code
 */
export const markSelfAttendanceByCode = async (req, res, next) => {
  try {
    const userId = req.user.id || req.user.userId;
    let collegeId = req.user?.college_id || req.user?.collegeId || null;
    const { code, batch_id, date, session_date } = req.body || {};
    const todayStr = getISTDateString();
    const targetDate = date || session_date || todayStr;

    // Validate collegeId against colleges table to prevent MySQL foreign key failure
    let validCollegeId = null;
    if (collegeId) {
      try {
        const cCheck = await query(`SELECT id FROM colleges WHERE id = ?`, [collegeId]);
        if (cCheck && cCheck.length > 0) validCollegeId = cCheck[0].id;
      } catch (e) {}
    }
    if (!validCollegeId) {
      try {
        const firstCol = await query(`SELECT id FROM colleges ORDER BY id ASC LIMIT 1`);
        if (firstCol && firstCol.length > 0) validCollegeId = firstCol[0].id;
      } catch (e) {}
    }

    // Check if payload is a batch roster save ({ batch_id, date, attendance })
    if (req.body && req.body.attendance && typeof req.body.attendance === 'object' && Object.keys(req.body.attendance).length > 0) {
      const callerRole = String(req.user?.role || req.user?.role_name || '').toLowerCase().trim();
      const staffRoles = new Set(['super_admin', 'superadmin', 'college_admin', 'tpo_admin', 'admin', 'coordinator', 'mentor', 'trainer']);
      if (!staffRoles.has(callerRole)) {
        return sendError(res, 'Forbidden: Only authorized staff can mark batch roster attendance.', 403);
      }

      const attendanceMap = req.body.attendance;
      let tBatchId = batch_id;
      if (tBatchId) {
        try {
          const bCheck = await query(`SELECT id, college_id FROM batches WHERE id = ?`, [tBatchId]);
          if (!bCheck || bCheck.length === 0) {
            tBatchId = null;
          } else if (callerRole !== 'super_admin' && callerRole !== 'superadmin' && bCheck[0].college_id && validCollegeId && Number(bCheck[0].college_id) !== Number(validCollegeId)) {
            return sendError(res, 'Forbidden: Cannot mark attendance for another college batch.', 403);
          }
        } catch (e) { tBatchId = null; }
      }
      if (!tBatchId) {
        try {
          const firstB = await query(`SELECT id FROM batches ORDER BY id ASC LIMIT 1`);
          tBatchId = firstB[0]?.id || null;
        } catch (e) { tBatchId = null; }
      }

      // Find or create session for this batch & date
      const sessionObj = await findOrCreateAttendanceSession({
        collegeId: validCollegeId,
        batchId: tBatchId,
        sessionCode: `BATCH-${tBatchId}`,
        title: `Batch Session (${targetDate})`,
        sessionDate: targetDate,
      });

      const markedResults = [];
      for (const [stKey, isPresent] of Object.entries(attendanceMap)) {
        let targetUserId = null;
        const cleanKey = String(stKey).trim();

        // 1. Check if cleanKey is numeric user ID
        const numKey = parseInt(cleanKey, 10);
        if (!isNaN(numKey)) {
          const uCheck = await query(`SELECT id FROM users WHERE id = ?`, [numKey]);
          if (uCheck && uCheck.length > 0) {
            targetUserId = uCheck[0].id;
          } else {
            const sCheck = await query(`SELECT user_id FROM students WHERE id = ?`, [numKey]);
            if (sCheck && sCheck.length > 0) targetUserId = sCheck[0].user_id;
          }
        }

        // 2. Check by student roll_number or student ID string
        if (!targetUserId) {
          const sCheck = await query(
            `SELECT user_id FROM students WHERE LOWER(roll_number) = LOWER(?) OR CAST(id AS CHAR) = ? OR CAST(user_id AS CHAR) = ?`,
            [cleanKey, cleanKey, cleanKey]
          );
          if (sCheck && sCheck.length > 0) targetUserId = sCheck[0].user_id;
        }

        // 3. Check by user name string
        if (!targetUserId) {
          const uCheck = await query(`SELECT id FROM users WHERE LOWER(name) = LOWER(?)`, [cleanKey]);
          if (uCheck && uCheck.length > 0) targetUserId = uCheck[0].id;
        }

        if (targetUserId) {
          const statusVal = isPresent ? 'present' : 'absent';
          await query(
            `INSERT INTO attendance (college_id, batch_id, user_id, session_id, session_date, status, marked_by, remarks)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'Admin Roster Save')
             ON DUPLICATE KEY UPDATE 
               session_id = VALUES(session_id), 
               status = VALUES(status), 
               marked_by = VALUES(marked_by), 
               remarks = CASE 
                 WHEN VALUES(status) = 'absent' THEN VALUES(remarks)
                 WHEN attendance.remarks LIKE '%QR%' OR attendance.remarks LIKE '%Scan%' THEN attendance.remarks 
                 ELSE VALUES(remarks) 
               END`,
            [validCollegeId, tBatchId, targetUserId, sessionObj?.id || null, targetDate, statusVal, userId]
          );
          await getStudentAttendanceSummaryService(targetUserId);
          markedResults.push({ userId: targetUserId, status: statusVal });
        }
      }

      appCache.invalidate('raw_perf_');
      return sendSuccess(res, `Batch attendance saved successfully for ${markedResults.length} students!`, {
        markedCount: markedResults.length,
        session_date: targetDate,
        records: markedResults
      });
    }

    // Extract raw code string
    let rawCode = code ? String(code).trim() : '';

    // Handle JSON payload string if scanned as JSON object
    if (rawCode.startsWith('{') && rawCode.endsWith('}')) {
      try {
        const parsed = JSON.parse(rawCode);
        rawCode = parsed.code || parsed.batch_code || parsed.join_code || parsed.sessionCode || rawCode;
      } catch (e) {}
    }

    // Handle URL payload string if scanned as URL
    if (rawCode.startsWith('http://') || rawCode.startsWith('https://')) {
      try {
        const urlObj = new URL(rawCode);
        const codeParam = urlObj.searchParams.get('code') || urlObj.searchParams.get('batch_code') || urlObj.searchParams.get('join_code');
        if (codeParam) {
          rawCode = codeParam;
        } else {
          rawCode = urlObj.pathname.split('/').pop() || rawCode;
        }
      } catch (e) {}
    }

    // Handle BATCH_CODE:SALT format (e.g. "CS-2026-A:X8Y9Z" or "BATCH-1:A3K9L")
    let primaryCode = rawCode;
    if (rawCode.includes(':')) {
      primaryCode = rawCode.split(':')[0].trim();
    }

    const cleanPrimary = primaryCode.toUpperCase();
    const cleanRaw = rawCode.toUpperCase();

    if (!cleanRaw) {
      return sendError(res, 'No active QR attendance session found. Please scan the live QR code shown by your instructor.', 400);
    }

    // Strict live QR session validation with short-lived in-memory cache per exact dynamic qr_payload
    await ensureActiveQrTable();
    const nowMs = Date.now();
    let cachedSession = liveQrSessionCache.get(cleanRaw) || liveQrSessionCache.get(cleanPrimary);
    if (cachedSession && nowMs > cachedSession.expiresAt) {
      liveQrSessionCache.delete(cleanRaw);
      liveQrSessionCache.delete(cleanPrimary);
      cachedSession = null;
    }

    let validCollegeIdForSession = validCollegeId;
    let targetBatchId = batch_id;
    let targetBatchName = 'Training Session';
    let qrSessionDate = todayStr;
    let resolvedSessionId = null;

    if (cachedSession) {
      validCollegeIdForSession = cachedSession.collegeId || validCollegeId;
      targetBatchId = cachedSession.batchId || batch_id;
      targetBatchName = cachedSession.batchName || 'Training Session';
      qrSessionDate = cachedSession.sessionDate || todayStr;
      resolvedSessionId = cachedSession.sessionId || null;
    } else {
      const activeQrRows = await query(
        `SELECT id, college_id, batch_id, session_date, expires_at
         FROM active_qr_sessions
         WHERE is_active = 1
           AND expires_at >= ?
           AND (UPPER(qr_payload) = ? OR UPPER(qr_payload) = ?)
         ORDER BY id DESC
         LIMIT 1`,
        [nowMs, cleanRaw, cleanPrimary]
      );

      if (!activeQrRows || activeQrRows.length === 0) {
        return sendError(
          res,
          'Invalid or expired QR code. Please scan the live QR code currently displayed by your instructor.',
          400
        );
      }

      const activeQr = activeQrRows[0];
      targetBatchId = activeQr.batch_id || batch_id;
      qrSessionDate = activeQr.session_date || todayStr;
      validCollegeIdForSession = activeQr.college_id || validCollegeId;

      let batchCheck = [];
      if (targetBatchId) {
        batchCheck = await query(`SELECT id, status, name FROM batches WHERE id = ?`, [targetBatchId]);
      }
      if (!batchCheck || batchCheck.length === 0) {
        return sendError(res, 'Batch not found for this QR session.', 404);
      }
      if (batchCheck[0].status && (batchCheck[0].status.toLowerCase() === 'inactive' || batchCheck[0].status.toLowerCase() === 'archived')) {
        return sendError(res, `Batch '${batchCheck[0].name}' is inactive and attendance cannot be marked.`, 400);
      }

      targetBatchName = batchCheck[0].name || 'Training Session';

      // Create or find dedicated session in attendance_sessions table
      const sessionObj = await findOrCreateAttendanceSession({
        collegeId: validCollegeIdForSession,
        batchId: targetBatchId,
        sessionCode: primaryCode || 'VALIDATED',
        title: `${targetBatchName} Session`,
        sessionDate: qrSessionDate,
      });
      resolvedSessionId = sessionObj?.id || null;

      const cachePayload = {
        collegeId: validCollegeIdForSession,
        batchId: targetBatchId,
        batchName: targetBatchName,
        sessionId: resolvedSessionId,
        sessionDate: qrSessionDate,
        expiresAt: Number(activeQr.expires_at) || (nowMs + 30000),
      };
      liveQrSessionCache.set(cleanRaw, cachePayload);
      if (cleanPrimary && cleanPrimary !== cleanRaw) {
        liveQrSessionCache.set(cleanPrimary, cachePayload);
      }
    }

    // Verify the student is already enrolled in this batch before marking attendance
    if (!targetBatchId) {
      return sendError(res, 'Batch not found for this QR session.', 404);
    }
    const enrollment = await query(
      `SELECT 1 FROM student_batches WHERE user_id = ? AND batch_id = ?
       UNION
       SELECT 1 FROM students WHERE user_id = ? AND batch_id = ?
       LIMIT 1`,
      [userId, targetBatchId, userId, targetBatchId]
    );
    if (!enrollment || enrollment.length === 0) {
      return sendError(
        res,
        `You are not enrolled in "${targetBatchName}". Please join the batch using its batch code first.`,
        403
      );
    }

    const studentRealName = req.user?.name || 'Student User';

    try {
      await query(
        `INSERT INTO attendance (college_id, batch_id, user_id, session_id, session_date, status, remarks)
         VALUES (?, ?, ?, ?, ?, 'present', ?)
         ON DUPLICATE KEY UPDATE session_id = VALUES(session_id), batch_id = VALUES(batch_id), status = 'present', remarks = VALUES(remarks), updated_at = CURRENT_TIMESTAMP`,
        [validCollegeIdForSession, targetBatchId, userId, resolvedSessionId, todayStr, `Scanned QR Code: ${primaryCode || 'VALIDATED'}`]
      );
    } catch (attErr) {
      console.warn('[attendance insert fallback without updated_at]', attErr.message);
      await query(
        `INSERT INTO attendance (college_id, batch_id, user_id, session_id, session_date, status, remarks)
         VALUES (?, ?, ?, ?, ?, 'present', ?)
         ON DUPLICATE KEY UPDATE session_id = VALUES(session_id), batch_id = VALUES(batch_id), status = 'present'`,
        [validCollegeIdForSession, targetBatchId, userId, resolvedSessionId, todayStr, `Scanned QR Code: ${primaryCode || 'VALIDATED'}`]
      );
    }

    appCache.invalidate('raw_perf_');

    // Offload non-critical detailed scan logging and summary recalculation
    // so high-concurrency classroom scans return immediately without holding DB connections.
    const scanIp = req.ip || req.headers['x-forwarded-for'] || null;
    const scanAgent = req.headers['user-agent'] || null;
    setImmediate(() => {
      Promise.allSettled([
        logAttendanceScan({
          userId,
          batchId: targetBatchId,
          sessionId: resolvedSessionId,
          scannedCode: rawCode || primaryCode || 'VALIDATED',
          sessionDate: todayStr,
          status: 'present',
          ipAddress: scanIp,
          deviceInfo: scanAgent,
          remarks: `Scanned QR Code: ${primaryCode || 'VALIDATED'}`,
        }),
        getStudentAttendanceSummaryService(userId),
      ]).catch(() => {});
    });

    return sendSuccess(res, `Attendance marked Present for ${targetBatchName}!`, {
      marked: true,
      session_date: todayStr,
      status: 'present',
      summary: {
        studentName: studentRealName,
        studentId: userId,
        userId: userId,
      },
    });
  } catch (error) {
    console.error("[markSelfAttendanceByCode error]", error);
    next(error);
  }
};

/**
 * GET /api/v1/attendance/scans
 * Fetch logged-in student's scanned attendance log records from attendance_scans table.
 */
export const getMyAttendanceScans = async (req, res, next) => {
  try {
    const studentId = req.user.id || req.user.userId;
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const scans = await getStudentAttendanceScans(studentId, limit);
    return sendSuccess(res, 'Scanned attendance logs retrieved successfully', scans);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/attendance/leave-requests
 * Fetch all student leave requests from MySQL database for Coordinators/Admins
 */
export const getLeaveRequests = async (req, res, next) => {
  try {
    const collegeId = req.user?.college_id || req.user?.collegeId || 1;
    const callerId = req.user?.userId || req.user?.id;
    const isStudent = req.user?.role === 'student';

    let leaves = [];
    try {
      const sql = `SELECT l.*, 
                COALESCE(u.name, 'Student') as student_name, 
                COALESCE(u.name, 'Student') as studentName, 
                u.email, 
                COALESCE(s.roll_number, 'N/A') as roll_number, 
                COALESCE(s.roll_number, 'N/A') as rollNo, 
                s.department,
                COALESCE(b.name, 'All Batches') as batch,
                COALESCE(m.name, 'Assigned Mentor') as mentor_name
         FROM leave_requests l
         LEFT JOIN users u ON l.user_id = u.id
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN batches b ON s.batch_id = b.id
         LEFT JOIN mentor_student_assignments msa ON msa.student_id = l.user_id
         LEFT JOIN users m ON msa.mentor_id = m.id
         WHERE ${isStudent ? 'l.user_id = ?' : (req.user?.role === 'mentor' ? '(msa.mentor_id = ? OR s.mentor_id = ? OR u.mentor_id = ?)' : '(l.college_id = ? OR l.college_id IS NULL)')}
         GROUP BY l.id
         ORDER BY l.id DESC`;
      const params = isStudent ? [callerId] : (req.user?.role === 'mentor' ? [callerId, callerId, callerId] : [collegeId]);
      leaves = await query(sql, params);
    } catch (e) {
      console.warn('[DB getLeaveRequests fallback]', e.message);
    }

    const formatted = (leaves || []).map((r) => ({
      ...r,
      studentName: r.studentName || r.student_name || 'Student',
      rollNo: r.rollNo || r.roll_number || 'N/A',
      batch: r.batch || 'All Batches',
      mentorName: r.mentor_name || 'Assigned Mentor',
      requestType: r.category || r.title || 'General Leave',
      category: r.category || r.title || 'General Leave',
      reason: r.reason || '',
      attachment: r.attachment || (r.remarks && (r.remarks.includes('.') || r.remarks.length < 100) ? r.remarks : null),
      startDate: r.start_date ? getISTDateString(r.start_date) : (r.created_at ? getISTDateString(r.created_at) : getISTDateString()),
      endDate: r.end_date ? getISTDateString(r.end_date) : (r.start_date ? getISTDateString(r.start_date) : getISTDateString()),
      date: r.start_date ? getISTDateString(r.start_date) : (r.created_at ? getISTDateString(r.created_at) : getISTDateString()),
      days: Number(r.days) || 1,
      status: r.status || 'Pending',
    }));

    return sendSuccess(res, 'Leave requests retrieved successfully', formatted);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/attendance/leave-requests
 * Create a new leave / absence request
 */
export const createLeaveRequest = async (req, res, next) => {
  try {
    let collegeId = req.user?.college_id || req.user?.collegeId || null;
    if (collegeId) {
      try {
        const colExists = await query('SELECT id FROM colleges WHERE id = ? LIMIT 1', [collegeId]);
        if (!colExists || colExists.length === 0) collegeId = null;
      } catch (_) {
        collegeId = null;
      }
    }
    const userId = req.user?.id || req.user?.userId || 1;
    const {
      studentName,
      title,
      category = 'Medical Leave Application',
      reason = '',
      date,
      startDate,
      endDate,
      days = 1,
    } = req.body || {};

    const reqTitle = title || category || 'Leave Application';
    const reqStartDate = startDate || date || getISTDateString();
    const reqEndDate = endDate || reqStartDate;

    let insertId = Date.now();
    try {
      const insertResult = await query(
        `INSERT INTO leave_requests (user_id, college_id, title, category, status, days, start_date, end_date, reason)
         VALUES (?, ?, ?, ?, 'Pending', ?, ?, ?, ?)`,
        [userId, collegeId, reqTitle, category, days, reqStartDate, reqEndDate, reason]
      );
      if (insertResult && insertResult.insertId) {
        insertId = insertResult.insertId;
      }
    } catch (e) {
      console.warn('[DB createLeaveRequest fallback]', e.message);
    }

    const created = {
      id: insertId,
      studentName: studentName || req.user?.name || 'Student',
      category,
      requestType: category,
      reason,
      date: reqStartDate,
      status: 'Pending',
    };

    return sendSuccess(res, 'Leave request created successfully', created, 201);
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/v1/attendance/leave-requests/:id/status
 * Approve or Reject student leave application in database
 */
export const updateLeaveRequestStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, remarks } = req.body;
    const actionStatus = status || 'Approved';

    try {
      await query(
        `UPDATE leave_requests SET status = ?, remarks = COALESCE(?, remarks) WHERE id = ?`,
        [actionStatus, remarks || null, id]
      );

      const leaveRows = await query(
        `SELECT user_id, college_id, start_date, end_date, category FROM leave_requests WHERE id = ? LIMIT 1`,
        [id]
      );

      if (leaveRows && leaveRows.length > 0) {
        const leaveRow = leaveRows[0];
        const uId = leaveRow.user_id;
        const sDate = leaveRow.start_date;
        const eDate = leaveRow.end_date || sDate;
        const leaveCollegeId = leaveRow.college_id || req.user?.college_id || req.user?.collegeId || 1;
        const approverId = req.user?.userId || req.user?.id || null;
        const approverName = req.user?.name || 'Reviewer';

        // If approved, excuse existing AND advance/future dates in attendance
        if ((actionStatus === 'Approved' || actionStatus === 'Approved by Mentor') && sDate) {
          const excusedRemark = `Excused: ${leaveRow.category || 'Leave'}`;
          let batchId = null;
          try {
            const stRows = await query(
              `SELECT COALESCE(s.batch_id, (SELECT sb.batch_id FROM student_batches sb WHERE sb.user_id = ? ORDER BY sb.id DESC LIMIT 1)) AS batch_id
               FROM students s WHERE s.user_id = ? LIMIT 1`,
              [uId, uId]
            );
            batchId = stRows?.[0]?.batch_id || null;
          } catch (_) {}

          const startObj = new Date(sDate);
          const endObj = new Date(eDate);
          if (!isNaN(startObj.getTime()) && !isNaN(endObj.getTime())) {
            const cursor = new Date(startObj.getFullYear(), startObj.getMonth(), startObj.getDate());
            const endDay = new Date(endObj.getFullYear(), endObj.getMonth(), endObj.getDate());
            let guard = 0;
            while (cursor <= endDay && guard < 60) {
              const dateStr = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
              await query(
                `INSERT INTO attendance (college_id, batch_id, user_id, session_date, status, marked_by, remarks)
                 VALUES (?, ?, ?, ?, 'excused', ?, ?)
                 ON DUPLICATE KEY UPDATE
                   status = 'excused',
                   marked_by = VALUES(marked_by),
                   remarks = VALUES(remarks)`,
                [leaveCollegeId, batchId, uId, dateStr, approverId, excusedRemark]
              ).catch(() => {});
              cursor.setDate(cursor.getDate() + 1);
              guard += 1;
            }
          }
          await getStudentAttendanceSummaryService(uId).catch(() => {});
          appCache.invalidate('raw_perf_');
        }

        // Notify student of approval/rejection
        const isApprovedAction = actionStatus.toLowerCase().includes('approved');
        const dateRangeLabel = sDate
          ? `${getISTDateString(sDate)}${eDate && getISTDateString(eDate) !== getISTDateString(sDate) ? ` to ${getISTDateString(eDate)}` : ''}`
          : '';
        await createNotification({
          user_id: uId,
          college_id: leaveCollegeId,
          title: `Leave Request ${isApprovedAction ? 'Approved' : 'Rejected'}`,
          message: `Your ${leaveRow.category || 'Leave'} request${dateRangeLabel ? ` (${dateRangeLabel})` : ''} was ${actionStatus.toLowerCase()} by ${approverName}.${remarks ? ` Note: ${remarks}` : ''}`,
          type: isApprovedAction ? 'success' : 'alert',
          category: 'Leave Status',
          priority: 'Normal',
          target: 'Student',
          created_by: approverId,
          created_by_name: approverName,
          sender_role: req.user?.role || 'Admin',
          action_url: '/student/attendance',
          action_label: 'View Attendance',
          action_color: isApprovedAction ? 'success' : 'danger',
        }).catch(() => {});
      }
    } catch (e) {
      console.error('[DB updateLeaveRequestStatus error]', e.message);
      return sendError(res, 'Failed to update leave request status.', 500);
    }
    return sendSuccess(res, 'Leave request status updated in database', { id, status: actionStatus });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/v1/attendance/leave-requests/:id
 * Remove leave request from database
 */
export const deleteLeaveRequest = async (req, res, next) => {
  try {
    const { id } = req.params;
    const callerId = req.user?.userId || req.user?.id;
    const isStaffOrAdmin = ['super_admin', 'college_admin', 'coordinator', 'mentor'].includes(req.user?.role);

    try {
      if (isStaffOrAdmin) {
        await query(`DELETE FROM leave_requests WHERE id = ?`, [id]);
      } else {
        await query(`DELETE FROM leave_requests WHERE id = ? AND user_id = ?`, [id, callerId]);
      }
    } catch (e) {
      console.warn('[DB deleteLeaveRequest fallback]', e.message);
    }
    return sendSuccess(res, 'Leave request removed successfully', { id });
  } catch (error) {
    next(error);
  }
};


/**
 * GET /api/v1/attendance/history-records
 * Fetch previous attendance history sessions for Admin & Coordinator.
 */
export const getBatchAttendanceHistory = async (req, res, next) => {
  try {
    const collegeId = req.user?.college_id || req.user?.collegeId || null;
    const { batch_id, limit = 50 } = req.query;

    let queryStr = `
      SELECT 
        a.batch_id as batchId,
        DATE_FORMAT(MAX(a.session_date), '%Y-%m-%d') as date,
        COALESCE(MAX(b.name), 'Training Batch') as batchName,
        COALESCE(MAX(b.join_code), MAX(b.code), CONCAT('BATCH-', a.batch_id)) as batchCode,
        COALESCE(NULLIF(TRIM(MAX(b.trainer)), ''), NULLIF(TRIM(MAX(b.mentor)), ''), '') as trainer,
        (SELECT COUNT(DISTINCT u_tot.id)
         FROM users u_tot
         WHERE LOWER(u_tot.role) = 'student'
           AND COALESCE(u_tot.is_active, 1) = 1
           AND (u_tot.college_id = COALESCE(MAX(b.college_id), ?) OR ? IS NULL)) as portalTotalStudents,
        (SELECT COUNT(DISTINCT uid)
         FROM (
           SELECT s_en.user_id AS uid FROM students s_en WHERE s_en.batch_id = a.batch_id
           UNION
           SELECT sb_en.user_id AS uid FROM student_batches sb_en WHERE sb_en.batch_id = a.batch_id
         ) enrolled_batch) as batchEnrolledStudents,
        COUNT(a.id) as total,
        SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) as present,
        SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent,
        ROUND((SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) / COUNT(a.id)) * 100) as rate,
        COALESCE(MAX(u.name), 'QR Scan') as savedBy,
        DATE_FORMAT(MAX(COALESCE(a.updated_at, a.created_at, a.session_date)), '%b %d, %Y, %h:%i %p') as savedAt
      FROM attendance a
      LEFT JOIN batches b ON a.batch_id = b.id
      LEFT JOIN users u ON a.marked_by = u.id
      WHERE (a.college_id = ? OR ? IS NULL)
    `;
    const params = [collegeId, collegeId, collegeId, collegeId];

    if (batch_id) {
      queryStr += ` AND a.batch_id = ?`;
      params.push(batch_id);
    }

    queryStr += `
      GROUP BY a.batch_id, DATE(a.session_date)
      ORDER BY MAX(a.session_date) DESC, a.batch_id ASC
      LIMIT ?
    `;
    params.push(Number(limit) || 50);

    let history;
    try {
      history = await query(queryStr, params);
    } catch (histErr) {
      if (histErr.code === 'ER_BAD_FIELD_ERROR' || histErr.message?.includes('updated_at')) {
        const safeQueryStr = queryStr.replace('a.updated_at, ', '');
        history = await query(safeQueryStr, params);
      } else {
        throw histErr;
      }
    }

    const formattedHistory = (history || []).map((row, idx) => {
      const present = Number(row.present) || 0;
      const total = Math.max(
        Number(row.portalTotalStudents) || 0,
        Number(row.batchEnrolledStudents) || 0,
        Number(row.total) || 0,
        present
      );
      const absent = Math.max(0, total - present);
      const rate = total > 0 ? Math.round((present / total) * 100) : 0;
      return {
        id: `HIST-${row.batchId}-${row.date}-${idx}`,
        batchId: row.batchId,
        date: row.date,
        batchCode: row.batchCode,
        batchName: row.batchName,
        trainer: row.trainer || '',
        portalTotalStudents: Number(row.portalTotalStudents) || total,
        total,
        present,
        absent,
        rate,
        savedBy: row.savedBy || 'System Admin',
        savedAt: row.savedAt || formatISTDateTime(new Date())
      };
    });

    return sendSuccess(res, 'Batch attendance history retrieved successfully', formattedHistory);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/attendance/session-roster
 * Fetch individual student attendance records for a historical batch session.
 */
export const getSessionRoster = async (req, res, next) => {
  try {
    const { batch_id, date } = req.query;
    if (!batch_id || !date) {
      return sendError(res, 'batch_id and date are required', 400);
    }

    let collegeId = req.user?.college_id || req.user?.collegeId || null;
    const batchRows = await query('SELECT college_id FROM batches WHERE id = ? LIMIT 1', [batch_id]);
    if (batchRows && batchRows.length > 0 && batchRows[0].college_id) {
      collegeId = batchRows[0].college_id;
    }

    const rows = await query(
      `SELECT 
         u.id as userId,
         u.name,
         COALESCE(NULLIF(TRIM(s.roll_number), ''), CONCAT('STU-', u.id)) as rollNo,
         COALESCE(
           NULLIF(TRIM(d.code), ''),
           NULLIF(TRIM(d2.code), ''),
           NULLIF(TRIM(d.name), ''),
           NULLIF(TRIM(s.department), ''),
           NULLIF(TRIM(u.department), ''),
           ''
         ) as department,
         COALESCE(a.status, 'absent') as status,
         a.remarks,
         (CASE 
           WHEN a.id IS NULL OR LOWER(a.status) = 'absent' THEN NULL
           WHEN LOWER(a.status) = 'excused' THEN 'Excused'
           WHEN EXISTS (
             SELECT 1 FROM attendance_scans sc 
             WHERE sc.user_id = u.id 
               AND (sc.batch_id = a.batch_id OR a.batch_id IS NULL) 
               AND DATE(sc.session_date) = DATE(a.session_date)
           ) OR a.remarks LIKE '%QR%' OR a.remarks LIKE '%Scan%' THEN 'QR Scan'
           ELSE 'Manual' 
         END) as mode
       FROM users u
       LEFT JOIN attendance a ON a.user_id = u.id AND a.batch_id = ? AND DATE(a.session_date) = DATE(?)
       LEFT JOIN students s ON s.user_id = u.id
       LEFT JOIN departments d ON d.id = s.department_id
       LEFT JOIN departments d2 ON d.id IS NULL
         AND (d2.college_id = u.college_id OR d2.college_id IS NULL)
         AND (
           LOWER(TRIM(d2.name)) = LOWER(TRIM(COALESCE(s.department, u.department, '')))
           OR LOWER(TRIM(d2.code)) = LOWER(TRIM(COALESCE(s.department, u.department, '')))
         )
       WHERE LOWER(u.role) = 'student'
         AND COALESCE(u.is_active, 1) = 1
         AND (u.college_id = ? OR ? IS NULL)
       GROUP BY u.id, u.name, s.roll_number, d.code, d2.code, d.name, s.department, u.department, a.id, a.status, a.remarks, a.batch_id, a.session_date
       ORDER BY u.name ASC`,
      [batch_id, date, collegeId, collegeId]
    );

    return sendSuccess(res, 'Session roster retrieved successfully', rows || []);
  } catch (error) {
    next(error);
  }
};

let hoursColEnsured = false;
const ensureHoursPerSessionColumn = async () => {
  if (hoursColEnsured) return;
  try {
    await query('ALTER TABLE colleges ADD COLUMN hours_per_session DECIMAL(4,1) DEFAULT 8.0');
  } catch (_) {}
  hoursColEnsured = true;
};

const resolveCollegeId = async (req) => {
  const cid = req.user?.college_id || req.user?.collegeId || null;
  if (cid) {
    const check = await query('SELECT id FROM colleges WHERE id = ? LIMIT 1', [cid]);
    if (check && check.length > 0) return check[0].id;
  }
  const first = await query('SELECT id FROM colleges ORDER BY id ASC LIMIT 1');
  return first && first.length > 0 ? first[0].id : 1;
};

export const getAttendanceSettings = async (req, res, next) => {
  try {
    await ensureHoursPerSessionColumn();
    const collegeId = await resolveCollegeId(req);
    const rows = await query('SELECT hours_per_session FROM colleges WHERE id = ? LIMIT 1', [collegeId]);
    const hoursPerSession = Number(rows?.[0]?.hours_per_session) || 8;
    return sendSuccess(res, 'Attendance settings retrieved', { hoursPerSession });
  } catch (error) {
    next(error);
  }
};

export const updateAttendanceSettings = async (req, res, next) => {
  try {
    await ensureHoursPerSessionColumn();
    const collegeId = await resolveCollegeId(req);
    const raw = Number(req.body?.hoursPerSession);
    if (!Number.isFinite(raw) || raw < 0.5 || raw > 24) {
      return sendError(res, 'Hours per session must be between 0.5 and 24', 400);
    }
    const hoursPerSession = Math.round(raw * 10) / 10;
    await query('UPDATE colleges SET hours_per_session = ? WHERE id = ?', [hoursPerSession, collegeId]);
    return sendSuccess(res, 'Attendance settings updated', { hoursPerSession });
  } catch (error) {
    next(error);
  }
};

let activeQrTableEnsured = false;
const liveQrSessionCache = new Map();
const invalidateLiveQrCacheForBatch = (batchId) => {
  if (!batchId) return;
  for (const [key, val] of liveQrSessionCache.entries()) {
    if (Number(val?.batchId) === Number(batchId)) {
      liveQrSessionCache.delete(key);
    }
  }
};
const ensureActiveQrTable = async () => {
  if (activeQrTableEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS active_qr_sessions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      college_id INT NULL,
      batch_id INT NOT NULL,
      qr_payload VARCHAR(191) NOT NULL,
      session_date VARCHAR(20) NOT NULL,
      created_by INT NULL,
      expires_at BIGINT NOT NULL,
      is_active TINYINT(1) DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_qr_payload (qr_payload),
      INDEX idx_qr_batch_active (batch_id, is_active)
    )
  `);
  activeQrTableEnsured = true;
};

/**
 * POST /api/v1/attendance/qr-session
 * Registers a live rotating QR code opened by an Admin/Instructor.
 */
export const startLiveQrSession = async (req, res, next) => {
  try {
    await ensureActiveQrTable();
    const collegeId = await resolveCollegeId(req);
    const createdBy = req.user?.userId || req.user?.id || null;
    const { batch_id, batch_code, qr_payload, ttl_seconds, session_date } = req.body || {};

    const cleanPayload = String(qr_payload || '').trim();
    if (!cleanPayload) {
      return sendError(res, 'qr_payload is required', 400);
    }

    let targetBatchId = batch_id ? Number(batch_id) : null;
    if (!targetBatchId && batch_code) {
      const bRows = await query(
        `SELECT id FROM batches WHERE UPPER(code) = UPPER(?) OR UPPER(join_code) = UPPER(?) LIMIT 1`,
        [String(batch_code).trim(), String(batch_code).trim()]
      );
      if (bRows && bRows.length > 0) targetBatchId = bRows[0].id;
    }
    if (!targetBatchId) {
      return sendError(res, 'Valid batch_id or batch_code is required', 400);
    }

    const ttlMs = Math.min(600, Math.max(10, Number(ttl_seconds) || 60)) * 1000;
    const graceMs = 30 * 1000; // 30s grace window so mid-scan rotations & queued classroom scans don't fail
    const expiresAt = Date.now() + ttlMs + graceMs;
    const effectiveDate = String(session_date || getISTDateString()).slice(0, 10);

    // Expire any older QR sessions for this batch (leaving a 25s grace window if still active)
    await query(
      `UPDATE active_qr_sessions SET expires_at = LEAST(expires_at, ?) WHERE batch_id = ? AND is_active = 1`,
      [Date.now() + 25000, targetBatchId]
    );

    await query(
      `INSERT INTO active_qr_sessions (college_id, batch_id, qr_payload, session_date, created_by, expires_at, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [collegeId, targetBatchId, cleanPayload, effectiveDate, createdBy, expiresAt]
    );

    return sendSuccess(res, 'Live QR session registered', {
      batch_id: targetBatchId,
      qr_payload: cleanPayload,
      expires_at: expiresAt,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/v1/attendance/qr-session
 * Closes any active live QR sessions for a batch when the Admin closes the QR modal.
 */
export const stopLiveQrSession = async (req, res, next) => {
  try {
    await ensureActiveQrTable();
    const { batch_id, batch_code } = req.body || req.query || {};

    let targetBatchId = batch_id ? Number(batch_id) : null;
    if (!targetBatchId && batch_code) {
      const bRows = await query(
        `SELECT id FROM batches WHERE UPPER(code) = UPPER(?) OR UPPER(join_code) = UPPER(?) LIMIT 1`,
        [String(batch_code).trim(), String(batch_code).trim()]
      );
      if (bRows && bRows.length > 0) targetBatchId = bRows[0].id;
    }

    if (targetBatchId) {
      invalidateLiveQrCacheForBatch(targetBatchId);
      await query(
        `UPDATE active_qr_sessions SET is_active = 0 WHERE batch_id = ? AND is_active = 1`,
        [targetBatchId]
      );
    }

    return sendSuccess(res, 'Live QR session closed');
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/v1/attendance/session-roster
 * Permanently deletes all attendance records (and scans) for a specific batch & session date.
 */
export const deleteSessionRoster = async (req, res, next) => {
  try {
    const batchId = req.query?.batch_id || req.body?.batch_id;
    const date = req.query?.date || req.body?.date;
    if (!batchId || !date) {
      return sendError(res, 'batch_id and date are required', 400);
    }

    const role = (req.user?.role || '').toLowerCase();
    const collegeId = await resolveCollegeId(req);

    // Fetch affected users first so we can refresh their summaries cleanly
    const affectedRows = await query(
      `SELECT DISTINCT user_id FROM attendance
       WHERE batch_id = ? AND DATE(session_date) = DATE(?)
       ${role !== 'super_admin' && collegeId ? 'AND (college_id = ? OR college_id IS NULL)' : ''}`,
      role !== 'super_admin' && collegeId ? [batchId, date, collegeId] : [batchId, date]
    );

    const delResult = await query(
      `DELETE FROM attendance
       WHERE batch_id = ? AND DATE(session_date) = DATE(?)
       ${role !== 'super_admin' && collegeId ? 'AND (college_id = ? OR college_id IS NULL)' : ''}`,
      role !== 'super_admin' && collegeId ? [batchId, date, collegeId] : [batchId, date]
    );

    try {
      await query(
        `DELETE FROM attendance_scans WHERE batch_id = ? AND DATE(session_date) = DATE(?)`,
        [batchId, date]
      );
    } catch (_) {}

    try {
      await query(
        `DELETE FROM attendance_sessions WHERE batch_id = ? AND DATE(session_date) = DATE(?)`,
        [batchId, date]
      );
    } catch (_) {}

    try {
      await query(
        `DELETE FROM active_qr_sessions WHERE batch_id = ? AND DATE(session_date) = DATE(?)`,
        [batchId, date]
      );
    } catch (_) {}

    if (Array.isArray(affectedRows)) {
      for (const row of affectedRows) {
        if (row.user_id) {
          await getStudentAttendanceSummaryService(row.user_id).catch(() => {});
        }
      }
    }

    appCache.invalidate('raw_perf_');

    return sendSuccess(res, 'Attendance session roster deleted successfully', {
      deletedCount: delResult?.affectedRows || 0,
      batch_id: Number(batchId),
      date,
    });
  } catch (error) {
    next(error);
  }
};
