import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config/jwt.js';
import { socketCorsConfig } from '../config/cors.js';
import { verifyUserIsActive } from '../middleware/auth.middleware.js';
import {
  generateOpeningQuestion,
  generateFollowUpQuestion,
  evaluateAnswer,
  generateScorecard,
  pickFallbackQuestion,
  getLiveTimeGreeting,
} from '../ai/interview.ai.js';
import { ingestDocument, clearOwnerKnowledge } from '../services/rag/rag.service.js';
import { createInterviewSessionModel } from '../models/interview.model.js';
import { checkInterviewLock, recordInterviewStart } from '../utils/rateLimitChecker.js';
import { query } from '../config/db.js';
import { registerCodeSocketHandlers } from './code.socket.js';
import { registerQuizSocketHandlers } from './quiz.socket.js';

const activeSessions = new Map();
// Map<userId, Set<Socket>> to track live socket connections for immediate revocation enforcement
const activeUserSockets = new Map();

/**
 * Disconnects all active Socket.IO connections for a given user immediately.
 * Called when a student is revoked or deactivated.
 */
export function disconnectUserSockets(userId, reason = 'User account has been deactivated or revoked.') {
  if (!userId) return;
  const numUserId = Number(userId);
  const sockets = activeUserSockets.get(numUserId);
  if (sockets && sockets.size > 0) {
    for (const socket of sockets) {
      try {
        socket.emit('auth:revoked', { message: reason });
        socket.disconnect(true);
      } catch (_) {}
    }
    activeUserSockets.delete(numUserId);
  }
}

/**
 * Real-time notification dispatch via Socket.IO with strict self-notification prevention.
 * Never emits a notification to the actor who performed the action.
 */
export function emitNotificationToUser(targetUserId, notification, actorUserId = null) {
  if (!targetUserId) return;
  const numTarget = Number(targetUserId);
  const numActor = actorUserId ? Number(actorUserId) : null;

  // RULE 4: Self-Notification Prevention
  // Never send a notification to the user who performed the action
  if (numActor && numTarget === numActor) {
    return;
  }

  const sockets = activeUserSockets.get(numTarget);
  if (sockets && sockets.size > 0) {
    for (const socket of sockets) {
      try {
        socket.emit('notification:new', notification);
      } catch (_) {}
    }
  }
}

/**
 * Broadcast notification dispatch via Socket.IO with strict self-notification prevention.
 * Emits to all active connected sockets EXCEPT the actor who performed the action.
 */
export function emitBroadcastNotification(notification, actorUserId = null) {
  const numActor = actorUserId ? Number(actorUserId) : null;
  for (const [userId, sockets] of activeUserSockets.entries()) {
    // Strictly skip actor
    if (numActor && Number(userId) === numActor) continue;
    if (sockets && sockets.size > 0) {
      for (const socket of sockets) {
        try {
          socket.emit('notification:new', notification);
        } catch (_) {}
      }
    }
  }
}

function normalizeSessionId(id) {
  return String(id || '').trim();
}

/**
 * TENANT-02: Generates tenant-scoped Socket.IO room names to ensure strict multi-tenant isolation.
 */
export function getInterviewRoom(collegeId, sessionId) {
  const cId = collegeId !== null && collegeId !== undefined ? collegeId : 'global';
  return `college:${cId}:session:${normalizeSessionId(sessionId)}`;
}

function getOrCreateSession(sessionId, payload) {
  const key = normalizeSessionId(sessionId);
  const existing = activeSessions.get(key);
  // TENANT-02: Never let a session created by one user or one college be reused by another user/college
  if (existing && payload?.userId && existing.userId && existing.userId !== payload.userId) {
    activeSessions.delete(key);
  }
  if (existing && payload?.collegeId && existing.collegeId && existing.collegeId !== payload.collegeId) {
    activeSessions.delete(key);
  }
  if (!activeSessions.has(key)) {
    activeSessions.set(key, {
      id: key,
      userId: null,
      collegeId: null,
      role: null,
      topic: null,
      difficulty: 'Medium',
      totalQuestions: 12,
      askedTopics: [],
      priorQa: [],
      evaluationHistory: [],
      currentIndex: 0,
      status: 'in_progress',
      owner: null,
      startedAt: Date.now(),
      endedAt: null,
    });
  }
  const session = activeSessions.get(key);
  if (payload) {
    session.role = payload.role || session.role;
    session.topic = payload.topic || session.topic;
    session.difficulty = payload.difficulty || session.difficulty;
    session.userId = payload.userId || session.userId;
    session.collegeId = payload.collegeId ?? session.collegeId;
    session.totalQuestions = Number(payload.totalQuestions) || session.totalQuestions || 10;
    session.owner = payload.owner || session.owner;
  }
  return session;
}

