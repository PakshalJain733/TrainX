import crypto from 'node:crypto';
import { query } from '../config/db.js';
import { appCache } from '../utils/simpleCache.js';

const HOST_ROLES = new Set([
  'admin',
  'super_admin',
  'superadmin',
  'tpo_admin',
  'tpoadmin',
  'college_admin',
  'mentor',
  'trainer',
  'coordinator',
  'tpo',
  'faculty',
  'instructor',
]);

async function isHostUser(user) {
  const norm = (r) => String(r || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const jwtRole = norm(user?.role);
  if (HOST_ROLES.has(jwtRole) || jwtRole.includes('admin') || jwtRole.includes('mentor') || jwtRole.includes('trainer') || jwtRole.includes('tpo')) {
    return true;
  }
  if (!user?.userId) return false;
  try {
    const rows = await query('SELECT role FROM users WHERE id = ? LIMIT 1', [user.userId]);
    const dbRole = norm(rows?.[0]?.role);
    return HOST_ROLES.has(dbRole) || dbRole.includes('admin') || dbRole.includes('mentor') || dbRole.includes('trainer') || dbRole.includes('tpo');
  } catch {
    return false;
  }
}

// In-memory live rooms for low-latency real-time gameplay; mirrored to MySQL.
const activeSessions = new Map(); // joinCode -> sessionObj

let tablesReady = false;
async function ensureLiveQuizTables() {
  if (tablesReady) return;
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS live_quiz_sessions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        quiz_id INT NULL,
        quiz_title VARCHAR(255) NOT NULL,
        host_id INT NOT NULL,
        college_id INT NULL,
        join_code VARCHAR(10) NOT NULL UNIQUE,
        status VARCHAR(20) NOT NULL DEFAULT 'lobby',
        time_per_question INT NOT NULL DEFAULT 25,
        allow_powerups TINYINT(1) NOT NULL DEFAULT 1,
        question_count INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        ended_at TIMESTAMP NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS live_quiz_participants (
        id INT AUTO_INCREMENT PRIMARY KEY,
        session_id INT NULL,
        join_code VARCHAR(10) NOT NULL,
        user_id INT NOT NULL,
        display_name VARCHAR(150) NOT NULL,
        score INT NOT NULL DEFAULT 0,
        streak INT NOT NULL DEFAULT 0,
        best_streak INT NOT NULL DEFAULT 0,
        correct_count INT NOT NULL DEFAULT 0,
        wrong_count INT NOT NULL DEFAULT 0,
        answers_json LONGTEXT NULL,
        joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_session_user (join_code, user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    tablesReady = true;
  } catch (err) {
    console.warn('[QuizSocket] Table init warning:', err.message);
  }
}

function generateJoinCode() {
  let code = '';
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = String(crypto.randomInt(100000, 999999));
    if (!activeSessions.has(candidate)) {
      code = candidate;
      break;
    }
  }
  return code || String(Date.now()).slice(-6);
}

function normalizeQuestion(raw, idx) {
  let options = [];
  if (Array.isArray(raw?.options) && raw.options.length > 0) {
    options = raw.options.map((o) => String(o ?? '')).filter((o) => o.trim() !== '');
  } else if (raw?.options && typeof raw.options === 'object') {
    options = ['A', 'B', 'C', 'D']
      .map((k) => raw.options[k] ?? raw.options[k.toLowerCase()])
      .filter((v) => v != null && String(v).trim() !== '')
      .map(String);
  } else {
    options = [raw?.option_a, raw?.option_b, raw?.option_c, raw?.option_d]
      .filter((v) => v != null && String(v).trim() !== '')
      .map(String);
  }
  if (options.length === 0) options = ['Option A', 'Option B', 'Option C', 'Option D'];

  let correct = 0;
  const rawCorrect = raw?.correct ?? raw?.correct_option ?? raw?.correctOption ?? raw?.correct_answer ?? raw?.correctAnswer ?? raw?.answer;
  if (typeof rawCorrect === 'number' && rawCorrect >= 0 && rawCorrect < options.length) {
    correct = rawCorrect;
  } else if (rawCorrect != null) {
    const str = String(rawCorrect).trim();
    const letterIdx = { A: 0, B: 1, C: 2, D: 3 }[str.toUpperCase()];
    if (letterIdx !== undefined && letterIdx < options.length) {
      correct = letterIdx;
    } else {
      const parsed = parseInt(str, 10);
      if (!Number.isNaN(parsed) && parsed >= 0 && parsed < options.length) {
        correct = parsed;
      } else {
        const textIdx = options.findIndex((o) => o.trim().toLowerCase() === str.toLowerCase());
        if (textIdx >= 0) correct = textIdx;
      }
    }
  }

  return {
    id: raw?.id ?? idx + 1,
    question: String(
      raw?.question ||
      raw?.question_text ||
      raw?.questionText ||
      raw?.text ||
      raw?.title ||
      raw?.prompt ||
      raw?.q ||
      `Question ${idx + 1}`
    ),
    options,
    correct,
    explanation: String(raw?.explanation || ''),
  };
}

function getLeaderboard(session) {
  return Array.from(session.participants.values())
    .map((p) => ({
      userId: p.userId,
      name: p.name,
      score: p.score,
      streak: p.streak,
      bestStreak: p.bestStreak,
      correctCount: p.correctCount,
      wrongCount: p.wrongCount,
      answeredCurrent: Boolean(p.answers[session.currentIndex] !== undefined),
    }))
    .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount);
}

