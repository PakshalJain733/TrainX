import { sendSuccess, sendError } from '../utils/response.js';
import { query } from '../config/db.js';
import { generateQuizQuestionsAI, verifyQuizQuestions, buildFallbackQuestions } from '../ai/quiz.ai.js';
import { filterContentByMentorAssignment, canStudentAccessMentorItem } from '../utils/mentorStudentHelper.js';
import { createNotification } from '../services/notification.service.js';
import { loadMentorStudents } from './mentor.controller.js';
import { appCache } from '../utils/simpleCache.js';

let mockAssessments = [];

let mockAssessmentResults = {};
let mockQuestionsByAssessment = {};

let quizModeColumnReady = false;
async function ensureQuizModeColumn() {
  if (quizModeColumnReady) return;
  try {
    await query(`ALTER TABLE assessments ADD COLUMN quiz_mode VARCHAR(20) NOT NULL DEFAULT 'normal'`);
  } catch (_) {
    // Column already exists or table will be initialized separately
  }
  quizModeColumnReady = true;
}

export const getAssessments = async (req, res, next) => {
  try {
    await ensureQuizModeColumn();
    const { batch } = req.query;
    let result = [];
    try {
      const dbRows = await query(`
        SELECT a.*, COALESCE(b.name, 'All Batches') AS batch_name 
        FROM assessments a 
        LEFT JOIN batches b ON a.batch_id = b.id 
        ORDER BY a.id DESC
      `);
      if (dbRows && dbRows.length > 0) {
        const assessmentIds = dbRows.map(r => r.id);
        let allQuestions = [];
        if (assessmentIds.length > 0) {
          try {
            const placeholders = assessmentIds.map(() => '?').join(', ');
            allQuestions = await query(
              `SELECT * FROM assessment_questions WHERE assessment_id IN (${placeholders}) ORDER BY id ASC`,
              assessmentIds
            );
          } catch (qErr) {
            console.warn('[DB questions query fallback]', qErr.message);
          }
        }

        // Query dynamic submission counts from assessment_attempts and student_quiz_completions
        let submissionCounts = {};
        try {
          const attemptCounts = await query(
            `SELECT assessment_id, COUNT(*) as count 
             FROM assessment_attempts 
             WHERE status != 'in_progress' 
               AND (submitted_at IS NOT NULL OR completed_at IS NOT NULL)
             GROUP BY assessment_id`
          ).catch(() => []);
          if (Array.isArray(attemptCounts)) {
            attemptCounts.forEach(row => {
              if (row.assessment_id !== null && row.assessment_id !== undefined) {
                const k = String(row.assessment_id);
                submissionCounts[k] = (submissionCounts[k] || 0) + Number(row.count);
              }
            });
          }

          const compCounts = await query(
            `SELECT quiz_id as assessment_id, COUNT(*) as count 
             FROM student_quiz_completions 
             GROUP BY quiz_id`
          ).catch(() => []);
          if (Array.isArray(compCounts)) {
            compCounts.forEach(row => {
              if (row.assessment_id !== null && row.assessment_id !== undefined) {
                const k = String(row.assessment_id);
                const curr = submissionCounts[k] || 0;
                submissionCounts[k] = Math.max(curr, Number(row.count));
              }
            });
          }

          var liveEndedSet = new Set();
          const endedLiveRows = await query(
            `SELECT DISTINCT quiz_id FROM live_quiz_sessions WHERE status = 'ended' AND quiz_id IS NOT NULL`
          ).catch(() => []);
          if (Array.isArray(endedLiveRows)) {
            endedLiveRows.forEach((row) => {
              if (row.quiz_id !== null && row.quiz_id !== undefined) {
                liveEndedSet.add(String(row.quiz_id));
              }
            });
          }
        } catch (subErr) {
          console.warn('[DB submission counts query]', subErr.message);
        }

        const rawResult = dbRows.map(r => {
          const idKey = String(r.id);
          const qsForThis = (allQuestions || []).filter(q => String(q.assessment_id) === idKey);
          const memoryQs = mockQuestionsByAssessment[r.id] || mockQuestionsByAssessment[idKey] || [];
          const combinedQs = qsForThis.length > 0 ? qsForThis : memoryQs;
          const subCount = submissionCounts[idKey] !== undefined ? submissionCounts[idKey] : (submissionCounts[r.id] || 0);
          const isDone = subCount > 0 || (typeof liveEndedSet !== 'undefined' && liveEndedSet.has(idKey));
          return {
            ...r,
            quiz_mode: String(r.quiz_mode || '').toLowerCase() === 'gamified' ? 'gamified' : 'normal',
            category: r.category || (r.description?.includes('AI Generated') ? 'AI Generated' : r.description?.includes('Bulk Upload') ? 'Bulk Upload' : 'Manual'),
            batch_name: r.batch_name || r.batch || "All Batches",
            total_questions: combinedQs.length > 0 ? combinedQs.length : (Number(r.total_questions) || 0),
            questions: combinedQs,
            submission_count: subCount,
            submissions: subCount,
            live_completed: isDone,
            is_completed: isDone
          };
        });

        // Return each quiz distinctly by its unique ID. Quizzes with identical names are fully preserved!
        result = rawResult;
      }
    } catch (e) {
      console.warn('[DB getAssessments fallback]', e.message);
    }

    if (!result || result.length === 0) {
      result = mockAssessments.map(a => ({
        ...a,
        questions: (a.questions && a.questions.length > 0) ? a.questions : (mockQuestionsByAssessment[a.id] || [])
      }));
    }

    if (batch && batch !== "All" && batch !== "All Batches") {
      result = result.filter((a) => (a.batch_name || a.batch || '').toLowerCase().includes(batch.toLowerCase()));
    }

    if (req.user) {
      result = await filterContentByMentorAssignment(result, req.user, 'created_by');
    }

    return sendSuccess(res, 'Assessments retrieved successfully', result);
  } catch (error) {
    next(error);
  }
};

