import { query } from '../config/db.js';
import { saveOrUpdateDefaulterModel } from '../models/intervention.model.js';

let tableInitialized = false;

export const resolveDefaulterRiskLevel = ({
  batchJoined = true,
  attendance = null,
  tasksCompleted = null,
  totalTasks = null,
  overallScore = null,
} = {}) => {
  const att = attendance !== null && attendance !== undefined ? Number(attendance) : null;
  const score = overallScore !== null && overallScore !== undefined ? Number(overallScore) : null;
  const totalT = Number(totalTasks || 0);
  const doneT = Number(tasksCompleted || 0);
  const taskPct = totalT > 0 ? Math.round((doneT / totalT) * 100) : null;

  if (
    batchJoined === false ||
    (att !== null && Number.isFinite(att) && att < 50) ||
    (score !== null && Number.isFinite(score) && score < 40) ||
    (taskPct !== null && taskPct < 30)
  ) {
    return 'High Risk';
  }

  if (
    (att !== null && Number.isFinite(att) && att < 75) ||
    (score !== null && Number.isFinite(score) && score < 60) ||
    (taskPct !== null && taskPct < 60)
  ) {
    return 'Moderate Risk';
  }

  return 'Low Risk';
};

export const ensureDefaulterRequestsTable = async () => {
  if (tableInitialized) return;
  await query(`
    CREATE TABLE IF NOT EXISTS mentor_defaulter_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      college_id INT NULL,
      student_id INT NOT NULL,
      mentor_id INT NOT NULL,
      batch_joined TINYINT(1) DEFAULT 0,
      batch_name VARCHAR(255) NULL,
      attendance_pct DECIMAL(5,2) NULL,
      tasks_completed INT DEFAULT 0,
      total_tasks INT DEFAULT 0,
      reason TEXT NULL,
      approval_status ENUM('pending', 'approved', 'rejected') DEFAULT 'pending',
      reviewed_by INT NULL,
      reviewed_at TIMESTAMP NULL,
      admin_note TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_mentor_student_defaulter (mentor_id, student_id),
      INDEX idx_mdr_college_status (college_id, approval_status),
      INDEX idx_mdr_student (student_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  tableInitialized = true;
};

export const createOrUpdateDefaulterRequest = async ({
  collegeId = null,
  studentId,
  mentorId,
  batchJoined = false,
  batchName = null,
  attendancePct = null,
  tasksCompleted = 0,
  totalTasks = 0,
  reason = null,
}) => {
  await ensureDefaulterRequestsTable();
  const cleanReason = reason && String(reason).trim() ? String(reason).trim() : null;

  await query(
    `INSERT INTO mentor_defaulter_requests
      (college_id, student_id, mentor_id, batch_joined, batch_name, attendance_pct, tasks_completed, total_tasks, reason, approval_status, reviewed_by, reviewed_at, admin_note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL)
     ON DUPLICATE KEY UPDATE
       college_id = VALUES(college_id),
       batch_joined = VALUES(batch_joined),
       batch_name = VALUES(batch_name),
       attendance_pct = VALUES(attendance_pct),
       tasks_completed = VALUES(tasks_completed),
       total_tasks = VALUES(total_tasks),
       reason = VALUES(reason),
       approval_status = 'pending',
       reviewed_by = NULL,
       reviewed_at = NULL,
       admin_note = NULL,
       updated_at = NOW()`,
    [
      collegeId,
      Number(studentId),
      Number(mentorId),
      batchJoined ? 1 : 0,
      batchName || null,
      attendancePct !== null && attendancePct !== undefined ? Number(attendancePct) : null,
      Number(tasksCompleted) || 0,
      Number(totalTasks) || 0,
      cleanReason,
    ]
  );

  const rows = await query(
    `SELECT * FROM mentor_defaulter_requests WHERE mentor_id = ? AND student_id = ? LIMIT 1`,
    [Number(mentorId), Number(studentId)]
  );
  return rows[0] || null;
};

export const getMentorDefaulterRequests = async (mentorId) => {
  await ensureDefaulterRequestsTable();
  return query(
    `SELECT r.*,
            u.name AS student_name,
            u.email AS student_email,
            COALESCE(s.roll_number, 'N/A') AS roll_number,
            COALESCE(b.name, r.batch_name, 'Not Joined') AS current_batch_name
       FROM mentor_defaulter_requests r
       JOIN users u ON u.id = r.student_id
       LEFT JOIN students s ON s.user_id = r.student_id
       LEFT JOIN batches b ON b.id = s.batch_id
      WHERE r.mentor_id = ?
      ORDER BY FIELD(r.approval_status, 'pending', 'approved', 'rejected'), r.updated_at DESC`,
    [Number(mentorId)]
  );
};

export const getAdminDefaulterRequests = async (collegeId = null) => {
  await ensureDefaulterRequestsTable();
  return query(
    `SELECT r.*,
            u.name AS student_name,
            u.email AS student_email,
            COALESCE(s.roll_number, 'N/A') AS roll_number,
            COALESCE(d.code, d.name, s.department, 'GEN') AS department,
            COALESCE(b.name, r.batch_name, 'Not Joined') AS current_batch_name,
            m.name AS mentor_name,
            m.email AS mentor_email
       FROM mentor_defaulter_requests r
       JOIN users u ON u.id = r.student_id
       LEFT JOIN students s ON s.user_id = r.student_id
       LEFT JOIN departments d ON d.id = s.department_id
       LEFT JOIN batches b ON b.id = s.batch_id
       LEFT JOIN users m ON m.id = r.mentor_id
      WHERE (? IS NULL OR COALESCE(r.college_id, u.college_id) = ?)
      ORDER BY FIELD(r.approval_status, 'pending', 'approved', 'rejected'), r.updated_at DESC`,
    [collegeId, collegeId]
  );
};

export const reviewDefaulterRequest = async ({ requestId, adminId, collegeId = null, action, adminNote = null }) => {
  await ensureDefaulterRequestsTable();
  const normalizedAction = String(action || '').toLowerCase().trim();
  const nextStatus = normalizedAction === 'approve' || normalizedAction === 'approved'
    ? 'approved'
    : normalizedAction === 'reject' || normalizedAction === 'rejected'
      ? 'rejected'
      : null;

  if (!nextStatus) {
    throw new Error('Invalid action: must be approve or reject');
  }

  const rows = await query(
    `SELECT r.*, u.college_id AS student_college_id
       FROM mentor_defaulter_requests r
       JOIN users u ON u.id = r.student_id
      WHERE r.id = ?
      LIMIT 1`,
    [Number(requestId)]
  );
  const existing = rows[0];
  if (!existing) return null;

  if (collegeId && existing.college_id && Number(existing.college_id) !== Number(collegeId)) {
    const err = new Error('Access denied: Cross-college defaulter request review is forbidden');
    err.status = 403;
    throw err;
  }

  await query(
    `UPDATE mentor_defaulter_requests
        SET approval_status = ?,
            reviewed_by = ?,
            reviewed_at = NOW(),
            admin_note = ?
      WHERE id = ?`,
    [nextStatus, Number(adminId), adminNote ? String(adminNote).trim() : null, Number(requestId)]
  );

  if (nextStatus === 'approved') {
    const reasonText = existing.reason
      ? `Mentor Flagged: ${existing.reason}`
      : 'Flagged by Mentor (Approved by Admin)';
    await saveOrUpdateDefaulterModel({
      student_id: existing.student_id,
      user_id: existing.student_id,
      attendance_score: existing.attendance_pct !== null ? Number(existing.attendance_pct) : null,
      overall_score: null,
      reasons: [reasonText],
      weak_areas: existing.batch_joined ? [] : ['Batch Not Joined'],
      status: 'Needs Attention',
    });
  }

  const updated = await query(`SELECT * FROM mentor_defaulter_requests WHERE id = ? LIMIT 1`, [Number(requestId)]);
  return updated[0] || null;
};

export const getApprovedMentorDefaulters = async ({ collegeId = null, mentorId = null } = {}) => {
  await ensureDefaulterRequestsTable();
  return query(
    `SELECT r.*,
            u.name AS student_name,
            COALESCE(s.roll_number, 'N/A') AS roll_number,
            COALESCE(d.code, d.name, s.department, 'GEN') AS department,
            COALESCE(b.name, r.batch_name, 'Not Joined') AS current_batch_name,
            m.name AS mentor_name
       FROM mentor_defaulter_requests r
       JOIN users u ON u.id = r.student_id
       LEFT JOIN students s ON s.user_id = r.student_id
       LEFT JOIN departments d ON d.id = s.department_id
       LEFT JOIN batches b ON b.id = s.batch_id
       LEFT JOIN users m ON m.id = r.mentor_id
      WHERE r.approval_status = 'approved'
        AND (? IS NULL OR COALESCE(r.college_id, u.college_id) = ?)
        AND (? IS NULL OR r.mentor_id = ?)
      ORDER BY r.reviewed_at DESC, r.updated_at DESC`,
    [collegeId, collegeId, mentorId, mentorId]
  );
};