function getQuestionDistribution(session) {
  const q = session.questions[session.currentIndex];
  const counts = q ? q.options.map(() => 0) : [];
  let answered = 0;
  for (const p of session.participants.values()) {
    const ans = p.answers[session.currentIndex];
    if (ans !== undefined && ans.optionIndex >= 0 && ans.optionIndex < counts.length) {
      counts[ans.optionIndex] += 1;
      answered += 1;
    }
  }
  return { counts, answered, totalParticipants: session.participants.size };
}

function sanitizeQuestionForClient(session) {
  const q = session.questions[session.currentIndex];
  if (!q) return null;
  return {
    index: session.currentIndex,
    total: session.questions.length,
    question: q.question,
    options: q.options,
    timePerQuestion: session.timePerQuestion,
    allowPowerups: session.allowPowerups,
    startedAt: session.questionStartedAt,
  };
}

function buildQuestionStats(session) {
  return session.questions.map((q, idx) => {
    let correct = 0;
    let total = 0;
    for (const p of session.participants.values()) {
      const ans = p.answers[idx];
      if (ans !== undefined) {
        total += 1;
        if (ans.isCorrect) correct += 1;
      }
    }
    return {
      index: idx,
      question: q.question,
      correctCount: correct,
      totalAnswered: total,
      accuracy: total > 0 ? Math.round((correct / total) * 100) : 0,
    };
  });
}

async function fetchQuizQuestionsFromDb(quizId) {
  const numericId = parseInt(String(quizId || '').replace(/[^0-9]/g, ''), 10);
  if (!numericId) return [];
  try {
    const rows = await query(
      `SELECT id, question_text, option_a, option_b, option_c, option_d, correct_option, explanation
         FROM assessment_questions WHERE assessment_id = ? ORDER BY question_order ASC, id ASC`,
      [numericId]
    );
    if (Array.isArray(rows) && rows.length > 0) return rows;
  } catch (err) {
    console.warn('[QuizSocket] assessment_questions lookup warning:', err.message);
  }
  try {
    const rows = await query(
      `SELECT * FROM quiz_questions WHERE quiz_id = ? ORDER BY id ASC`,
      [numericId]
    );
    if (Array.isArray(rows) && rows.length > 0) return rows;
  } catch (_) {}
  return [];
}

/**
 * Register Socket.IO handlers on the `/quiz` namespace for real-time
 * Wayground/Quizizz-style live quiz sessions.
 */