async function finalizeSession(io, socket, session, reason = 'completed', explicitReason = '') {
  if (session.status === 'completed' || session.status === 'ended') {
    socket.emit('interview:error', { message: 'This interview has already ended.' });
    return null;
  }
  session.status = reason === 'ended' ? 'ended' : 'completed';
  session.endedAt = Date.now();

  const finalEndReason =
    explicitReason ||
    session.endReason ||
    (reason === 'ended' ? 'Ended by Candidate' : 'Completed: All Questions Answered');

  const proctoringWarnings = session.proctoringWarnings || [];

  const scorecard = await generateScorecard({
    role: session.role,
    topic: session.topic,
    evaluationHistory: session.evaluationHistory,
  });

  let finalReport;
  if (scorecard) {
    finalReport = scorecard;
  } else {
    const avg = session.evaluationHistory.length
      ? session.evaluationHistory.reduce((a, e) => a + (e.score || 0), 0) / session.evaluationHistory.length
      : 0;
    finalReport = {
      source: 'computed-fallback',
      overallScore: Math.round(avg * 10),
      technical: Math.round(avg * 10),
      communication: Math.round(avg * 10),
      problemSolving: 0,
      grade: avg >= 8 ? 'Excellent' : avg >= 6 ? 'Good' : avg >= 4 ? 'Average' : 'Needs Improvement',
      feedback: 'Interview completed.',
      strengths: [],
      improvementAreas: [],
      recommendedTopics: [],
      readiness: '',
    };
  }

  const durationSeconds = Math.max(0, Math.round((session.endedAt - session.startedAt) / 1000));
  const summary = {
    sessionId: session.id,
    durationSeconds,
    questionsAnswered: session.evaluationHistory.length,
    scorecard: finalReport,
    evaluationHistory: session.evaluationHistory,
    endReason: finalEndReason,
    proctoringWarnings,
  };

  socket.emit('interview:complete', summary);

  try {
    const detailsPayload = {
      role: session.role,
      topic: session.topic,
      difficulty: session.difficulty,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      durationSeconds,
      questionsAnswered: session.evaluationHistory.length,
      questions: session.evaluationHistory.map((e) => e.question),
      answers: session.evaluationHistory.map((e) => e.answer),
      questionScores: session.evaluationHistory.map((e) => e.score),
      questionFeedbacks: session.evaluationHistory.map((e) => e.feedback),
      modelAnswers: session.evaluationHistory.map((e) => e.modelAnswer),
      overallScore: finalReport.overallScore,
      technical: finalReport.technical,
      communication: finalReport.communication,
      problemSolving: finalReport.problemSolving,
      strengths: finalReport.strengths,
      weaknesses: finalReport.improvementAreas,
      skillGaps: finalReport.recommendedTopics,
      recommendations: finalReport.improvementAreas,
      feedback: finalReport.feedback,
      readiness: finalReport.readiness,
      grade: finalReport.grade,
      evaluationHistory: session.evaluationHistory,
      scorecard: finalReport,
      endReason: finalEndReason,
      proctoringWarnings,
    };

    if (session.dbSessionId) {
      await query(
        `UPDATE interview_sessions
         SET interview_type = ?, overall_score = ?, grade = ?, feedback = ?, status = 'Completed', details = ?
         WHERE id = ?`,
        [
          session.topic || session.role || 'Technical Mock',
          finalReport.overallScore,
          finalReport.grade || 'Average',
          finalReport.feedback || '',
          JSON.stringify(detailsPayload),
          session.dbSessionId,
        ]
      );
    } else {
      await createInterviewSessionModel({
        user_id: session.userId,
        interview_type: session.topic || session.role || 'Technical Mock',
        overall_score: finalReport.overallScore,
        grade: finalReport.grade || 'Average',
        feedback: finalReport.feedback || '',
        status: 'Completed',
        details: detailsPayload,
      });
    }
  } catch (err) {
    console.warn(`[Interview Socket] Could not persist session ${session.id}: ${err.message}`);
  }

  return summary;
}

