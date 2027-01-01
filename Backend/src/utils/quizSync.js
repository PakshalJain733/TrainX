import { query } from '../config/db.js';

/**
 * Parses score_text values stored in student_quiz_completions
 * (e.g., "12/15", "Score: 12/15", "80%") into numeric score fields.
 */
export function parseQuizScoreText(scoreText, fallbackTotalMarks = null) {
  let correctCount = 0;
  let totalQuestions = 0;
  let marksObtained = 0;
  let totalMarks = fallbackTotalMarks && Number(fallbackTotalMarks) > 0 ? Number(fallbackTotalMarks) : 100;
  let percentage = 0;

  const raw = String(scoreText || '').trim();
  if (raw.includes('/')) {
    const parts = raw.replace(/[^0-9/]/g, '').split('/');
    if (parts.length === 2) {
      const cNum = parseInt(parts[0], 10);
      const tNum = parseInt(parts[1], 10);
      if (!Number.isNaN(cNum) && !Number.isNaN(tNum) && tNum > 0) {
        correctCount = cNum;
        totalQuestions = tNum;
        if (!fallbackTotalMarks || Number(fallbackTotalMarks) <= 0) {
          totalMarks = tNum * 10;
        }
        marksObtained = Math.round((cNum / tNum) * totalMarks);
        percentage = Math.round((cNum / tNum) * 100);
        return { correctCount, totalQuestions, marksObtained, totalMarks, percentage };
      }
    }
  }

  const pctMatch = raw.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    percentage = Math.min(100, Math.max(0, Math.round(parseFloat(pctMatch[1]))));
    marksObtained = Math.round((percentage / 100) * totalMarks);
    return { correctCount, totalQuestions, marksObtained, totalMarks, percentage };
  }

  if (/completed/i.test(raw)) {
    percentage = 100;
    marksObtained = totalMarks;
  }

  return { correctCount, totalQuestions, marksObtained, totalMarks, percentage };
}

/**
 * Schema-safe, idempotent backfill:
 * Copies every row in `student_quiz_completions` that is missing from
 * `assessment_attempts` into `assessment_attempts` using only columns
 * guaranteed to exist on both local and production databases.
 *
 * This keeps EVERY module in sync (Admin Reports, Mentor Reports, Coordinator,
 * Student Progress, Performance, Leaderboard, Defaulters, Career Gateway).
 */
export async function syncQuizCompletionsToAttempts(dbConn = null) {
  const run = async (sql, params = []) => {
    if (dbConn && typeof dbConn.query === 'function') {
      const [rows] = await dbConn.query(sql, params);
      return rows;
    }
    return query(sql, params);
  };

  let synced = 0;
  try {
    const missingRows = await run(
      `SELECT c.id, c.user_id, c.quiz_id, c.quiz_title, c.score_text, c.completed_at,
              a.id AS matched_assessment_id, a.total_marks AS assessment_total_marks
         FROM student_quiz_completions c
         LEFT JOIN assessments a
           ON (c.quiz_id > 0 AND a.id = c.quiz_id)
           OR (c.quiz_id = 0 AND c.quiz_title <> '' AND a.title = c.quiz_title)
        WHERE (c.quiz_id > 0 OR a.id IS NOT NULL)
          AND NOT EXISTS (
            SELECT 1 FROM assessment_attempts aa
             WHERE aa.user_id = c.user_id
               AND aa.assessment_id = COALESCE(NULLIF(c.quiz_id, 0), a.id)
          )
        ORDER BY c.id ASC`
    );

    if (!Array.isArray(missingRows) || missingRows.length === 0) {
      return { synced: 0 };
    }

    for (const row of missingRows) {
      const assessmentId = Number(row.matched_assessment_id || row.quiz_id || 0);
      const userId = Number(row.user_id || 0);
      if (!assessmentId || !userId) continue;

      const parsed = parseQuizScoreText(row.score_text, row.assessment_total_marks);
      const ts = row.completed_at || new Date();

      try {
        await run(
          `INSERT INTO assessment_attempts
            (assessment_id, user_id, score, marks_obtained, total_marks, percentage, correct_count, correct_answers, total_questions, status, started_at, completed_at, submitted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?)`,
          [
            assessmentId,
            userId,
            parsed.marksObtained,
            parsed.marksObtained,
            parsed.totalMarks,
            parsed.percentage,
            parsed.correctCount,
            parsed.correctCount,
            parsed.totalQuestions,
            ts,
            ts,
            ts,
          ]
        );
        synced += 1;
      } catch (insertErr) {
        try {
          await run(
            `INSERT INTO assessment_attempts
              (assessment_id, user_id, marks_obtained, total_marks, percentage, correct_count, status, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?, 'completed', ?)`,
            [assessmentId, userId, parsed.marksObtained, parsed.totalMarks, parsed.percentage, parsed.correctCount, ts]
          );
          synced += 1;
        } catch (fallbackErr) {
          console.warn(`[quizSync] Failed syncing completion #${row.id} (user=${userId}, quiz=${assessmentId}):`, fallbackErr.message || insertErr.message);
        }
      }
    }
  } catch (err) {
    console.warn('[quizSync] Backfill warning:', err.message);
  }

  return { synced };
}