export function registerQuizSocketHandlers(quizNs) {
  quizNs.on('connection', (socket) => {
    const user = socket.data?.user || {};
    const role = String(user.role || 'student').toLowerCase();

    // ── HOST: Create a new live quiz room ──────────────────────────────────
    socket.on('quiz:host:create', async (payload = {}, ack) => {
      try {
        if (!(await isHostUser(user))) {
          const msg = 'Only mentors or admins can host a live quiz.';
          if (typeof ack === 'function') ack({ ok: false, error: msg });
          return socket.emit('quiz:error', { message: msg });
        }
        await ensureLiveQuizTables();

        const {
          quizId = null,
          quizTitle = 'Live Quiz',
          questions: rawQuestions = [],
          timePerQuestion = 25,
          allowPowerups = true,
        } = payload || {};

        let sourceQuestions = Array.isArray(rawQuestions) && rawQuestions.length > 0
          ? rawQuestions
          : await fetchQuizQuestionsFromDb(quizId);

        if (!sourceQuestions || sourceQuestions.length === 0) {
          const msg = 'This quiz has no questions available to host live.';
          if (typeof ack === 'function') ack({ ok: false, error: msg });
          return socket.emit('quiz:error', { message: msg });
        }

        const questions = sourceQuestions.map((q, i) => normalizeQuestion(q, i));
        const joinCode = generateJoinCode();
        const clampedTime = Math.max(10, Math.min(120, parseInt(timePerQuestion, 10) || 25));

        let dbSessionId = null;
        try {
          const numericQuizId = parseInt(String(quizId || '').replace(/[^0-9]/g, ''), 10) || null;
          const res = await query(
            `INSERT INTO live_quiz_sessions (quiz_id, quiz_title, host_id, college_id, join_code, status, time_per_question, allow_powerups, question_count)
             VALUES (?, ?, ?, ?, ?, 'lobby', ?, ?, ?)`,
            [numericQuizId, String(quizTitle).slice(0, 250), user.userId, user.collegeId || null, joinCode, clampedTime, allowPowerups ? 1 : 0, questions.length]
          );
          dbSessionId = res?.insertId || null;
        } catch (dbErr) {
          console.warn('[QuizSocket] Session persist warning:', dbErr.message);
        }

        const session = {
          dbSessionId,
          joinCode,
          quizId,
          quizTitle: String(quizTitle || 'Live Quiz'),
          hostId: user.userId,
          hostSocketId: socket.id,
          status: 'lobby',
          timePerQuestion: clampedTime,
          allowPowerups: Boolean(allowPowerups),
          questions,
          currentIndex: -1,
          questionStartedAt: null,
          participants: new Map(),
        };

        activeSessions.set(joinCode, session);
        socket.join(`quiz:${joinCode}`);
        socket.join(`quiz:${joinCode}:host`);

        const response = {
          ok: true,
          joinCode,
          quizTitle: session.quizTitle,
          questionCount: questions.length,
          timePerQuestion: clampedTime,
          allowPowerups: session.allowPowerups,
          participants: [],
        };
        if (typeof ack === 'function') ack(response);
        socket.emit('quiz:host:created', response);
      } catch (err) {
        const msg = err.message || 'Failed to create live quiz session.';
        if (typeof ack === 'function') ack({ ok: false, error: msg });
        socket.emit('quiz:error', { message: msg });
      }
    });

    // ── STUDENT: Join live quiz room with 6-digit code ─────────────────────
    socket.on('quiz:join', async (payload = {}, ack) => {
      try {
        await ensureLiveQuizTables();
        const joinCode = String(payload?.joinCode || '').replace(/\D/g, '').slice(0, 6);
        const session = activeSessions.get(joinCode);
        if (!session) {
          const msg = 'Invalid or expired quiz code. Please check the 6-digit code.';
          if (typeof ack === 'function') ack({ ok: false, error: msg });
          return socket.emit('quiz:error', { message: msg });
        }
        if (session.status === 'ended') {
          const msg = 'This live quiz session has already ended.';
          if (typeof ack === 'function') ack({ ok: false, error: msg });
          return socket.emit('quiz:error', { message: msg });
        }

        const displayName = String(payload?.displayName || user.name || 'Student').trim().slice(0, 80) || 'Student';
        let participant = session.participants.get(user.userId);
        if (!participant) {
          participant = {
            userId: user.userId,
            name: displayName,
            score: 0,
            streak: 0,
            bestStreak: 0,
            correctCount: 0,
            wrongCount: 0,
            answers: {},
            socketId: socket.id,
          };
          session.participants.set(user.userId, participant);
          query(
            `INSERT IGNORE INTO live_quiz_participants (session_id, join_code, user_id, display_name)
             VALUES (?, ?, ?, ?)`,
            [session.dbSessionId, joinCode, user.userId, displayName]
          ).catch(() => {});
        } else {
          participant.socketId = socket.id;
          participant.name = displayName;
        }

        socket.join(`quiz:${joinCode}`);

        const leaderboard = getLeaderboard(session);
        const joinedPayload = {
          ok: true,
          joinCode,
          quizId: session.quizId,
          quizTitle: session.quizTitle,
          status: session.status,
          questionCount: session.questions.length,
          allowPowerups: session.allowPowerups,
          timePerQuestion: session.timePerQuestion,
          currentQuestion: session.status === 'active' ? sanitizeQuestionForClient(session) : null,
          me: {
            userId: participant.userId,
            name: participant.name,
            score: participant.score,
            streak: participant.streak,
          },
          leaderboard,
        };
        if (typeof ack === 'function') ack(joinedPayload);
        socket.emit('quiz:joined', joinedPayload);
        quizNs.to(`quiz:${joinCode}`).emit('quiz:lobby:update', {
          joinCode,
          participants: leaderboard,
          count: leaderboard.length,
        });
      } catch (err) {
        const msg = err.message || 'Failed to join live quiz.';
        if (typeof ack === 'function') ack({ ok: false, error: msg });
        socket.emit('quiz:error', { message: msg });
      }
    });

    // ── HOST: Start quiz ───────────────────────────────────────────────────
    socket.on('quiz:host:start', async (payload = {}) => {
      const joinCode = String(payload?.joinCode || '').replace(/\D/g, '').slice(0, 6);
      const session = activeSessions.get(joinCode);
      if (!session || session.hostId !== user.userId) return;

      session.status = 'active';
      session.currentIndex = 0;
      session.questionStartedAt = Date.now();
      query(`UPDATE live_quiz_sessions SET status = 'active' WHERE join_code = ?`, [joinCode]).catch(() => {});

      const qPayload = sanitizeQuestionForClient(session);
      quizNs.to(`quiz:${joinCode}`).emit('quiz:question', qPayload);
      quizNs.to(`quiz:${joinCode}:host`).emit('quiz:distribution:update', getQuestionDistribution(session));
      quizNs.to(`quiz:${joinCode}`).emit('quiz:leaderboard:update', { leaderboard: getLeaderboard(session) });
    });

    // ── HOST: Advance to next question or finish ───────────────────────────
    socket.on('quiz:host:next', async (payload = {}) => {
      const joinCode = String(payload?.joinCode || '').replace(/\D/g, '').slice(0, 6);
      const session = activeSessions.get(joinCode);
      if (!session || session.hostId !== user.userId) return;

      const nextIdx = session.currentIndex + 1;
      if (nextIdx >= session.questions.length) {
        return endSession(quizNs, session);
      }
      session.currentIndex = nextIdx;
      session.questionStartedAt = Date.now();
      const qPayload = sanitizeQuestionForClient(session);
      quizNs.to(`quiz:${joinCode}`).emit('quiz:question', qPayload);
      quizNs.to(`quiz:${joinCode}:host`).emit('quiz:distribution:update', getQuestionDistribution(session));
      quizNs.to(`quiz:${joinCode}`).emit('quiz:leaderboard:update', { leaderboard: getLeaderboard(session) });
    });

    // ── HOST: End session immediately ──────────────────────────────────────
    socket.on('quiz:host:end', async (payload = {}) => {
      const joinCode = String(payload?.joinCode || '').replace(/\D/g, '').slice(0, 6);
      const session = activeSessions.get(joinCode);
      if (!session || session.hostId !== user.userId) return;
      await endSession(quizNs, session);
    });

    // ── STUDENT: Submit answer for current question ────────────────────────
    socket.on('quiz:answer', (payload = {}, ack) => {
      const joinCode = String(payload?.joinCode || '').replace(/\D/g, '').slice(0, 6);
      const session = activeSessions.get(joinCode);
      if (!session || session.status !== 'active') return;

      const qIdx = session.currentIndex;
      if (payload?.questionIndex !== undefined && Number(payload.questionIndex) !== qIdx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Question already moved on.' });
        return;
      }

      const participant = session.participants.get(user.userId);
      if (!participant) return;
      if (participant.answers[qIdx] !== undefined) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Already answered this question.' });
        return;
      }

      const q = session.questions[qIdx];
      if (!q) return;

      const optionIndex = Number(payload?.optionIndex);
      const isCorrect = optionIndex === q.correct;
      const elapsedSec = Math.max(0, (Date.now() - (session.questionStartedAt || Date.now())) / 1000);
      const timeRemainingSec = Math.max(0, session.timePerQuestion - elapsedSec);
      const usedDouble = Boolean(payload?.usedDouble && session.allowPowerups);

      let earned = 0;
      let basePts = 0;
      let speedBonus = 0;
      let streakBonus = 0;
      const multiplier = usedDouble ? 2 : 1;

      if (isCorrect) {
        participant.correctCount += 1;
        participant.streak += 1;
        if (participant.streak > participant.bestStreak) participant.bestStreak = participant.streak;
        basePts = 100;
        const speedRatio = Math.max(0, Math.min(1, timeRemainingSec / Math.max(1, session.timePerQuestion)));
        speedBonus = Math.round(speedRatio * 100);
        streakBonus =
          participant.streak >= 10 ? 60 : participant.streak >= 5 ? 40 : participant.streak >= 3 ? 20 : 0;
        earned = (basePts + speedBonus + streakBonus) * multiplier;
        participant.score += earned;
      } else {
        participant.wrongCount += 1;
        participant.streak = 0;
      }

      participant.answers[qIdx] = { optionIndex, isCorrect, earned, elapsedSec: Math.round(elapsedSec * 10) / 10 };

      // Persist asynchronously
      query(
        `UPDATE live_quiz_participants
            SET score = ?, streak = ?, best_streak = ?, correct_count = ?, wrong_count = ?, answers_json = ?
          WHERE join_code = ? AND user_id = ?`,
        [
          participant.score,
          participant.streak,
          participant.bestStreak,
          participant.correctCount,
          participant.wrongCount,
          JSON.stringify(participant.answers),
          joinCode,
          user.userId,
        ]
      ).catch(() => {});

      const leaderboard = getLeaderboard(session);
      const rank = leaderboard.findIndex((p) => p.userId === user.userId) + 1;

      const resultPayload = {
        ok: true,
        questionIndex: qIdx,
        isCorrect,
        correctOption: q.correct,
        explanation: q.explanation || '',
        earned,
        breakdown: { basePts, speedBonus, streakBonus, multiplier, total: earned },
        totalScore: participant.score,
        streak: participant.streak,
        rank,
        totalParticipants: leaderboard.length,
      };
      if (typeof ack === 'function') ack(resultPayload);
      socket.emit('quiz:answer:result', resultPayload);

      quizNs.to(`quiz:${joinCode}:host`).emit('quiz:distribution:update', getQuestionDistribution(session));
      quizNs.to(`quiz:${joinCode}`).emit('quiz:leaderboard:update', { leaderboard });
    });
    // If host disconnects mid-quiz while active, finalize and persist submissions
    socket.on('disconnect', () => {
      for (const session of activeSessions.values()) {
        if (session.hostSocketId === socket.id && session.status === 'active') {
          endSession(quizNs, session);
        }
      }
    });
  });
}

