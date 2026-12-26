import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { io } from "socket.io-client";
import {
  X,
  Radio,
  Users,
  Copy,
  Check,
  Play,
  ArrowRight,
  Trophy,
  StopCircle,
  Download,
  Zap,
  Clock,
  BarChart3,
  Maximize2,
  Minimize2,
  Crown,
  Flame,
} from "lucide-react";
import { getApiBaseUrl, getAuthToken } from "../../utils/api.js";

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

const AVATAR_GRADIENTS = [
  "linear-gradient(135deg,#ec4899,#8b5cf6)",
  "linear-gradient(135deg,#3b82f6,#06b6d4)",
  "linear-gradient(135deg,#f59e0b,#ef4444)",
  "linear-gradient(135deg,#10b981,#14b8a6)",
  "linear-gradient(135deg,#6366f1,#a855f7)",
];

const getInitials = (name) =>
  String(name || "P")
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

export default function LiveQuizHostModal({ quiz, onClose }) {
  const [phase, setPhase] = useState("setup"); // setup | lobby | active | ended
  const [timePerQuestion, setTimePerQuestion] = useState(25);
  const [allowPowerups, setAllowPowerups] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [currentQ, setCurrentQ] = useState(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [distribution, setDistribution] = useState({ counts: [], answered: 0, totalParticipants: 0 });
  const [leaderboard, setLeaderboard] = useState([]);
  const [questionStats, setQuestionStats] = useState([]);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const socketRef = useRef(null);
  const containerRef = useRef(null);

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
        document.exitFullscreen?.().catch(() => { });
      }
    };
  }, []);

  useEffect(() => {
    if (phase !== "active" || !currentQ) return;
    const totalMs = (currentQ.timePerQuestion || 25) * 1000;
    const endAt = (currentQ.startedAt || Date.now()) + totalMs;
    const tick = () => setTimeLeft(Math.max(0, Math.ceil((endAt - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [phase, currentQ]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await (containerRef.current || document.documentElement).requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch (_) { }
  };

  const ensureSocket = () => {
    if (socketRef.current) return socketRef.current;
    const sock = io(`${getSocketOrigin()}/quiz`, {
      auth: { token: getAuthToken() },
      transports: ["websocket", "polling"],
    });
    sock.on("quiz:lobby:update", ({ participants: list = [] }) => {
      setParticipants(list);
      setLeaderboard(list);
    });
    sock.on("quiz:question", (q) => {
      setCurrentQ(q);
      setPhase("active");
    });
    sock.on("quiz:distribution:update", (dist) => setDistribution(dist));
    sock.on("quiz:leaderboard:update", ({ leaderboard: list = [] }) => setLeaderboard(list));
    sock.on("quiz:ended", ({ leaderboard: list = [], questionStats: stats = [] }) => {
      setLeaderboard(list);
      setQuestionStats(stats);
      setPhase("ended");
    });
    sock.on("quiz:error", ({ message }) => setError(message || "Live quiz error"));
    socketRef.current = sock;
    return sock;
  };

  const handleCreateRoom = () => {
    setError("");
    setCreating(true);
    const sock = ensureSocket();
    const rawQuestions =
      (Array.isArray(quiz?.questionsList) && quiz.questionsList.length > 0 ? quiz.questionsList : null) ||
      (Array.isArray(quiz?.questions) && quiz.questions.length > 0 ? quiz.questions : null) ||
      [];

    const emitCreate = () => {
      sock.emit(
        "quiz:host:create",
        {
          quizId: quiz?.id,
          quizTitle: quiz?.title || "Live Quiz",
          questions: rawQuestions,
          timePerQuestion: Number(timePerQuestion) || 25,
          allowPowerups,
        },
        (res) => {
          setCreating(false);
          if (!res?.ok) {
            setError(res?.error || "Could not start live session.");
            return;
          }
          setJoinCode(res.joinCode);
          setPhase("lobby");
          // Enter full-screen automatically like Wayground
          (containerRef.current || document.documentElement).requestFullscreen?.().catch(() => { });
        }
      );
    };

    if (sock.connected) emitCreate();
    else {
      sock.once("connect", emitCreate);
      sock.once("connect_error", (err) => {
        setCreating(false);
        setError(err?.message || "Connection failed.");
      });
    }
  };

  const handleCopyCode = async () => {
    if (!joinCode) return;
    try {
      await navigator.clipboard.writeText(joinCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (_) { }
  };

  const handleStartQuiz = () => socketRef.current?.emit("quiz:host:start", { joinCode });
  const handleNextQuestion = () => socketRef.current?.emit("quiz:host:next", { joinCode });
  const handleEndQuiz = () => socketRef.current?.emit("quiz:host:end", { joinCode });

  const handleExportCsv = () => {
    const header = ["Rank", "Name", "Score", "Correct", "Wrong", "Best Streak"];
    const rows = leaderboard.map((p, idx) => [
      idx + 1,
      `"${String(p.name || "").replace(/"/g, '""')}"`,
      p.score,
      p.correctCount,
      p.wrongCount,
      p.bestStreak,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `live-quiz-${joinCode || "results"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const timerPct =
    currentQ && currentQ.timePerQuestion > 0
      ? Math.max(0, Math.min(100, (timeLeft / currentQ.timePerQuestion) * 100))
      : 0;
  const timerColor = timerPct > 50 ? "#10b981" : timerPct > 25 ? "#f59e0b" : "#ef4444";

  const top3 = [leaderboard[1], leaderboard[0], leaderboard[2]]; // 2nd, 1st, 3rd layout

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
        background: "radial-gradient(circle at 80% 10%, #43238b 0%, #1c1042 48%, #0d0721 100%)",
        color: "#ffffff",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        fontFamily: "'Inter', system-ui, sans-serif",
      }}
    >
      <style>{`
        .wg-arena h1, .wg-arena h2, .wg-arena h3, .wg-arena h4, .wg-arena p, .wg-arena strong { color: inherit; }
        @keyframes wgPop { from { transform: scale(0.92); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        @keyframes wgPulse { 0%,100% { opacity: 1; } 50% { opacity: 0.45; } }
        .wg-host-grid { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(290px, 1fr); gap: 20px; align-items: start; }
        @media (max-width: 900px) { .wg-host-grid { grid-template-columns: 1fr; } }
      `}</style>

      {/* Top Wayground Bar */}
      <div
        style={{
          height: "64px",
          padding: "0 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          background: "rgba(15, 7, 36, 0.55)",
          backdropFilter: "blur(12px)",
          borderBottom: "1px solid rgba(255,255,255,0.1)",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "5px 12px", borderRadius: "999px", background: "rgba(239,68,68,0.2)", border: "1px solid rgba(248,113,113,0.45)", fontSize: "12px", fontWeight: 800, letterSpacing: "0.08em" }}>
            <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#f87171", animation: "wgPulse 1.4s infinite" }} />
            LIVE
          </div>
          <span style={{ fontSize: "17px", fontWeight: 800, letterSpacing: "-0.01em" }}>
            {quiz?.title || "Wayground Live Quiz"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          {joinCode && (
            <button
              type="button"
              onClick={handleCopyCode}
              style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "6px 14px", borderRadius: "999px", background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.2)", color: "#fff", fontSize: "13px", fontWeight: 800, cursor: "pointer" }}
            >
              <span>Code: {joinCode}</span>
              {copied ? <Check size={14} color="#4ade80" /> : <Copy size={14} />}
            </button>
          )}
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Exit Full Screen" : "Enter Full Screen"}
            style={{ width: "38px", height: "38px", borderRadius: "10px", background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.2)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
          >
            {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
          <button
            type="button"
            onClick={() => {
              if (phase === "active" && joinCode) {
                socketRef.current?.emit("quiz:host:end", { joinCode });
              }
              onClose();
            }}
            style={{ width: "38px", height: "38px", borderRadius: "10px", background: "rgba(239,68,68,0.2)", border: "1px solid rgba(248,113,113,0.4)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Countdown progress bar */}
      {phase === "active" && (
        <div style={{ height: "6px", width: "100%", background: "rgba(255,255,255,0.12)", flexShrink: 0 }}>
          <div style={{ height: "100%", width: `${timerPct}%`, background: timerColor, transition: "width 0.25s linear, background 0.3s ease" }} />
        </div>
      )}

      {/* Main Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: "28px 32px", display: "flex", flexDirection: "column" }}>
        {error && (
          <div style={{ maxWidth: "600px", margin: "0 auto 18px", width: "100%", padding: "12px 16px", borderRadius: "12px", background: "rgba(239,68,68,0.22)", border: "1px solid rgba(248,113,113,0.5)", color: "#fecaca", fontSize: "13.5px", fontWeight: 700, textAlign: "center" }}>
            {error}
          </div>
        )}

        {/* ── SETUP ── */}
        {phase === "setup" && (
          <div style={{ margin: "auto", width: "min(500px, 100%)", padding: "32px", borderRadius: "24px", background: "rgba(255,255,255,0.08)", backdropFilter: "blur(16px)", border: "1px solid rgba(255,255,255,0.16)", boxShadow: "0 20px 60px rgba(0,0,0,0.35)", display: "flex", flexDirection: "column", gap: "20px", animation: "wgPop 0.25s ease" }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ width: "56px", height: "56px", borderRadius: "16px", background: "linear-gradient(135deg,#8b5cf6,#ec4899)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px" }}>
                <Radio size={28} />
              </div>
              <h2 style={{ margin: 0, fontSize: "26px", fontWeight: 900 }}>Host Live Arena</h2>
              <p style={{ margin: "6px 0 0", fontSize: "14px", color: "rgba(255,255,255,0.72)" }}>
                Launch a full-screen Wayground-style live game for your students
              </p>
            </div>

            <div>
              <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: 700, color: "rgba(255,255,255,0.85)", marginBottom: "8px" }}>
                <Clock size={15} color="#a78bfa" /> Seconds per Question
              </label>
              <input
                type="number"
                min={10}
                max={120}
                value={timePerQuestion}
                onChange={(e) => setTimePerQuestion(e.target.value)}
                style={{ width: "100%", padding: "12px 16px", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.22)", background: "rgba(15,7,36,0.5)", color: "#fff", fontSize: "16px", fontWeight: 800 }}
              />
            </div>

            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", borderRadius: "14px", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.14)", cursor: "pointer" }}>
              <span style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: 700 }}>
                <Zap size={17} color="#fbbf24" /> Power-Ups (50-50 & 2x Points)
              </span>
              <input
                type="checkbox"
                checked={allowPowerups}
                onChange={(e) => setAllowPowerups(e.target.checked)}
                style={{ width: "20px", height: "20px", accentColor: "#8b5cf6" }}
              />
            </label>

            <button
              type="button"
              disabled={creating}
              onClick={handleCreateRoom}
              style={{
                padding: "14px 20px",
                borderRadius: "14px",
                border: "none",
                borderBottom: "4px solid #15803d",
                background: "linear-gradient(135deg,#22c55e,#16a34a)",
                color: "#fff",
                fontSize: "16px",
                fontWeight: 900,
                cursor: creating ? "not-allowed" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
              }}
            >
              <Play size={18} fill="currentColor" /> {creating ? "Creating Lobby..." : "CREATE LIVE GAME"}
            </button>
          </div>
        )}

        {/* ── LOBBY ── */}
        {phase === "lobby" && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "24px", textAlign: "center" }}>
            <div style={{ padding: "24px 48px", borderRadius: "24px", background: "rgba(255,255,255,0.1)", backdropFilter: "blur(14px)", border: "2px solid rgba(167,139,250,0.6)", boxShadow: "0 18px 50px rgba(0,0,0,0.35)" }}>
              <div style={{ fontSize: "13px", fontWeight: 800, letterSpacing: "0.14em", textTransform: "uppercase", color: "#c4b5fd", marginBottom: "8px" }}>
                Join Code
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
                <span style={{ fontSize: "clamp(42px, 7vw, 76px)", fontWeight: 900, letterSpacing: "0.2em", fontFamily: "Consolas, monospace", lineHeight: 1 }}>
                  {joinCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  style={{ padding: "10px 16px", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.25)", background: copied ? "#16a34a" : "rgba(255,255,255,0.15)", color: "#fff", fontWeight: 800, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                  {copied ? "Copied!" : "Copy"}
                </button>
              </div>
            </div>

            <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", padding: "8px 18px", borderRadius: "999px", background: "rgba(255,255,255,0.1)", fontSize: "15px", fontWeight: 800 }}>
              <Users size={18} color="#a78bfa" /> {participants.length} Player{participants.length === 1 ? "" : "s"} Ready
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "10px", maxWidth: "900px", minHeight: "64px" }}>
              {participants.length === 0 ? (
                <span style={{ fontSize: "15px", color: "rgba(255,255,255,0.6)" }}>
                  Waiting for students to enter the 6-digit code in Academic Quizzes → Join Live Quiz...
                </span>
              ) : (
                participants.map((p, i) => (
                  <div
                    key={p.userId}
                    style={{ display: "inline-flex", alignItems: "center", gap: "10px", padding: "8px 16px 8px 8px", borderRadius: "999px", background: "rgba(255,255,255,0.14)", border: "1px solid rgba(255,255,255,0.22)", animation: "wgPop 0.25s ease" }}
                  >
                    <span style={{ width: "32px", height: "32px", borderRadius: "50%", background: AVATAR_GRADIENTS[i % AVATAR_GRADIENTS.length], display: "flex", alignItems: "center", justifyContent: "center", fontSize: "12px", fontWeight: 900 }}>
                      {getInitials(p.name)}
                    </span>
                    <span style={{ fontSize: "14.5px", fontWeight: 800 }}>{p.name}</span>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={handleStartQuiz}
              disabled={participants.length === 0}
              style={{
                padding: "16px 44px",
                borderRadius: "16px",
                border: "none",
                borderBottom: participants.length === 0 ? "none" : "5px solid #15803d",
                background: participants.length === 0 ? "rgba(255,255,255,0.2)" : "linear-gradient(135deg,#22c55e,#16a34a)",
                color: "#fff",
                fontSize: "19px",
                fontWeight: 900,
                letterSpacing: "0.06em",
                cursor: participants.length === 0 ? "not-allowed" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <Play size={22} fill="currentColor" /> START
            </button>
          </div>
        )}

        {/* ── ACTIVE QUESTION (HOST) ── */}
        {phase === "active" && currentQ && (
          <div style={{ maxWidth: "1200px", width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", gap: "20px", flex: 1 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
              <span style={{ padding: "6px 14px", borderRadius: "999px", background: "rgba(255,255,255,0.14)", fontSize: "14px", fontWeight: 800 }}>
                Question {currentQ.index + 1} / {currentQ.total}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "6px 16px", borderRadius: "999px", background: "rgba(15,7,36,0.55)", fontSize: "17px", fontWeight: 900, color: timerColor }}>
                <Clock size={18} /> {timeLeft}s
              </span>
              <span style={{ padding: "6px 14px", borderRadius: "999px", background: "rgba(255,255,255,0.14)", fontSize: "14px", fontWeight: 800 }}>
                {distribution.answered} / {distribution.totalParticipants || participants.length} Answered
              </span>
            </div>

            <div style={{ padding: "28px 32px", borderRadius: "20px", background: "rgba(15,7,36,0.6)", border: "1px solid rgba(255,255,255,0.18)", textAlign: "center", fontSize: "clamp(20px, 2.6vw, 30px)", fontWeight: 900, lineHeight: 1.35 }}>
              {currentQ.question}
            </div>

            <div className="wg-host-grid" style={{ flex: 1 }}>
              {/* Live colored bar tiles */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
                {currentQ.options.map((opt, idx) => {
                  const theme = TILE_THEMES[idx % TILE_THEMES.length];
                  const cnt = distribution.counts?.[idx] || 0;
                  const pct = distribution.answered > 0 ? Math.round((cnt / distribution.answered) * 100) : 0;
                  return (
                    <div
                      key={idx}
                      style={{ position: "relative", padding: "18px", borderRadius: "16px", background: theme.bg, borderBottom: `5px solid ${theme.shadow}`, overflow: "hidden", minHeight: "100px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "10px" }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", position: "relative", zIndex: 1 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: "28px", height: "28px", borderRadius: "8px", background: "rgba(0,0,0,0.22)", fontWeight: 900, fontSize: "13px", flexShrink: 0 }}>
                          {theme.label}
                        </span>
                        <span style={{ fontSize: "14px", fontWeight: 900 }}>{cnt} ({pct}%)</span>
                      </div>
                      <div style={{ fontSize: "15.5px", fontWeight: 800, position: "relative", zIndex: 1 }}>{opt}</div>
                      <div style={{ height: "6px", borderRadius: "999px", background: "rgba(0,0,0,0.22)", overflow: "hidden" }}>
                        <div style={{ width: `${pct}%`, height: "100%", background: "#ffffff", transition: "width 0.3s ease" }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Live Top 5 Leaderboard */}
              <div style={{ padding: "18px", borderRadius: "18px", background: "rgba(15,7,36,0.55)", border: "1px solid rgba(255,255,255,0.16)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: 900, marginBottom: "12px", color: "#fcd34d" }}>
                  <Trophy size={17} /> LIVE LEADERBOARD
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {leaderboard.slice(0, 5).map((p, idx) => (
                    <div key={p.userId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", borderRadius: "12px", background: idx === 0 ? "rgba(251,191,36,0.22)" : "rgba(255,255,255,0.08)", border: idx === 0 ? "1px solid rgba(251,191,36,0.55)" : "1px solid rgba(255,255,255,0.1)" }}>
                      <span style={{ fontWeight: 800, fontSize: "14px", display: "inline-flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ opacity: 0.8 }}>#{idx + 1}</span>
                        <span>{p.name}</span>
                        {p.streak >= 3 && (
                          <span style={{ color: "#fb923c", display: "inline-flex", alignItems: "center", fontSize: "12px" }}>
                            <Flame size={13} /> {p.streak}
                          </span>
                        )}
                      </span>
                      <span style={{ fontWeight: 900, fontSize: "14px", color: "#a7f3d0" }}>{p.score.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "8px" }}>
              <button
                type="button"
                onClick={handleEndQuiz}
                style={{ padding: "12px 20px", borderRadius: "12px", border: "1px solid rgba(248,113,113,0.5)", background: "rgba(239,68,68,0.2)", color: "#fecaca", fontWeight: 800, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "8px" }}
              >
                <StopCircle size={17} /> End Session
              </button>
              <button
                type="button"
                onClick={handleNextQuestion}
                style={{ padding: "13px 28px", borderRadius: "14px", border: "none", borderBottom: "4px solid #4338ca", background: "linear-gradient(135deg,#818cf8,#6366f1)", color: "#fff", fontSize: "16px", fontWeight: 900, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "8px" }}
              >
                {currentQ.index + 1 >= currentQ.total ? "SHOW LEADERBOARD" : "NEXT QUESTION"} <ArrowRight size={18} />
              </button>
            </div>
          </div>
        )}

        {/* ── FINAL PODIUM ── */}
        {phase === "ended" && (
          <div style={{ maxWidth: "1000px", width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", gap: "26px" }}>
            <div style={{ textAlign: "center" }}>
              <Crown size={44} color="#fbbf24" style={{ marginBottom: "6px" }} />
              <h2 style={{ margin: 0, fontSize: "34px", fontWeight: 900 }}>LEADERBOARD</h2>
            </div>

            {/* 2nd / 1st / 3rd Podium Blocks */}
            <div style={{ display: "flex", justifyContent: "center", alignItems: "flex-end", gap: "16px", minHeight: "240px", paddingTop: "20px" }}>
              {[
                { player: top3[0], rank: "2nd", height: "150px", color: "linear-gradient(180deg,#cbd5e1,#64748b)" },
                { player: top3[1], rank: "1st", height: "200px", color: "linear-gradient(180deg,#fde047,#d97706)" },
                { player: top3[2], rank: "3rd", height: "120px", color: "linear-gradient(180deg,#fdba74,#c2410c)" },
              ].map((slot) =>
                slot.player ? (
                  <div key={slot.rank} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "190px", animation: "wgPop 0.35s ease" }}>
                    <div style={{ fontSize: "16px", fontWeight: 900, marginBottom: "4px" }}>{slot.player.name}</div>
                    <div style={{ fontSize: "13px", fontWeight: 800, color: "#a7f3d0", marginBottom: "10px" }}>
                      {slot.player.score.toLocaleString()} pts
                    </div>
                    <div style={{ width: "100%", height: slot.height, borderRadius: "16px 16px 0 0", background: slot.color, color: "#0f172a", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: "26px", boxShadow: "0 14px 30px rgba(0,0,0,0.35)" }}>
                      <span>{slot.rank}</span>
                      <span style={{ fontSize: "12px", opacity: 0.85, marginTop: "4px" }}>
                        {slot.player.correctCount} correct • 🔥{slot.player.bestStreak}
                      </span>
                    </div>
                  </div>
                ) : null
              )}
            </div>

            {leaderboard.length > 0 && (
              <div style={{ padding: "20px", borderRadius: "18px", background: "rgba(15,7,36,0.55)", border: "1px solid rgba(255,255,255,0.16)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: 900, color: "#fcd34d" }}>
                    <Trophy size={17} /> FULL LEADERBOARD ({leaderboard.length} PLAYER{leaderboard.length === 1 ? "" : "S"})
                  </div>
                  <span style={{ fontSize: "12px", color: "rgba(255,255,255,0.6)", fontWeight: 600 }}>
                    Scroll to view all ranks
                  </span>
                </div>
                <div style={{ maxHeight: "320px", overflowY: "auto", paddingRight: "4px", display: "flex", flexDirection: "column", gap: "6px" }}>
                  {leaderboard.map((p, idx) => (
                    <div
                      key={p.userId}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "56px minmax(0, 1fr) 110px 90px 80px",
                        alignItems: "center",
                        gap: "10px",
                        padding: "9px 14px",
                        borderRadius: "10px",
                        background:
                          idx === 0
                            ? "rgba(251,191,36,0.22)"
                            : idx === 1
                              ? "rgba(203,213,225,0.16)"
                              : idx === 2
                                ? "rgba(251,146,60,0.18)"
                                : "rgba(255,255,255,0.06)",
                        border:
                          idx === 0
                            ? "1px solid rgba(251,191,36,0.45)"
                            : "1px solid rgba(255,255,255,0.08)",
                        fontSize: "13.5px",
                      }}
                    >
                      <span style={{ fontWeight: 900, color: idx < 3 ? "#fde047" : "rgba(255,255,255,0.75)" }}>
                        #{idx + 1}
                      </span>
                      <span style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {p.name}
                      </span>
                      <span style={{ fontWeight: 900, color: "#a7f3d0", textAlign: "right" }}>
                        {p.score.toLocaleString()} pts
                      </span>
                      <span style={{ fontSize: "12.5px", color: "rgba(255,255,255,0.78)", textAlign: "right" }}>
                        {p.correctCount} correct
                      </span>
                      <span style={{ fontSize: "12.5px", color: "#fb923c", fontWeight: 700, textAlign: "right", display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: "3px" }}>
                        <Flame size={13} /> {p.bestStreak}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {questionStats.length > 0 && (
              <div style={{ padding: "20px", borderRadius: "18px", background: "rgba(15,7,36,0.55)", border: "1px solid rgba(255,255,255,0.16)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: 900, marginBottom: "12px" }}>
                  <BarChart3 size={17} color="#a78bfa" /> QUESTION ACCURACY
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {questionStats.map((st) => (
                    <div key={st.index} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", padding: "10px 14px", borderRadius: "10px", background: "rgba(255,255,255,0.06)", fontSize: "13.5px" }}>
                      <span style={{ fontWeight: 600 }}>Q{st.index + 1}: {st.question}</span>
                      <span style={{ fontWeight: 900, color: st.accuracy >= 70 ? "#4ade80" : st.accuracy >= 40 ? "#fbbf24" : "#f87171", whiteSpace: "nowrap" }}>
                        {st.accuracy}% ({st.correctCount}/{st.totalAnswered})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "center", gap: "12px" }}>
              <button
                type="button"
                onClick={handleExportCsv}
                style={{ padding: "12px 22px", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.28)", background: "rgba(255,255,255,0.12)", color: "#fff", fontWeight: 800, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "8px" }}
              >
                <Download size={16} /> Export CSV
              </button>
              <button
                type="button"
                onClick={onClose}
                style={{ padding: "12px 28px", borderRadius: "12px", border: "none", background: "linear-gradient(135deg,#8b5cf6,#6366f1)", color: "#fff", fontWeight: 900, cursor: "pointer" }}
              >
                Exit Arena
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
