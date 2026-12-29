import { useState, useEffect, useMemo } from "react";
import { apiFetch } from "../../../utils/api";
import { formatLocalDate, parsePortalDate, getLocalTodayISO } from "../../../utils/dateTime";
import { EVENTS } from "../../../utils/sharedStore";
import {
  Code2,
  Search,
  CheckCircle2,
  Circle,
  Flame,
  Trophy,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Terminal,
  X,
  Lock,
  AlertCircle,
  RotateCcw,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import CustomSelect from "../../../components/ui/CustomSelect";
import "../Styles/ST_PracticeProblems.css";

const isDeadlinePassed = (dueDate) => {
  if (!dueDate || dueDate === "No Deadline" || dueDate === "N/A" || dueDate === "Flexible Deadline") return false;
  const d = parsePortalDate(dueDate);
  if (!d) return false;
  d.setHours(23, 59, 59, 999);
  return d.getTime() < Date.now();
};

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

export default function PracticeProblems() {
  const navigate = useNavigate();
  const todayIso = getLocalTodayISO();

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDifficulty, setSelectedDifficulty] = useState("All");
  const [selectedTopic, setSelectedTopic] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [problemsList, setProblemsList] = useState([]);
  const [streakInfo, setStreakInfo] = useState({
    current: 0,
    longest: 0,
    solvedDates: [],
    solvedToday: false,
  });

  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [calCursor, setCalCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  useEffect(() => {
    const loadProblems = async () => {
      try {
        const res = await apiFetch("/student/practice-problems");
        const rawList = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
        if (res?.streak) {
          setStreakInfo({
            current: Number(res.streak.current || 0),
            longest: Number(res.streak.longest || 0),
            solvedDates: Array.isArray(res.streak.solvedDates) ? res.streak.solvedDates : [],
            solvedToday: Boolean(res.streak.solvedToday),
          });
        }
        const mapped = rawList.map((p) => ({
          id: p.id,
          srNo: p.srNo ?? p.sr_no ?? p.id,
          title: p.title,
          topic: p.category || "General DSA",
          difficulty: p.difficulty || "Medium",
          points: p.points || 100,
          solved: p.solve_status === "Solved",
          solveStatus: p.solve_status || "Unsolved",
          scoreObtained: p.marks_obtained ?? p.score_obtained ?? null,
          percentage: p.percentage ?? null,
          retakeAvailable: Boolean(p.retakeAvailable),
          companies: p.tags ? (Array.isArray(p.tags) ? p.tags : (typeof p.tags === "string" ? p.tags.split(",").map((t) => t.trim()) : [])) : [],
          solutionAvailable: true,
          description: p.description || "No problem description provided.",
          language: p.language || "",
          dueDate: (p.due_date || p.dueDate) ? formatLocalDate(p.due_date || p.dueDate, "No Deadline") : "No Deadline",
          rawDueDate: p.due_date || p.dueDate || null,
          dailyDate: p.daily_date || p.dailyDate || null,
          isExpired: Boolean(p.isExpired || p.is_expired || (p.due_date && isDeadlinePassed(p.due_date))),
          attemptsCount: p.attempts_count ?? p.attemptsCount ?? 0,
          maxAttempts: p.max_attempts ?? 2,
        }));
        setProblemsList(mapped);
      } catch (err) {
        console.error("Failed to load student practice problems from DB:", err);
      }
    };
    loadProblems();

    window.addEventListener(EVENTS.CODING_UPDATED, loadProblems);
    window.addEventListener("codeSubmitted", loadProblems);
    window.addEventListener("portal_coding_updated", loadProblems);
    window.addEventListener("focus", loadProblems);

    return () => {
      window.removeEventListener(EVENTS.CODING_UPDATED, loadProblems);
      window.removeEventListener("codeSubmitted", loadProblems);
      window.removeEventListener("portal_coding_updated", loadProblems);
      window.removeEventListener("focus", loadProblems);
    };
  }, []);

  const solvedDateSet = useMemo(() => new Set(streakInfo.solvedDates || []), [streakInfo.solvedDates]);

  const dailyProblemByDate = useMemo(() => {
    const map = new Map();
    problemsList.forEach((p) => {
      if (p.dailyDate) {
        const dKey = String(p.dailyDate).slice(0, 10);
        if (!map.has(dKey)) map.set(dKey, p);
      }
    });
    return map;
  }, [problemsList]);

  // Automatically pick a Daily Task for any date <= todayIso without manual date assignment
  const getDailyProblemForDate = useMemo(() => {
    return (isoDate) => {
      if (!isoDate || problemsList.length === 0 || isoDate > todayIso) return null;
      if (dailyProblemByDate.has(isoDate)) {
        return dailyProblemByDate.get(isoDate);
      }
      const [y, m, d] = isoDate.split("-").map(Number);
      if (!y || !m || !d) return problemsList[0];
      const dayIndex = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
      return problemsList[((dayIndex % problemsList.length) + problemsList.length) % problemsList.length];
    };
  }, [dailyProblemByDate, problemsList, todayIso]);

  const selectedDailyProblem = useMemo(
    () => getDailyProblemForDate(selectedDate),
    [getDailyProblemForDate, selectedDate]
  );

  // Topic counts just like LeetCode's top topic bar
  const topicCounts = useMemo(() => {
    const counts = new Map();
    problemsList.forEach((p) => {
      const t = p.topic || "General DSA";
      counts.set(t, (counts.get(t) || 0) + 1);
    });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [problemsList]);

  const difficulties = ["All", "Easy", "Medium", "Hard"];

  const filteredProblems = problemsList.filter((prob) => {
    const q = searchTerm.trim().toLowerCase();
    const qNum = q.replace(/^#/, "");
    const matchesSearch =
      !q ||
      String(prob.srNo ?? "").toLowerCase() === qNum ||
      String(prob.srNo ?? "").toLowerCase().includes(qNum) ||
      prob.title.toLowerCase().includes(q) ||
      prob.topic.toLowerCase().includes(q);
    const matchesDiff = selectedDifficulty === "All" || prob.difficulty === selectedDifficulty;
    const matchesTopic = selectedTopic === "All" || prob.topic === selectedTopic;
    const matchesStatus =
      statusFilter === "All" ||
      (statusFilter === "Solved" && prob.solved) ||
      (statusFilter === "Unsolved" && !prob.solved);
    return matchesSearch && matchesDiff && matchesTopic && matchesStatus;
  });

  const totalProblemsCount = problemsList.length;
  const solvedCount = problemsList.filter((p) => p.solved).length;
  const completionRate = totalProblemsCount > 0 ? Math.round((solvedCount / totalProblemsCount) * 100) : 0;

  const easyProblems = problemsList.filter((p) => p.difficulty === "Easy");
  const easySolved = easyProblems.filter((p) => p.solved).length;
  const mediumProblems = problemsList.filter((p) => p.difficulty === "Medium");
  const mediumSolved = mediumProblems.filter((p) => p.solved).length;
  const hardProblems = problemsList.filter((p) => p.difficulty === "Hard");
  const hardSolved = hardProblems.filter((p) => p.solved).length;

  // Calendar grid for calCursor
  const calendarDays = useMemo(() => {
    const { year, month } = calCursor;
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDow; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ day: d, iso });
    }
    return cells;
  }, [calCursor]);

  const monthLabel = useMemo(() => {
    return new Date(calCursor.year, calCursor.month, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
  }, [calCursor]);

  const shiftMonth = (delta) => {
    setCalCursor((prev) => {
      const dt = new Date(prev.year, prev.month + delta, 1);
      return { year: dt.getFullYear(), month: dt.getMonth() };
    });
  };

  const launchProblem = async (prob, isRetake = false) => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
    } catch {}
    navigate(`/student/coding-platform/practice-${prob.id}`, {
      state: {
        task: { ...prob, isExpired: false, ...(isRetake ? { retakeAvailable: true } : {}) },
        source: "practice",
        ...(isRetake ? { isRetake: true } : {}),
        enterFullscreen: true,
      },
    });
  };

  return (
    <div className="student-page-inner stack-6">
      <div className="student-header-box">
        <span className="student-header-eyebrow">C2C TRAINING PROGRAM</span>
        <h2 className="student-header-title">
          <Terminal size={24} style={{ color: "#2563eb", flexShrink: 0, marginRight: "10px" }} />
          <span>Coding Practice &amp; Daily Challenges</span>
        </h2>
        <p className="student-header-desc">
          Solve daily coding tasks, maintain your daily streak, and master Data Structures &amp; Algorithms.
        </p>
      </div>

      {/* LeetCode-style 2-Column Workspace */}
      <div className="lc-layout-grid">
        {/* LEFT MAIN COLUMN */}
        <div className="lc-main-col">
          {/* Search & Filter Toolbar */}
          <div className="practice-controls-card">
            <div className="lc-toolbar-top">
              <div className="search-input-wrapper" style={{ flex: 1, minWidth: "220px" }}>
                <Search size={18} className="search-icon" />
                <input
                  type="text"
                  placeholder="Search by Sr. No., title, or topic..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="search-input"
                />
                {searchTerm && (
                  <button
                    type="button"
                    className="search-clear-btn"
                    onClick={() => setSearchTerm("")}
                    title="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="lc-solved-counter">
                <CheckCircle2 size={15} color="#16a34a" />
                <span>
                  <strong>{solvedCount}</strong> / {totalProblemsCount} Solved ({completionRate}%)
                </span>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                gap: "12px",
                alignItems: "end",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                <span className="filter-label">Topic</span>
                <CustomSelect
                  value={selectedTopic}
                  onChange={(val) => setSelectedTopic(val)}
                  options={[
                    { value: "All", label: `All Topics (${totalProblemsCount})` },
                    ...topicCounts.map(([topicName, cnt]) => ({
                      value: topicName,
                      label: `${topicName} (${cnt})`,
                    })),
                  ]}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                <span className="filter-label">Difficulty</span>
                <CustomSelect
                  value={selectedDifficulty}
                  onChange={(val) => setSelectedDifficulty(val)}
                  options={difficulties.map((diff) => ({
                    value: diff,
                    label: diff === "All" ? "All Difficulties" : diff,
                  }))}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                <span className="filter-label">Status</span>
                <CustomSelect
                  value={statusFilter}
                  onChange={(val) => setStatusFilter(val)}
                  options={[
                    { value: "All", label: "All Statuses" },
                    { value: "Solved", label: "Solved" },
                    { value: "Unsolved", label: "Unsolved" },
                  ]}
                />
              </div>
            </div>
          </div>

          {/* Pinned Daily Task Card (for Selected Calendar Date or Today) */}
          {selectedDailyProblem && (
            <div className="lc-daily-task-banner">
              <div className="lc-daily-left">
                <div className="lc-daily-badge">
                  <CalendarIcon size={13} />
                  <span>{selectedDate === todayIso ? "Today's Daily Task" : `Daily Task (${selectedDate})`}</span>
                </div>
                <div className="lc-daily-title">{selectedDailyProblem.srNo}. {selectedDailyProblem.title}</div>
                <div className="lc-daily-meta">
                  <span className="topic-badge">{selectedDailyProblem.topic}</span>
                  <span className={`diff-badge diff-${selectedDailyProblem.difficulty.toLowerCase()}`}>
                    {selectedDailyProblem.difficulty}
                  </span>
                  <span className="lc-daily-pts">+{selectedDailyProblem.points} XP</span>
                  {selectedDailyProblem.solved && (
                    <span className="pp-status-badge solved">
                      <CheckCircle2 size={12} /> Solved
                    </span>
                  )}
                </div>
              </div>
              <Button
                size="sm"
                className="solve-btn"
                onClick={() => launchProblem(selectedDailyProblem)}
              >
                <Terminal size={14} />
                <span>{selectedDailyProblem.solved ? "Review Daily" : "Solve Daily"}</span>
              </Button>
            </div>
          )}

          {/* Problems Table */}
          <div id="problems-table-section" className="problems-table-card">
            <div className="table-header-info">
              <h3>Problems ({filteredProblems.length})</h3>
              <span className="table-sub">Click Solve to launch the compiler &amp; keep your streak alive</span>
            </div>

            <div className="problems-table-wrapper">
              <table className="problems-table">
                <thead>
                  <tr>
                    <th style={{ width: 42 }}></th>
                    <th>Title</th>
                    <th>Topic</th>
                    <th>Difficulty</th>
                    <th>Status &amp; Marks</th>
                    <th className="pp-th-action">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProblems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="pp-empty-cell">
                        No practice problems found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredProblems.map((prob) => {
                      const isSolved = prob.solved || prob.solveStatus === "Solved";
                      const isPartial = prob.solveStatus === "Partial";
                      const hasAttempted = prob.solveStatus === "Attempted";
                      const attemptsUsed = prob.attemptsCount || 0;
                      const btnLabel = isSolved ? "Review" : "Solve";

                      return (
                        <tr key={prob.id} className="problem-row">
                          <td style={{ textAlign: "center" }}>
                            {isSolved ? (
                              <CheckCircle2 size={17} color="#16a34a" />
                            ) : (
                              <Circle size={16} color="#cbd5e1" />
                            )}
                          </td>
                          <td>
                            <div className="prob-title-box">
                              <Link
                                to={`/student/coding-platform/practice-${prob.id}`}
                                state={{ task: { ...prob, isExpired: false }, source: "practice", enterFullscreen: true }}
                                className="prob-title-link"
                                onClick={async () => {
                                  try {
                                    if (!document.fullscreenElement) {
                                      await document.documentElement.requestFullscreen?.();
                                    }
                                  } catch {}
                                }}
                              >
                                {prob.srNo}. {prob.title}
                              </Link>
                              {prob.dailyDate && (
                                <span className="lc-row-daily-tag">
                                  <CalendarIcon size={10} /> Daily ({prob.dailyDate})
                                </span>
                              )}
                              {prob.retakeAvailable && (
                                <span
                                  style={{
                                    fontSize: "10.5px",
                                    fontWeight: 700,
                                    backgroundColor: "#fef3c7",
                                    color: "#b45309",
                                    border: "1px solid #fde68a",
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                  }}
                                >
                                  <RotateCcw size={10} /> Retake Available
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <span className="topic-badge">{prob.topic}</span>
                          </td>
                          <td>
                            <span className={`diff-badge diff-${prob.difficulty.toLowerCase()}`}>
                              {prob.difficulty}
                            </span>
                          </td>
                          <td>
                            <div className="pp-status-col">
                              {isSolved ? (
                                <span className="pp-status-badge solved">
                                  <CheckCircle2 size={13} />{" "}
                                  {prob.scoreObtained != null ? `${prob.scoreObtained}/${prob.points} pts` : `${prob.points}/${prob.points} pts`}
                                </span>
                              ) : isPartial ? (
                                <span className="pp-status-badge partial">
                                  <AlertCircle size={12} /> Partial •{" "}
                                  {prob.scoreObtained != null ? `${prob.scoreObtained}/${prob.points} pts` : "Partial"}
                                </span>
                              ) : hasAttempted ? (
                                <span className="pp-status-badge attempted">
                                  Attempted • 0/{prob.points} pts
                                </span>
                              ) : (
                                <span className="pp-status-badge unsolved">
                                  Unsolved ({prob.points} pts)
                                </span>
                              )}

                              <span className={`pp-attempts-pill ${attemptsUsed > 0 ? "active" : "empty"}`}>
                                {attemptsUsed} {attemptsUsed === 1 ? "attempt" : "attempts"}
                              </span>
                            </div>
                          </td>
                          <td className="pp-td-action">
                            {prob.retakeAvailable ? (
                              <Button
                                size="sm"
                                className="solve-btn"
                                onClick={() => launchProblem(prob, true)}
                                style={{ background: "#4f46e5", color: "#ffffff", borderColor: "#4338ca", fontWeight: 700 }}
                              >
                                <RotateCcw size={14} /> Start Retake
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                className="solve-btn"
                                onClick={() => launchProblem(prob)}
                              >
                                <Terminal size={14} /> {btnLabel}
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* RIGHT SIDEBAR COLUMN (Daily Streak + Calendar + Difficulty Breakdown) */}
        <aside className="lc-sidebar-col">
          {/* Daily Streak Card */}
          <div className="lc-side-card lc-streak-card">
            <div className="lc-streak-top">
              <div className="lc-streak-icon-wrap">
                <Flame size={22} />
              </div>
              <div>
                <div className="lc-streak-value">{streakInfo.current} Day{streakInfo.current === 1 ? "" : "s"}</div>
                <div className="lc-streak-label">Current Daily Streak</div>
              </div>
            </div>
            <div className="lc-streak-footer">
              <div className="lc-streak-stat">
                <Trophy size={14} color="#d97706" />
                <span>Longest: <strong>{streakInfo.longest}d</strong></span>
              </div>
              <span className={`lc-checkin-pill ${streakInfo.solvedToday ? "done" : "pending"}`}>
                {streakInfo.solvedToday ? "Solved Today" : "Not Solved Today"}
              </span>
            </div>
          </div>

          {/* Interactive Monthly Calendar (like LeetCode) */}
          <div className="lc-side-card lc-calendar-card">
            <div className="lc-cal-header">
              <div>
                <div className="lc-cal-title">{monthLabel}</div>
                <div className="lc-cal-sub">Click a date to view its Daily Task</div>
              </div>
              <div className="lc-cal-nav">
                <button type="button" onClick={() => shiftMonth(-1)} title="Previous Month">
                  <ChevronLeft size={16} />
                </button>
                <button type="button" onClick={() => shiftMonth(1)} title="Next Month">
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            <div className="lc-cal-weekdays">
              {WEEKDAYS.map((w, i) => (
                <span key={i}>{w}</span>
              ))}
            </div>

            <div className="lc-cal-days">
              {calendarDays.map((cell, idx) => {
                if (!cell) return <span key={`empty-${idx}`} className="lc-cal-empty" />;
                const isSolvedDay = solvedDateSet.has(cell.iso);
                const dailyProb = getDailyProblemForDate(cell.iso);
                const hasDailyTask = Boolean(dailyProb);
                const isToday = cell.iso === todayIso;
                const isSelected = cell.iso === selectedDate;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDate(cell.iso)}
                    className={[
                      "lc-cal-day",
                      isSolvedDay ? "solved" : "",
                      hasDailyTask ? "has-task" : "",
                      isToday ? "today" : "",
                      isSelected ? "selected" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    title={
                      dailyProb
                        ? `Daily Task: ${dailyProb.srNo}. ${dailyProb.title}`
                        : isSolvedDay
                        ? "Solved a problem on this day"
                        : cell.iso
                    }
                  >
                    <span>{cell.day}</span>
                    {hasDailyTask && <i className="lc-cal-dot" />}
                  </button>
                );
              })}
            </div>

            <div className="lc-cal-legend">
              <span><i className="dot-solved" /> Solved</span>
              <span><i className="dot-task" /> Daily Task</span>
              <span><i className="dot-today" /> Today</span>
            </div>
          </div>

          {/* Difficulty Progress Card */}
          <div className="lc-side-card lc-diff-card">
            <div className="lc-diff-header">
              <Code2 size={16} color="#2563eb" />
              <span>Progress Breakdown</span>
            </div>
            <div className="lc-diff-rows">
              <div className="lc-diff-row">
                <span className="lc-diff-name easy">Easy</span>
                <span className="lc-diff-nums">
                  <strong>{easySolved}</strong> / {easyProblems.length}
                </span>
              </div>
              <div className="lc-diff-row">
                <span className="lc-diff-name medium">Medium</span>
                <span className="lc-diff-nums">
                  <strong>{mediumSolved}</strong> / {mediumProblems.length}
                </span>
              </div>
              <div className="lc-diff-row">
                <span className="lc-diff-name hard">Hard</span>
                <span className="lc-diff-nums">
                  <strong>{hardSolved}</strong> / {hardProblems.length}
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