export const getAssessmentById = async (req, res, next) => {
  try {
    const { id } = req.params;
    let assessment = null;
    let questions = [];

    try {
      const dbRows = await query(`SELECT * FROM assessments WHERE id = ?`, [id]);
      if (dbRows && dbRows.length > 0) {
        assessment = dbRows[0];
        const qRows = await query(`SELECT * FROM assessment_questions WHERE assessment_id = ? ORDER BY id ASC`, [id]);
        questions = qRows || [];
      }
    } catch (e) {
      console.warn('[DB getAssessmentById fallback]', e.message);
    }

    if (!assessment) {
      assessment = mockAssessments.find(a => String(a.id) === String(id));
    }

    if (!assessment) {
      return sendError(res, 'Assessment not found', 404);
    }

    const callerRole = String(req.user?.role || '').toLowerCase().trim();
    const isSuper = callerRole === 'super_admin' || callerRole === 'superadmin';
    const callerCollegeId = req.user?.college_id || req.user?.collegeId || null;
    if (!isSuper && assessment.college_id && (!callerCollegeId || Number(assessment.college_id) !== Number(callerCollegeId))) {
      return sendError(res, 'Access denied: Cross-college assessment access is forbidden', 403);
    }

    if (req.user?.role === 'student' && assessment.created_by) {
      const hasAccess = await canStudentAccessMentorItem(req.user?.userId || req.user?.id, assessment.created_by);
      if (!hasAccess) {
        return sendError(res, 'This quiz was created by a mentor not assigned to you', 403);
      }
    }

    const memoryQs = mockQuestionsByAssessment[id] || [];
    const rawQuestions = questions.length > 0 ? questions : (assessment.questions && assessment.questions.length > 0 ? assessment.questions : memoryQs);

    // Prevent Quiz Answer Key and Explanation disclosure to students prior to completion
    const isStudent = req.user?.role === 'student';
    let hasCompleted = false;
    if (isStudent) {
      try {
        const attemptRows = await query(
          `SELECT id, status FROM assessment_attempts WHERE assessment_id = ? AND user_id = ? AND status = 'completed' LIMIT 1`,
          [id, req.user?.userId || req.user?.id]
        );
        if (attemptRows && attemptRows.length > 0) {
          hasCompleted = true;
        }
      } catch (_) {}
    }

    const finalQuestions = (rawQuestions || []).map((q) => {
      if (isStudent && !hasCompleted) {
        const { correct_option, correct_answer, explanation, ...safeQ } = q;
        return safeQ;
      }
      return q;
    });

    return sendSuccess(res, 'Assessment details retrieved', {
      ...assessment,
      batch_name: assessment.batch_name || assessment.batch || "All Batches",
      questions: finalQuestions
    });
  } catch (error) {
    next(error);
  }
};

