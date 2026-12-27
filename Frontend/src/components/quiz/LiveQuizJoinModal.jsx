import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { io } from "socket.io-client";
import QuizQuestionText from "./QuizQuestionText";
import {
  X,
  Radio,
  Trophy,
  Flame,
  Zap,
  CheckCircle2,
  XCircle,
  Clock,
  Users,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Crown,
} from "lucide-react";
import { getApiBaseUrl, getAuthToken } from "../../utils/api.js";
import { isQuizSoundMuted, setQuizSoundMuted, playQuizSound } from "../../utils/quizGamification";
import { EVENTS } from "../../utils/sharedStore";

const getSocketOrigin = () => {
  const apiBase = getApiBaseUrl();
  if (/^https?:\/\//i.test(apiBase)) {
    return apiBase.replace(/\/api(?:\/v\d+)?\/?$/i, "");
  }
  return typeof window !== "undefined" ? window.location.origin : "";
};

const TILE_THEMES = [
  { bg: "#2563eb", shadow: "#1d4ed8", label: "A" },
  { bg: "#0d9488", shadow: "#0f766e", label: "B" },
  { bg: "#d97706", shadow: "#b45309", label: "C" },
  { bg: "#db2777", shadow: "#be185d", label: "D" },
  { bg: "#7c3aed", shadow: "#6d28d9", label: "E" },
];