export function initInterviewSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: socketCorsConfig,
    path: '/socket.io',
    transports: ['websocket', 'polling'],
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  const interviews = io.of('/interviews');
  const codeNs = io.of('/code');
  const quizNs = io.of('/quiz');

  const socketAuthMiddleware = async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.query?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '') ||
        '';
      if (!token) return next(new Error('Authentication token required'));

      let decoded = null;
      try {
        decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
      } catch (err) {
        decoded = null;
      }

      if (!decoded) {
        console.warn('[InterviewSocket] Token verification failed for incoming socket handshake');
        return next(new Error('Session expired or invalid token. Please log in again.'));
      }

      const userId = decoded.userId || decoded.id;
      const collegeId = decoded.collegeId || decoded.college_id || null;
      const role = decoded.role || 'student';
      if (!userId) return next(new Error('Malformed token: userId missing'));

      // SEC-01: Verify referenced user exists and is active before allowing socket handshake
      const isActive = await verifyUserIsActive(userId);
      if (!isActive) {
        console.warn(`[InterviewSocket] Connection rejected: user ${userId} is inactive or revoked`);
        return next(new Error('User account has been deactivated or revoked'));
      }

      socket.data.user = {
        userId: Number(userId),
        collegeId: collegeId ? Number(collegeId) : null,
        role,
        name: decoded.name || 'Candidate',
        email: decoded.email || '',
      };
      next();
    } catch (err) {
      console.warn('[InterviewSocket] Handshake error:', err.message);
      next(new Error('Invalid or expired token'));
    }
  };

  interviews.use(socketAuthMiddleware);
  codeNs.use(socketAuthMiddleware);
  quizNs.use(socketAuthMiddleware);
  registerCodeSocketHandlers(codeNs);
  registerQuizSocketHandlers(quizNs);

  interviews.on('connection', (socket) => {
    const { userId, collegeId } = socket.data.user;
    const numUserId = Number(userId);

    // Track active socket connection for immediate event-driven revocation
    if (!activeUserSockets.has(numUserId)) {
      activeUserSockets.set(numUserId, new Set());
    }
    activeUserSockets.get(numUserId).add(socket);

    // SEC-01: Packet-level middleware on all incoming socket events to catch in-session revocations
    socket.use(async ([event, ...args], next) => {
      try {
        const stillActive = await verifyUserIsActive(numUserId);
        if (!stillActive) {
          socket.emit('auth:revoked', { message: 'Your account has been deactivated or revoked.' });
          socket.disconnect(true);
          return next(new Error('Account revoked'));
        }
        next();
      } catch (err) {
        return next(new Error('Active verification failed'));
      }
    });

    socket.emit('interview:connected', {
      userId,
      activeSessions: countActiveForUser(userId),
    });

    socket.on('interview:start', async (payload = {}) => {
      try {
        const userRole = socket.data.user?.role || 'student';
        const lock = await checkInterviewLock(userId, userRole);
        if (lock.isLocked) {
          socket.emit('interview:error', {
            message: lock.message,
            isLocked: true,
            lockedUntil: lock.lockedUntil,
            remainingDays: lock.remainingDays,
            remainingHours: lock.remainingHours,
          });
          return;
        }

        const sessionId = normalizeSessionId(payload.sessionId || `${userId}-${Date.now()}`);
        const owner = String(`${userId}-${sessionId}`);
        const session = getOrCreateSession(sessionId, {
          userId,
          collegeId,
          role: payload.role,
          topic: payload.topic,
          difficulty: payload.difficulty,
          totalQuestions: payload.totalQuestions,
          owner,
        });

        // Record the start immediately to activate the 7-day cooldown
        const dbSessionId = await recordInterviewStart(userId, payload.role, payload.topic);
        session.dbSessionId = dbSessionId;

        // Fresh interview — reset runtime state
        session.askedTopics = [];
        session.priorQa = [];
        session.evaluationHistory = [];
        session.currentIndex = 0;
        session.status = 'in_progress';
        session.startedAt = Date.now();
        session.endedAt = null;

        // TENANT-02: Join tenant-scoped room
        const roomName = getInterviewRoom(collegeId, sessionId);
        socket.join(roomName);

        if (payload.knowledge && String(payload.knowledge).trim()) {
          await clearOwnerKnowledge(session.owner);
          await ingestDocument({
            text: String(payload.knowledge).trim(),
            owner: session.owner,
            title: payload.topic || 'Interview Knowledge',
            source: 'student-upload',
          });
        }

        const clientHour = typeof payload.clientHour === 'number' ? payload.clientHour : new Date().getHours();
        const timeGreeting = getLiveTimeGreeting(clientHour);

        const opening = await generateOpeningQuestion({
          role: session.role,
          topic: session.topic,
          difficulty: session.difficulty,
          owner: session.owner,
          sessionId: session.id,
          clientHour,
        });

        const effectiveOpening = opening || {
          source: 'fallback-hardcoded',
          question: `${timeGreeting}! Welcome to your ${session.role || 'technical'} interview focusing on ${session.topic || 'Core CS'}. To get started, please introduce yourself and tell me about one project you have built or feel most confident in.`,
          topic: 'Introduction & Project Overview',
          hint: 'Briefly state your background, role focus, and describe a project you built.',
        };

        session.priorQa.push({ question: effectiveOpening.question, answer: null, score: null });
        session.askedTopics.push(effectiveOpening.topic);

        socket.emit('interview:question', {
          sessionId: session.id,
          index: 1,
          total: session.totalQuestions,
          question: effectiveOpening.question,
          topic: effectiveOpening.topic,
          hint: effectiveOpening.hint,
        });
      } catch (err) {
        socket.emit('interview:error', { message: `Interview start failed: ${err.message}` });
      }
    });

    socket.on('interview:answer', async ({ sessionId, answer = '' } = {}) => {
      try {
        const key = normalizeSessionId(sessionId);
        const session = activeSessions.get(key);
        if (!session) {
          socket.emit('interview:error', { message: 'Session not found. Please restart.' });
          return;
        }

        // TENANT-02: Enforce tenant and user boundary
        if (session.userId && session.userId !== Number(userId)) {
          socket.emit('interview:error', { message: 'Unauthorized session access.' });
          return;
        }
        if (session.collegeId && collegeId && session.collegeId !== collegeId) {
          socket.emit('interview:error', { message: 'Unauthorized college session access.' });
          return;
        }

        if (session.status !== 'in_progress') {
          socket.emit('interview:error', { message: 'This interview has already ended.' });
          return;
        }

        const qa = session.priorQa[session.priorQa.length - 1];
        const isLastQuestion = session.currentIndex + 1 >= session.totalQuestions;

        // Run evaluation and next question generation concurrently for maximum speed
        const [evaluation, followUp] = await Promise.all([
          evaluateAnswer({
            role: session.role,
            topic: session.topic,
            question: qa.question,
            answer,
            difficulty: session.difficulty,
            owner: session.owner,
          }),
          !isLastQuestion
            ? generateFollowUpQuestion({
                role: session.role,
                topic: session.topic,
                difficulty: session.difficulty,
                owner: session.owner,
                priorQa: session.priorQa,
                evaluationHistory: session.evaluationHistory,
                askedTopics: session.askedTopics,
                sessionId: session.id,
              })
            : Promise.resolve(null),
        ]);

        const score = evaluation?.score ?? 0;
        qa.answer = answer;
        qa.score = score;
        qa.topic = session.askedTopics[session.askedTopics.length - 1] || session.topic;

        session.evaluationHistory.push({
          question: qa.question,
          answer,
          topic: qa.topic,
          score,
          feedback: evaluation?.feedback || 'No feedback generated.',
          modelAnswer: evaluation?.modelAnswer || '',
        });

        socket.emit('interview:feedback', {
          sessionId: session.id,
          index: session.evaluationHistory.length,
          score,
          feedback: evaluation?.feedback || 'Answer recorded.',
          evaluation: evaluation || null,
        });

        session.currentIndex += 1;

        if (session.currentIndex >= session.totalQuestions) {
          await finalizeSession(io, socket, session, 'completed', 'Completed: All Questions Answered');
          return;
        }

        let nextQuestion = followUp;
        if (!nextQuestion) {
          console.warn(`[Interview Socket] Next question generation returned null. Using fallback question for topic: ${session.topic}`);
          nextQuestion = pickFallbackQuestion(session.id, session.topic, session.askedTopics);
        }

        if (!nextQuestion) {
          await finalizeSession(io, socket, session, 'completed', 'Completed: All Available Questions Answered');
          return;
        }

        session.priorQa.push({ question: nextQuestion.question, answer: null, score: null });
        session.askedTopics.push(nextQuestion.topic);

        socket.emit('interview:question', {
          sessionId: session.id,
          index: session.evaluationHistory.length + 1,
          total: session.totalQuestions,
          question: nextQuestion.question,
          topic: nextQuestion.topic,
          hint: nextQuestion.hint,
        });
      } catch (err) {
        socket.emit('interview:error', { message: `Answer processing failed: ${err.message}` });
      }
    });

    socket.on('interview:end', async ({ sessionId, reason, proctoringWarnings } = {}) => {
      try {
        const key = normalizeSessionId(sessionId);
        const session = activeSessions.get(key);
        if (!session) {
          socket.emit('interview:error', { message: 'Session not found. Please restart.' });
          return;
        }
        if (session.userId && session.userId !== Number(userId)) {
          socket.emit('interview:error', { message: 'Unauthorized session access.' });
          return;
        }
        if (session.collegeId && collegeId && session.collegeId !== collegeId) {
          socket.emit('interview:error', { message: 'Unauthorized college session access.' });
          return;
        }
        if (reason) session.endReason = reason;
        if (Array.isArray(proctoringWarnings) && proctoringWarnings.length > 0) {
          session.proctoringWarnings = proctoringWarnings;
        }
        await finalizeSession(io, socket, session, 'ended', reason);
      } catch (err) {
        socket.emit('interview:error', { message: `Failed to end interview: ${err.message}` });
      }
    });

    socket.on('interview:flag', ({ sessionId, type, message, timestamp } = {}) => {
      const key = normalizeSessionId(sessionId);
      const session = activeSessions.get(key);
      if (session) {
        if (session.userId && session.userId !== Number(userId)) return;
        if (session.collegeId && collegeId && session.collegeId !== collegeId) return;
        if (!session.proctoringWarnings) session.proctoringWarnings = [];
        session.proctoringWarnings.push({
          type: type || 'FLAG',
          message: message || 'Proctoring violation',
          timestamp: timestamp || new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }),
        });
      }
    });

    socket.on('interview:restart', ({ sessionId } = {}) => {
      const key = normalizeSessionId(sessionId);
      const session = activeSessions.get(key);
      if (session) {
        if (session.userId && session.userId !== Number(userId)) {
          socket.emit('interview:error', { message: 'Unauthorized session access.' });
          return;
        }
        if (session.collegeId && collegeId && session.collegeId !== collegeId) {
          socket.emit('interview:error', { message: 'Unauthorized college session access.' });
          return;
        }
        session.askedTopics = [];
        session.priorQa = [];
        session.evaluationHistory = [];
        session.currentIndex = 0;
        session.status = 'in_progress';
        session.startedAt = Date.now();
        session.endedAt = null;
      }
      socket.emit('interview:restarted', { sessionId: key });
    });

    socket.on('disconnect', () => {
      const set = activeUserSockets.get(numUserId);
      if (set) {
        set.delete(socket);
        if (set.size === 0) activeUserSockets.delete(numUserId);
      }
    });
  });

  return interviews;
}

function countActiveForUser(userId) {
  let count = 0;
  for (const session of activeSessions.values()) {
    if (session.userId === userId && session.status === 'in_progress') count++;
  }
  return count;
}

export { activeSessions };