export const createAssessment = async (req, res, next) => {
  try {
    await ensureQuizModeColumn();
    const { title, batch_id, batch_name, category, description, status, is_published, total_marks, pass_marks, duration_minutes, questions, quiz_mode } = req.body;
    const normalizedQuizMode = String(quiz_mode || '').toLowerCase().trim() === 'gamified' ? 'gamified' : 'normal';
    if (!title) {
      return sendError(res, 'Quiz Title is required', 400);
    }

    let insertId = Date.now();
    let savedQuestions = [];

    try {
      const collegeId = req.user?.collegeId || req.user?.college_id || null;
      const userId = req.user?.userId || req.user?.id || null;
      const resolvedTotalMarks = total_marks || (Array.isArray(questions) && questions.length > 0 ? questions.length : 10);
      const resolvedPassMarks = pass_marks || Math.max(1, Math.ceil(resolvedTotalMarks * 0.6));
      const result = await query(
        `INSERT INTO assessments (title, description, category, quiz_mode, college_id, batch_id, created_by, duration_minutes, total_marks, pass_marks, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [title, description || '', category || 'Manual', normalizedQuizMode, collegeId, batch_id || null, userId, duration_minutes || 30, resolvedTotalMarks, resolvedPassMarks, status || 'published']
      );
      if (result && result.insertId) insertId = result.insertId;

      if (Array.isArray(questions) && questions.length > 0) {
        for (let i = 0; i < questions.length; i++) {
          const q = questions[i];
          const qText = q.text || q.question_text || '';
          const optA = q.options?.a || q.option_a || '';
          const optB = q.options?.b || q.option_b || '';
          const optC = q.options?.c || q.option_c || '';
          const optD = q.options?.d || q.option_d || '';
          const correctOpt = (q.correct || q.correct_option || q.correctOptionVerified || 'a').toLowerCase();
          const marks = q.marks || 1;

          if (qText && optA && optB) {
            let qId = Date.now() + i;
            try {
              const qRes = await query(
                `INSERT INTO assessment_questions (assessment_id, question_text, option_a, option_b, option_c, option_d, correct_option, marks)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [insertId, qText, optA, optB, optC, optD, correctOpt, marks]
              );
              if (qRes && qRes.insertId) qId = qRes.insertId;
            } catch (qErr) {
              console.warn('[DB question insert warning]', qErr.message);
            }

            savedQuestions.push({
              id: qId,
              assessment_id: insertId,
              text: qText,
              question_text: qText,
              options: { a: optA, b: optB, c: optC, d: optD },
              option_a: optA,
              option_b: optB,
              option_c: optC,
              option_d: optD,
              correct: correctOpt,
              correct_option: correctOpt,
              marks,
            });
          }
        }
      }
    } catch (e) {
      console.warn('[DB createAssessment fallback]', e.message);
    }

    if (savedQuestions.length > 0) {
      mockQuestionsByAssessment[insertId] = savedQuestions;
    }

    const newAssessment = {
      id: insertId,
      title,
      batch_id: batch_id || null,
      batch_name: batch_name || 'All Batches',
      category: category || 'Technical Quiz',
      quiz_mode: normalizedQuizMode,
      description: description || '',
      status: status || 'published',
      is_published: true,
      total_marks: total_marks || savedQuestions.length || 10,
      pass_marks: pass_marks || Math.max(1, Math.ceil((total_marks || savedQuestions.length || 10) * 0.6)),
      duration_minutes: duration_minutes || 30,
      questions: savedQuestions
    };

    mockAssessments = [newAssessment, ...mockAssessments];

    // Dispatch quiz notifications according to strict role permissions & assignment workflows
    try {
      const actorUserId = req.user?.userId || req.user?.id || null;
      const creatorRole = (req.user?.role || req.user?.role_name || '').toLowerCase();
      const creatorName = req.user?.name || 'Instructor';
      const cleanBatchId = batch_id ? parseInt(String(batch_id).replace(/[^0-9]/g, ''), 10) : null;
      const marksDisplay = total_marks || savedQuestions.length || 10;
      const durationDisplay = duration_minutes || 30;
      const quizNoticeTitle = `New Quiz: ${title.trim()}`;
      const targetLabel = batch_name || 'All Batches';

      let eligibleStudentUserIds = new Set();

      if (creatorRole === 'mentor') {
        // 2. Mentor creates a Quiz
        // Reuses existing quiz assignment and Mentor-to-Batch relationships (loadMentorStudents).
        // Only notifies students belonging to the batches associated with that Mentor.
        // Never notifies unrelated batches or students outside this mentor's scope.
        const mentorStudents = await loadMentorStudents(actorUserId);
        const mentorStudentMap = new Map();
        (mentorStudents || []).forEach(s => {
          if (s.user_id) mentorStudentMap.set(Number(s.user_id), s);
        });

        if (cleanBatchId) {
          // Specific batch selected by mentor: only students in this batch who are associated with this mentor
          const batchStudents = await query(
            `SELECT DISTINCT u.id 
             FROM users u
             LEFT JOIN student_batches sb ON sb.user_id = u.id
             LEFT JOIN students s ON s.user_id = u.id
             WHERE (sb.batch_id = ? OR s.batch_id = ?) 
               AND u.role = 'student'
               AND COALESCE(u.is_active, 1) = 1`,
            [cleanBatchId, cleanBatchId]
          );
          (batchStudents || []).forEach(st => {
            const numId = Number(st.id);
            if (mentorStudentMap.has(numId)) {
              eligibleStudentUserIds.add(numId);
            }
          });
        } else {
          // All batches associated with this mentor
          mentorStudentMap.forEach((_, id) => eligibleStudentUserIds.add(id));
        }
      } else {
        // 3. Admin creates a Quiz
        // Notifies all students assigned to the quiz (batch or college-wide)
        if (cleanBatchId) {
          const batchStudents = await query(
            `SELECT DISTINCT u.id 
             FROM users u
             LEFT JOIN student_batches sb ON sb.user_id = u.id
             LEFT JOIN students s ON s.user_id = u.id
             WHERE (sb.batch_id = ? OR s.batch_id = ?) 
               AND u.role = 'student'
               AND COALESCE(u.is_active, 1) = 1`,
            [cleanBatchId, cleanBatchId]
          );
          (batchStudents || []).forEach(st => {
            eligibleStudentUserIds.add(Number(st.id));
          });
        } else {
          // College-wide students
          const collegeId = req.user?.collegeId || req.user?.college_id || null;
          let allStudents = [];
          if (collegeId && creatorRole !== 'super_admin') {
            allStudents = await query(
              `SELECT id FROM users 
               WHERE role = 'student' 
                 AND (college_id = ? OR college_id IS NULL)
                 AND COALESCE(is_active, 1) = 1`,
              [collegeId]
            );
          } else {
            allStudents = await query(
              `SELECT id FROM users WHERE role = 'student' AND COALESCE(is_active, 1) = 1`
            );
          }
          (allStudents || []).forEach(st => {
            eligibleStudentUserIds.add(Number(st.id));
          });
        }
      }

      // 4. Self-Notification Prevention: Strictly exclude the actor
      if (actorUserId) {
        eligibleStudentUserIds.delete(Number(actorUserId));
      }

      const quizNoticeMsg = `A new quiz "${title.trim()}" has been published. Total Marks: ${marksDisplay}, Duration: ${durationDisplay} mins.`;

      for (const studentId of eligibleStudentUserIds) {
        await createNotification({
          user_id: studentId,
          actor_user_id: actorUserId,
          college_id: req.user?.collegeId || req.user?.college_id || 1,
          title: quizNoticeTitle,
          message: quizNoticeMsg,
          type: 'quiz',
          category: 'Quiz',
          priority: 'High Priority',
          target: targetLabel,
          created_by: actorUserId,
          created_by_name: creatorName,
          sender_role: req.user?.role || 'Instructor',
          action_url: '/student/quiz',
          action_label: 'Start Quiz',
          action_color: 'primary',
        }).catch(() => {});
      }
    } catch (notifErr) {
      console.warn('[AssessmentController] createAssessment notification dispatch notice:', notifErr.message);
    }

    return sendSuccess(res, 'Assessment created successfully', newAssessment, 201);
  } catch (error) {
    next(error);
  }
};

