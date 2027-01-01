import { query } from '../config/db.js';
import { getISTDateString } from '../utils/dateTime.js';

// In-memory fallback store for defaulters and intervention records
const mockDefaulters = new Map();
const mockInterventionLogs = new Map();

/**
 * Save or update a student defaulter record (Avoids duplicates)
 */
export const saveOrUpdateDefaulterModel = async (defaulterData) => {
  const {
    student_id,
    user_id,
    attendance_score,
    overall_score,
    reasons,
    weak_areas,
    status = 'Needs Attention',
  } = defaulterData;

  const sId = Number(student_id || user_id);
  const reasonsJson = JSON.stringify(reasons || []);
  const weakAreasJson = JSON.stringify(weak_areas || []);

  try {
    // Check if active defaulter record exists in DB
    const existing = await query(
      `SELECT id FROM defaulters WHERE student_id = ? OR user_id = ? LIMIT 1`,
      [sId, sId]
    );

    if (existing && existing.length > 0) {
      const defId = existing[0].id;
      await query(
        `UPDATE defaulters 
         SET attendance_score = ?, overall_score = ?, reasons = ?, weak_areas = ?, status = ?, updated_at = NOW() 
         WHERE id = ?`,
        [attendance_score, overall_score, reasonsJson, weakAreasJson, status, defId]
      );
      return { id: defId, ...defaulterData, status };
    } else {
      const res = await query(
        `INSERT INTO defaulters 
          (student_id, user_id, attendance_score, overall_score, reasons, weak_areas, status, created_at, updated_at) 
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [sId, sId, attendance_score, overall_score, reasonsJson, weakAreasJson, status]
      );
      if (res && res.insertId) {
        return { id: res.insertId, ...defaulterData, status };
      }
    }
  } catch (error) {
    console.warn(`[Intervention Model] DB query fallback: ${error.message}`);
  }

  // In-memory store fallback
  const existingMock = mockDefaulters.get(sId);
  if (existingMock) {
    existingMock.attendance_score = attendance_score;
    existingMock.overall_score = overall_score;
    existingMock.reasons = reasons;
    existingMock.weak_areas = weak_areas;
    existingMock.updated_at = new Date().toISOString();
    mockDefaulters.set(sId, existingMock);
    return existingMock;
  }

  const newMock = {
    id: Date.now() + Math.floor(Math.random() * 1000),
    student_id: sId,
    user_id: sId,
    attendance_score,
    overall_score,
    reasons,
    weak_areas,
    status: status || 'Needs Attention',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  mockDefaulters.set(sId, newMock);
  return newMock;
};

/**
 * Add a new intervention history log entry for a student
 */
export const addInterventionLogModel = async (logData) => {
  const {
    student_id,
    user_id,
    mentor_id,
    mentor_name = 'Assigned Mentor',
    interaction_date = getISTDateString(),
    notes = '',
    action_taken = '',
    recommendations = '',
    status = 'Action Taken',
    next_followup = null,
  } = logData;

  const sId = Number(student_id || user_id);

  try {
    const res = await query(
      `INSERT INTO interventions 
        (student_id, user_id, mentor_id, mentor_name, interaction_date, notes, action_taken, recommendations, status, next_followup, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        sId,
        sId,
        mentor_id || 5,
        mentor_name,
        interaction_date,
        notes,
        action_taken,
        recommendations,
        status,
        next_followup,
      ]
    );

    // Update main defaulter status to match intervention status
    await query(
      `UPDATE defaulters SET status = ?, updated_at = NOW() WHERE student_id = ? OR user_id = ?`,
      [status, sId, sId]
    );

    if (res && res.insertId) {
      return { id: res.insertId, ...logData };
    }
  } catch (error) {
    console.warn(`[Intervention Model] DB insert log fallback: ${error.message}`);
  }

  // Update in-memory defaulter status
  const existingDefaulter = mockDefaulters.get(sId);
  if (existingDefaulter) {
    existingDefaulter.status = status;
    existingDefaulter.updated_at = new Date().toISOString();
    mockDefaulters.set(sId, existingDefaulter);
  }

  // Add to intervention history
  if (!mockInterventionLogs.has(sId)) {
    mockInterventionLogs.set(sId, []);
  }

  const logs = mockInterventionLogs.get(sId);
  const newLog = {
    id: Date.now() + Math.floor(Math.random() * 1000),
    student_id: sId,
    user_id: sId,
    mentor_id: mentor_id || 5,
    mentor_name,
    interaction_date,
    notes,
    action_taken,
    recommendations,
    status,
    next_followup,
    created_at: new Date().toISOString(),
  };

  logs.unshift(newLog);
  mockInterventionLogs.set(sId, logs);
  return newLog;
};

/**
 * Get all intervention history entries for a student
 */
export const getInterventionHistoryModel = async (studentId) => {
  const sId = Number(studentId);

  try {
    const rows = await query(
      `SELECT * FROM interventions WHERE student_id = ? OR user_id = ? ORDER BY id DESC`,
      [sId, sId]
    );
    if (rows && Array.isArray(rows) && rows.length > 0) return rows;
  } catch (error) {
    console.warn(`[Intervention Model] DB query history fallback: ${error.message}`);
  }

  return mockInterventionLogs.get(sId) || [];
};

/**
 * Get all defaulters in database or memory
 */
export const getAllDefaultersModel = async (filters = {}) => {
  const { college_id, department_id, batch_id, status } = filters;

  try {
    let sql = `
      SELECT d.*,
             u.name as student_name,
             u.email,
             COALESCE(NULLIF(TRIM(s.roll_number), ''), CONCAT('STU-', u.id)) as roll_number,
             COALESCE(s.college_id, u.college_id) as college_id,
             c.name as college_name,
             s.department_id,
             s.department,
             COALESCE(s.batch_id, MIN(sb.batch_id)) as effective_batch_id,
             MAX(b.name) as batch_name,
             (SELECT ROUND((SUM(CASE WHEN LOWER(att.status) IN ('present', 'late') THEN 1 ELSE 0 END) / NULLIF(COUNT(att.id), 0)) * 100)
              FROM attendance att
              WHERE att.user_id = u.id) as live_attendance_pct,
             (SELECT COUNT(DISTINCT bt.id)
              FROM batch_tasks bt
              WHERE bt.batch_id = COALESCE(s.batch_id, MIN(sb.batch_id))
                AND bt.id NOT IN (
                  SELECT ts.task_id FROM task_submissions ts
                  WHERE ts.user_id = u.id
                    AND (LOWER(COALESCE(ts.status, '')) IN ('passed', 'completed', 'accepted', 'partial') OR COALESCE(ts.marks_obtained, ts.score, 0) > 0)
                )) as missed_assignments_count,
             (SELECT ROUND((qa.score / NULLIF(qa.total_marks, 0)) * 100)
              FROM quiz_attempts qa
              WHERE qa.user_id = u.id
              ORDER BY qa.completed_at DESC, qa.id DESC
              LIMIT 1) as live_last_test_score,
             (SELECT COUNT(DISTINCT aa.assessment_id)
              FROM assessment_attempts aa
              WHERE aa.user_id = u.id AND aa.status = 'completed') as quiz_attempts_count,
             (SELECT COUNT(*)
              FROM assessments a
              WHERE (a.is_published = 1 OR a.status = 'published')
                AND (a.college_id IS NULL OR a.college_id = COALESCE(s.college_id, u.college_id))
                AND (a.batch_id IS NULL OR a.batch_id = COALESCE(s.batch_id, sb.batch_id))) as total_quizzes_count
      FROM defaulters d
      JOIN users u ON d.user_id = u.id
      LEFT JOIN students s ON s.user_id = u.id
      LEFT JOIN student_batches sb ON sb.user_id = u.id
      LEFT JOIN colleges c ON COALESCE(s.college_id, u.college_id) = c.id
      LEFT JOIN batches b ON COALESCE(s.batch_id, sb.batch_id) = b.id
      WHERE 1=1
    `;
    const params = [];
    if (college_id) {
      sql += ' AND (s.college_id = ? OR u.college_id = ?)';
      params.push(parseInt(college_id, 10), parseInt(college_id, 10));
    }
    if (department_id) {
      const numDept = parseInt(department_id, 10);
      if (!isNaN(numDept)) {
        sql += ' AND (s.department_id = ? OR s.department = ?)';
        params.push(numDept, String(department_id));
      } else {
        sql += ' AND (s.department LIKE ?)';
        params.push(`%${department_id}%`);
      }
    }
    if (batch_id) {
      sql += ' AND (s.batch_id = ? OR sb.batch_id = ?)';
      params.push(parseInt(batch_id, 10), parseInt(batch_id, 10));
    }
    if (status && status !== 'all') {
      sql += ' AND d.status = ?';
      params.push(String(status));
    }

    sql += ' GROUP BY d.id, u.id, u.name, u.email, s.roll_number, s.college_id, u.college_id, c.name, s.department_id, s.department, s.batch_id';
    sql += ' ORDER BY d.updated_at DESC';

    const rows = await query(sql, params);
    if (rows && Array.isArray(rows) && rows.length > 0) {
      return rows.map((r) => {
        const parsedReasons = typeof r.reasons === 'string' ? JSON.parse(r.reasons) : (r.reasons || []);
        const parsedWeakAreas = typeof r.weak_areas === 'string' ? JSON.parse(r.weak_areas) : (r.weak_areas || []);
        const attNum =
          r.live_attendance_pct !== null && r.live_attendance_pct !== undefined
            ? Number(r.live_attendance_pct)
            : r.attendance_score !== null && r.attendance_score !== undefined
            ? parseFloat(String(r.attendance_score).replace('%', ''))
            : null;
        const attendanceVal = Number.isFinite(attNum) ? Math.round(attNum) : null;
        const lastTestVal =
          r.live_last_test_score !== null && r.live_last_test_score !== undefined
            ? Math.round(Number(r.live_last_test_score))
            : r.overall_score !== null && r.overall_score !== undefined && Number(r.overall_score) > 0
            ? Math.round(Number(r.overall_score))
            : null;
        const missedVal = r.effective_batch_id ? Number(r.missed_assignments_count || 0) : null;
        const riskLabel = r.priority === 'High' ? 'High Risk' : r.priority === 'Medium' ? 'Moderate Risk' : (r.status || 'Needs Attention');

        return {
          ...r,
          name: r.student_name || null,
          rollNo: r.roll_number || null,
          rollNumber: r.roll_number || null,
          department: r.department || null,
          batch: r.batch_name || null,
          batchName: r.batch_name || null,
          batch_name: r.batch_name || null,
          attendance: attendanceVal,
          missedAssignments: missedVal,
          lastTestScore: lastTestVal,
          quizzesAttempted: Number(r.quiz_attempts_count ?? 0),
          totalQuizzes: Number(r.total_quizzes_count ?? 0),
          reasons: parsedReasons,
          reason: Array.isArray(parsedReasons) ? parsedReasons.join(', ') : String(parsedReasons || ''),
          weak_areas: parsedWeakAreas,
          riskLevel: riskLabel,
        };
      });
    }
  } catch (error) {
    console.warn(`[Intervention Model] DB query all defaulters fallback: ${error.message}`);
  }

  return [];
};