async function endSession(quizNs, session) {
  if (session.status === 'ended') return;
  session.status = 'ended';
  query(`UPDATE live_quiz_sessions SET status = 'ended', ended_at = CURRENT_TIMESTAMP WHERE join_code = ?`, [
    session.joinCode,
  ]).catch(() => {});

  // Persist each student's completed live quiz result into assessment_attempts
  // so it feeds student scores, reports, and the overall leaderboard (1 XP per correct answer).
  const targetAssessmentId = parseInt(String(session.quizId || '').replace(/[^0-9]/g, ''), 10);
  const totalQuestions = session.questions.length || 0;
  if (targetAssessmentId > 0 && totalQuestions > 0) {
    const totalMarks = totalQuestions * 10;
    for (const p of session.participants.values()) {
      const correctCount = Number(p.correctCount) || 0;
      const marksObtained = correctCount * 10; // leaderboard divides by 10 => 1 XP per correct answer
      const percentage = Math.round((correctCount / totalQuestions) * 100);
      const scoreText = `Score: ${correctCount}/${totalQuestions}`;
      try {
        await query(
          `INSERT INTO assessment_attempts
           (assessment_id, user_id, score, marks_obtained, total_marks, percentage, correct_count, correct_answers, total_questions, status, started_at, completed_at, submitted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', NOW(), NOW(), NOW())`,
          [targetAssessmentId, p.userId, marksObtained, marksObtained, totalMarks, percentage, correctCount, correctCount, totalQuestions]
        );
      } catch (_) {
        try {
          await query(
            `INSERT INTO assessment_attempts
             (assessment_id, user_id, marks_obtained, total_marks, percentage, correct_count, status, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?, 'completed', NOW())`,
            [targetAssessmentId, p.userId, marksObtained, totalMarks, percentage, correctCount]
          );
        } catch (err2) {
          try {
            await query(
              `INSERT INTO assessment_attempts
               (assessment_id, user_id, marks_obtained, total_marks, percentage, status, submitted_at)
               VALUES (?, ?, ?, ?, ?, 'completed', NOW())`,
              [targetAssessmentId, p.userId, marksObtained, totalMarks, percentage]
            );
          } catch (err3) {
            console.warn('[QuizSocket] assessment_attempts persist warning:', err3.message);
          }
        }
      }

      try {
        const existingComp = await query(
          `SELECT id FROM student_quiz_completions WHERE user_id = ? AND quiz_id = ? LIMIT 1`,
          [p.userId, String(targetAssessmentId)]
        ).catch(() => []);
        if (existingComp && existingComp.length > 0) {
          await query(
            `UPDATE student_quiz_completions SET score_text = ?, completed_at = NOW() WHERE id = ?`,
            [scoreText, existingComp[0].id]
          ).catch(() => {});
        } else {
          await query(
            `INSERT INTO student_quiz_completions (user_id, quiz_id, quiz_title, score_text, completed_at) VALUES (?, ?, ?, ?, NOW())`,
            [p.userId, String(targetAssessmentId), String(session.quizTitle || 'Live Quiz').slice(0, 250), scoreText]
          ).catch(() => {});
        }
      } catch (_) {}
    }
    appCache.invalidate('raw_perf_');
  }

  const leaderboard = getLeaderboard(session);
  const questionStats = buildQuestionStats(session);
  quizNs.to(`quiz:${session.joinCode}`).emit('quiz:ended', {
    joinCode: session.joinCode,
    quizId: session.quizId,
    quizTitle: session.quizTitle,
    totalQuestions,
    leaderboard,
    questionStats,
  });

  // Clean up memory after 10 minutes
  setTimeout(() => {
    if (activeSessions.get(session.joinCode) === session) {
      activeSessions.delete(session.joinCode);
    }
  }, 10 * 60 * 1000);
}