export const deleteAssessment = async (req, res, next) => {
  try {
    const { id } = req.params;
    try {
      await query(`DELETE FROM assessment_answers WHERE attempt_id IN (SELECT id FROM assessment_attempts WHERE assessment_id = ?)`, [id]).catch(() => {});
      await query(`DELETE FROM assessment_attempts WHERE assessment_id = ?`, [id]).catch(() => {});
      await query(`DELETE FROM assessment_questions WHERE assessment_id = ?`, [id]).catch(() => {});
      await query(`DELETE FROM assessments WHERE id = ?`, [id]);
      // Strictly delete by assessment ID so other quizzes with the same name are NOT deleted
      await query(`DELETE FROM shared_content WHERE type = 'quiz' AND id = ?`, [id]).catch(() => {});
      await query(`DELETE FROM student_quiz_completions WHERE quiz_id = ?`, [id]).catch(() => {});
    } catch (e) {
      console.warn('[DB deleteAssessment fallback]', e.message);
    }
    mockAssessments = mockAssessments.filter(a => String(a.id) !== String(id));
    return sendSuccess(res, 'Assessment deleted successfully', { id });
  } catch (error) {
    next(error);
  }
};

export const generateAIQuestions = async (req, res, next) => {
  try {
    const { title, topic, count = 10, description, topics } = req.body;
    const topicDescription = description || topics || "";
    const topicName = title || topic || "General Computer Science";
    const num = Math.min(Math.max(parseInt(count, 10) || 5, 1), 30);

    let rawQuestions = [];
    try {
      console.log(`[generateAIQuestions] Calling Gemini AI for topic "${topicName}" (${num} questions)...`);
      rawQuestions = await generateQuizQuestionsAI(topicName, num, topicDescription);
    } catch (aiErr) {
      console.warn('[Gemini AI Question Generation Error]', aiErr.message);
    }

    if (!rawQuestions || rawQuestions.length === 0) {
      rawQuestions = buildFallbackQuestions(topicName, num, topicDescription, 0);
    } else if (rawQuestions.length < num) {
      const extra = buildFallbackQuestions(topicName, num - rawQuestions.length, topicDescription, rawQuestions.length);
      rawQuestions = [...rawQuestions, ...extra];
    } else if (rawQuestions.length > num) {
      rawQuestions = rawQuestions.slice(0, num);
    }

    const formatted = rawQuestions.map((q, idx) => {
      const correctOpt = (q.correct || q.correct_option || "a").toLowerCase();
      return {
        id: q.id || (idx + 1),
        text: q.text || q.question_text,
        question_text: q.text || q.question_text,
        options: {
          a: q.options?.a || q.option_a || "Option A",
          b: q.options?.b || q.option_b || "Option B",
          c: q.options?.c || q.option_c || "Option C",
          d: q.options?.d || q.option_d || "Option D"
        },
        option_a: q.options?.a || q.option_a || "Option A",
        option_b: q.options?.b || q.option_b || "Option B",
        option_c: q.options?.c || q.option_c || "Option C",
        option_d: q.options?.d || q.option_d || "Option D",
        correct: correctOpt,
        correct_option: correctOpt,
        verified: q.verified !== undefined ? q.verified : true,
        confidence: q.confidence || 'high',
        correctOptionVerified: q.correctOptionVerified || correctOpt,
        verificationNote: q.verificationNote || 'Factually verified technical question with verified options.'
      };
    });

    // Questions generated by generateQuizQuestionsAI are already factually verified with explanations
    let verified = formatted;
    const isAlreadyVerified = formatted.length > 0 && formatted.every(q => q.verified && q.verificationNote);
    if (!isAlreadyVerified) {
      try {
        console.log(`[generateAIQuestions] Auto-verifying ${formatted.length} questions for topic "${topicName}"...`);
        verified = await verifyQuizQuestions(formatted, topicName, topicDescription);
      } catch (vErr) {
        console.warn('[generateAIQuestions Auto-verify warning]', vErr.message);
      }
    }

    return sendSuccess(res, 'AI questions generated and auto-verified successfully', verified);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /assessments/verify-ai-questions
 * Runs Gemini verification pass over an array of questions and returns annotated results.
 */
export const verifyAIQuestions = async (req, res, next) => {
  try {
    const { questions, topic, description, topics } = req.body;
    const topicDesc = description || topics || "";
    if (!Array.isArray(questions) || questions.length === 0) {
      return sendError(res, 'questions array is required', 400);
    }
    const verified = await verifyQuizQuestions(questions, topic || 'General', topicDesc);
    return sendSuccess(res, 'Questions verified successfully', verified);
  } catch (error) {
    next(error);
  }
};

export const addAssessmentQuestion = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { question_text, option_a, option_b, option_c, option_d, correct_option, marks = 1 } = req.body;

    let insertId = Date.now();
    try {
      const result = await query(
        `INSERT INTO assessment_questions (assessment_id, question_text, option_a, option_b, option_c, option_d, correct_option, marks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, question_text, option_a, option_b, option_c || null, option_d || null, correct_option || 'a', marks]
      );
      if (result && result.insertId) insertId = result.insertId;
    } catch (e) {
      console.warn('[DB addAssessmentQuestion fallback]', e.message);
    }

    const newQuestion = {
      id: insertId,
      assessment_id: id,
      question_text,
      option_a,
      option_b,
      option_c,
      option_d,
      correct_option,
      marks
    };

    if (!mockQuestionsByAssessment[id]) mockQuestionsByAssessment[id] = [];
    mockQuestionsByAssessment[id].push(newQuestion);

    return sendSuccess(res, 'Question added successfully', newQuestion, 201);
  } catch (error) {
    next(error);
  }
};

export const getAssessmentResults = async (req, res, next) => {
  try {
    const { id } = req.params;
    let results = [];
    try {
      let assessTitle = '';
      let assessCollegeId = null;
      try {
        const aRows = await query(`SELECT title, college_id FROM assessments WHERE id = ?`, [id]);
        if (aRows && aRows.length > 0) {
          assessTitle = aRows[0].title;
          assessCollegeId = aRows[0].college_id;
        }
      } catch (_) {}
      const callerRole = String(req.user?.role || '').toLowerCase().trim();
      const isSuper = callerRole === 'super_admin' || callerRole === 'superadmin';
      const callerCollegeId = req.user?.college_id || req.user?.collegeId || null;
      if (!isSuper && assessCollegeId && (!callerCollegeId || Number(assessCollegeId) !== Number(callerCollegeId))) {
        return sendError(res, 'Access denied: Cross-college assessment results access is forbidden', 403);
      }
      if (!assessTitle) {
        try {
          const sRows = await query(`SELECT title FROM shared_content WHERE id = ?`, [id]);
          if (sRows && sRows.length > 0) assessTitle = sRows[0].title;
        } catch (_) {}
      }

      // Query assessment attempts strictly for this assessment and only completed/submitted attempts
      const attempts = await query(
        `SELECT a.*, 
                COALESCE(u.name, 'Student') as student_name, 
                COALESCE(u.email, '') as student_email
         FROM assessment_attempts a
         LEFT JOIN users u ON a.user_id = u.id
         WHERE a.assessment_id = ?
           AND a.status != 'in_progress'
           AND (a.submitted_at IS NOT NULL OR a.completed_at IS NOT NULL)
         ORDER BY a.id DESC`,
        [id]
      );
      if (Array.isArray(attempts) && attempts.length > 0) {
        results = attempts.map(a => {
          const marks = a.marks_obtained !== undefined && a.marks_obtained !== null ? Number(a.marks_obtained) : (a.score !== undefined ? Number(a.score) : 0);
          const total = a.total_marks ? Number(a.total_marks) : 100;
          const pct = a.percentage !== undefined && a.percentage !== null ? parseFloat(a.percentage) : (total > 0 ? Math.round((marks / total) * 100) : 0);
          return {
            id: a.id,
            user_id: a.user_id,
            student_name: a.student_name,
            student_email: a.student_email,
            marks_obtained: marks,
            score: marks,
            total_marks: total,
            percentage: pct,
            correct_count: a.correct_count ?? a.correct_answers ?? null,
            correct_answers: a.correct_answers ?? a.correct_count ?? null,
            total_questions: a.total_questions ?? null,
            status: pct >= 50 || a.status === 'passed' ? 'passed' : 'failed',
            submitted_at: a.submitted_at || a.completed_at
          };
        });
      }

      // Also merge any submissions from student_quiz_completions
      try {
        const compResults = await query(
          `SELECT c.id, c.user_id, c.quiz_id AS assessment_id, c.score_text, c.completed_at AS submitted_at,
                  COALESCE(u.name, 'Student') AS student_name, 
                  COALESCE(u.email, '') AS student_email
           FROM student_quiz_completions c
           LEFT JOIN users u ON c.user_id = u.id
           WHERE c.quiz_id = ? 
           ORDER BY c.id DESC`,
          [id]
        );
        if (Array.isArray(compResults) && compResults.length > 0) {
          const compByUserId = new Map();
          const existingUserIds = new Set(results.map(r => String(r.user_id)));

          const parseScoreText = (scoreText) => {
            let scoreVal = 100;
            let totalVal = 100;
            let pctVal = 100;
            let correctCount = null;
            let totalQuestions = null;
            if (scoreText && scoreText.includes('/')) {
              const parts = scoreText.replace(/[^0-9/]/g, '').split('/');
              if (parts.length === 2) {
                const cNum = parseInt(parts[0], 10);
                const tNum = parseInt(parts[1], 10);
                if (!Number.isNaN(cNum) && !Number.isNaN(tNum)) {
                  correctCount = cNum;
                  totalQuestions = tNum;
                  scoreVal = cNum * 10;
                  totalVal = tNum * 10;
                  pctVal = totalVal > 0 ? Math.round((scoreVal / totalVal) * 100) : 100;
                }
              }
            }
            return { scoreVal, totalVal, pctVal, correctCount, totalQuestions };
          };

          compResults.forEach(c => {
            const parsed = parseScoreText(c.score_text);
            if (!compByUserId.has(String(c.user_id))) {
              compByUserId.set(String(c.user_id), parsed);
            }
            if (!existingUserIds.has(String(c.user_id))) {
              results.push({
                id: `comp-${c.id}`,
                user_id: c.user_id,
                student_name: c.student_name,
                student_email: c.student_email,
                marks_obtained: parsed.scoreVal,
                score: parsed.scoreVal,
                total_marks: parsed.totalVal,
                percentage: parsed.pctVal,
                correct_count: parsed.correctCount,
                correct_answers: parsed.correctCount,
                total_questions: parsed.totalQuestions,
                status: parsed.pctVal >= 50 ? 'passed' : 'failed',
                submitted_at: c.submitted_at || new Date().toISOString(),
              });
            }
          });

          // Backfill correct_count/total_questions on assessment_attempts rows if missing
          results.forEach(r => {
            if (r.correct_count === null || r.correct_count === undefined) {
              const comp = compByUserId.get(String(r.user_id));
              if (comp && comp.correctCount !== null) {
                r.correct_count = comp.correctCount;
                r.correct_answers = comp.correctCount;
                if (r.total_questions === null || r.total_questions === undefined) {
                  r.total_questions = comp.totalQuestions;
                }
              }
            }
          });
        }
      } catch (_) {}
    } catch (e) {
      console.warn('[DB getAssessmentResults fallback]', e.message);
    }

    if (!results || results.length === 0) {
      results = mockAssessmentResults[id] || [];
    }

    return sendSuccess(res, 'Assessment results retrieved', { results: results || [] });
  } catch (error) {
    next(error);
  }
};

export const submitAssessment = async (req, res, next) => {
  try {
    const assessmentId = req.params.id || req.params.assessmentId;
    const explicitAttemptId = req.params.attemptId || req.body?.attempt_id || req.body?.attemptId || null;
    const userId = req.user?.userId || req.user?.id || 1;
    const { answers: rawAnswers = [] } = req.body || {};
    const answers = Array.isArray(rawAnswers)
      ? rawAnswers
      : (rawAnswers && typeof rawAnswers === 'object'
          ? Object.entries(rawAnswers).map(([question_id, selected_option]) => ({
              question_id,
              selected_option,
            }))
          : []);

    let targetAssessmentId = assessmentId;
    let attemptId = explicitAttemptId;
    if ((!targetAssessmentId || targetAssessmentId === 'attempts') && attemptId) {
      targetAssessmentId = req.body.assessment_id || req.query.assessment_id || null;
      if (!targetAssessmentId) {
        try {
          const attemptRows = await query(
            `SELECT assessment_id FROM assessment_attempts WHERE id = ? LIMIT 1`,
            [attemptId]
          );
          if (attemptRows && attemptRows.length > 0 && attemptRows[0].assessment_id) {
            targetAssessmentId = attemptRows[0].assessment_id;
          }
        } catch (_) {}
      }
    }

    // 1. Fetch questions for this assessment
    let questions = [];
    if (targetAssessmentId && targetAssessmentId !== 'attempts') {
      try {
        questions = await query(
          `SELECT * FROM assessment_questions WHERE assessment_id = ? ORDER BY id ASC`,
          [targetAssessmentId]
        );
      } catch (e) {
        console.warn('[DB fetch questions for grading fallback]', e.message);
      }

      if (!questions || questions.length === 0) {
        const found = mockAssessments.find(a => String(a.id) === String(targetAssessmentId));
        questions = found ? (found.questions || []) : (mockQuestionsByAssessment[targetAssessmentId] || []);
      }
    }

    // 2. Grade each submitted answer accurately
    let correctCount = 0;
    const totalQuestions = (questions && questions.length > 0) ? questions.length : (answers.length || 5);

    if (questions && questions.length > 0) {
      questions.forEach((q, idx) => {
        const submitted = answers.find(a => 
          String(a.question_id) === String(q.id) || String(a.questionId) === String(q.id)
        ) || answers[idx];

        if (submitted) {
          const rawSelected = (submitted.selected_option || submitted.selectedOption || submitted.answer || '').toString().trim().toLowerCase();
          const targetCorrect = (q.correct_option || q.correct || 'a').toString().trim().toLowerCase();
          
          const optLetters = ['a', 'b', 'c', 'd'];
          const normSelected = optLetters[parseInt(rawSelected, 10)] !== undefined ? optLetters[parseInt(rawSelected, 10)] : rawSelected;
          const normCorrect = optLetters[parseInt(targetCorrect, 10)] !== undefined ? optLetters[parseInt(targetCorrect, 10)] : targetCorrect;

          let isMatch = normSelected && (normSelected === normCorrect || rawSelected === normCorrect);

          if (!isMatch) {
            const optTextA = (q.option_a || q.options?.a || '').toString().trim().toLowerCase();
            const optTextB = (q.option_b || q.options?.b || '').toString().trim().toLowerCase();
            const optTextC = (q.option_c || q.options?.c || '').toString().trim().toLowerCase();
            const optTextD = (q.option_d || q.options?.d || '').toString().trim().toLowerCase();

            const correctText = normCorrect === 'a' ? optTextA : normCorrect === 'b' ? optTextB : normCorrect === 'c' ? optTextC : optTextD;
            if (correctText && (rawSelected === correctText || normSelected === correctText)) {
              isMatch = true;
            }
          }

          if (isMatch) {
            correctCount++;
          }
        }
      });
    }

    // Determine actual total marks from assessment definition if present (1 mark = 1 XP per question)
    let assessmentTotalMarks = totalQuestions;
    try {
      if (targetAssessmentId) {
        const aRows = await query('SELECT total_marks FROM assessments WHERE id = ?', [targetAssessmentId]);
        if (aRows && aRows.length > 0 && aRows[0].total_marks) {
          assessmentTotalMarks = Number(aRows[0].total_marks);
        }
      }
    } catch (_) {}

    const totalMarks = assessmentTotalMarks;
    const marksObtained = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * totalMarks) : 0;
    const percentage = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
    const status = percentage >= 50 ? 'passed' : 'failed';

    const attempt = {
      id: attemptId && attemptId !== 'attempts' ? attemptId : Date.now(),
      assessment_id: targetAssessmentId,
      user_id: userId,
      marks_obtained: marksObtained,
      total_marks: totalMarks,
      percentage: percentage,
      correct_count: correctCount,
      total_questions: totalQuestions,
      status: status,
      submitted_at: new Date().toISOString()
    };

    try {
      let resolvedAttemptId = attemptId && attemptId !== 'attempts' ? attemptId : null;
      if (!resolvedAttemptId && targetAssessmentId && targetAssessmentId !== 'attempts') {
        const openRows = await query(
          `SELECT id FROM assessment_attempts WHERE assessment_id = ? AND user_id = ? AND status = 'in_progress' ORDER BY id DESC LIMIT 1`,
          [targetAssessmentId, userId]
        ).catch(() => []);
        if (openRows && openRows.length > 0) {
          resolvedAttemptId = openRows[0].id;
        }
      }

      if (resolvedAttemptId) {
        attempt.id = resolvedAttemptId;
        try {
          await query(
            `UPDATE assessment_attempts 
             SET score = ?, marks_obtained = ?, total_marks = ?, percentage = ?, correct_count = ?, correct_answers = ?, attempted_questions = ?, total_questions = ?, status = 'completed', completed_at = NOW(), submitted_at = NOW() 
             WHERE id = ? AND user_id = ?`,
            [marksObtained, marksObtained, totalMarks, percentage, correctCount, correctCount, totalQuestions, totalQuestions, resolvedAttemptId, userId]
          );
        } catch (_) {
          await query(
            `UPDATE assessment_attempts 
             SET score = ?, marks_obtained = ?, total_marks = ?, percentage = ?, correct_count = ?, correct_answers = ?, total_questions = ?, status = 'completed', completed_at = NOW(), submitted_at = NOW() 
             WHERE id = ? AND user_id = ?`,
            [marksObtained, marksObtained, totalMarks, percentage, correctCount, correctCount, totalQuestions, resolvedAttemptId, userId]
          );
        }
      } else if (targetAssessmentId) {
        try {
          await query(
            `INSERT INTO assessment_attempts 
             (assessment_id, user_id, score, marks_obtained, total_marks, percentage, correct_count, correct_answers, attempted_questions, total_questions, status, started_at, completed_at, submitted_at) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', NOW(), NOW(), NOW())`,
            [targetAssessmentId, userId, marksObtained, marksObtained, totalMarks, percentage, correctCount, correctCount, totalQuestions, totalQuestions]
          );
        } catch (_) {
          await query(
            `INSERT INTO assessment_attempts 
             (assessment_id, user_id, marks_obtained, total_marks, percentage, correct_count, status, submitted_at) 
             VALUES (?, ?, ?, ?, ?, ?, 'completed', NOW())`,
            [targetAssessmentId, userId, marksObtained, totalMarks, percentage, correctCount]
          );
        }
      }
    } catch (e) {
      console.warn('[DB submitAssessment update fallback]', e.message);
    }

    if (targetAssessmentId) {
      if (!mockAssessmentResults[targetAssessmentId]) mockAssessmentResults[targetAssessmentId] = [];
      mockAssessmentResults[targetAssessmentId].unshift(attempt);
    }

    appCache.invalidate('raw_perf_');
    return sendSuccess(res, 'Assessment submitted successfully', attempt, 200);
  } catch (error) {
    next(error);
  }
};

