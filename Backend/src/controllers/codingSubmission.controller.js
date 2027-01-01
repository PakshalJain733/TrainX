import { sendSuccess, sendError } from '../utils/response.js';
import { query } from '../config/db.js';
import {
  saveCodingSubmissionService,
  getSubmissionByIdService,
  getStudentSubmissionsService,
  getAllCodingSubmissionsService,
  submitCodeFeedbackService,
} from '../services/codingSubmission.service.js';

/**
 * Controller: Save a student's coding attempt and calculated marks
 * POST /api/v1/coding-submissions
 */
export const createCodingSubmission = async (req, res, next) => {
  try {
    const {
      problem_id,
      submitted_code,
      language,
      passed_test_cases,
      total_test_cases,
      score,
      marks,
      percentage,
      status,
      execution_details,
    } = req.body;

    // Student identity ALWAYS comes from the authenticated JWT -- never from
    // the client-supplied body (prevents inserting submissions under another
    // student's account).
    const effectiveStudentId = req.user?.userId || req.user?.id;

    if (!effectiveStudentId) {
      return sendError(res, 'student_id is required', 400);
    }

    if (!problem_id) {
      return sendError(res, 'problem_id is required', 400);
    }

    if (submitted_code === undefined || submitted_code === null || (typeof submitted_code === 'string' && submitted_code.trim() === '')) {
      return sendError(res, 'submitted_code is required', 400);
    }

    if (!language || (typeof language === 'string' && language.trim() === '')) {
      return sendError(res, 'language is required', 400);
    }

    const submission = await saveCodingSubmissionService({
      student_id: effectiveStudentId,
      problem_id,
      submitted_code,
      language,
      passed_test_cases,
      total_test_cases,
      score,
      marks,
      percentage,
      status,
      execution_details,
    });

    return sendSuccess(res, 'Coding attempt and marks saved successfully', submission, 201);
  } catch (error) {
    if (error.statusCode) {
      return sendError(res, error.message, error.statusCode);
    }
    next(error);
  }
};

const isSuperAdmin = (role) => {
  const r = String(role || '').toLowerCase().trim();
  return r === 'super_admin' || r === 'superadmin';
};

/**
 * Controller: Get a single coding submission by ID
 * GET /api/v1/coding-submissions/:id
 */
export const getCodingSubmissionById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const submission = await getSubmissionByIdService(id);
    if (!submission) {
      return sendError(res, 'Coding submission not found', 404);
    }

    const callerId = req.user?.userId || req.user?.id;
    const role = String(req.user?.role || '').toLowerCase().trim();
    const callerCollegeId = req.user?.college_id || req.user?.collegeId || null;
    if (role === 'student' && String(submission.student_id) !== String(callerId)) {
      return sendError(res, 'Access denied: You can only view your own coding submissions', 403);
    }
    if (!isSuperAdmin(role) && role !== 'student') {
      if (!callerCollegeId) {
        return sendError(res, 'Access denied: Staff college scope is missing', 403);
      }
      const targetCollegeId = submission.college_id ?? (await query('SELECT college_id FROM users WHERE id = ? LIMIT 1', [submission.student_id]))?.[0]?.college_id ?? null;
      if (!targetCollegeId || Number(targetCollegeId) !== Number(callerCollegeId)) {
        return sendError(res, 'Access denied: Cross-college coding submission access is forbidden', 403);
      }
    }

    return sendSuccess(res, 'Coding submission retrieved successfully', submission, 200);
  } catch (error) {
    if (error.statusCode) {
      return sendError(res, error.message, error.statusCode);
    }
    next(error);
  }
};

/**
 * Controller: Get all coding submissions for a student
 * GET /api/v1/coding-submissions/student/:studentId
 */
