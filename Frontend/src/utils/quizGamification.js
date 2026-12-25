// Lightweight Web Audio API sound effects & Wayground-style gamification helpers.
// Zero external asset files required; respects user mute preference in localStorage.

const MUTE_KEY = "trainx_quiz_muted";

export const isQuizSoundMuted = () => {
  try {
    return localStorage.getItem(MUTE_KEY) === "true";
  } catch {
    return false;
  }
};

export const setQuizSoundMuted = (muted) => {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "true" : "false");
  } catch {
    /* ignore storage failures */
  }
};

let sharedAudioCtx = null;
const getAudioCtx = () => {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
};

const playTone = (ctx, freq, startOffset, duration, type = "sine", gainPeak = 0.08) => {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(gainPeak, ctx.currentTime + startOffset + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
};

export const playQuizSound = (event) => {
  if (isQuizSoundMuted()) return;
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    switch (event) {
      case "select":
        playTone(ctx, 520, 0, 0.07, "triangle", 0.05);
        break;
      case "powerup":
        playTone(ctx, 587, 0, 0.09, "sine", 0.08);
        playTone(ctx, 880, 0.07, 0.12, "sine", 0.09);
        playTone(ctx, 1175, 0.14, 0.18, "triangle", 0.07);
        break;
      case "correct":
        playTone(ctx, 523.25, 0, 0.1, "sine", 0.08);
        playTone(ctx, 659.25, 0.08, 0.12, "sine", 0.09);
        playTone(ctx, 783.99, 0.16, 0.22, "triangle", 0.08);
        break;
      case "wrong":
        playTone(ctx, 260, 0, 0.14, "sawtooth", 0.045);
        playTone(ctx, 210, 0.12, 0.2, "sawtooth", 0.04);
        break;
      case "tick":
        playTone(ctx, 880, 0, 0.045, "square", 0.025);
        break;
      case "timeout":
        playTone(ctx, 320, 0, 0.16, "sawtooth", 0.055);
        playTone(ctx, 220, 0.14, 0.22, "sawtooth", 0.055);
        playTone(ctx, 150, 0.3, 0.32, "sawtooth", 0.05);
        break;
      case "streak":
        playTone(ctx, 659.25, 0, 0.08, "triangle", 0.08);
        playTone(ctx, 880, 0.07, 0.09, "triangle", 0.085);
        playTone(ctx, 1046.5, 0.14, 0.12, "triangle", 0.09);
        playTone(ctx, 1318.5, 0.22, 0.25, "sine", 0.1);
        break;
      case "join":
        playTone(ctx, 440, 0, 0.07, "sine", 0.06);
        playTone(ctx, 660, 0.06, 0.12, "sine", 0.07);
        break;
      case "question":
        playTone(ctx, 494, 0, 0.08, "sine", 0.05);
        playTone(ctx, 659, 0.06, 0.11, "sine", 0.055);
        break;
      case "complete":
        playTone(ctx, 523.25, 0, 0.12, "triangle", 0.08);
        playTone(ctx, 659.25, 0.1, 0.12, "triangle", 0.08);
        playTone(ctx, 783.99, 0.2, 0.14, "triangle", 0.09);
        playTone(ctx, 1046.5, 0.3, 0.35, "sine", 0.1);
        break;
      default:
        break;
    }
  } catch {
    /* ignore audio errors */
  }
};

export const computeWaygroundStats = ({
  questions = [],
  answers = [],
  answerTimesSec = {},
  doublePointsSet = new Set(),
  totalDurationSec = 300,
}) => {
  const count = questions.length || 1;
  const targetPerQ = Math.max(15, Math.min(90, Math.round((totalDurationSec || 300) / count)));
  let totalPoints = 0;
  let streak = 0;
  let bestStreak = 0;
  let correctCount = 0;
  const perQuestion = [];

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const isCorrect = answers[i] === q.correct;
    const elapsed = Math.max(1, Number(answerTimesSec[i] ?? targetPerQ));
    let earned = 0;
    if (isCorrect) {
      correctCount += 1;
      streak += 1;
      if (streak > bestStreak) bestStreak = streak;
      const speedRatio = Math.max(0, Math.min(1, 1 - elapsed / (targetPerQ * 1.5)));
      const basePts = Math.round(100 + speedRatio * 100);
      const streakBonus = streak >= 10 ? 60 : streak >= 5 ? 40 : streak >= 3 ? 20 : 0;
      earned = basePts + streakBonus;
      if (doublePointsSet instanceof Set ? doublePointsSet.has(i) : Boolean(doublePointsSet?.[i])) {
        earned *= 2;
      }
      totalPoints += earned;
    } else {
      streak = 0;
    }
    perQuestion.push({ index: i, isCorrect, earned, streak, elapsed });
  }

  const accuracy = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
  let badge = { label: "Keep Practicing", color: "#475569", bg: "#f1f5f9", border: "#cbd5e1" };
  if (accuracy >= 90) {
    badge = { label: "Quiz Master", color: "#b45309", bg: "#fef3c7", border: "#fcd34d" };
  } else if (accuracy >= 75) {
    badge = { label: "Speed Ace", color: "#4338ca", bg: "#eef2ff", border: "#c7d2fe" };
  } else if (accuracy >= 50) {
    badge = { label: "Rising Star", color: "#15803d", bg: "#f0fdf4", border: "#bbf7d0" };
  }

  return {
    totalPoints,
    bestStreak,
    correctCount,
    accuracy,
    badge,
    perQuestion,
  };
};