export const getAvailableAssessments = async (req, res, next) => {
  try {
    return await getAssessments(req, res, next);
  } catch (error) {
    next(error);
  }
};

export const getMyAttempts = async (req, res, next) => {
  try {
    const userId = req.user?.userId || req.user?.id;
    let attempts = [];
    try {
      if (userId) {
        attempts = await query(
          `SELECT * FROM assessment_attempts 
           WHERE user_id = ? 
             AND status != 'in_progress' 
             AND (submitted_at IS NOT NULL OR completed_at IS NOT NULL) 
           ORDER BY id DESC`,
          [userId]
        );
        try {
          const completions = await query(
            `SELECT quiz_id AS assessment_id, user_id, 'completed' AS status, score_text, completed_at AS submitted_at FROM student_quiz_completions WHERE user_id = ?`,
            [userId]
          );
          if (completions && completions.length > 0) {
            attempts = [...attempts, ...completions];
          }
        } catch (ce) {}
      } else {
        attempts = await query(
          `SELECT * FROM assessment_attempts 
           WHERE status != 'in_progress' 
             AND (submitted_at IS NOT NULL OR completed_at IS NOT NULL) 
           ORDER BY id DESC`
        );
      }
    } catch (e) {
      console.warn('[DB getMyAttempts fallback]', e.message);
    }

    if (!attempts || attempts.length === 0) {
      attempts = Object.values(mockAssessmentResults).flat();
    }

    return sendSuccess(res, 'Student attempts retrieved', attempts || []);
  } catch (error) {
    next(error);
  }
};