export const getStudentCodingSubmissions = async (req, res, next) => {
  try {
    const { studentId } = req.params;
    // BOLA / IDOR Defense: Students can only view their own submissions
    const role = String(req.user?.role || '').toLowerCase().trim();
    const callerId = req.user?.userId || req.user?.id;
    const callerCollegeId = req.user?.college_id || req.user?.collegeId || null;
    if (role === 'student' && String(callerId) !== String(studentId)) {
      return sendError(res, 'Access denied: You can only view your own submissions', 403);
    }
    if (!isSuperAdmin(role) && role !== 'student') {
      if (!callerCollegeId) {
        return sendError(res, 'Access denied: Staff college scope is missing', 403);
      }
      const targetUserRows = await query('SELECT college_id FROM users WHERE id = ? LIMIT 1', [studentId]);
      const targetCollegeId = targetUserRows?.[0]?.college_id ?? null;
      if (!targetCollegeId || Number(targetCollegeId) !== Number(callerCollegeId)) {
        return sendError(res, 'Access denied: Cross-college student submission access is forbidden', 403);
      }
    }
    const result = await getStudentSubmissionsService(studentId);
    return sendSuccess(res, 'Student coding submissions retrieved successfully', result, 200);
  } catch (error) {
    if (error.statusCode) {
      return sendError(res, error.message, error.statusCode);
    }
    next(error);
  }
};

/**
 * Controller: Get all coding submissions across students for Admin & Instructors
 * GET /api/v1/coding-submissions
 */
export const getAllCodingSubmissionsAdmin = async (req, res, next) => {
  try {
    const { problem_id, student_id, status, limit, page } = req.query;
    const role = String(req.user?.role || '').toLowerCase().trim();
    const callerCollegeId = req.user?.college_id || req.user?.collegeId || null;

    if (!isSuperAdmin(role) && !callerCollegeId) {
      return sendError(res, 'Access denied: Staff college scope is missing', 403);
    }

    let student_ids;
    if (role === 'mentor' && req.user?.id) {
      const mentorId = parseInt(req.user.id, 10);
      const { query } = await import('../config/db.js');
      const idSet = new Set();
      const [msaRows, stuRows, usrRows] = await Promise.all([
        query('SELECT student_id FROM mentor_student_assignments WHERE mentor_id = ?', [mentorId]).catch(() => []),
        query('SELECT user_id FROM students WHERE mentor_id = ?', [mentorId]).catch(() => []),
        query("SELECT id FROM users WHERE mentor_id = ? AND role = 'student'", [mentorId]).catch(() => []),
      ]);
      (msaRows || []).forEach((r) => r.student_id && idSet.add(Number(r.student_id)));
      (stuRows || []).forEach((r) => r.user_id && idSet.add(Number(r.user_id)));
      (usrRows || []).forEach((r) => r.id && idSet.add(Number(r.id)));
      student_ids = Array.from(idSet);
    }

    const submissions = await getAllCodingSubmissionsService({
      problem_id,
      student_id,
      student_ids,
      status,
      limit,
      page,
      college_id: isSuperAdmin(role) ? undefined : callerCollegeId,
    });
    return sendSuccess(res, 'Coding submissions retrieved successfully', submissions, 200);
  } catch (error) {
    if (error.statusCode) {
      return sendError(res, error.message, error.statusCode);
    }
    next(error);
  }
};

/**
 * Update / save optional review feedback on a coding submission
 * PATCH /api/v1/coding-submissions/:id/feedback
 */
export const updateSubmissionFeedbackController = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { feedback } = req.body || {};
    const role = String(req.user?.role || '').toLowerCase().trim();
    const callerCollegeId = req.user?.college_id || req.user?.collegeId || null;
    const reviewerName = req.user?.name || (role === 'mentor' ? 'Mentor' : 'Admin');

    if (!isSuperAdmin(role)) {
      if (!callerCollegeId) {
        return sendError(res, 'Access denied: Staff college scope is missing', 403);
      }
      const submission = await getSubmissionByIdService(id);
      if (!submission) {
        return sendError(res, 'Coding submission not found', 404);
      }
      const targetCollegeId = submission.college_id ?? (await query('SELECT college_id FROM users WHERE id = ? LIMIT 1', [submission.student_id]))?.[0]?.college_id ?? null;
      if (!targetCollegeId || Number(targetCollegeId) !== Number(callerCollegeId)) {
        return sendError(res, 'Access denied: Cross-college feedback modification is forbidden', 403);
      }
    }

    const result = await submitCodeFeedbackService({
      submission_id: id,
      feedback,
      feedback_by: reviewerName,
    });

    return sendSuccess(res, 'Feedback saved successfully', result, 200);
  } catch (error) {
    if (error.statusCode) {
      return sendError(res, error.message, error.statusCode);
    }
    next(error);
  }
};

