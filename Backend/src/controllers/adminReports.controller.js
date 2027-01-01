import { query } from '../config/db.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { createNotification } from '../services/notification.service.js';
import { getISTDateString } from '../utils/dateTime.js';

const toInt = (val, fallback = null) => {
  const n = parseInt(String(val ?? '').replace(/[^0-9-]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

const parsePagination = (q = {}) => {
  const exportAll = String(q.exportAll || '').toLowerCase() === 'true';
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const limit = exportAll ? 10000 : Math.min(200, Math.max(10, parseInt(q.limit, 10) || 25));
  const offset = exportAll ? 0 : (page - 1) * limit;
  return { page, limit, offset, exportAll };
};

const resolveCollegeContext = (req) => {
  const role = String(req.user?.role || req.user?.role_name || '').toLowerCase();
  const isSuperAdmin = role === 'super_admin';
  const collegeId = isSuperAdmin
    ? (toInt(req.query?.collegeId) || toInt(req.user?.college_id) || null)
    : (toInt(req.user?.college_id) || null);
  return { isSuperAdmin, collegeId, role };
};

const buildStudentScopeWhere = ({
  collegeId,
  academicYear,
  departmentId,
  batchId,
  search,
}) => {
  const where = [
    `LOWER(COALESCE(u.role, '')) = 'student'`,
    `COALESCE(u.is_approved, 1) = 1`,
  ];
  const params = [];

  if (collegeId) {
    where.push(`COALESCE(s.college_id, u.college_id) = ?`);
    params.push(collegeId);
  }
  if (academicYear && academicYear !== 'all') {
    where.push(`(b.academic_year = ? OR s.year = ?)`);
    params.push(String(academicYear).trim(), String(academicYear).trim());
  }
  if (departmentId && departmentId !== 'all') {
    const deptNum = toInt(departmentId);
    if (deptNum) {
      where.push(`(s.department_id = ? OR d.id = ?)`);
      params.push(deptNum, deptNum);
    }
  }
  if (batchId && batchId !== 'all') {
    const bNum = toInt(batchId);
    if (bNum) {
      where.push(
        `(s.batch_id = ? OR EXISTS (SELECT 1 FROM student_batches sb WHERE sb.user_id = u.id AND sb.batch_id = ?))`
      );
      params.push(bNum, bNum);
    }
  }
  if (search && String(search).trim()) {
    const term = `%${String(search).trim()}%`;
    where.push(`(u.name LIKE ? OR s.roll_number LIKE ? OR u.email LIKE ?)`);
    params.push(term, term, term);
  }

  return { whereSql: where.join(' AND '), params };
};

const validateBatchAndDeptAccess = async (collegeId, batchId, departmentId) => {
  if (batchId && batchId !== 'all') {
    const bNum = toInt(batchId);
    if (!bNum) return { ok: false, error: 'Invalid batchId parameter' };
    const [bRow] = (await query(`SELECT id, college_id FROM batches WHERE id = ? LIMIT 1`, [bNum])) || [];
    if (!bRow) return { ok: false, error: 'Batch not found' };
    if (collegeId && Number(bRow.college_id) !== Number(collegeId)) {
      return { ok: false, error: 'Access denied: batch belongs to another college', status: 403 };
    }
  }
  if (departmentId && departmentId !== 'all') {
    const dNum = toInt(departmentId);
    if (!dNum) return { ok: false, error: 'Invalid departmentId parameter' };
    const [dRow] = (await query(`SELECT id, college_id FROM departments WHERE id = ? LIMIT 1`, [dNum])) || [];
    if (!dRow) return { ok: false, error: 'Department not found' };
    if (collegeId && Number(dRow.college_id) !== Number(collegeId)) {
      return { ok: false, error: 'Access denied: department belongs to another college', status: 403 };
    }
  }
  return { ok: true };
};

// ---------------------------------------------------------------------------
// GET /api/v1/admin/reports/filters
// ---------------------------------------------------------------------------
export const getReportFilters = async (req, res, next) => {
  try {
    const { isSuperAdmin, collegeId } = resolveCollegeContext(req);
    if (!isSuperAdmin && !collegeId) {
      return sendError(res, 'College scope not found for admin account', 403);
    }

    const collegeWhere = collegeId ? 'WHERE college_id = ?' : '';
    const collegeParams = collegeId ? [collegeId] : [];

    const [collegeRow] = collegeId
      ? (await query(`SELECT id, name, code FROM colleges WHERE id = ? LIMIT 1`, [collegeId]).catch(() => [])) || []
      : [];

    const departments = await query(
      `SELECT id, name, code FROM departments ${collegeWhere} ORDER BY name ASC`,
      collegeParams
    ).catch(() => []);

    const batches = await query(
      `SELECT id, name, COALESCE(code, join_code) AS code, academic_year, department_id,
              COALESCE(NULLIF(TRIM(trainer), ''), NULLIF(TRIM(mentor), ''), '') AS trainer
         FROM batches
        ${collegeWhere ? `${collegeWhere} AND` : 'WHERE'} COALESCE(status, 'active') != 'deleted'
        ORDER BY id DESC`,
      collegeParams
    ).catch(() => []);

    const academicYears = Array.from(
      new Set((batches || []).map((b) => b.academic_year).filter(Boolean))
    );

    const tasks = await query(
      `SELECT bt.id, bt.title, bt.batch_id, b.name AS batch_name
         FROM batch_tasks bt
         JOIN batches b ON bt.batch_id = b.id
        ${collegeId ? 'WHERE b.college_id = ?' : ''}
        ORDER BY bt.id DESC`,
      collegeParams
    ).catch(() => []);

    const quizzes = await query(
      `SELECT a.id, a.title, a.batch_id, a.total_marks
         FROM assessments a
        ${collegeWhere}
        ORDER BY a.id DESC`,
      collegeParams
    ).catch(() => []);

    const mentors = await query(
      `SELECT id, name, email
         FROM users
        WHERE LOWER(COALESCE(role, '')) LIKE '%mentor%'
          AND COALESCE(is_approved, 1) = 1
          AND COALESCE(is_active, 1) = 1
          ${collegeId ? 'AND college_id = ?' : ''}
        ORDER BY name ASC`,
      collegeParams
    ).catch(() => []);

    return sendSuccess(res, 'Report filters retrieved', {
      college: collegeRow || { id: collegeId, name: 'TrainX Institution' },
      academicYears,
      departments: departments || [],
      batches: batches || [],
      mentors: mentors || [],
      tasks: tasks || [],
      quizzes: quizzes || [],
    });
  } catch (error) {
    next(error);
  }
};

// ---------------------------------------------------------------------------
// GET /api/v1/admin/reports/overall
// ---------------------------------------------------------------------------
const fetchEnrichedStudents = async ({
  collegeId,
  academicYear,
  departmentId,
  batchId,
  search,
  startDate,
  endDate,
}) => {
  const { whereSql, params } = buildStudentScopeWhere({
    collegeId,
    academicYear,
    departmentId,
    batchId,
    search,
  });

  const dateCondTs = `${startDate ? 'AND DATE(ts.submitted_at) >= ?' : ''} ${endDate ? 'AND DATE(ts.submitted_at) <= ?' : ''}`;
  const dateCondAa = `${startDate ? 'AND DATE(aa.submitted_at) >= ?' : ''} ${endDate ? 'AND DATE(aa.submitted_at) <= ?' : ''}`;
  const dateCondAt = `${startDate ? 'AND at2.session_date >= ?' : ''} ${endDate ? 'AND at2.session_date <= ?' : ''}`;
  const dateCondPps = `${startDate ? 'AND DATE(pps.submitted_at) >= ?' : ''} ${endDate ? 'AND DATE(pps.submitted_at) <= ?' : ''}`;
  const dateParams = [...(startDate ? [startDate] : []), ...(endDate ? [endDate] : [])];

  const studentMetricsSql = `
    SELECT u.id AS userId,
           u.name AS studentName,
           u.email,
           COALESCE(s.roll_number, 'N/A') AS rollNumber,
           COALESCE(d.code, d.name, s.department, 'GEN') AS department,
           COALESCE(d.name, s.department, 'General') AS departmentFull,
           s.batch_id AS batchId,
           COALESCE(b.name, 'Unassigned') AS batchName,
           COALESCE(b.academic_year, s.year, '—') AS academicYear,
           (SELECT COUNT(DISTINCT bt2.id)
              FROM batch_tasks bt2
             WHERE bt2.batch_id = s.batch_id
                OR bt2.batch_id IN (SELECT sb2.batch_id FROM student_batches sb2 WHERE sb2.user_id = u.id)) AS assignedTasks,
           (SELECT COUNT(DISTINCT ts.task_id)
              FROM task_submissions ts
             WHERE ts.user_id = u.id
               AND ts.task_id IN (
                 SELECT bt3.id FROM batch_tasks bt3
                  WHERE bt3.batch_id = s.batch_id
                     OR bt3.batch_id IN (SELECT sb4.batch_id FROM student_batches sb4 WHERE sb4.user_id = u.id)
               )
               ${dateCondTs}) AS completedTasks,
           (SELECT COUNT(DISTINCT aa.assessment_id)
              FROM assessment_attempts aa
             WHERE aa.user_id = u.id AND LOWER(COALESCE(aa.status, '')) NOT IN ('in_progress', 'started') ${dateCondAa}) AS quizzesAttempted,
           (SELECT ROUND(AVG(COALESCE(aa.percentage, CASE WHEN COALESCE(aa.total_marks, 0) > 0 THEN (COALESCE(aa.marks_obtained, aa.score, 0) / aa.total_marks) * 100 ELSE NULL END)), 1)
              FROM assessment_attempts aa
             WHERE aa.user_id = u.id AND LOWER(COALESCE(aa.status, '')) NOT IN ('in_progress', 'started') ${dateCondAa}) AS avgQuizPct,
           GREATEST(
             (SELECT COUNT(DISTINCT at2.batch_id, DATE(at2.session_date))
                FROM attendance at2
               WHERE at2.user_id = u.id ${dateCondAt}),
             (SELECT COUNT(DISTINCT atb.batch_id, DATE(atb.session_date))
                FROM attendance atb
               WHERE (atb.batch_id = s.batch_id
                  OR atb.batch_id IN (SELECT sb_a.batch_id FROM student_batches sb_a WHERE sb_a.user_id = u.id))
                 ${dateCondAt.replace(/at2\./g, 'atb.')})
           ) AS totalAttendanceSessions,
           (SELECT SUM(CASE WHEN LOWER(at2.status) IN ('present', 'late') THEN 1 ELSE 0 END)
              FROM attendance at2
             WHERE at2.user_id = u.id ${dateCondAt}) AS presentAttendanceSessions,
           (SELECT COUNT(DISTINCT pp.id)
              FROM practice_problems pp
             WHERE pp.college_id = COALESCE(s.college_id, u.college_id)
               AND (pp.batch_id IS NULL OR pp.batch_id = s.batch_id OR pp.batch_id IN (SELECT sb3.batch_id FROM student_batches sb3 WHERE sb3.user_id = u.id))) AS assignedCoding,
           (SELECT COUNT(DISTINCT combined_solved.pid)
              FROM (
                SELECT pps.problem_id AS pid
                  FROM practice_problem_submissions pps
                 WHERE pps.user_id = u.id
                   AND LOWER(COALESCE(pps.status, '')) IN ('solved', 'passed', 'completed', 'accepted')
                   ${dateCondPps}
                UNION
                SELECT cs.problem_id AS pid
                  FROM coding_submissions cs
                 WHERE (cs.student_id = u.id OR cs.student_id = s.id)
                   AND LOWER(COALESCE(cs.status, '')) IN ('solved', 'passed', 'completed', 'accepted')
              ) combined_solved) AS solvedCoding,
           (SELECT COUNT(*)
              FROM roadmap_items ri
              JOIN roadmaps r ON ri.roadmap_id = r.id
             WHERE r.student_id = u.id) AS roadmapItems,
           (SELECT ROUND(AVG(COALESCE(ri.progress, CASE WHEN LOWER(COALESCE(ri.status, '')) = 'completed' THEN 100 ELSE 0 END)), 1)
              FROM roadmap_items ri
              JOIN roadmaps r ON ri.roadmap_id = r.id
             WHERE r.student_id = u.id) AS avgRoadmapPct
      FROM users u
      LEFT JOIN students s ON s.user_id = u.id
      LEFT JOIN departments d ON s.department_id = d.id
      LEFT JOIN batches b ON s.batch_id = b.id
     WHERE ${whereSql}
     ORDER BY department ASC, rollNumber ASC, u.name ASC
  `;

  const allStudents = await query(studentMetricsSql, [
    ...dateParams,
    ...dateParams,
    ...dateParams,
    ...dateParams,
    ...dateParams,
    ...dateParams,
    ...params,
  ]);

  // Also merge quiz results stored in student_quiz_completions (matches Quiz Results page)
  // so Overall Reports, Mentor Reports, and Mentor Rankings all stay in sync.
  const quizCompByUser = new Map();
  const userIds = (allStudents || []).map((r) => r.userId).filter(Boolean);
  if (userIds.length > 0) {
    const placeholders = userIds.map(() => '?').join(',');
    const dateCondComp = dateParams.length === 2 ? ' AND DATE(completed_at) BETWEEN ? AND ?' : '';
    const compRows = await query(
      `SELECT user_id AS userId, quiz_id AS quizId, score_text AS scoreText
         FROM student_quiz_completions
        WHERE user_id IN (${placeholders})${dateCondComp}`,
      [...userIds, ...dateParams]
    ).catch(() => []);
    for (const c of compRows || []) {
      const uid = Number(c.userId);
      if (!quizCompByUser.has(uid)) quizCompByUser.set(uid, []);
      let pct = 100;
      if (c.scoreText && String(c.scoreText).includes('/')) {
        const parts = String(c.scoreText).replace(/[^0-9/]/g, '').split('/');
        if (parts.length === 2) {
          const cNum = parseInt(parts[0], 10);
          const tNum = parseInt(parts[1], 10);
          if (!Number.isNaN(cNum) && !Number.isNaN(tNum) && tNum > 0) {
            pct = Math.round((cNum / tNum) * 100);
          }
        }
      }
      quizCompByUser.get(uid).push(pct);
    }
  }

  return (allStudents || []).map((r) => {
    const assigned = Number(r.assignedTasks || 0);
    const completed = Number(r.completedTasks || 0);
    const taskPct = assigned > 0 ? round1((completed / assigned) * 100) : 0;
    const attemptCount = Number(r.quizzesAttempted || 0);
    const compPcts = quizCompByUser.get(Number(r.userId)) || [];
    const mergedQuizzesAttempted = Math.max(attemptCount, compPcts.length);
    const quizPct = r.avgQuizPct != null
      ? round1(r.avgQuizPct)
      : (compPcts.length > 0 ? round1(compPcts.reduce((a, b) => a + b, 0) / compPcts.length) : 0);
    const totalAtt = Number(r.totalAttendanceSessions || 0);
    const presAtt = Number(r.presentAttendanceSessions || 0);
    const attPct = totalAtt > 0 ? Math.round((presAtt / totalAtt) * 100) : 0;
    const assignedCoding = Number(r.assignedCoding || 0);
    const solvedCoding = Number(r.solvedCoding || 0);
    const codingPct =
      assignedCoding > 0 ? round1(Math.min(100, (solvedCoding / assignedCoding) * 100)) : solvedCoding > 0 ? 100 : 0;
    const roadmapItems = Number(r.roadmapItems || 0);
    const roadmapPct = r.avgRoadmapPct != null ? round1(r.avgRoadmapPct) : 0;

    // Fair average across core tracked metrics (Tasks, Quiz, Attendance).
    // Self-paced extras (Coding Practice pool & AI Roadmap) are included only once
    // a student actually starts them, so 75 unattempted practice problems or an
    // unstarted roadmap don't drag every student into "Needs Attention".
    const allFields = [
      assigned > 0 ? taskPct : null,
      solvedCoding > 0 ? codingPct : null,
      quizPct,
      roadmapPct > 0 ? roadmapPct : null,
      totalAtt > 0 ? attPct : null,
    ].filter((v) => v !== null);
    const overallPct = allFields.length > 0
      ? round1(allFields.reduce((a, b) => a + b, 0) / allFields.length)
      : 0;
    const rowStatus = overallPct >= 75 ? 'On Track' : overallPct >= 50 ? 'Moderate' : 'Needs Attention';

    return {
      userId: r.userId,
      studentName: r.studentName,
      rollNumber: r.rollNumber,
      email: r.email,
      department: r.department,
      departmentFull: r.departmentFull,
      batchId: r.batchId || null,
      batchName: r.batchName,
      academicYear: r.academicYear,
      assignedTasks: assigned,
      completedTasks: completed,
      pendingTasks: Math.max(0, assigned - completed),
      taskCompletionPct: taskPct,
      assignedCoding,
      solvedCoding,
      codingPct,
      quizzesAttempted: mergedQuizzesAttempted,
      avgQuizPct: quizPct,
      roadmapItems,
      roadmapPct,
      totalAttendanceSessions: totalAtt,
      presentAttendanceSessions: presAtt,
      attendancePct: attPct,
      overallPct,
      status: rowStatus,
    };
  });
};

export const getOverallReport = async (req, res, next) => {
  try {
    const { isSuperAdmin, collegeId } = resolveCollegeContext(req);
    if (!isSuperAdmin && !collegeId) {
      return sendError(res, 'College scope not found', 403);
    }

    const {
      groupBy = 'student',
      academicYear,
      departmentId,
      batchId,
      search,
      startDate,
      endDate,
      status,
    } = req.query;

    const access = await validateBatchAndDeptAccess(collegeId, batchId, departmentId);
    if (!access.ok) return sendError(res, access.error, access.status || 400);

    const { page, limit, offset } = parsePagination(req.query);
    const { whereSql, params } = buildStudentScopeWhere({
      collegeId,
      academicYear,
      departmentId,
      batchId,
      search: groupBy === 'batch' ? '' : search,
    });

    // 1. College-wide KPIs (filtered by same college)
    const cFilter = collegeId ? 'college_id = ?' : '1=1';
    const cParams = collegeId ? [collegeId] : [];

    const [[studentCountRow], [deptCountRow], [batchCountRow], [taskStatsRow], [quizStatsRow], [attStatsRow], [codingStatsRow], [roadmapStatsRow]] =
      await Promise.all([
        query(
          `SELECT COUNT(DISTINCT u.id) AS totalStudents
             FROM users u
             LEFT JOIN students s ON s.user_id = u.id
             LEFT JOIN batches b ON s.batch_id = b.id
             LEFT JOIN departments d ON s.department_id = d.id
            WHERE ${whereSql}`,
          params
        ).catch(() => [{ totalStudents: 0 }]),
        query(`SELECT COUNT(*) AS totalDepartments FROM departments WHERE ${cFilter}`, cParams).catch(() => [
          { totalDepartments: 0 },
        ]),
        query(
          `SELECT COUNT(*) AS totalBatches FROM batches WHERE ${cFilter} AND COALESCE(status, 'active') != 'deleted'`,
          cParams
        ).catch(() => [{ totalBatches: 0 }]),
        query(
          `SELECT COUNT(DISTINCT bt.id) AS totalTasks,
                  COUNT(DISTINCT CASE WHEN LOWER(COALESCE(ts.status, '')) IN ('passed', 'completed', 'accepted') THEN CONCAT(ts.user_id, '_', ts.task_id) END) AS completedSubmissions,
                  COUNT(DISTINCT CONCAT(ts.user_id, '_', ts.task_id)) AS submittedPairs
             FROM batch_tasks bt
             JOIN batches b ON bt.batch_id = b.id
             LEFT JOIN task_submissions ts ON ts.task_id = bt.id
            WHERE ${collegeId ? 'b.college_id = ?' : '1=1'}
              ${batchId && batchId !== 'all' ? 'AND bt.batch_id = ?' : ''}`,
          [...(collegeId ? [collegeId] : []), ...(batchId && batchId !== 'all' ? [toInt(batchId)] : [])]
        ).catch(() => [{ totalTasks: 0, completedSubmissions: 0, submittedPairs: 0 }]),
        query(
          `SELECT COUNT(DISTINCT a.id) AS totalQuizzes,
                  COUNT(DISTINCT CASE WHEN LOWER(COALESCE(aa.status, '')) NOT IN ('in_progress', 'started') AND aa.id IS NOT NULL THEN aa.user_id END) AS participants,
                  ROUND(AVG(CASE WHEN LOWER(COALESCE(aa.status, '')) NOT IN ('in_progress', 'started') AND aa.id IS NOT NULL THEN COALESCE(aa.percentage, CASE WHEN COALESCE(aa.total_marks, 0) > 0 THEN (COALESCE(aa.marks_obtained, aa.score, 0) / aa.total_marks) * 100 ELSE NULL END) END), 1) AS avgQuizScore
             FROM assessments a
             LEFT JOIN assessment_attempts aa ON aa.assessment_id = a.id
            WHERE ${collegeId ? 'a.college_id = ?' : '1=1'}
              ${batchId && batchId !== 'all' ? 'AND a.batch_id = ?' : ''}`,
          [...(collegeId ? [collegeId] : []), ...(batchId && batchId !== 'all' ? [toInt(batchId)] : [])]
        ).catch(() => [{ totalQuizzes: 0, participants: 0, avgQuizScore: 0 }]),
        query(
          `SELECT COUNT(*) AS totalRecords,
                  SUM(CASE WHEN LOWER(status) IN ('present', 'late') THEN 1 ELSE 0 END) AS presentCount
             FROM attendance
            WHERE ${cFilter}
              ${batchId && batchId !== 'all' ? 'AND batch_id = ?' : ''}
              ${startDate ? 'AND session_date >= ?' : ''}
              ${endDate ? 'AND session_date <= ?' : ''}`,
          [
            ...cParams,
            ...(batchId && batchId !== 'all' ? [toInt(batchId)] : []),
            ...(startDate ? [startDate] : []),
            ...(endDate ? [endDate] : []),
          ]
        ).catch(() => [{ totalRecords: 0, presentCount: 0 }]),
        query(
          `SELECT COUNT(DISTINCT pp.id) AS totalProblems,
                  COUNT(DISTINCT CASE WHEN LOWER(COALESCE(pps.status, '')) IN ('solved', 'passed', 'completed', 'accepted') THEN CONCAT(pps.user_id, '_', pps.problem_id) END) AS solvedSubmissions
             FROM practice_problems pp
             LEFT JOIN practice_problem_submissions pps ON pps.problem_id = pp.id
            WHERE ${collegeId ? 'pp.college_id = ?' : '1=1'}
              ${batchId && batchId !== 'all' ? 'AND (pp.batch_id IS NULL OR pp.batch_id = ?)' : ''}`,
          [...(collegeId ? [collegeId] : []), ...(batchId && batchId !== 'all' ? [toInt(batchId)] : [])]
        ).catch(() => [{ totalProblems: 0, solvedSubmissions: 0 }]),
        query(
          `SELECT COUNT(DISTINCT r.id) AS totalRoadmapsGenerated,
                  ROUND(AVG(COALESCE(ri.progress, CASE WHEN LOWER(COALESCE(ri.status, '')) = 'completed' THEN 100 ELSE 0 END)), 1) AS avgRoadmapPct
             FROM roadmaps r
             LEFT JOIN roadmap_items ri ON ri.roadmap_id = r.id
             JOIN users u ON r.student_id = u.id
             LEFT JOIN students s ON s.user_id = u.id
             LEFT JOIN batches b ON s.batch_id = b.id
             LEFT JOIN departments d ON s.department_id = d.id
            WHERE ${whereSql}`,
          params
        ).catch(() => [{ totalRoadmapsGenerated: 0, avgRoadmapPct: 0 }]),
      ]);

    const totalStudents = Number(studentCountRow?.totalStudents || 0);
    const totalTasks = Number(taskStatsRow?.totalTasks || 0);
    const completedTasks = Number(taskStatsRow?.completedSubmissions || 0);
    const totalExpectedTasks = totalStudents * totalTasks;
    const pendingTasks = Math.max(0, totalExpectedTasks - Number(taskStatsRow?.submittedPairs || 0));
    const quizParticipationPct =
      totalStudents > 0 ? round1((Number(quizStatsRow?.participants || 0) / totalStudents) * 100) : 0;
    const overallAttendancePct =
      Number(attStatsRow?.totalRecords || 0) > 0
        ? Math.round((Number(attStatsRow.presentCount || 0) / Number(attStatsRow.totalRecords)) * 100)
        : 0;
    const totalCodingProblems = Number(codingStatsRow?.totalProblems || 0);
    const solvedCodingSubmissions = Number(codingStatsRow?.solvedSubmissions || 0);
    const codingCompletionPct =
      totalStudents > 0 && totalCodingProblems > 0
        ? round1(Math.min(100, (solvedCodingSubmissions / (totalStudents * totalCodingProblems)) * 100))
        : 0;

    const kpis = {
      totalStudents,
      totalDepartments: Number(deptCountRow?.totalDepartments || 0),
      totalBatches: Number(batchCountRow?.totalBatches || 0),
      totalTasks,
      completedTasks,
      pendingTasks,
      totalQuizzes: Number(quizStatsRow?.totalQuizzes || 0),
      quizParticipationPct,
      avgQuizScore: round1(quizStatsRow?.avgQuizScore || 0),
      overallAttendancePct,
      totalCodingProblems,
      solvedCodingSubmissions,
      codingCompletionPct,
      totalRoadmapsGenerated: Number(roadmapStatsRow?.totalRoadmapsGenerated || 0),
      avgRoadmapPct: round1(roadmapStatsRow?.avgRoadmapPct || 0),
    };

    // 2. Grouped breakdown rows
    const enrichedStudents = await fetchEnrichedStudents({
      collegeId,
      academicYear,
      departmentId,
      batchId,
      search: groupBy === 'batch' ? '' : search,
      startDate,
      endDate,
    });

    let rows = [];
    if (groupBy === 'department' || groupBy === 'batch' || groupBy === 'college') {
      const map = new Map();
      enrichedStudents.forEach((st) => {
        const key =
          groupBy === 'department'
            ? st.department
            : groupBy === 'batch'
            ? st.batchName
            : 'College Overall';
        if (!map.has(key)) {
          map.set(key, {
            groupName: key,
            batchId: groupBy === 'batch' ? st.batchId : null,
            studentsCount: 0,
            assignedTasks: 0,
            maxAssignedTasks: 0,
            completedTasks: 0,
            assignedCoding: 0,
            solvedCoding: 0,
            quizzesAttempted: 0,
            quizSum: 0,
            quizCount: 0,
            roadmapSum: 0,
            roadmapCount: 0,
            attSum: 0,
            attCount: 0,
            overallSum: 0,
          });
        }
        const g = map.get(key);
        if (groupBy === 'batch' && !g.batchId && st.batchId) g.batchId = st.batchId;
        g.studentsCount += 1;
        g.assignedTasks += st.assignedTasks;
        g.completedTasks += st.completedTasks;
        g.assignedCoding += st.assignedCoding;
        g.solvedCoding += st.solvedCoding;
        g.quizzesAttempted += st.quizzesAttempted;
        if (st.quizzesAttempted > 0) {
          g.quizSum += st.avgQuizPct;
          g.quizCount += 1;
        }
        if (st.roadmapItems > 0) {
          g.roadmapSum += st.roadmapPct;
          g.roadmapCount += 1;
        }
        if (st.totalAttendanceSessions > 0) {
          g.attSum += st.attendancePct;
          g.attCount += 1;
        }
        g.overallSum += st.overallPct;
      });

      if (groupBy === 'batch') {
        const [batchTaskCounts, batchQuizCounts, batchPracticeCounts] = await Promise.all([
          query(
            `SELECT bt.batch_id AS batchId, COUNT(DISTINCT bt.id) AS cnt
               FROM batch_tasks bt
               JOIN batches b ON bt.batch_id = b.id
              WHERE ${collegeId ? 'b.college_id = ?' : '1=1'}
              GROUP BY bt.batch_id`,
            collegeId ? [collegeId] : []
          ).catch(() => []),
          query(
            `SELECT a.batch_id AS batchId, COUNT(DISTINCT a.id) AS cnt
               FROM assessments a
              WHERE ${collegeId ? 'a.college_id = ?' : '1=1'}
              GROUP BY a.batch_id`,
            collegeId ? [collegeId] : []
          ).catch(() => []),
          query(
            `SELECT pp.batch_id AS batchId, COUNT(DISTINCT pp.id) AS cnt
               FROM practice_problems pp
              WHERE ${collegeId ? 'pp.college_id = ?' : '1=1'}
              GROUP BY pp.batch_id`,
            collegeId ? [collegeId] : []
          ).catch(() => []),
        ]);

        const taskByBatch = new Map((batchTaskCounts || []).map((r) => [Number(r.batchId), Number(r.cnt || 0)]));
        let globalQuizCount = 0;
        const quizByBatch = new Map();
        (batchQuizCounts || []).forEach((r) => {
          if (r.batchId == null) globalQuizCount += Number(r.cnt || 0);
          else quizByBatch.set(Number(r.batchId), Number(r.cnt || 0));
        });
        let globalPracticeCount = 0;
        const practiceByBatch = new Map();
        (batchPracticeCounts || []).forEach((r) => {
          if (r.batchId == null) globalPracticeCount += Number(r.cnt || 0);
          else practiceByBatch.set(Number(r.batchId), Number(r.cnt || 0));
        });

        const searchTerm = search ? String(search).trim().toLowerCase() : '';
        rows = Array.from(map.values())
          .filter((g) => !searchTerm || String(g.groupName || '').toLowerCase().includes(searchTerm))
          .map((g) => ({
            groupName: g.groupName,
            studentsCount: g.studentsCount,
            assignedTasks: g.batchId ? (taskByBatch.get(Number(g.batchId)) || 0) : 0,
            assignedQuizzes: g.batchId ? (quizByBatch.get(Number(g.batchId)) || 0) + globalQuizCount : 0,
            practiceQuestions: g.batchId ? (practiceByBatch.get(Number(g.batchId)) || 0) + globalPracticeCount : 0,
            attendancePct: g.attCount > 0 ? Math.round(g.attSum / g.attCount) : 0,
          }));
      } else {
        rows = Array.from(map.values()).map((g) => ({
          groupName: g.groupName,
          studentsCount: g.studentsCount,
          assignedTasks: g.assignedTasks,
          completedTasks: g.completedTasks,
          taskCompletionPct: g.assignedTasks > 0 ? round1((g.completedTasks / g.assignedTasks) * 100) : 0,
          assignedCoding: g.assignedCoding,
          solvedCoding: g.solvedCoding,
          codingPct: g.assignedCoding > 0 ? round1(Math.min(100, (g.solvedCoding / g.assignedCoding) * 100)) : 0,
          quizzesAttempted: g.quizzesAttempted,
          avgQuizPct: g.quizCount > 0 ? round1(g.quizSum / g.quizCount) : 0,
          roadmapPct: g.roadmapCount > 0 ? round1(g.roadmapSum / g.roadmapCount) : 0,
          attendancePct: g.attCount > 0 ? Math.round(g.attSum / g.attCount) : 0,
          overallPct: g.studentsCount > 0 ? round1(g.overallSum / g.studentsCount) : 0,
        }));
      }
    } else {
      const statusOrder = { 'on track': 0, moderate: 1, 'needs attention': 2 };
      const filteredRows = status && status !== 'all'
        ? enrichedStudents.filter((r) => r.status.toLowerCase() === String(status).toLowerCase())
        : [...enrichedStudents];
      rows = filteredRows.sort((a, b) => {
        const orderA = statusOrder[String(a.status || '').toLowerCase()] ?? 3;
        const orderB = statusOrder[String(b.status || '').toLowerCase()] ?? 3;
        if (orderA !== orderB) return orderA - orderB;
        if ((b.overallPct ?? 0) !== (a.overallPct ?? 0)) return (b.overallPct ?? 0) - (a.overallPct ?? 0);
        return String(a.studentName || '').localeCompare(String(b.studentName || ''));
      });
    }

    const total = rows.length;
    const pagedRows = rows.slice(offset, offset + limit);

    return sendSuccess(res, 'Overall report generated', {
      kpis,
      groupBy,
      rows: pagedRows,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) {
    next(error);
  }
};

// ---------------------------------------------------------------------------
// GET /api/v1/admin/reports/tasks
// ---------------------------------------------------------------------------
export const getTaskReports = async (req, res, next) => {
  try {
    const { isSuperAdmin, collegeId } = resolveCollegeContext(req);
    if (!isSuperAdmin && !collegeId) return sendError(res, 'College scope not found', 403);

    const { mode = 'overall', departmentId, batchId, taskId, search, startDate, endDate, status } = req.query;
    const access = await validateBatchAndDeptAccess(collegeId, batchId, departmentId);
    if (!access.ok) return sendError(res, access.error, access.status || 400);

    const { page, limit, offset } = parsePagination(req.query);

    const taskWhere = [collegeId ? 'b.college_id = ?' : '1=1'];
    const taskParams = collegeId ? [collegeId] : [];
    if (batchId && batchId !== 'all') {
      taskWhere.push('bt.batch_id = ?');
      taskParams.push(toInt(batchId));
    }
    if (departmentId && departmentId !== 'all') {
      taskWhere.push('b.department_id = ?');
      taskParams.push(toInt(departmentId));
    }
    if (taskId && taskId !== 'all') {
      taskWhere.push('bt.id = ?');
      taskParams.push(toInt(taskId));
    }
    if (startDate) {
      taskWhere.push('COALESCE(bt.task_date, DATE(bt.created_at)) >= ?');
      taskParams.push(startDate);
    }
    if (endDate) {
      taskWhere.push('COALESCE(bt.task_date, DATE(bt.created_at)) <= ?');
      taskParams.push(endDate);
    }

    const taskRows = await query(
      `SELECT bt.id AS taskId,
              bt.title AS taskTitle,
              bt.topic,
              bt.points,
              bt.batch_id AS batchId,
              b.name AS batchName,
              COALESCE(d.code, d.name, 'GEN') AS department,
              COALESCE(bt.task_date, DATE_FORMAT(bt.created_at, '%Y-%m-%d')) AS assignedDate,
              bt.deadline AS dueDate,
              (SELECT COUNT(DISTINCT uid)
                 FROM (
                   SELECT s1.user_id AS uid FROM students s1 WHERE s1.batch_id = bt.batch_id
                   UNION
                   SELECT sb1.user_id AS uid FROM student_batches sb1 WHERE sb1.batch_id = bt.batch_id
                 ) enrolled
              ) AS totalAssigned,
              (SELECT COUNT(DISTINCT ts1.user_id)
                 FROM task_submissions ts1
                WHERE ts1.task_id = bt.id) AS submittedCount,
              (SELECT COUNT(DISTINCT ts2.user_id)
                 FROM task_submissions ts2
                WHERE ts2.task_id = bt.id
                  AND bt.deadline IS NOT NULL AND bt.deadline != ''
                  AND ts2.submitted_at > STR_TO_DATE(REPLACE(SUBSTRING(bt.deadline, 1, 16), 'T', ' '), '%Y-%m-%d %H:%i')) AS lateCount
         FROM batch_tasks bt
         JOIN batches b ON bt.batch_id = b.id
         LEFT JOIN departments d ON b.department_id = d.id
        WHERE ${taskWhere.join(' AND ')}
        ORDER BY bt.id DESC`,
      taskParams
    );

    const formattedTasks = (taskRows || []).map((t) => {
      const assigned = Number(t.totalAssigned || 0);
      const submitted = Number(t.submittedCount || 0);
      const pending = Math.max(0, assigned - submitted);
      return {
        ...t,
        totalAssigned: assigned,
        submittedCount: submitted,
        pendingCount: pending,
        lateCount: Number(t.lateCount || 0),
        completionPct: assigned > 0 ? round1((submitted / assigned) * 100) : 0,
      };
    });

    if (mode === 'overall') {
      const filtered = search
        ? formattedTasks.filter(
            (t) =>
              t.taskTitle.toLowerCase().includes(search.toLowerCase()) ||
              t.batchName.toLowerCase().includes(search.toLowerCase())
          )
        : formattedTasks;
      const total = filtered.length;
      return sendSuccess(res, 'Overall task report generated', {
        mode,
        summary: {
          totalTasks: filtered.length,
          totalSubmissions: filtered.reduce((a, b) => a + b.submittedCount, 0),
          totalPending: filtered.reduce((a, b) => a + b.pendingCount, 0),
          avgCompletionPct:
            filtered.length > 0
              ? round1(filtered.reduce((a, b) => a + b.completionPct, 0) / filtered.length)
              : 0,
        },
        rows: filtered.slice(offset, offset + limit),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }

    // Batch-wise or Individual Student submission-level rows
    const { whereSql, params } = buildStudentScopeWhere({
      collegeId,
      departmentId,
      batchId,
      search,
    });

    const studentRows = await query(
      `SELECT u.id AS userId,
              u.name AS studentName,
              COALESCE(s.roll_number, 'N/A') AS rollNumber,
              COALESCE(d.code, d.name, s.department, 'GEN') AS department,
              b.id AS batchId,
              b.name AS batchName,
              bt.id AS taskId,
              bt.title AS taskTitle,
              bt.points AS maxMarks,
              COALESCE(bt.task_date, DATE_FORMAT(bt.created_at, '%Y-%m-%d')) AS assignedDate,
              bt.deadline AS dueDate,
              ts.status AS rawStatus,
              COALESCE(ts.marks_obtained, ts.score, 0) AS marks,
              ts.submitted_at AS submittedAt
         FROM users u
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN departments d ON s.department_id = d.id
         JOIN batches b ON (b.id = s.batch_id OR EXISTS (SELECT 1 FROM student_batches sb WHERE sb.user_id = u.id AND sb.batch_id = b.id))
         JOIN batch_tasks bt ON bt.batch_id = b.id
         LEFT JOIN task_submissions ts ON ts.id = (
           SELECT ts_latest.id
             FROM task_submissions ts_latest
            WHERE ts_latest.task_id = bt.id AND ts_latest.user_id = u.id
            ORDER BY ts_latest.id DESC LIMIT 1
         )
        WHERE ${whereSql}
          ${batchId && batchId !== 'all' ? 'AND b.id = ?' : ''}
          ${taskId && taskId !== 'all' ? 'AND bt.id = ?' : ''}
          ${startDate ? 'AND COALESCE(bt.task_date, DATE(bt.created_at)) >= ?' : ''}
          ${endDate ? 'AND COALESCE(bt.task_date, DATE(bt.created_at)) <= ?' : ''}
        ORDER BY u.name ASC, bt.id DESC`,
      [
        ...params,
        ...(batchId && batchId !== 'all' ? [toInt(batchId)] : []),
        ...(taskId && taskId !== 'all' ? [toInt(taskId)] : []),
        ...(startDate ? [startDate] : []),
        ...(endDate ? [endDate] : []),
      ]
    );

    const isDeadlineOverdue = (deadline) => {
      if (!deadline || typeof deadline !== 'string') return false;
      const clean = deadline.replace(/^Due\s+/i, '').trim();
      if (!clean || clean.toLowerCase() === 'no deadline' || clean.toLowerCase() === 'none') return false;
      if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
        const [y, m, d] = clean.split('-').map(Number);
        return new Date(y, m - 1, d, 23, 59, 59, 999).getTime() < Date.now();
      }
      const dmyMatch = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
      if (dmyMatch) {
        return new Date(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]), 23, 59, 59, 999).getTime() < Date.now();
      }
      const parsed = new Date(clean);
      return !isNaN(parsed.getTime()) && parsed.getTime() < Date.now();
    };

    const mapped = (studentRows || [])
      .map((r) => {
        const submitted = Boolean(r.submittedAt);
        const overdue = !submitted && isDeadlineOverdue(r.dueDate);
        const normStatus = !submitted
          ? (overdue ? 'Overdue' : 'Pending')
          : ['passed', 'completed', 'accepted'].includes(String(r.rawStatus || '').toLowerCase())
          ? 'Completed'
          : String(r.rawStatus || 'Submitted');
        return {
          userId: r.userId,
          studentName: r.studentName,
          rollNumber: r.rollNumber,
          department: r.department,
          batchName: r.batchName,
          taskId: r.taskId,
          taskTitle: r.taskTitle,
          assignedDate: r.assignedDate,
          dueDate: r.dueDate || 'No Deadline',
          status: normStatus,
          submittedAt: r.submittedAt,
          marks: submitted ? Number(r.marks || 0) : 0,
          maxMarks: Number(r.maxMarks || 100),
        };
      })
      .filter((r) => !status || status === 'all' || r.status.toLowerCase() === status.toLowerCase());

    const total = mapped.length;
    return sendSuccess(res, 'Task report generated', {
      mode,
      summary: {
        totalRecords: total,
        completedCount: mapped.filter((m) => m.status === 'Completed').length,
        pendingCount: mapped.filter((m) => m.status === 'Pending').length,
        overdueCount: mapped.filter((m) => m.status === 'Overdue').length,
      },
      rows: mapped.slice(offset, offset + limit),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) {
    next(error);
  }
};

// ---------------------------------------------------------------------------
// GET /api/v1/admin/reports/quizzes
// ---------------------------------------------------------------------------
export const getQuizReports = async (req, res, next) => {
  try {
    const { isSuperAdmin, collegeId } = resolveCollegeContext(req);
    if (!isSuperAdmin && !collegeId) return sendError(res, 'College scope not found', 403);

    const { mode = 'overall', departmentId, batchId, quizId, search, startDate, endDate, status } = req.query;
    const access = await validateBatchAndDeptAccess(collegeId, batchId, departmentId);
    if (!access.ok) return sendError(res, access.error, access.status || 400);

    const { page, limit, offset } = parsePagination(req.query);

    const qWhere = [collegeId ? 'a.college_id = ?' : '1=1'];
    const qParams = collegeId ? [collegeId] : [];
    if (batchId && batchId !== 'all') {
      qWhere.push('a.batch_id = ?');
      qParams.push(toInt(batchId));
    }
    if (quizId && quizId !== 'all') {
      qWhere.push('a.id = ?');
      qParams.push(toInt(quizId));
    }
    if (startDate) {
      qWhere.push('DATE(a.created_at) >= ?');
      qParams.push(startDate);
    }
    if (endDate) {
      qWhere.push('DATE(a.created_at) <= ?');
      qParams.push(endDate);
    }

    const quizRows = await query(
      `SELECT a.id AS quizId,
              a.title AS quizTitle,
              a.category,
              a.batch_id AS batchId,
              COALESCE(b.name, 'All Batches') AS batchName,
              DATE_FORMAT(a.created_at, '%Y-%m-%d') AS quizDate,
              a.total_marks AS totalMarks,
              (SELECT COUNT(DISTINCT u2.id)
                 FROM users u2
                 LEFT JOIN students s2 ON s2.user_id = u2.id
                WHERE LOWER(COALESCE(u2.role, '')) = 'student'
                  AND COALESCE(u2.is_approved, 1) = 1
                  ${collegeId ? 'AND COALESCE(s2.college_id, u2.college_id) = ?' : ''}
                  AND (a.batch_id IS NULL OR s2.batch_id = a.batch_id OR EXISTS (SELECT 1 FROM student_batches sb2 WHERE sb2.user_id = u2.id AND sb2.batch_id = a.batch_id))
              ) AS totalStudents,
              COUNT(DISTINCT CASE WHEN aa.status = 'completed' THEN aa.user_id END) AS attemptedStudents,
              ROUND(AVG(CASE WHEN aa.status = 'completed' THEN aa.marks_obtained END), 1) AS avgScore,
              MAX(CASE WHEN aa.status = 'completed' THEN aa.marks_obtained END) AS highestScore,
              MIN(CASE WHEN aa.status = 'completed' THEN aa.marks_obtained END) AS lowestScore
         FROM assessments a
         LEFT JOIN batches b ON a.batch_id = b.id
         LEFT JOIN assessment_attempts aa ON aa.assessment_id = a.id
        WHERE ${qWhere.join(' AND ')}
        GROUP BY a.id
        ORDER BY a.id DESC`,
      [...(collegeId ? [collegeId] : []), ...qParams]
    );

    const formattedQuizzes = (quizRows || []).map((q) => {
      const totalStu = Number(q.totalStudents || 0);
      const attempted = Number(q.attemptedStudents || 0);
      return {
        ...q,
        totalStudents: totalStu,
        attemptedStudents: attempted,
        notAttemptedStudents: Math.max(0, totalStu - attempted),
        avgScore: round1(q.avgScore || 0),
        highestScore: Number(q.highestScore || 0),
        lowestScore: Number(q.lowestScore || 0),
      };
    });

    if (mode === 'overall') {
      const filtered = search
        ? formattedQuizzes.filter((q) => q.quizTitle.toLowerCase().includes(search.toLowerCase()))
        : formattedQuizzes;
      const total = filtered.length;
      return sendSuccess(res, 'Overall quiz report generated', {
        mode,
        summary: {
          totalQuizzes: filtered.length,
          totalAttempted: filtered.reduce((a, b) => a + b.attemptedStudents, 0),
          avgScore:
            filtered.length > 0 ? round1(filtered.reduce((a, b) => a + b.avgScore, 0) / filtered.length) : 0,
        },
        rows: filtered.slice(offset, offset + limit),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }

    // Batch-wise or Individual Student quiz performance (no answer keys exposed)
    const { whereSql, params } = buildStudentScopeWhere({
      collegeId,
      departmentId,
      batchId,
      search,
    });

    const attemptRows = await query(
      `SELECT aa.id AS attemptId,
              u.id AS userId,
              u.name AS studentName,
              COALESCE(s.roll_number, 'N/A') AS rollNumber,
              COALESCE(d.code, d.name, s.department, 'GEN') AS department,
              COALESCE(b.name, 'All Batches') AS batchName,
              a.id AS quizId,
              a.title AS quizTitle,
              DATE_FORMAT(a.created_at, '%Y-%m-%d') AS quizDate,
              aa.marks_obtained AS marksObtained,
              COALESCE(NULLIF(aa.total_marks, 0), a.total_marks) AS totalMarks,
              aa.percentage,
              COALESCE(aa.correct_count, aa.correct_answers, 0) AS correctCount,
              GREATEST(0, COALESCE(aa.total_questions, 0) - COALESCE(aa.correct_count, aa.correct_answers, 0)) AS incorrectCount,
              aa.status,
              aa.submitted_at AS submittedAt
         FROM assessment_attempts aa
         JOIN assessments a ON aa.assessment_id = a.id
         JOIN users u ON aa.user_id = u.id
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN departments d ON s.department_id = d.id
         LEFT JOIN batches b ON COALESCE(a.batch_id, s.batch_id) = b.id
        WHERE ${whereSql}
          ${quizId && quizId !== 'all' ? 'AND a.id = ?' : ''}
          ${startDate ? 'AND DATE(aa.submitted_at) >= ?' : ''}
          ${endDate ? 'AND DATE(aa.submitted_at) <= ?' : ''}
          ${status && status !== 'all' ? 'AND LOWER(aa.status) = ?' : ''}
        ORDER BY aa.submitted_at DESC, aa.id DESC`,
      [
        ...params,
        ...(quizId && quizId !== 'all' ? [toInt(quizId)] : []),
        ...(startDate ? [startDate] : []),
        ...(endDate ? [endDate] : []),
        ...(status && status !== 'all' ? [status.toLowerCase()] : []),
      ]
    );

    const total = (attemptRows || []).length;
    return sendSuccess(res, 'Quiz report generated', {
      mode,
      summary: {
        totalAttempts: total,
        avgPercentage:
          total > 0 ? round1(attemptRows.reduce((a, b) => a + Number(b.percentage || 0), 0) / total) : 0,
      },
      rows: (attemptRows || []).slice(offset, offset + limit),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) {
    next(error);
  }
};

// ---------------------------------------------------------------------------
// GET /api/v1/admin/reports/attendance
// ---------------------------------------------------------------------------
export const getAttendanceReports = async (req, res, next) => {
  try {
    const { isSuperAdmin, collegeId } = resolveCollegeContext(req);
    if (!isSuperAdmin && !collegeId) return sendError(res, 'College scope not found', 403);

    const { mode = 'overall', mentorView = 'overall', departmentId, batchId, mentorId, search, startDate, endDate, status } = req.query;
    const access = await validateBatchAndDeptAccess(collegeId, batchId, departmentId);
    if (!access.ok) return sendError(res, access.error, access.status || 400);

    const { page, limit, offset } = parsePagination(req.query);
    const { whereSql, params } = buildStudentScopeWhere({
      collegeId,
      departmentId,
      batchId,
      search,
    });

    if (mode === 'mentor') {
      const attDateFilter = `${startDate ? 'AND att.session_date >= ?' : ''} ${endDate ? 'AND att.session_date <= ?' : ''}`;
      const attBatchFilter = batchId && batchId !== 'all' ? 'AND att.batch_id = ?' : '';
      const attParams = [
        ...(batchId && batchId !== 'all' ? [toInt(batchId)] : []),
        ...(startDate ? [startDate] : []),
        ...(endDate ? [endDate] : []),
      ];

      const { whereSql: studentWhereSql, params: studentParams } = buildStudentScopeWhere({
        collegeId,
        departmentId,
        batchId,
        search: '',
      });

      const [mentorsRaw, msaRows, maRows, studentColRows, studentAttRows, batchSessionRows] = await Promise.all([
        query(
          `SELECT id, name, email
             FROM users
            WHERE LOWER(COALESCE(role, '')) LIKE '%mentor%'
              AND COALESCE(is_approved, 1) = 1
              AND COALESCE(is_active, 1) = 1
              ${collegeId ? 'AND college_id = ?' : ''}
            ORDER BY name ASC`,
          collegeId ? [collegeId] : []
        ).catch(() => []),
        query(`SELECT mentor_id, student_id FROM mentor_student_assignments`).catch(() => []),
        query(`SELECT mentor_id, mentor_email, mentor_name, student_id FROM mentor_assignments`).catch(() => []),
        query(
          `SELECT u.id AS student_id, COALESCE(s.mentor_id, u.mentor_id) AS mentor_id
             FROM users u
             LEFT JOIN students s ON s.user_id = u.id
            WHERE LOWER(COALESCE(u.role, '')) = 'student'
              AND COALESCE(s.mentor_id, u.mentor_id) IS NOT NULL`
        ).catch(() => []),
        query(
          `SELECT u.id AS userId,
                  u.name AS studentName,
                  COALESCE(s.roll_number, 'N/A') AS rollNumber,
                  COALESCE(d.code, d.name, s.department, 'GEN') AS department,
                  s.batch_id AS batchId,
                  COALESCE(b.name, 'Unassigned') AS batchName,
                  COALESCE(NULLIF(TRIM(b.trainer), ''), NULLIF(TRIM(b.mentor), ''), '') AS trainerName,
                  COUNT(DISTINCT CASE WHEN att.id IS NOT NULL THEN DATE(att.session_date) END) AS totalSessions,
                  COUNT(DISTINCT CASE WHEN LOWER(att.status) IN ('present', 'late') THEN DATE(att.session_date) END) AS presentCount,
                  COUNT(DISTINCT CASE WHEN LOWER(att.status) = 'absent' THEN DATE(att.session_date) END) AS absentCount,
                  GROUP_CONCAT(
                    DISTINCT CASE
                      WHEN LOWER(att.status) = 'absent'
                       AND NULLIF(TRIM(att.remarks), '') IS NOT NULL
                       AND TRIM(att.remarks) NOT IN ('Mentor Manual Attendance', 'Admin Roster Save')
                      THEN CONCAT(DATE_FORMAT(att.session_date, '%Y-%m-%d'), ': ', TRIM(att.remarks))
                    END
                    ORDER BY att.session_date DESC
                    SEPARATOR ' | '
                  ) AS absenceReasons
             FROM users u
             LEFT JOIN students s ON s.user_id = u.id
             LEFT JOIN departments d ON s.department_id = d.id
             LEFT JOIN batches b ON s.batch_id = b.id
             LEFT JOIN attendance att ON att.user_id = u.id ${attBatchFilter} ${attDateFilter}
            WHERE ${studentWhereSql}
            GROUP BY u.id, s.batch_id
            ORDER BY department ASC, rollNumber ASC, u.name ASC`,
          [...attParams, ...studentParams]
        ).catch(() => []),
        query(
          `SELECT att.batch_id AS batchId,
                  COUNT(DISTINCT DATE(att.session_date)) AS batchSessions
             FROM attendance att
            WHERE ${collegeId ? 'att.college_id = ?' : '1=1'}
              ${attBatchFilter}
              ${attDateFilter}
            GROUP BY att.batch_id`,
          [...(collegeId ? [collegeId] : []), ...attParams]
        ).catch(() => []),
      ]);

      const batchSessionMap = new Map(
        (batchSessionRows || []).map((b) => [Number(b.batchId), Number(b.batchSessions || 0)])
      );

      const mentorById = new Map();
      const mentorByEmail = new Map();
      const mentorByName = new Map();
      (mentorsRaw || []).forEach((m) => {
        const mObj = { id: Number(m.id), name: m.name || `Mentor #${m.id}`, email: m.email || '' };
        mentorById.set(mObj.id, mObj);
        if (mObj.email) mentorByEmail.set(mObj.email.toLowerCase().trim(), mObj);
        if (mObj.name) mentorByName.set(mObj.name.toLowerCase().trim(), mObj);
      });

      const studentMentorsMap = new Map();
      const linkStudentToMentor = (studentId, mentorObj) => {
        const sId = Number(studentId);
        if (!sId || !mentorObj) return;
        if (!studentMentorsMap.has(sId)) studentMentorsMap.set(sId, new Map());
        studentMentorsMap.get(sId).set(String(mentorObj.id || mentorObj.name), mentorObj);
      };

      (msaRows || []).forEach((r) => {
        const m = mentorById.get(Number(r.mentor_id));
        if (m) linkStudentToMentor(r.student_id, m);
      });
      (maRows || []).forEach((r) => {
        const m =
          (r.mentor_id && mentorById.get(Number(r.mentor_id))) ||
          (r.mentor_email && mentorByEmail.get(String(r.mentor_email).toLowerCase().trim())) ||
          (r.mentor_name && mentorByName.get(String(r.mentor_name).toLowerCase().trim()));
        if (m) linkStudentToMentor(r.student_id, m);
      });
      (studentColRows || []).forEach((r) => {
        const m = mentorById.get(Number(r.mentor_id));
        if (m) linkStudentToMentor(r.student_id, m);
      });

      const aggByMentor = new Map();
      (mentorsRaw || []).forEach((m) => {
        aggByMentor.set(Number(m.id), {
          mentorId: Number(m.id),
          mentorName: m.name || `Mentor #${m.id}`,
          mentorEmail: m.email || '',
          totalMentees: 0,
          totalSessions: 0,
          presentCount: 0,
          absentCount: 0,
          attendancePct: 0,
        });
      });

      (studentAttRows || []).forEach((st) => {
        const assigned = studentMentorsMap.get(Number(st.userId));
        if (!assigned || assigned.size === 0) return;
        const batchSessions = st.batchId ? batchSessionMap.get(Number(st.batchId)) || 0 : 0;
        const tot = st.batchId
          ? Math.max(Number(st.totalSessions || 0), batchSessions)
          : Number(st.totalSessions || 0);
        const pres = Number(st.presentCount || 0);
        const abs = st.batchId ? Math.max(0, tot - pres) : Number(st.absentCount || 0);

        for (const m of assigned.values()) {
          const entry = aggByMentor.get(Number(m.id));
          if (!entry) continue;
          entry.totalMentees += 1;
          entry.totalSessions = Math.max(entry.totalSessions, tot);
          entry.presentCount += pres;
          entry.absentCount += abs;
        }
      });

      const searchTerm = search ? String(search).trim().toLowerCase() : '';

      if (String(mentorView).toLowerCase() === 'student') {
        const studentMentorRows = (studentAttRows || [])
          .map((r) => {
            const assigned = studentMentorsMap.get(Number(r.userId));
            const mentorList = assigned ? Array.from(assigned.values()) : [];
            const mentorName = mentorList.length > 0 ? mentorList.map((m) => m.name).join(', ') : 'Unassigned';
            const mentorIds = mentorList.map((m) => Number(m.id));

            const batchSessions = r.batchId ? batchSessionMap.get(Number(r.batchId)) || 0 : 0;
            const tot = r.batchId
              ? Math.max(Number(r.totalSessions || 0), batchSessions)
              : Number(r.totalSessions || 0);
            const pres = Number(r.presentCount || 0);
            const abs = r.batchId ? Math.max(0, tot - pres) : Number(r.absentCount || 0);
            const pct = tot > 0 ? Math.round((pres / tot) * 100) : 0;

            return {
              userId: r.userId,
              rollNumber: r.rollNumber,
              studentName: r.studentName,
              mentorName,
              mentorIds,
              department: r.department,
              batchName: r.batchName,
              trainerName: r.trainerName || '',
              totalSessions: tot,
              presentCount: pres,
              absentCount: abs,
              reasons: r.absenceReasons || '—',
              attendancePct: pct,
              status: tot === 0 ? 'No Sessions' : pct >= 75 ? 'Regular' : 'Low Attendance',
            };
          })
          .filter((r) => {
            if (mentorId && mentorId !== 'all' && !r.mentorIds.includes(Number(mentorId))) return false;
            if (status && status !== 'all') {
              const st = String(status).trim().toLowerCase();
              if (st === 'present' && r.presentCount <= 0) return false;
              if (st === 'absent' && r.absentCount <= 0) return false;
            }
            if (!searchTerm) return true;
            return (
              String(r.studentName || '').toLowerCase().includes(searchTerm) ||
              String(r.rollNumber || '').toLowerCase().includes(searchTerm) ||
              String(r.mentorName || '').toLowerCase().includes(searchTerm) ||
              String(r.batchName || '').toLowerCase().includes(searchTerm)
            );
          });

        const total = studentMentorRows.length;
        return sendSuccess(res, 'Mentor-wise student attendance report generated', {
          mode,
          mentorView: 'student',
          summary: {
            totalStudents: total,
            avgAttendancePct:
              total > 0 ? Math.round(studentMentorRows.reduce((a, b) => a + b.attendancePct, 0) / total) : 0,
          },
          rows: studentMentorRows.slice(offset, offset + limit),
          pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
        });
      }

      const formattedMentorRows = Array.from(aggByMentor.values())
        .map((m) => {
          const denom = m.presentCount + m.absentCount;
          return {
            ...m,
            attendancePct: denom > 0 ? Math.round((m.presentCount / denom) * 100) : 0,
          };
        })
        .filter((m) => {
          if (mentorId && mentorId !== 'all' && Number(m.mentorId) !== Number(mentorId)) return false;
          if (status && status !== 'all') {
            const st = String(status).trim().toLowerCase();
            if (st === 'present' && m.presentCount <= 0) return false;
            if (st === 'absent' && m.absentCount <= 0) return false;
          }
          if (!searchTerm) return true;
          return (
            String(m.mentorName || '').toLowerCase().includes(searchTerm) ||
            String(m.mentorEmail || '').toLowerCase().includes(searchTerm)
          );
        })
        .sort((a, b) => b.attendancePct - a.attendancePct || b.totalMentees - a.totalMentees || a.mentorName.localeCompare(b.mentorName));

      const total = formattedMentorRows.length;
      return sendSuccess(res, 'Mentor-wise attendance report generated', {
        mode,
        summary: {
          totalMentors: total,
          avgAttendancePct:
            total > 0 ? Math.round(formattedMentorRows.reduce((a, b) => a + b.attendancePct, 0) / total) : 0,
        },
        rows: formattedMentorRows.slice(offset, offset + limit),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }

    if (mode === 'datewise') {
      const dateRows = await query(
        `SELECT att.batch_id AS batchId,
                DATE_FORMAT(att.session_date, '%Y-%m-%d') AS sessionDate,
                COALESCE(b.name, 'Unassigned') AS batchName,
                COALESCE(MAX(b.join_code), MAX(b.code), CONCAT('BATCH-', att.batch_id)) AS batchCode,
                COALESCE(NULLIF(TRIM(MAX(b.trainer)), ''), NULLIF(TRIM(MAX(b.mentor)), ''), '') AS trainer,
                (SELECT COUNT(DISTINCT u_tot.id)
                 FROM users u_tot
                 WHERE LOWER(u_tot.role) = 'student'
                   AND COALESCE(u_tot.is_active, 1) = 1
                   AND (u_tot.college_id = COALESCE(MAX(b.college_id), ?) OR ? IS NULL)) AS portalTotalStudents,
                COUNT(DISTINCT att.user_id) AS totalStudents,
                SUM(CASE WHEN LOWER(att.status) IN ('present', 'late') THEN 1 ELSE 0 END) AS presentCount,
                SUM(CASE WHEN LOWER(att.status) = 'absent' THEN 1 ELSE 0 END) AS absentCount
           FROM attendance att
           JOIN users u ON att.user_id = u.id
           LEFT JOIN students s ON s.user_id = u.id
           LEFT JOIN batches b ON att.batch_id = b.id
          WHERE LOWER(COALESCE(u.role, '')) = 'student'
            AND COALESCE(u.is_approved, 1) = 1
            ${collegeId ? 'AND COALESCE(s.college_id, u.college_id) = ?' : ''}
            ${batchId && batchId !== 'all' ? 'AND att.batch_id = ?' : ''}
            ${startDate ? 'AND att.session_date >= ?' : ''}
            ${endDate ? 'AND att.session_date <= ?' : ''}
          GROUP BY DATE_FORMAT(att.session_date, '%Y-%m-%d'), att.batch_id, COALESCE(b.name, 'Unassigned')
          ORDER BY sessionDate DESC, batchName ASC`,
        [
          collegeId || null,
          collegeId || null,
          ...(collegeId ? [collegeId] : []),
          ...(batchId && batchId !== 'all' ? [toInt(batchId)] : []),
          ...(startDate ? [startDate] : []),
          ...(endDate ? [endDate] : []),
        ]
      );
      const searchTerm = search ? String(search).trim().toLowerCase() : '';
      const formattedDateRows = (dateRows || [])
        .map((r) => {
          const pres = Number(r.presentCount || 0);
          const tot = Math.max(Number(r.portalTotalStudents || 0), Number(r.totalStudents || 0), pres);
          const abs = Math.max(0, tot - pres);
          return {
            batchId: r.batchId,
            batchCode: r.batchCode,
            trainer: r.trainer || '',
            portalTotalStudents: Number(r.portalTotalStudents || 0) || tot,
            sessionDate: r.sessionDate,
            batchName: r.batchName,
            totalStudents: tot,
            presentCount: pres,
            absentCount: abs,
            attendancePct: tot > 0 ? Math.round((pres / tot) * 100) : 0,
          };
        })
        .filter(
          (r) =>
            !searchTerm ||
            String(r.batchName || '').toLowerCase().includes(searchTerm) ||
            String(r.sessionDate || '').toLowerCase().includes(searchTerm)
        );

      const total = formattedDateRows.length;
      return sendSuccess(res, 'Date-wise attendance report generated', {
        mode,
        summary: {
          totalRecords: total,
          presentCount: formattedDateRows.reduce((a, b) => a + b.presentCount, 0),
          absentCount: formattedDateRows.reduce((a, b) => a + b.absentCount, 0),
        },
        rows: formattedDateRows.slice(offset, offset + limit),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }

    const attDateFilter = `${startDate ? 'AND att.session_date >= ?' : ''} ${endDate ? 'AND att.session_date <= ?' : ''}`;
    const attBatchFilter = batchId && batchId !== 'all' ? 'AND att.batch_id = ?' : '';
    const attParams = [
      ...(batchId && batchId !== 'all' ? [toInt(batchId)] : []),
      ...(startDate ? [startDate] : []),
      ...(endDate ? [endDate] : []),
    ];

    if (mode === 'batch') {
      const batchRows = await query(
        `SELECT b.id AS batchId,
                b.name AS batchName,
                (SELECT COUNT(DISTINCT uid)
                   FROM (
                     SELECT s1.user_id AS uid FROM students s1 WHERE s1.batch_id = b.id
                     UNION
                     SELECT sb1.user_id AS uid FROM student_batches sb1 WHERE sb1.batch_id = b.id
                   ) enrolled
                ) AS totalStudents,
                COUNT(DISTINCT CASE WHEN att.id IS NOT NULL THEN DATE(att.session_date) END) AS totalSessions,
                COUNT(DISTINCT CASE WHEN LOWER(att.status) IN ('present', 'late') THEN CONCAT(att.user_id, '_', DATE(att.session_date)) END) AS presentCount
           FROM batches b
           LEFT JOIN attendance att ON att.batch_id = b.id ${attDateFilter}
          WHERE COALESCE(b.status, 'active') != 'deleted'
            ${collegeId ? 'AND b.college_id = ?' : ''}
            ${batchId && batchId !== 'all' ? 'AND b.id = ?' : ''}
          GROUP BY b.id, b.name
          ORDER BY b.id DESC`,
        [
          ...(startDate ? [startDate] : []),
          ...(endDate ? [endDate] : []),
          ...(collegeId ? [collegeId] : []),
          ...(batchId && batchId !== 'all' ? [toInt(batchId)] : []),
        ]
      );

      const searchTerm = search ? String(search).trim().toLowerCase() : '';
      const formattedBatchRows = (batchRows || [])
        .map((r) => {
          const totalStudents = Number(r.totalStudents || 0);
          const totalSessions = Number(r.totalSessions || 0);
          const presentCount = Number(r.presentCount || 0);
          const expected = totalStudents * totalSessions;
          const absentCount = Math.max(0, expected - presentCount);
          const attendancePct = expected > 0 ? Math.round((presentCount / expected) * 100) : 0;
          return {
            batchId: r.batchId,
            batchName: r.batchName,
            totalStudents,
            totalSessions,
            presentCount,
            absentCount,
            attendancePct,
          };
        })
        .filter((r) => !searchTerm || String(r.batchName || '').toLowerCase().includes(searchTerm));

      const total = formattedBatchRows.length;
      return sendSuccess(res, 'Batch-wise attendance report generated', {
        mode,
        summary: {
          totalBatches: total,
          avgAttendancePct:
            total > 0 ? Math.round(formattedBatchRows.reduce((a, b) => a + b.attendancePct, 0) / total) : 0,
        },
        rows: formattedBatchRows.slice(offset, offset + limit),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }

    const [summaryRows, batchSessionRows] = await Promise.all([
      query(
        `SELECT u.id AS userId,
                u.name AS studentName,
                COALESCE(s.roll_number, 'N/A') AS rollNumber,
                COALESCE(d.code, d.name, s.department, 'GEN') AS department,
                s.batch_id AS batchId,
                COALESCE(b.name, 'Unassigned') AS batchName,
                COALESCE(NULLIF(TRIM(b.trainer), ''), NULLIF(TRIM(b.mentor), ''), '') AS trainerName,
                COUNT(DISTINCT CASE WHEN att.id IS NOT NULL THEN DATE(att.session_date) END) AS totalSessions,
                COUNT(DISTINCT CASE WHEN LOWER(att.status) IN ('present', 'late') THEN DATE(att.session_date) END) AS presentCount,
                COUNT(DISTINCT CASE WHEN LOWER(att.status) = 'absent' THEN DATE(att.session_date) END) AS absentCount,
                GROUP_CONCAT(
                  DISTINCT CASE
                    WHEN LOWER(att.status) = 'absent'
                     AND NULLIF(TRIM(att.remarks), '') IS NOT NULL
                     AND TRIM(att.remarks) NOT IN ('Mentor Manual Attendance', 'Admin Roster Save')
                    THEN CONCAT(DATE_FORMAT(att.session_date, '%Y-%m-%d'), ': ', TRIM(att.remarks))
                  END
                  ORDER BY att.session_date DESC
                  SEPARATOR ' | '
                ) AS absenceReasons
           FROM users u
           LEFT JOIN students s ON s.user_id = u.id
           LEFT JOIN departments d ON s.department_id = d.id
           LEFT JOIN batches b ON s.batch_id = b.id
           LEFT JOIN attendance att ON att.user_id = u.id ${attBatchFilter} ${attDateFilter}
          WHERE ${whereSql}
          GROUP BY u.id
          ORDER BY department ASC, rollNumber ASC, u.name ASC`,
        [...attParams, ...params]
      ),
      query(
        `SELECT att.batch_id AS batchId,
                COUNT(DISTINCT DATE(att.session_date)) AS batchSessions
           FROM attendance att
          WHERE ${collegeId ? 'att.college_id = ?' : '1=1'}
            ${attBatchFilter}
            ${attDateFilter}
          GROUP BY att.batch_id`,
        [...(collegeId ? [collegeId] : []), ...attParams]
      ).catch(() => []),
    ]);

    const batchSessionMap = new Map(
      (batchSessionRows || []).map((b) => [Number(b.batchId), Number(b.batchSessions || 0)])
    );

    let mentorStudentIdSet = null;
    if (mentorId && mentorId !== 'all') {
      const mNum = toInt(mentorId);
      const [mUserRow] = mNum
        ? (await query(`SELECT id, name, email FROM users WHERE id = ? LIMIT 1`, [mNum]).catch(() => [])) || []
        : [];
      const [msaList, maList, sColList] = await Promise.all([
        mNum ? query(`SELECT student_id FROM mentor_student_assignments WHERE mentor_id = ?`, [mNum]).catch(() => []) : Promise.resolve([]),
        mNum
          ? query(
              `SELECT student_id FROM mentor_assignments WHERE mentor_id = ? ${mUserRow?.email ? 'OR LOWER(TRIM(mentor_email)) = LOWER(TRIM(?))' : ''} ${mUserRow?.name ? 'OR LOWER(TRIM(mentor_name)) = LOWER(TRIM(?))' : ''}`,
              [mNum, ...(mUserRow?.email ? [mUserRow.email] : []), ...(mUserRow?.name ? [mUserRow.name] : [])]
            ).catch(() => [])
          : Promise.resolve([]),
        mNum
          ? query(
              `SELECT u.id AS student_id FROM users u LEFT JOIN students s ON s.user_id = u.id WHERE COALESCE(s.mentor_id, u.mentor_id) = ?`,
              [mNum]
            ).catch(() => [])
          : Promise.resolve([]),
      ]);
      mentorStudentIdSet = new Set(
        [...(msaList || []), ...(maList || []), ...(sColList || [])].map((r) => Number(r.student_id)).filter(Boolean)
      );
    }

    const formatted = (summaryRows || [])
      .filter((r) => !mentorStudentIdSet || mentorStudentIdSet.has(Number(r.userId)))
      .map((r) => {
        const batchSessions = r.batchId ? batchSessionMap.get(Number(r.batchId)) || 0 : 0;
        const tot = r.batchId
          ? Math.max(Number(r.totalSessions || 0), batchSessions)
          : Number(r.totalSessions || 0);
        const pres = Number(r.presentCount || 0);
        const abs = r.batchId ? Math.max(0, tot - pres) : Number(r.absentCount || 0);
        const pct = tot > 0 ? Math.round((pres / tot) * 100) : 0;
        return {
          userId: r.userId,
          studentName: r.studentName,
          rollNumber: r.rollNumber,
          department: r.department,
          batchName: r.batchName,
          trainerName: r.trainerName || '',
          totalSessions: tot,
          presentCount: pres,
          absentCount: abs,
          reasons: r.absenceReasons || '—',
          attendancePct: pct,
          status: tot === 0 ? 'No Sessions' : pct >= 75 ? 'Regular' : 'Low Attendance',
        };
      })
      .filter((r) => {
        if (!status || status === 'all') return true;
        const st = String(status).trim().toLowerCase();
        if (st === 'present') return r.presentCount > 0;
        if (st === 'absent') return r.absentCount > 0;
        return r.status.toLowerCase() === st;
      });

    const total = formatted.length;
    return sendSuccess(res, 'Attendance report generated', {
      mode,
      summary: {
        totalStudents: total,
        avgAttendancePct:
          total > 0 ? Math.round(formatted.reduce((a, b) => a + b.attendancePct, 0) / total) : 0,
      },
      rows: formatted.slice(offset, offset + limit),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) {
    next(error);
  }
};

// ---------------------------------------------------------------------------
// GET /api/v1/admin/reports/student/:studentId
// ---------------------------------------------------------------------------
export const getCompleteStudentReport = async (req, res, next) => {
  try {
    const { isSuperAdmin, collegeId } = resolveCollegeContext(req);
    if (!isSuperAdmin && !collegeId) return sendError(res, 'College scope not found', 403);

    const studentUserId = toInt(req.params.studentId);
    if (!studentUserId) return sendError(res, 'Invalid student ID', 400);

    const [student] = (await query(
      `SELECT u.id AS userId,
              u.name AS studentName,
              u.email,
              COALESCE(s.roll_number, 'N/A') AS rollNumber,
              COALESCE(s.college_id, u.college_id) AS collegeId,
              COALESCE(d.code, d.name, s.department, 'GEN') AS department,
              COALESCE(d.name, s.department, 'General') AS departmentFull,
              COALESCE(b.name, 'Unassigned') AS batchName,
              b.id AS batchId,
              s.year,
              s.division,
              c.name AS collegeName
         FROM users u
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN departments d ON s.department_id = d.id
         LEFT JOIN batches b ON s.batch_id = b.id
         LEFT JOIN colleges c ON COALESCE(s.college_id, u.college_id) = c.id
        WHERE u.id = ? AND LOWER(COALESCE(u.role, '')) = 'student'
        LIMIT 1`,
      [studentUserId]
    )) || [];

    if (!student) return sendError(res, 'Student not found', 404);
    if (collegeId && Number(student.collegeId) !== Number(collegeId)) {
      return sendError(res, 'Access denied: student belongs to another college', 403);
    }

    const [taskList, studentSubmissions, quizHistory, quizCompletions, attendanceHistory, batchSessionsRows] = await Promise.all([
      query(
        `SELECT DISTINCT bt.id AS taskId,
                bt.title AS taskTitle,
                b.name AS batchName,
                COALESCE(bt.task_date, DATE_FORMAT(bt.created_at, '%Y-%m-%d')) AS assignedDate,
                bt.deadline AS dueDate,
                bt.points AS maxMarks
           FROM batch_tasks bt
           JOIN batches b ON bt.batch_id = b.id
           LEFT JOIN student_batches sb ON sb.batch_id = bt.batch_id AND sb.user_id = ?
          WHERE bt.batch_id = ? OR sb.user_id IS NOT NULL
          ORDER BY bt.id DESC`,
        [studentUserId, student.batchId || 0]
      ).catch(() => []),
      query(
        `SELECT task_id AS taskId,
                COALESCE(marks_obtained, score, 0) AS marks,
                status AS rawStatus,
                submitted_at AS submittedAt
           FROM task_submissions
          WHERE user_id = ?
          ORDER BY id DESC`,
        [studentUserId]
      ).catch(() => []),
      query(
        `SELECT COALESCE(a.id, aa.assessment_id) AS quizId,
                COALESCE(a.title, CONCAT('Quiz #', aa.assessment_id)) AS quizTitle,
                DATE_FORMAT(COALESCE(aa.submitted_at, aa.completed_at, a.created_at), '%Y-%m-%d') AS quizDate,
                COALESCE(aa.marks_obtained, aa.score, 0) AS marksObtained,
                COALESCE(NULLIF(aa.total_marks, 0), a.total_marks, 0) AS totalMarks,
                COALESCE(aa.percentage, CASE WHEN COALESCE(NULLIF(aa.total_marks, 0), a.total_marks, 0) > 0 THEN ROUND((COALESCE(aa.marks_obtained, aa.score, 0) / COALESCE(NULLIF(aa.total_marks, 0), a.total_marks)) * 100, 1) ELSE 0 END) AS percentage,
                COALESCE(aa.correct_count, aa.correct_answers, 0) AS correctCount,
                GREATEST(0, COALESCE(aa.total_questions, 0) - COALESCE(aa.correct_count, aa.correct_answers, 0)) AS incorrectCount,
                aa.status,
                COALESCE(aa.submitted_at, aa.completed_at) AS submittedAt
           FROM assessment_attempts aa
           LEFT JOIN assessments a ON aa.assessment_id = a.id
          WHERE aa.user_id = ?
          ORDER BY COALESCE(aa.submitted_at, aa.completed_at) DESC`,
        [studentUserId]
      ).catch(() => []),
      query(
        `SELECT c.id,
                c.quiz_id AS quizId,
                COALESCE(NULLIF(TRIM(c.quiz_title), ''), a.title, CONCAT('Quiz #', c.quiz_id)) AS quizTitle,
                c.score_text AS scoreText,
                DATE_FORMAT(c.completed_at, '%Y-%m-%d') AS quizDate,
                c.completed_at AS submittedAt
           FROM student_quiz_completions c
           LEFT JOIN assessments a ON a.id = c.quiz_id
          WHERE c.user_id = ?
          ORDER BY c.completed_at DESC`,
        [studentUserId]
      ).catch(() => []),
      query(
        `SELECT att.batch_id AS batchId,
                DATE_FORMAT(att.session_date, '%Y-%m-%d') AS sessionDate,
                COALESCE(b.name, 'Batch') AS batchName,
                att.status
           FROM attendance att
           LEFT JOIN batches b ON att.batch_id = b.id
          WHERE att.user_id = ?
          ORDER BY att.session_date DESC`,
        [studentUserId]
      ).catch(() => []),
      query(
        `SELECT DISTINCT att.batch_id AS batchId,
                COALESCE(b.name, 'Batch') AS batchName,
                DATE_FORMAT(att.session_date, '%Y-%m-%d') AS sessionDate
           FROM attendance att
           LEFT JOIN batches b ON att.batch_id = b.id
          WHERE att.batch_id IN (
            SELECT s2.batch_id FROM students s2 WHERE s2.user_id = ? AND s2.batch_id IS NOT NULL
            UNION
            SELECT sb2.batch_id FROM student_batches sb2 WHERE sb2.user_id = ?
          )
          ORDER BY sessionDate DESC`,
        [studentUserId, studentUserId]
      ).catch(() => []),
    ]);

    const latestSubmissionByTask = new Map();
    for (const sub of studentSubmissions || []) {
      if (!latestSubmissionByTask.has(sub.taskId)) {
        latestSubmissionByTask.set(sub.taskId, sub);
      }
    }

    const tasks = (taskList || []).map((t) => {
      const sub = latestSubmissionByTask.get(t.taskId);
      const rawStatus = sub?.rawStatus ?? null;
      const submittedAt = sub?.submittedAt ?? null;
      return {
        ...t,
        marks: sub ? Number(sub.marks || 0) : 0,
        rawStatus,
        submittedAt,
        status: !submittedAt
          ? 'Pending'
          : ['passed', 'completed', 'accepted'].includes(String(rawStatus || '').toLowerCase())
          ? 'Completed'
          : rawStatus || 'Submitted',
      };
    });
    const completedTasks = tasks.filter((t) => t.status === 'Completed').length;
    // Merge assessment_attempts with student_quiz_completions (matches Quiz Results page)
    const parseQuizScoreText = (scoreText) => {
      let scoreVal = 100;
      let totalVal = 100;
      let pctVal = 100;
      let correctCount = null;
      let totalQuestions = null;
      if (scoreText && String(scoreText).includes('/')) {
        const parts = String(scoreText).replace(/[^0-9/]/g, '').split('/');
        if (parts.length === 2) {
          const cNum = parseInt(parts[0], 10);
          const tNum = parseInt(parts[1], 10);
          if (!Number.isNaN(cNum) && !Number.isNaN(tNum) && tNum > 0) {
            correctCount = cNum;
            totalQuestions = tNum;
            scoreVal = cNum * 10;
            totalVal = tNum * 10;
            pctVal = Math.round((scoreVal / totalVal) * 100);
          }
        }
      }
      return { scoreVal, totalVal, pctVal, correctCount, totalQuestions };
    };
    const mergedQuizzes = [...(quizHistory || [])];
    const seenQuizKeys = new Set(
      mergedQuizzes.map((q) => String(q.quizId || '').trim()).filter(Boolean)
    );
    const seenQuizTitles = new Set(
      mergedQuizzes.map((q) => String(q.quizTitle || '').trim().toLowerCase()).filter(Boolean)
    );
    for (const c of quizCompletions || []) {
      const qIdKey = String(c.quizId || '').trim();
      const qTitleKey = String(c.quizTitle || '').trim().toLowerCase();
      if ((qIdKey && qIdKey !== '0' && seenQuizKeys.has(qIdKey)) || (qTitleKey && seenQuizTitles.has(qTitleKey))) {
        continue;
      }
      const parsed = parseQuizScoreText(c.scoreText);
      mergedQuizzes.push({
        quizId: c.quizId,
        quizTitle: c.quizTitle,
        quizDate: c.quizDate,
        marksObtained: parsed.scoreVal,
        totalMarks: parsed.totalVal,
        percentage: parsed.pctVal,
        correctCount: parsed.correctCount ?? 0,
        incorrectCount:
          parsed.totalQuestions !== null && parsed.correctCount !== null
            ? Math.max(0, parsed.totalQuestions - parsed.correctCount)
            : 0,
        status: parsed.pctVal >= 50 ? 'passed' : 'failed',
        submittedAt: c.submittedAt,
      });
      if (qIdKey && qIdKey !== '0') seenQuizKeys.add(qIdKey);
      if (qTitleKey) seenQuizTitles.add(qTitleKey);
    }
    const quizzes = mergedQuizzes;
    const completedQuizzes = quizzes.filter(
      (q) => !['in_progress', 'started'].includes(String(q.status || '').toLowerCase())
    );
    const avgQuizPct =
      completedQuizzes.length > 0
        ? round1(completedQuizzes.reduce((a, b) => a + Number(b.percentage || 0), 0) / completedQuizzes.length)
        : 0;
    const studentAttMap = new Map();
    for (const a of attendanceHistory || []) {
      const key = `${a.batchId || 0}_${a.sessionDate}`;
      if (!studentAttMap.has(key)) studentAttMap.set(key, a);
    }
    const mergedAttendance = [];
    const seenKeys = new Set();
    for (const s of batchSessionsRows || []) {
      const key = `${s.batchId || 0}_${s.sessionDate}`;
      seenKeys.add(key);
      const found = studentAttMap.get(key);
      mergedAttendance.push(
        found
          ? { sessionDate: found.sessionDate, batchName: found.batchName, status: found.status }
          : { sessionDate: s.sessionDate, batchName: s.batchName, status: 'Not Attended' }
      );
    }
    for (const a of attendanceHistory || []) {
      const key = `${a.batchId || 0}_${a.sessionDate}`;
      if (!seenKeys.has(key)) {
        mergedAttendance.push({ sessionDate: a.sessionDate, batchName: a.batchName, status: a.status });
      }
    }
    mergedAttendance.sort((x, y) => String(y.sessionDate || '').localeCompare(String(x.sessionDate || '')));
    const attendance = mergedAttendance;
    const presentCount = attendance.filter((a) => ['present', 'late'].includes(String(a.status).toLowerCase())).length;
    const totalSessions = attendance.length;
    const attendancePct = totalSessions > 0 ? Math.round((presentCount / totalSessions) * 100) : 0;

    return sendSuccess(res, 'Complete student report retrieved', {
      student,
      summary: {
        totalTasks: tasks.length,
        completedTasks,
        pendingTasks: Math.max(0, tasks.length - completedTasks),
        taskCompletionPct: tasks.length > 0 ? round1((completedTasks / tasks.length) * 100) : 0,
        quizzesAttempted: completedQuizzes.length,
        avgQuizPct,
        totalSessions,
        presentCount,
        absentCount: Math.max(0, totalSessions - presentCount),
        attendancePct,
      },
      tasks,
      quizzes,
      attendance,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/admin/reports/mentors
 * Mentor-wise overall performance report (with mentor ranks) and mentee breakdown.
 */
export const getMentorReports = async (req, res, next) => {
  try {
    const { collegeId } = resolveCollegeContext(req);
    const {
      mode = 'overall', // overall | mentees
      mentorId = 'all',
      academicYear = 'all',
      departmentId = 'all',
      batchId = 'all',
      search,
      startDate,
      endDate,
    } = req.query;

    const access = await validateBatchAndDeptAccess(collegeId, batchId, departmentId);
    if (!access.ok) return sendError(res, access.error, access.status || 400);

    const { page, limit, offset } = parsePagination(req.query);

    const [mentorsRaw, msaRows, maRows, studentColRows, enrichedStudents] = await Promise.all([
      query(
        `SELECT id, name, email
           FROM users
          WHERE LOWER(COALESCE(role, '')) LIKE '%mentor%'
            AND COALESCE(is_approved, 1) = 1
            AND COALESCE(is_active, 1) = 1
            ${collegeId ? 'AND college_id = ?' : ''}
          ORDER BY name ASC`,
        collegeId ? [collegeId] : []
      ).catch(() => []),
      query(`SELECT mentor_id, student_id FROM mentor_student_assignments`).catch(() => []),
      query(`SELECT mentor_id, mentor_email, mentor_name, student_id FROM mentor_assignments`).catch(() => []),
      query(
        `SELECT u.id AS student_id, COALESCE(s.mentor_id, u.mentor_id) AS mentor_id
           FROM users u
           LEFT JOIN students s ON s.user_id = u.id
          WHERE LOWER(COALESCE(u.role, '')) = 'student'
            AND COALESCE(s.mentor_id, u.mentor_id) IS NOT NULL`
      ).catch(() => []),
      fetchEnrichedStudents({
        collegeId,
        academicYear,
        departmentId,
        batchId,
        search: mode === 'mentees' ? search : '',
        startDate,
        endDate,
      }),
    ]);

    const mentorById = new Map();
    const mentorByEmail = new Map();
    const mentorByName = new Map();
    (mentorsRaw || []).forEach((m) => {
      const mObj = { id: Number(m.id), name: m.name || `Mentor #${m.id}`, email: m.email || '' };
      mentorById.set(mObj.id, mObj);
      if (mObj.email) mentorByEmail.set(mObj.email.toLowerCase().trim(), mObj);
      if (mObj.name) mentorByName.set(mObj.name.toLowerCase().trim(), mObj);
    });

    const studentMentorsMap = new Map();
    const linkStudentToMentor = (studentId, mentorObj) => {
      const sId = Number(studentId);
      if (!sId || !mentorObj) return;
      if (!studentMentorsMap.has(sId)) studentMentorsMap.set(sId, new Map());
      studentMentorsMap.get(sId).set(String(mentorObj.id || mentorObj.name), mentorObj);
    };

    (msaRows || []).forEach((r) => {
      const m = mentorById.get(Number(r.mentor_id));
      if (m) linkStudentToMentor(r.student_id, m);
    });
    (studentColRows || []).forEach((r) => {
      const m = mentorById.get(Number(r.mentor_id));
      if (m) linkStudentToMentor(r.student_id, m);
    });
    (maRows || []).forEach((r) => {
      let m = r.mentor_id ? mentorById.get(Number(r.mentor_id)) : null;
      if (!m && r.mentor_email) m = mentorByEmail.get(String(r.mentor_email).toLowerCase().trim()) || null;
      if (!m && r.mentor_name) m = mentorByName.get(String(r.mentor_name).toLowerCase().trim()) || null;
      if (!m && r.mentor_name) {
        m = { id: r.mentor_id ? Number(r.mentor_id) : `name:${r.mentor_name}`, name: r.mentor_name, email: r.mentor_email || '' };
      }
      if (m) linkStudentToMentor(r.student_id, m);
    });

    const mentorsList = Array.from(mentorById.values()).map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
    }));

    if (mode === 'mentees') {
      const menteeRows = [];
      enrichedStudents.forEach((st) => {
        const assignedMap = studentMentorsMap.get(Number(st.userId));
        if (!assignedMap || assignedMap.size === 0) return;
        assignedMap.forEach((mObj) => {
          if (mentorId && mentorId !== 'all') {
            const matchId = String(mObj.id) === String(mentorId);
            const matchName = String(mObj.name || '').toLowerCase() === String(mentorId).toLowerCase();
            if (!matchId && !matchName) return;
          }
          menteeRows.push({
            ...st,
            mentorId: mObj.id,
            mentorName: mObj.name,
          });
        });
      });

      const total = menteeRows.length;
      return sendSuccess(res, 'Mentor mentees report generated', {
        mode,
        mentors: mentorsList,
        rows: menteeRows.slice(offset, offset + limit),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }

    // Aggregate per mentor (same metrics as Department-wise Overall Report) + Rank
    const mentorAggMap = new Map();
    mentorsList.forEach((m) => {
      mentorAggMap.set(String(m.id), {
        mentorId: m.id,
        mentorName: m.name,
        mentorEmail: m.email,
        studentsCount: 0,
        assignedTasks: 0,
        maxAssignedTasks: 0,
        completedTasks: 0,
        assignedCoding: 0,
        solvedCoding: 0,
        quizzesAttempted: 0,
        quizSum: 0,
        quizCount: 0,
        roadmapSum: 0,
        roadmapCount: 0,
        attSum: 0,
        attCount: 0,
        overallSum: 0,
      });
    });

    enrichedStudents.forEach((st) => {
      const assignedMap = studentMentorsMap.get(Number(st.userId));
      if (!assignedMap || assignedMap.size === 0) return;
      assignedMap.forEach((mObj) => {
        const key = String(mObj.id);
        if (!mentorAggMap.has(key)) {
          mentorAggMap.set(key, {
            mentorId: mObj.id,
            mentorName: mObj.name,
            mentorEmail: mObj.email || '',
            studentsCount: 0,
            assignedTasks: 0,
            maxAssignedTasks: 0,
            completedTasks: 0,
            assignedCoding: 0,
            solvedCoding: 0,
            quizzesAttempted: 0,
            quizSum: 0,
            quizCount: 0,
            roadmapSum: 0,
            roadmapCount: 0,
            attSum: 0,
            attCount: 0,
            overallSum: 0,
          });
        }
        const g = mentorAggMap.get(key);
        g.studentsCount += 1;
        g.assignedTasks += st.assignedTasks;
        g.maxAssignedTasks = Math.max(g.maxAssignedTasks || 0, st.assignedTasks || 0);
        g.completedTasks += st.completedTasks;
        g.assignedCoding += st.assignedCoding;
        g.solvedCoding += st.solvedCoding;
        g.quizzesAttempted += st.quizzesAttempted;
        if (st.quizzesAttempted > 0) {
          g.quizSum += st.avgQuizPct;
          g.quizCount += 1;
        }
        if (st.roadmapItems > 0) {
          g.roadmapSum += st.roadmapPct;
          g.roadmapCount += 1;
        }
        if (st.totalAttendanceSessions > 0) {
          g.attSum += st.attendancePct;
          g.attCount += 1;
        }
        g.overallSum += st.overallPct;
      });
    });

    let rankedMentors = Array.from(mentorAggMap.values())
      .map((g) => ({
        mentorId: g.mentorId,
        mentorName: g.mentorName,
        mentorEmail: g.mentorEmail,
        studentsCount: g.studentsCount,
        assignedTasks: g.maxAssignedTasks,
        completedTasks: g.completedTasks,
        taskCompletionPct: g.assignedTasks > 0 ? round1((g.completedTasks / g.assignedTasks) * 100) : 0,
        assignedCoding: g.assignedCoding,
        solvedCoding: g.solvedCoding,
        codingPct: g.assignedCoding > 0 ? round1(Math.min(100, (g.solvedCoding / g.assignedCoding) * 100)) : 0,
        quizzesAttempted: g.quizzesAttempted,
        avgQuizPct: g.quizCount > 0 ? round1(g.quizSum / g.quizCount) : 0,
        roadmapPct: g.roadmapCount > 0 ? round1(g.roadmapSum / g.roadmapCount) : 0,
        attendancePct: g.attCount > 0 ? Math.round(g.attSum / g.attCount) : 0,
        overallPct: g.studentsCount > 0 ? round1(g.overallSum / g.studentsCount) : 0,
      }))
      .sort((a, b) => {
        if (b.overallPct !== a.overallPct) return b.overallPct - a.overallPct;
        if (b.attendancePct !== a.attendancePct) return b.attendancePct - a.attendancePct;
        return b.studentsCount - a.studentsCount;
      })
      .map((m, idx) => ({
        rank: idx + 1,
        ...m,
      }));

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      rankedMentors = rankedMentors.filter(
        (m) =>
          String(m.mentorName || '').toLowerCase().includes(q) ||
          String(m.mentorEmail || '').toLowerCase().includes(q)
      );
    }

    const total = rankedMentors.length;
    return sendSuccess(res, 'Mentor overall report generated', {
      mode,
      mentors: mentorsList,
      rows: rankedMentors.slice(offset, offset + limit),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) {
    next(error);
  }
};

const computeDailyMentorBroadcastData = async ({ collegeId, targetDate }) => {
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(targetDate || '').trim())
    ? String(targetDate).trim()
    : getISTDateString();

  const [
    mentorsRaw,
    msaRows,
    maRows,
    studentColRows,
    enrichedStudents,
    dateTasksRows,
    dateSubsRows,
    dateAttRows,
    studentBatchRows,
  ] = await Promise.all([
    query(
      `SELECT id, name, email
         FROM users
        WHERE LOWER(COALESCE(role, '')) LIKE '%mentor%'
          AND COALESCE(is_approved, 1) = 1
          AND COALESCE(is_active, 1) = 1
          ${collegeId ? 'AND college_id = ?' : ''}
        ORDER BY name ASC`,
      collegeId ? [collegeId] : []
    ).catch(() => []),
    query(`SELECT mentor_id, student_id FROM mentor_student_assignments`).catch(() => []),
    query(`SELECT mentor_id, mentor_email, mentor_name, student_id FROM mentor_assignments`).catch(() => []),
    query(
      `SELECT u.id AS student_id, COALESCE(s.mentor_id, u.mentor_id) AS mentor_id
         FROM users u
         LEFT JOIN students s ON s.user_id = u.id
        WHERE LOWER(COALESCE(u.role, '')) = 'student'
          AND COALESCE(s.mentor_id, u.mentor_id) IS NOT NULL`
    ).catch(() => []),
    fetchEnrichedStudents({ collegeId }),
    query(
      `SELECT bt.id, bt.batch_id, bt.title
         FROM batch_tasks bt
         JOIN batches b ON bt.batch_id = b.id
        WHERE ${collegeId ? 'b.college_id = ?' : '1=1'}
          AND DATE(COALESCE(bt.task_date, bt.created_at)) = ?`,
      [...(collegeId ? [collegeId] : []), dateStr]
    ).catch(() => []),
    query(
      `SELECT DISTINCT ts.user_id, ts.task_id
         FROM task_submissions ts
         JOIN batch_tasks bt ON ts.task_id = bt.id
        WHERE DATE(COALESCE(bt.task_date, bt.created_at)) = ?
          AND LOWER(COALESCE(ts.status, '')) IN ('passed', 'completed', 'accepted')`,
      [dateStr]
    ).catch(() => []),
    query(
      `SELECT att.user_id, LOWER(COALESCE(att.status, '')) AS status
         FROM attendance att
        WHERE DATE(att.session_date) = ?
          ${collegeId ? 'AND att.college_id = ?' : ''}`,
      [dateStr, ...(collegeId ? [collegeId] : [])]
    ).catch(() => []),
    query(
      `SELECT user_id, batch_id FROM students WHERE batch_id IS NOT NULL
       UNION
       SELECT user_id, batch_id FROM student_batches`
    ).catch(() => []),
  ]);

  const studentBatchesMap = new Map();
  (studentBatchRows || []).forEach((r) => {
    const uid = Number(r.user_id);
    const bid = Number(r.batch_id);
    if (!uid || !bid) return;
    if (!studentBatchesMap.has(uid)) studentBatchesMap.set(uid, new Set());
    studentBatchesMap.get(uid).add(bid);
  });

  const dateCompletedPairSet = new Set(
    (dateSubsRows || []).map((r) => `${Number(r.user_id)}_${Number(r.task_id)}`)
  );
  const dateAttByStudent = new Map();
  (dateAttRows || []).forEach((r) => {
    const uid = Number(r.user_id);
    if (!uid) return;
    const isPres = r.status === 'present' || r.status === 'late';
    if (!dateAttByStudent.has(uid) || isPres) {
      dateAttByStudent.set(uid, isPres ? 'present' : 'absent');
    }
  });

  const mentorById = new Map();
  const mentorByEmail = new Map();
  const mentorByName = new Map();
  (mentorsRaw || []).forEach((m) => {
    const mObj = { id: Number(m.id), name: m.name || `Mentor #${m.id}`, email: m.email || '' };
    mentorById.set(mObj.id, mObj);
    if (mObj.email) mentorByEmail.set(mObj.email.toLowerCase().trim(), mObj);
    if (mObj.name) mentorByName.set(mObj.name.toLowerCase().trim(), mObj);
  });

  const mentorMenteesMap = new Map();
  const linkStudent = (studentId, mentorObj) => {
    if (!mentorObj || !mentorObj.id) return;
    const mId = Number(mentorObj.id);
    if (!mentorMenteesMap.has(mId)) mentorMenteesMap.set(mId, new Set());
    mentorMenteesMap.get(mId).add(Number(studentId));
  };

  (msaRows || []).forEach((r) => linkStudent(r.student_id, mentorById.get(Number(r.mentor_id))));
  (studentColRows || []).forEach((r) => linkStudent(r.student_id, mentorById.get(Number(r.mentor_id))));
  (maRows || []).forEach((r) => {
    let m = r.mentor_id ? mentorById.get(Number(r.mentor_id)) : null;
    if (!m && r.mentor_email) m = mentorByEmail.get(String(r.mentor_email).toLowerCase().trim()) || null;
    if (!m && r.mentor_name) m = mentorByName.get(String(r.mentor_name).toLowerCase().trim()) || null;
    if (m) linkStudent(r.student_id, m);
  });

  const studentMap = new Map(enrichedStudents.map((s) => [Number(s.userId), s]));

  const mentorsData = Array.from(mentorById.values()).map((mentor) => {
    const menteeIds = Array.from(mentorMenteesMap.get(mentor.id) || []);
    const mentees = menteeIds.map((sid) => studentMap.get(sid)).filter(Boolean);

    const hasAttendanceSession = mentees.some((s) => dateAttByStudent.has(Number(s.userId)));
    const presentStudents = [];
    const absentStudents = [];
    mentees.forEach((s) => {
      const uid = Number(s.userId);
      if (dateAttByStudent.get(uid) === 'present') {
        presentStudents.push({ userId: uid, name: s.studentName, rollNumber: s.rollNumber });
      } else if (hasAttendanceSession) {
        absentStudents.push({ userId: uid, name: s.studentName, rollNumber: s.rollNumber });
      }
    });

    const presentCount = presentStudents.length;
    const absentCount = hasAttendanceSession ? absentStudents.length : 0;
    const attendancePct =
      hasAttendanceSession && mentees.length > 0 ? Math.round((presentCount / mentees.length) * 100) : 0;

    const attMentees = mentees.filter((s) => s.totalAttendanceSessions > 0);
    const overallAvgAttPct =
      attMentees.length > 0
        ? Math.round(attMentees.reduce((sum, s) => sum + s.attendancePct, 0) / attMentees.length)
        : 0;

    const dateMentorTaskIds = new Set();
    let totalExpectedTasks = 0;
    let completedTasksCount = 0;
    mentees.forEach((s) => {
      const uid = Number(s.userId);
      const batchSet = studentBatchesMap.get(uid) || new Set(s.batchId ? [Number(s.batchId)] : []);
      (dateTasksRows || []).forEach((t) => {
        if (batchSet.has(Number(t.batch_id))) {
          dateMentorTaskIds.add(Number(t.id));
          totalExpectedTasks += 1;
          if (dateCompletedPairSet.has(`${uid}_${Number(t.id)}`)) {
            completedTasksCount += 1;
          }
        }
      });
    });

    const tasksCount = dateMentorTaskIds.size;
    const pendingTasksCount = Math.max(0, totalExpectedTasks - completedTasksCount);
    const taskCompletionPct =
      totalExpectedTasks > 0 ? round1((completedTasksCount / totalExpectedTasks) * 100) : 0;

    return {
      mentorId: mentor.id,
      name: mentor.name,
      email: mentor.email,
      menteesCount: mentees.length,
      hasAttendanceSession,
      presentCount,
      absentCount,
      attendancePct,
      overallAvgAttPct,
      absentStudents,
      tasksCount,
      totalExpectedTasks,
      completedTasksCount,
      pendingTasksCount,
      taskCompletionPct,
    };
  });

  return { dateStr, mentorsData };
};

/**
 * GET /api/v1/admin/reports/mentors/broadcast-preview
 * Fetch per-mentor absent students and pending tasks for a specific calendar date.
 */
export const getMentorBroadcastPreview = async (req, res, next) => {
  try {
    const { collegeId } = resolveCollegeContext(req);
    const { date } = req.query;
    const { dateStr, mentorsData } = await computeDailyMentorBroadcastData({
      collegeId,
      targetDate: date,
    });
    return sendSuccess(res, 'Mentor broadcast preview retrieved', {
      date: dateStr,
      mentors: mentorsData,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/admin/reports/mentors/broadcast
 * Broadcast Attendance and/or Task report summary to selected mentor(s) for a calendar date.
 */
export const broadcastMentorReport = async (req, res, next) => {
  try {
    const { collegeId } = resolveCollegeContext(req);
    const { mentorIds = [], reportType = 'both', note = '', date } = req.body || {};

    const cleanType = ['attendance', 'task', 'both'].includes(String(reportType).toLowerCase())
      ? String(reportType).toLowerCase()
      : 'both';

    const selectedIds = Array.isArray(mentorIds)
      ? mentorIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
      : [];

    if (selectedIds.length === 0) {
      return sendError(res, 'Please select at least one mentor to broadcast.', 400);
    }

    const { dateStr, mentorsData } = await computeDailyMentorBroadcastData({
      collegeId,
      targetDate: date,
    });
    const mentorDataMap = new Map(mentorsData.map((m) => [Number(m.mentorId), m]));

    const senderId = req.user?.userId || req.user?.id || 1;
    const senderName = req.user?.name || req.user?.username || 'Admin';
    const senderRole = req.user?.role || 'Admin';

    let sentCount = 0;
    for (const mId of selectedIds) {
      const mData = mentorDataMap.get(mId);
      if (!mData) continue;

      const parts = [];
      if (cleanType === 'attendance' || cleanType === 'both') {
        if (mData.hasAttendanceSession) {
          const absentLines = mData.absentStudents
            .slice(0, 10)
            .map((s) => `• ${String(s.name || '').replace(/\s+/g, ' ').trim()} (${String(s.rollNumber || '').trim()})`);
          const extraAbsent =
            mData.absentStudents.length > 10 ? `\n• +${mData.absentStudents.length - 10} more` : '';
          parts.push(
            `Attendance (${dateStr})\nMentees: ${mData.menteesCount}  •  Present: ${mData.presentCount}/${mData.menteesCount} (${mData.attendancePct}%)  •  Absent: ${mData.absentCount}${
              absentLines.length > 0 ? `\nAbsent Students:\n${absentLines.join('\n')}${extraAbsent}` : ''
            }`
          );
        } else {
          parts.push(
            `Attendance (${dateStr})\nNo session recorded on this date  •  Mentees: ${mData.menteesCount}  •  Overall Avg: ${mData.overallAvgAttPct}%`
          );
        }
      }
      if (cleanType === 'task' || cleanType === 'both') {
        parts.push(
          `Task Report (${dateStr})\nTasks Added: ${mData.tasksCount}  •  Completed: ${mData.completedTasksCount}/${mData.totalExpectedTasks}  •  Pending: ${mData.pendingTasksCount} (${mData.taskCompletionPct}%)`
        );
      }

      const reasonPrompt =
        cleanType === 'attendance'
          ? 'Admin Note: Please Specify Proper reason for your mentees Absence'
          : cleanType === 'task'
          ? 'Admin Note: Please Specify Proper reason for your mentees Pending Tasks'
          : 'Admin Note: Please Specify Proper reason for your mentees Absence & Pending Tasks';
      parts.push(reasonPrompt);

      if (note && String(note).trim()) {
        parts.push(`Admin Note: ${String(note).trim()}`);
      }

      const titleLabel =
        cleanType === 'attendance'
          ? `Attendance Report (${dateStr})`
          : cleanType === 'task'
          ? `Task Report (${dateStr})`
          : `Attendance & Task Report (${dateStr})`;

      await createNotification({
        user_id: mData.mentorId,
        college_id: collegeId || 1,
        title: titleLabel,
        message: parts.join('\n\n'),
        type: 'alert',
        category: 'report',
        priority: 'Important Update',
        target: `Mentor: ${mData.name}`,
        created_by: senderId,
        actor_user_id: senderId,
        created_by_name: senderName,
        sender_role: senderRole,
        action_url: cleanType === 'attendance' ? `/mentor/attendance?date=${dateStr}` : '/mentor/batches',
        action_label: cleanType === 'attendance' ? 'View Attendance' : 'View Batches',
      });
      sentCount += 1;
    }

    return sendSuccess(res, `Report broadcasted to ${sentCount} mentor(s) successfully.`, {
      sentCount,
      reportType: cleanType,
      date: dateStr,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/admin/reports/mentors/broadcast-history
 * Fetch history of mentor report broadcasts for the caller's college.
 */
export const getMentorBroadcastHistory = async (req, res, next) => {
  try {
    const { collegeId } = resolveCollegeContext(req);
    const rows = await query(
      `SELECT id, user_id AS mentorId, title, message, target, created_by_name AS sentBy, created_at AS createdAt
         FROM notifications
        WHERE category = 'report'
          AND target LIKE 'Mentor:%'
          ${collegeId ? 'AND college_id = ?' : ''}
        ORDER BY created_at DESC, id DESC
        LIMIT 50`,
      collegeId ? [collegeId] : []
    ).catch(() => []);

    const formatted = (rows || []).map((r) => ({
      id: r.id,
      mentorId: r.mentorId,
      mentorName: String(r.target || '').replace(/^Mentor:\s*/i, '') || 'Mentor',
      title: r.title,
      message: r.message,
      sentBy: r.sentBy || 'Admin',
      createdAt: r.createdAt,
    }));

    return sendSuccess(res, 'Mentor broadcast history retrieved', formatted);
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/v1/admin/reports/mentors/broadcast-history/:id
 * Delete a mentor report broadcast notification (scoped to college).
 */
export const deleteMentorBroadcastHistory = async (req, res, next) => {
  try {
    const { collegeId } = resolveCollegeContext(req);
    const id = toInt(req.params.id);
    if (!id) return sendError(res, 'Invalid broadcast ID', 400);

    const result = await query(
      `DELETE FROM notifications
        WHERE id = ?
          AND category = 'report'
          AND target LIKE 'Mentor:%'
          ${collegeId ? 'AND college_id = ?' : ''}`,
      collegeId ? [id, collegeId] : [id]
    );

    if (!result || result.affectedRows === 0) {
      return sendError(res, 'Broadcast record not found', 404);
    }
    return sendSuccess(res, 'Broadcast history deleted successfully', { id });
  } catch (error) {
    next(error);
  }
};