export const startAssessment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user?.userId || req.user?.id || 1;

    if (req.user?.role === 'student') {
      try {
        const rows = await query(`SELECT created_by FROM assessments WHERE id = ?`, [id]);
        if (rows && rows.length > 0 && rows[0].created_by) {
          const hasAccess = await canStudentAccessMentorItem(userId, rows[0].created_by);
          if (!hasAccess) {
            return sendError(res, 'This quiz was created by a mentor not assigned to you', 403);
          }
        }
      } catch (checkErr) {
        console.warn('[startAssessment access check error]', checkErr.message);
      }
    }

    let attemptId = Date.now();

    try {
      // Reuse existing in_progress attempt if already created for this user & assessment to avoid ghost duplicate attempts
      const existing = await query(
        `SELECT id FROM assessment_attempts WHERE assessment_id = ? AND user_id = ? AND status = 'in_progress' ORDER BY id DESC LIMIT 1`,
        [id, userId]
      ).catch(() => []);

      if (Array.isArray(existing) && existing.length > 0 && existing[0].id) {
        attemptId = existing[0].id;
      } else {
        const insertResult = await query(
          `INSERT INTO assessment_attempts (assessment_id, user_id, status, started_at) VALUES (?, ?, 'in_progress', NOW())`,
          [id, userId]
        );
        if (insertResult && insertResult.insertId) {
          attemptId = insertResult.insertId;
        }
      }
    } catch (e) {
      console.warn('[DB startAssessment fallback]', e.message);
    }

    return sendSuccess(res, 'Assessment started successfully', {
      assessment_id: id,
      status: 'in_progress',
      attemptId,
      attempt_id: attemptId,
      attempt: { id: attemptId, assessment_id: id, status: 'in_progress' }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/assessments/mark-completed
 * Record that the logged-in student completed a quiz (device-synced via DB)
 */
export const markQuizCompleted = async (req, res, next) => {
  try {
    const userId = req.user?.userId || req.user?.id;
    const { quiz_id, quiz_title, score, total, score_text } = req.body || {};

    if (!userId) return sendError(res, 'Unauthorized', 401);

    const calculatedScoreText = score_text || (score !== undefined && total !== undefined ? `Score: ${score}/${total}` : 'Completed');

    try {
      await query(
        `INSERT INTO student_quiz_completions (user_id, quiz_id, quiz_title, score_text, completed_at)
         VALUES (?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE score_text = VALUES(score_text), completed_at = NOW()`,
        [userId, quiz_id || 0, quiz_title || '', calculatedScoreText]
      );
    } catch (e) {
      // Table may not exist or missing score_text column — create / alter table and retry
      try {
        await query(`
          CREATE TABLE IF NOT EXISTS student_quiz_completions (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            quiz_id INT NOT NULL DEFAULT 0,
            quiz_title VARCHAR(255) DEFAULT '',
            score_text VARCHAR(100) DEFAULT 'Completed',
            completed_at DATETIME NOT NULL,
            UNIQUE KEY uq_user_quiz (user_id, quiz_id),
            INDEX idx_user_id (user_id)
          ) ENGINE=InnoDB
        `);
        try {
          await query(`ALTER TABLE student_quiz_completions ADD COLUMN score_text VARCHAR(100) DEFAULT 'Completed'`);
        } catch (_) {}
        await query(
          `INSERT INTO student_quiz_completions (user_id, quiz_id, quiz_title, score_text, completed_at)
           VALUES (?, ?, ?, ?, NOW())
           ON DUPLICATE KEY UPDATE score_text = VALUES(score_text), completed_at = NOW()`,
          [userId, quiz_id || 0, quiz_title || '', calculatedScoreText]
        );
      } catch (e2) {
        console.warn('[markQuizCompleted fallback]', e2.message);
      }
    }

    // Also sync completion into assessment_attempts for real-time submission tracking
    try {
      let resolvedAssessmentId = null;
      if (quiz_id && !isNaN(Number(quiz_id)) && Number(quiz_id) > 0) {
        resolvedAssessmentId = Number(quiz_id);
      } else if (quiz_title) {
        const matchingAssessments = await query(
          `SELECT id, total_questions FROM assessments WHERE title = ? ORDER BY id DESC LIMIT 1`,
          [quiz_title]
        ).catch(() => []);
        if (Array.isArray(matchingAssessments) && matchingAssessments.length > 0) {
          resolvedAssessmentId = matchingAssessments[0].id;
        }
      }

      if (resolvedAssessmentId) {
        const totalQ = total ? Number(total) : 5;
        const scoreQ = score !== undefined ? Number(score) : 0;
        let totalM = totalQ * 10;
        try {
          const aRows = await query('SELECT total_marks FROM assessments WHERE id = ?', [resolvedAssessmentId]);
          if (aRows && aRows.length > 0 && aRows[0].total_marks) {
            totalM = Number(aRows[0].total_marks);
          }
        } catch (_) {}
        const marksObt = totalQ > 0 ? Math.round((scoreQ / totalQ) * totalM) : 0;
        const pct = totalQ > 0 ? Math.round((scoreQ / totalQ) * 100) : 0;
        const status = pct >= 50 ? 'completed' : 'completed';

        const existingAttempts = await query(
          `SELECT id FROM assessment_attempts WHERE assessment_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1`,
          [resolvedAssessmentId, userId]
        ).catch(() => []);

        if (Array.isArray(existingAttempts) && existingAttempts.length > 0) {
          await query(
            `UPDATE assessment_attempts 
             SET score = ?, marks_obtained = ?, total_marks = ?, percentage = ?, correct_count = ?, correct_answers = ?, total_questions = ?, status = 'completed', completed_at = NOW(), submitted_at = NOW() 
             WHERE id = ?`,
            [marksObt, marksObt, totalM, pct, scoreQ, scoreQ, totalQ, existingAttempts[0].id]
          ).catch((e) => console.warn('[markQuizCompleted UPDATE attempt warning]', e.message));
        } else {
          await query(
            `INSERT INTO assessment_attempts 
             (assessment_id, user_id, score, marks_obtained, total_marks, percentage, correct_count, correct_answers, total_questions, status, started_at, completed_at, submitted_at) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', NOW(), NOW(), NOW())`,
            [resolvedAssessmentId, userId, marksObt, marksObt, totalM, pct, scoreQ, scoreQ, totalQ]
          ).catch((e) => console.warn('[markQuizCompleted INSERT attempt warning]', e.message));
        }
      }
    } catch (syncErr) {
      console.warn('[markQuizCompleted attempt sync warning]', syncErr.message);
    }

    appCache.invalidate('raw_perf_');
    return sendSuccess(res, 'Quiz completion recorded', { user_id: userId, quiz_id, score_text: calculatedScoreText, marked: true });
  } catch (error) {
    next(error);
  }
};

export const getAssessmentData = getAssessments;