export default function LiveQuizJoinModal({ onClose }) {
  const user = (() => {
    try {
      return JSON.parse(sessionStorage.getItem("user") || localStorage.getItem("user") || "{}");
    } catch {
      return {};
    }
  })();

  const [phase, setPhase] = useState("join"); // join | lobby | question | result | ended
  const [joinCode, setJoinCode] = useState("");
  const [displayName, setDisplayName] = useState(user?.name || "Student");
  const [quizTitle, setQuizTitle] = useState("");
  const [quizId, setQuizId] = useState(null);
  const [participantsCount, setParticipantsCount] = useState(0);
  const [question, setQuestion] = useState(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState(null);
  const [answerResult, setAnswerResult] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myUserId, setMyUserId] = useState(user?.userId ?? user?.id ?? null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [hiddenOptions, setHiddenOptions] = useState([]);
  const [usedFifty, setUsedFifty] = useState(false);
  const [usedDouble, setUsedDouble] = useState(false);
  const [doubleActive, setDoubleActive] = useState(false);
  const [muted, setMuted] = useState(() => isQuizSoundMuted());
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);
  const socketRef = useRef(null);
  const containerRef = useRef(null);
  const timeoutSentRef = useRef(-1);
  const lastTickRef = useRef(null);
  const answersMapRef = useRef({});
  const quizIdRef = useRef(null);
  const myUserIdRef = useRef(user?.userId ?? user?.id ?? null);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (phase !== "question" || !question) return;
    const endAt = (question.startedAt || Date.now()) + (question.timePerQuestion || 25) * 1000;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining > 0 && remaining <= 5 && selectedIdx === null && lastTickRef.current !== `${question.index}_${remaining}`) {
        lastTickRef.current = `${question.index}_${remaining}`;
        playQuizSound("tick");
      }
      if (remaining === 0 && selectedIdx === null && timeoutSentRef.current !== question.index) {
        timeoutSentRef.current = question.index;
        setSelectedIdx(-1);
        playQuizSound("timeout");
        socketRef.current?.emit("quiz:answer", {
          joinCode,
          questionIndex: question.index,
          optionIndex: -1,
          usedDouble: false,
        });
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [phase, question, selectedIdx, joinCode]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await (containerRef.current || document.documentElement).requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch (_) {}
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setQuizSoundMuted(next);
  };

  const ensureSocket = () => {
    if (socketRef.current) return socketRef.current;
    const sock = io(`${getSocketOrigin()}/quiz`, {
      auth: { token: getAuthToken() },
      transports: ["websocket", "polling"],
    });
    sock.on("quiz:lobby:update", ({ count }) => setParticipantsCount(count || 0));
    sock.on("quiz:question", (q) => {
      setQuestion(q);
      setSelectedIdx(null);
      setAnswerResult(null);
      setHiddenOptions([]);
      setDoubleActive(false);
      lastTickRef.current = null;
      playQuizSound("question");
      setPhase("question");
    });
    sock.on("quiz:answer:result", (res) => {
      setAnswerResult(res);
      setScore(res.totalScore || 0);
      setStreak(res.streak || 0);
      if (res.isCorrect) {
        playQuizSound(res.streak >= 3 ? "streak" : "correct");
      } else if (timeoutSentRef.current !== res.questionIndex) {
        playQuizSound("wrong");
      }
      setPhase("result");
    });
    sock.on("quiz:leaderboard:update", ({ leaderboard: list = [] }) => setLeaderboard(list));
    sock.on("quiz:ended", ({ leaderboard: list = [], quizId: endedQuizId, totalQuestions }) => {
      setLeaderboard(list);
      playQuizSound("complete");
      setPhase("ended");

      const resolvedQuizId = endedQuizId ?? quizIdRef.current;
      if (resolvedQuizId != null) {
        try {
          localStorage.setItem(`quiz_completed_${resolvedQuizId}`, "true");
          const meEntry = list.find((p) => String(p.userId) === String(myUserIdRef.current));
          const totalQ = Number(totalQuestions) || (meEntry ? (Number(meEntry.correctCount || 0) + Number(meEntry.wrongCount || 0)) : 0);
          if (meEntry && totalQ > 0) {
            localStorage.setItem(`quiz_score_${resolvedQuizId}`, `Score: ${meEntry.correctCount || 0}/${totalQ}`);
          }
        } catch (_) {}
      }
      window.dispatchEvent(new Event("quizCompletedUpdated"));
      window.dispatchEvent(new Event(EVENTS.QUIZ_UPDATED));
      window.dispatchEvent(new Event("portal_quiz_updated"));
    });
    sock.on("quiz:error", ({ message }) => setError(message || "Live quiz error"));
    socketRef.current = sock;
    return sock;
  };

  const handleJoin = (e) => {
    e.preventDefault();
    const code = joinCode.replace(/\D/g, "").slice(0, 6);
    if (code.length !== 6) {
      setError("Please enter a valid 6-digit quiz code.");
      return;
    }
    setError("");
    setJoining(true);
    const sock = ensureSocket();

    const emitJoin = () => {
      sock.emit("quiz:join", { joinCode: code, displayName }, (res) => {
        setJoining(false);
        if (!res?.ok) {
          setError(res?.error || "Unable to join live quiz.");
          return;
        }
        setJoinCode(res.joinCode);
        if (res.quizId != null) {
          setQuizId(res.quizId);
          quizIdRef.current = res.quizId;
        }
        setQuizTitle(res.quizTitle);
        answersMapRef.current = {};
        setLeaderboard(res.leaderboard || []);
        setParticipantsCount((res.leaderboard || []).length);
        setScore(res.me?.score || 0);
        setStreak(res.me?.streak || 0);
        if (res.me?.userId != null) {
          setMyUserId(res.me.userId);
          myUserIdRef.current = res.me.userId;
        }
        playQuizSound("join");
        // Enter full-screen automatically like Wayground
        (containerRef.current || document.documentElement).requestFullscreen?.().catch(() => {});
        if (res.currentQuestion) {
          setQuestion(res.currentQuestion);
          setPhase("question");
        } else {
          setPhase("lobby");
        }
      });
    };

    if (sock.connected) emitJoin();
    else {
      sock.once("connect", emitJoin);
      sock.once("connect_error", (err) => {
        setJoining(false);
        setError(err?.message || "Connection failed.");
      });
    }
  };

  const handleAnswer = (idx) => {
    if (selectedIdx !== null || hiddenOptions.includes(idx) || !question) return;
    setSelectedIdx(idx);
    answersMapRef.current[question.index] = idx;
    if (quizId != null) {
      try {
        const arr = [];
        for (let i = 0; i < (question.total || 0); i++) {
          arr[i] = answersMapRef.current[i] ?? null;
        }
        localStorage.setItem(`live_quiz_answers_${quizId}`, JSON.stringify(arr));
      } catch (_) {}
    }
    playQuizSound("select");
    socketRef.current?.emit("quiz:answer", {
      joinCode,
      questionIndex: question.index,
      optionIndex: idx,
      usedDouble: doubleActive,
    });
  };

  const handleFiftyFifty = () => {
    if (usedFifty || !question || selectedIdx !== null) return;
    const idxs = question.options.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, Math.min(2, question.options.length - 2));
    setHiddenOptions(idxs);
    setUsedFifty(true);
    playQuizSound("powerup");
  };

  const handleDoublePoints = () => {
    if (usedDouble || selectedIdx !== null) return;
    setDoubleActive(true);
    setUsedDouble(true);
    playQuizSound("powerup");
  };

  const myRank = (() => {
    const targetId = myUserId ?? user?.userId ?? user?.id;
    const byId =
      targetId != null
        ? leaderboard.findIndex((p) => Number(p.userId) === Number(targetId))
        : -1;
    if (byId >= 0) return byId + 1;
    const byName = leaderboard.findIndex(
      (p) => String(p.name || "").trim().toLowerCase() === String(displayName || "").trim().toLowerCase()
    );
    return byName >= 0 ? byName + 1 : 0;
  })();
  const timerPct =
    question && question.timePerQuestion > 0
      ? Math.max(0, Math.min(100, (timeLeft / question.timePerQuestion) * 100))
      : 0;
  const timerColor = timerPct > 50 ? "#10b981" : timerPct > 25 ? "#f59e0b" : "#ef4444";

  const bgGradient =
    phase === "result" && answerResult
      ? answerResult.isCorrect
        ? "radial-gradient(circle at center, #16a34a 0%, #14532d 100%)"
        : "radial-gradient(circle at center, #dc2626 0%, #7f1d1d 100%)"
      : "radial-gradient(circle at top right, #5b21b6 0%, #2e1065 45%, #12072b 100%)";

  const isTimeUp = phase === "question" && timeLeft === 0;

  return createPortal(
    <div
      ref={containerRef}
      className="wg-arena"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000000,
        width: "100vw",
        height: "100vh",
        background: bgGradient,
        color: "#ffffff",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        fontFamily: "'Inter', system-ui, sans-serif",
        transition: "background 0.25s ease",
      }}
    >
      <style>{`
        .wg-arena h1, .wg-arena h2, .wg-arena h3, .wg-arena h4, .wg-arena p, .wg-arena strong { color: inherit; }
        @keyframes wgPop { from { transform: scale(0.86); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        .wg-options-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
        @media (max-width: 640px) { .wg-options-grid { grid-template-columns: 1fr; } }
      `}</style>

      {/* Top Wayground HUD */}
      <div
        style={{
          height: "64px",
          padding: "0 20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          background: "rgba(15, 7, 36, 0.55)",
          backdropFilter: "blur(12px)",
          borderBottom: "1px solid rgba(255,255,255,0.1)",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", fontWeight: 800, fontSize: "16px" }}>
          <Radio size={18} color="#a78bfa" />
          <span>{quizTitle || "Wayground Live Quiz"}</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {phase !== "join" && (
            <>
              <span style={{ padding: "5px 12px", borderRadius: "999px", background: "rgba(255,255,255,0.14)", fontSize: "13px", fontWeight: 900 }}>
                {score.toLocaleString()} pts
              </span>
              {streak >= 2 && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "5px 12px", borderRadius: "999px", background: "rgba(249,115,22,0.28)", border: "1px solid rgba(251,146,60,0.6)", fontSize: "13px", fontWeight: 900 }}>
                  <Flame size={14} color="#fb923c" /> {streak}
                </span>
              )}
            </>
          )}
          <button type="button" onClick={toggleMute} title={muted ? "Unmute" : "Mute"} style={{ width: "36px", height: "36px", borderRadius: "10px", background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.2)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button type="button" onClick={toggleFullscreen} title={isFullscreen ? "Exit Full Screen" : "Full Screen"} style={{ width: "36px", height: "36px", borderRadius: "10px", background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.2)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button type="button" onClick={onClose} style={{ width: "36px", height: "36px", borderRadius: "10px", background: "rgba(239,68,68,0.2)", border: "1px solid rgba(248,113,113,0.4)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <X size={17} />
          </button>
        </div>
      </div>

      {/* Countdown Bar */}
      {phase === "question" && (
        <div style={{ height: "7px", width: "100%", background: "rgba(255,255,255,0.14)", flexShrink: 0 }}>
          <div style={{ height: "100%", width: `${timerPct}%`, background: timerColor, transition: "width 0.25s linear, background 0.3s ease" }} />
        </div>
      )}

      {/* Main Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: "24px", display: "flex", flexDirection: "column" }}>
        {error && (
          <div style={{ maxWidth: "480px", margin: "0 auto 14px", width: "100%", padding: "11px 14px", borderRadius: "12px", background: "rgba(239,68,68,0.24)", border: "1px solid rgba(248,113,113,0.5)", color: "#fecaca", fontSize: "13px", fontWeight: 700, textAlign: "center" }}>
            {error}
          </div>
        )}

        {/* ── JOIN ── */}
        {phase === "join" && (
          <form onSubmit={handleJoin} style={{ margin: "auto", width: "min(440px, 100%)", padding: "32px", borderRadius: "24px", background: "rgba(255,255,255,0.08)", backdropFilter: "blur(16px)", border: "1px solid rgba(255,255,255,0.16)", display: "flex", flexDirection: "column", gap: "18px", animation: "wgPop 0.25s ease" }}>
            <div style={{ textAlign: "center" }}>
              <h2 style={{ margin: 0, fontSize: "28px", fontWeight: 900 }}>Join a Live Game</h2>
              <p style={{ margin: "6px 0 0", fontSize: "13.5px", color: "rgba(255,255,255,0.72)" }}>
                Enter the 6-digit code shown on your mentor's screen
              </p>
            </div>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="000000"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              style={{ width: "100%", padding: "16px", borderRadius: "14px", border: "2px solid rgba(167,139,250,0.65)", background: "rgba(15,7,36,0.6)", color: "#fff", fontSize: "34px", fontWeight: 900, letterSpacing: "0.26em", textAlign: "center", fontFamily: "Consolas, monospace" }}
            />
            <input
              type="text"
              maxLength={50}
              placeholder="Your display name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              style={{ width: "100%", padding: "12px 14px", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.22)", background: "rgba(15,7,36,0.5)", color: "#fff", fontSize: "15px", fontWeight: 700 }}
            />
            <button
              type="submit"
              disabled={joining}
              style={{ padding: "14px", borderRadius: "14px", border: "none", borderBottom: "4px solid #15803d", background: "linear-gradient(135deg,#22c55e,#16a34a)", color: "#fff", fontSize: "17px", fontWeight: 900, letterSpacing: "0.06em", cursor: joining ? "not-allowed" : "pointer" }}
            >
              {joining ? "JOINING..." : "JOIN GAME"}
            </button>
          </form>
        )}

        {/* ── LOBBY ── */}
        {phase === "lobby" && (
          <div style={{ margin: "auto", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "12px", animation: "wgPop 0.25s ease" }}>
            <div style={{ width: "74px", height: "74px", borderRadius: "50%", background: "rgba(34,197,94,0.2)", border: "2px solid #4ade80", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Users size={34} color="#4ade80" />
            </div>
            <h2 style={{ margin: 0, fontSize: "32px", fontWeight: 900 }}>You're in, {displayName}!</h2>
            <p style={{ margin: 0, fontSize: "16px", color: "rgba(255,255,255,0.78)" }}>
              Waiting for host to start <strong>{quizTitle}</strong> ({participantsCount} player{participantsCount === 1 ? "" : "s"} connected)
            </p>
          </div>
        )}

        {/* ── QUESTION ── */}
        {phase === "question" && question && (
          <div style={{ maxWidth: "1100px", width: "100%", margin: "0 auto", flex: 1, display: "flex", flexDirection: "column", gap: "18px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ padding: "6px 14px", borderRadius: "999px", background: "rgba(255,255,255,0.14)", fontSize: "13.5px", fontWeight: 800 }}>
                Q{question.index + 1} / {question.total}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "6px 16px", borderRadius: "999px", background: "rgba(15,7,36,0.55)", fontSize: "17px", fontWeight: 900, color: timerColor }}>
                <Clock size={17} /> {timeLeft}s
              </span>
            </div>

            <div style={{ padding: "24px 22px", borderRadius: "22px", background: "rgba(15,7,36,0.62)", border: "1px solid rgba(255,255,255,0.18)", textAlign: "center", fontSize: "clamp(20px, 2.7vw, 30px)", fontWeight: 900, lineHeight: 1.4, minHeight: "150px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <QuizQuestionText text={question.question} codeMaxHeight="240px" />
            </div>

            {/* 2x2 Iconic Wayground Color Tiles */}
            <div className="wg-options-grid">
              {question.options.map((opt, idx) => {
                const theme = TILE_THEMES[idx % TILE_THEMES.length];
                const isHidden = hiddenOptions.includes(idx);
                const isSelected = selectedIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={selectedIdx !== null || isHidden || isTimeUp}
                    onClick={() => handleAnswer(idx)}
                    style={{
                      padding: "24px 24px",
                      borderRadius: "18px",
                      border: isSelected ? "3px solid #ffffff" : "none",
                      borderBottom: `6px solid ${theme.shadow}`,
                      background: theme.bg,
                      color: "#ffffff",
                      fontSize: "20px",
                      fontWeight: 800,
                      textAlign: "left",
                      display: "flex",
                      alignItems: "center",
                      gap: "16px",
                      opacity: isHidden ? 0.18 : 1,
                      cursor: selectedIdx !== null || isHidden ? "not-allowed" : "pointer",
                      transition: "transform 0.12s ease, opacity 0.2s ease",
                      minHeight: "120px",
                    }}
                  >
                    <span style={{ width: "36px", height: "36px", borderRadius: "10px", background: "rgba(0,0,0,0.22)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "15px", fontWeight: 900, flexShrink: 0 }}>
                      {theme.label}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>

            {/* Bottom Power-Ups Dock */}
            {question.allowPowerups && (
              <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "12px", paddingTop: "4px" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "12px", fontWeight: 800, color: "rgba(255,255,255,0.7)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                  <Zap size={14} color="#fbbf24" /> Power-Ups
                </span>
                <button
                  type="button"
                  disabled={usedFifty || selectedIdx !== null}
                  onClick={handleFiftyFifty}
                  style={{ padding: "8px 16px", borderRadius: "999px", border: "1px solid rgba(165,180,252,0.6)", background: usedFifty ? "rgba(255,255,255,0.08)" : "rgba(99,102,241,0.35)", color: usedFifty ? "rgba(255,255,255,0.4)" : "#fff", fontSize: "13px", fontWeight: 800, cursor: usedFifty ? "not-allowed" : "pointer" }}
                >
                  50-50 {usedFifty ? "(Used)" : ""}
                </button>
                <button
                  type="button"
                  disabled={usedDouble || selectedIdx !== null}
                  onClick={handleDoublePoints}
                  style={{ padding: "8px 16px", borderRadius: "999px", border: "1px solid rgba(252,211,77,0.7)", background: doubleActive ? "#f59e0b" : usedDouble ? "rgba(255,255,255,0.08)" : "rgba(245,158,11,0.3)", color: usedDouble && !doubleActive ? "rgba(255,255,255,0.4)" : "#fff", fontSize: "13px", fontWeight: 800, cursor: usedDouble ? "not-allowed" : "pointer" }}
                >
                  {doubleActive ? "2x ACTIVE!" : usedDouble ? "2x (Used)" : "2x Points"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── RESULT ── */}
        {phase === "result" && answerResult && (
          <div style={{ margin: "auto", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "14px", animation: "wgPop 0.25s ease" }}>
            {answerResult.isCorrect ? <CheckCircle2 size={72} /> : <XCircle size={72} />}
            <h2 style={{ margin: 0, fontSize: "42px", fontWeight: 900 }}>
              {answerResult.isCorrect ? "Correct!" : selectedIdx === -1 ? "Time's Up!" : "Wrong Answer!"}
            </h2>
            {!answerResult.isCorrect && question?.options?.[answerResult.correctOption] && (
              <div style={{ padding: "8px 18px", borderRadius: "999px", background: "rgba(34,197,94,0.28)", border: "1px solid rgba(134,239,172,0.55)", fontSize: "15px", fontWeight: 800 }}>
                Correct Answer: {TILE_THEMES[answerResult.correctOption % TILE_THEMES.length]?.label}. {question.options[answerResult.correctOption]}
              </div>
            )}
            <div style={{ padding: "10px 26px", borderRadius: "999px", background: "rgba(0,0,0,0.28)", fontSize: "24px", fontWeight: 900 }}>
              +{answerResult.earned?.toLocaleString() || 0} pts
            </div>
            {answerResult.isCorrect && answerResult.breakdown && (
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "8px", fontSize: "12.5px", fontWeight: 700 }}>
                <span style={{ padding: "4px 10px", borderRadius: "999px", background: "rgba(255,255,255,0.18)" }}>
                  Base +{answerResult.breakdown.basePts}
                </span>
                <span style={{ padding: "4px 10px", borderRadius: "999px", background: "rgba(255,255,255,0.18)" }}>
                  Speed +{answerResult.breakdown.speedBonus}
                </span>
                {answerResult.breakdown.streakBonus > 0 && (
                  <span style={{ padding: "4px 10px", borderRadius: "999px", background: "rgba(251,146,60,0.35)" }}>
                    Streak +{answerResult.breakdown.streakBonus}
                  </span>
                )}
                {answerResult.breakdown.multiplier > 1 && (
                  <span style={{ padding: "4px 10px", borderRadius: "999px", background: "rgba(250,204,21,0.35)" }}>
                    {answerResult.breakdown.multiplier}x Power-Up
                  </span>
                )}
              </div>
            )}
            <div style={{ display: "flex", gap: "16px", fontSize: "16px", fontWeight: 800 }}>
              <span>Rank #{answerResult.rank} / {answerResult.totalParticipants}</span>
              {answerResult.streak > 0 && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                  <Flame size={18} color="#fde047" /> {answerResult.streak} Streak
                </span>
              )}
            </div>
            {answerResult.explanation && (
              <div style={{ maxWidth: "560px", padding: "12px 18px", borderRadius: "12px", background: "rgba(0,0,0,0.24)", fontSize: "14px", lineHeight: 1.5 }}>
                {answerResult.explanation}
              </div>
            )}
            <p style={{ margin: "8px 0 0", fontSize: "14px", opacity: 0.8 }}>
              Waiting for the host to start the next question...
            </p>
          </div>
        )}

        {/* ── GAME OVER ── */}
        {phase === "ended" && (
          <div style={{ maxWidth: "680px", width: "100%", margin: "auto", textAlign: "center", display: "flex", flexDirection: "column", gap: "18px", animation: "wgPop 0.3s ease" }}>
            <Crown size={52} color="#fbbf24" style={{ margin: "0 auto" }} />
            <h2 style={{ margin: 0, fontSize: "34px", fontWeight: 900 }}>Game Over!</h2>
            <div style={{ fontSize: "18px", fontWeight: 800, color: "#a7f3d0" }}>
              Your Rank: #{myRank || "—"} • {score.toLocaleString()} pts
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", textAlign: "left" }}>
              {leaderboard.slice(0, 5).map((p, idx) => (
                <div key={p.userId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 16px", borderRadius: "12px", background: idx === 0 ? "rgba(251,191,36,0.24)" : "rgba(255,255,255,0.1)", border: idx === 0 ? "1px solid rgba(251,191,36,0.55)" : "1px solid rgba(255,255,255,0.14)", fontWeight: 800, fontSize: "15px" }}>
                  <span>#{idx + 1} {p.name}</span>
                  <span style={{ color: "#a7f3d0" }}>{p.score.toLocaleString()} pts</span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              style={{ alignSelf: "center", padding: "12px 30px", borderRadius: "14px", border: "none", background: "linear-gradient(135deg,#8b5cf6,#6366f1)", color: "#fff", fontSize: "15px", fontWeight: 900, cursor: "pointer" }}
            >
              Exit Arena
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
