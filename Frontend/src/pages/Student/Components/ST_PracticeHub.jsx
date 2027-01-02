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
  Layers,
  Target,
  ArrowRight,
  ArrowLeft,
  Briefcase,
  Database,
  Award,
} from "lucide-react";
import { Link, useNavigate, useLocation, useParams } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import CustomSelect from "../../../components/ui/CustomSelect";
import ST_PlanItemsView from "./ST_PlanItemsView";
import "../Styles/ST_PracticeHub.css";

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
  const location = useLocation();
  const { planId: routePlanId } = useParams();
  const todayIso = getLocalTodayISO();

  const [viewMode, setViewMode] = useState(() =>
    routePlanId || location.state?.viewMode === "problems" ? "problems" : "hub"
  ); // "hub" | "problems" | "planItems"
  const [activeNonCodingPlan, setActiveNonCodingPlan] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDifficulty, setSelectedDifficulty] = useState("All");
  const [selectedTopic, setSelectedTopic] = useState("All");
  const [selectedStudyPlan, setSelectedStudyPlan] = useState(() =>
    location.state?.studyPlanId ? String(location.state.studyPlanId) : "All"
  );
  const [selectedCompany, setSelectedCompany] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [problemsList, setProblemsList] = useState([]);
  const [studyPlans, setStudyPlans] = useState([]);
  const [streakInfo, setStreakInfo] = useState({
    current: 0,
    longest: 0,
    solvedDates: [],
    solvedToday: false,
    solvedByDate: {},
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
        const rawPlans = Array.isArray(res?.studyPlans) ? res.studyPlans : [];
        setStudyPlans(rawPlans);
        if (res?.streak) {
          setStreakInfo({
            current: Number(res.streak.current || 0),
            longest: Number(res.streak.longest || 0),
            solvedDates: Array.isArray(res.streak.solvedDates) ? res.streak.solvedDates : [],
            solvedToday: Boolean(res.streak.solvedToday),
            solvedByDate: res.streak.solvedByDate && typeof res.streak.solvedByDate === "object" ? res.streak.solvedByDate : {},
          });
        }
        const mapped = rawList.map((p) => ({
          id: p.id,
          srNo: p.srNo ?? p.sr_no ?? p.id,
          studyPlanId: p.studyPlanId ?? p.study_plan_id ?? null,
          studyPlanTitle: p.studyPlanTitle || p.study_plan_title || "Practice Problems",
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
  }, [viewMode]);

  useEffect(() => {
    if (!routePlanId) {
      if (location.state?.viewMode !== "problems") {
        setActiveNonCodingPlan(null);
        setViewMode("hub");
      }
      return;
    }
    const matched = studyPlans.find((sp) => String(sp.id) === String(routePlanId));
    if (matched) {
      if (matched.planType && matched.planType !== "coding") {
        setActiveNonCodingPlan(matched);
        setViewMode("planItems");
      } else {
        setActiveNonCodingPlan(null);
        setSelectedStudyPlan(String(matched.id));
        setViewMode("problems");
      }
    }
  }, [routePlanId, studyPlans, location.state]);

  const solvedDateSet = useMemo(() => new Set(streakInfo.solvedDates || []), [streakInfo.solvedDates]);

  const earliestSolvedDate = useMemo(() => {
    const sorted = [...(streakInfo.solvedDates || [])].sort();
    return sorted[0] || null;
  }, [streakInfo.solvedDates]);

  const selectedDateSolvedProblems = useMemo(() => {
    const ids = streakInfo.solvedByDate?.[selectedDate] || [];
    if (!Array.isArray(ids) || ids.length === 0) return [];
    const idSet = new Set(ids.map(Number));
    return problemsList.filter((p) => idSet.has(Number(p.id)));
  }, [streakInfo.solvedByDate, selectedDate, problemsList]);

  const isSelectedBrokenStreak = useMemo(() => {
    if (!selectedDate || selectedDate >= todayIso) return false;
    if (solvedDateSet.has(selectedDate)) return false;
    return Boolean(earliestSolvedDate && selectedDate >= earliestSolvedDate);
  }, [selectedDate, todayIso, solvedDateSet, earliestSolvedDate]);

  // Topic counts just like LeetCode's top topic bar
  const topicCounts = useMemo(() => {
    const counts = new Map();
    problemsList.forEach((p) => {
      const t = p.topic || "General DSA";
      counts.set(t, (counts.get(t) || 0) + 1);
    });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [problemsList]);

  // Company tags for Interview Questions bar
  const companyCounts = useMemo(() => {
    const counts = new Map();
    problemsList.forEach((p) => {
      (p.companies || []).forEach((c) => {
        const clean = String(c || "").trim();
        if (clean && clean.toLowerCase() !== "core dsa") {
          counts.set(clean, (counts.get(clean) || 0) + 1);
        }
      });
    });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [problemsList]);

  const featuredStudyPlans = useMemo(() => {
    return studyPlans.filter((sp) => sp.isFeatured);
  }, [studyPlans]);

  const ongoingPlans = useMemo(() => {
    return studyPlans
      .map((plan) => {
        const isCoding = (plan.planType || "coding") === "coding";
        if (isCoding) {
          const planProbs = problemsList.filter((p) => String(p.studyPlanId || "") === String(plan.id));
          const started = planProbs.some(
            (p) =>
              p.solved ||
              (p.attemptsCount || 0) > 0 ||
              p.solveStatus === "Solved" ||
              p.solveStatus === "Partial" ||
              p.solveStatus === "Attempted"
          );
          if (!started) return null;
          const done = planProbs.filter((p) => p.solved).length;
          const total = planProbs.length;
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;
          return { plan, done, total, pct, unit: "Solved" };
        }
        const started = Number(plan.startedCount || 0) > 0;
        if (!started) return null;
        const done = Number(plan.masteredCount || 0);
        const total = Number(plan.totalItems || 0);
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        return { plan, done, total, pct, unit: "Mastered" };
      })
      .filter(Boolean);
  }, [studyPlans, problemsList]);

  const barStudyPlans = useMemo(
    () => studyPlans.filter((sp) => !sp.isFeatured),
    [studyPlans]
  );

  const interviewPlan = useMemo(
    () => studyPlans.find((sp) => /interview/i.test(sp.title || "")) || null,
    [studyPlans]
  );

  const renderPlanIcon = (iconName, size = 86) => {
    const props = { size, strokeWidth: 1.6 };
    switch (iconName) {
      case "Briefcase": return <Briefcase {...props} />;
      case "Target": return <Target {...props} />;
      case "Database": return <Database {...props} />;
      case "Layers": return <Layers {...props} />;
      case "Award": return <Award {...props} />;
      default: return <Code2 {...props} />;
    }
  };

  const difficulties = ["All", "Easy", "Medium", "Hard"];
  const [selectedSection, setSelectedSection] = useState("All");
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 15;

  const getProblemSection = (prob) => {
    const lang = String(prob?.language || "").toLowerCase();
    const topic = String(prob?.topic || "").toLowerCase();
    if (
      lang.includes("sql") ||
      /\b(sql|mysql|database|dbms)\b/.test(topic) ||
      (!lang.includes("java") && /\b(query|queries|joins?|table)\b/.test(topic))
    ) {
      return "MySQL & SQL";
    }
    if (/\b(dsa|data structure|algorithm|linked list|binary tree|bst|tree|graph|dp|dynamic programming|recursion|sorting|searching|stack|queue|heap|hash|greedy|backtracking|trie|sliding window|two pointer)\b/.test(topic)) {
      return "DSA";
    }
    if (/\b(oop|oops|object|objects|class|classes|constructor|constructors|inheritance|polymorphism|encapsulation|abstraction|interface|interfaces|package|packages)\b/.test(topic)) {
      return "OOPs";
    }
    if (lang.includes("java") && !lang.includes("script")) {
      return "Java";
    }
    if (lang.includes("py")) {
      return "Python";
    }
    if (lang.includes("c++") || lang.includes("cpp") || lang === "c") {
      return "C / C++";
    }
    if (lang.includes("node") || lang.includes("js") || lang.includes("script")) {
      return "JavaScript";
    }
    if (/\b(java|multithread|thread|threads|exception|loop|loops|operator|operators|variable|variables|array|arrays|string|strings)\b/.test(topic)) {
      return "Java";
    }
    if (/\b(python)\b/.test(topic)) {
      return "Python";
    }
    return "General Coding";
  };

  const sectionDefinitions = [
    { key: "Java", label: "Java", icon: "Code2" },
    { key: "OOPs", label: "OOPs", icon: "Layers" },
    { key: "DSA", label: "DSA", icon: "Layers" },
    { key: "MySQL & SQL", label: "MySQL & SQL", icon: "Database" },
    { key: "Python", label: "Python", icon: "Code2" },
    { key: "C / C++", label: "C / C++", icon: "Code2" },
    { key: "JavaScript", label: "JavaScript", icon: "Code2" },
    { key: "General Coding", label: "General Coding", icon: "Target" },
  ];

  const sectionCards = sectionDefinitions
    .map((sec) => {
      const items = problemsList.filter((p) => getProblemSection(p) === sec.key);
      const solved = items.filter((p) => p.solved).length;
      return { ...sec, total: items.length, solved };
    })
    .filter((sec) => sec.total > 0);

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
    const matchesSection = selectedSection === "All" || getProblemSection(prob) === selectedSection;
    const matchesPlan =
      selectedStudyPlan === "All" ||
      String(prob.studyPlanId || "") === String(selectedStudyPlan);
    const matchesCompany =
      selectedCompany === "All" ||
      (prob.companies || []).some((c) => c.toLowerCase() === selectedCompany.toLowerCase());
    const matchesStatus =
      statusFilter === "All" ||
      (statusFilter === "Solved" && prob.solved) ||
      (statusFilter === "Unsolved" && !prob.solved);
    return matchesSearch && matchesDiff && matchesTopic && matchesSection && matchesPlan && matchesCompany && matchesStatus;
  });

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedDifficulty, selectedTopic, selectedSection, selectedStudyPlan, selectedCompany, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredProblems.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedProblems = filteredProblems.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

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

  const openPlan = (plan, isDefaultFallback = false) => {
    if (!isDefaultFallback && plan?.id) {
      setSelectedTopic("All");
      setSelectedDifficulty("All");
      setSelectedCompany("All");
      setStatusFilter("All");
      navigate(`/student/practice/plan/${plan.id}`);
      return;
    }
    setActiveNonCodingPlan(null);
    setSelectedStudyPlan("All");
    setSelectedTopic("All");
    setSelectedDifficulty("All");
    setSelectedCompany("All");
    setStatusFilter("All");
    setViewMode("problems");
  };

  return (
    <div className="student-page-inner stack-6">
      {viewMode === "planItems" && activeNonCodingPlan ? (
        <ST_PlanItemsView
          plan={activeNonCodingPlan}
          onBack={() => {
            setActiveNonCodingPlan(null);
            setViewMode("hub");
            navigate("/student/practice");
          }}
        />
      ) : viewMode === "hub" ? (
        <>
          <div className="student-header-box">
            <span className="student-header-eyebrow">C2C TRAINING PROGRAM</span>
            <h2 className="student-header-title">
              <Terminal size={24} style={{ color: "#2563eb", flexShrink: 0, marginRight: "10px" }} />
              <span>Practice Hub</span>
            </h2>
            <p className="student-header-desc">
              Choose a practice plan to solve problems, review questions, and build your daily streak.
            </p>
          </div>

          {/* Ongoing Section (only shown once student starts a plan) */}
          {ongoingPlans.length > 0 && (
            <div className="sp-section">
              <h3 className="sp-section-title sp-section-title--featured">Ongoing</h3>
              <div className="sp-ongoing-grid">
                {ongoingPlans.map(({ plan, done, total, pct, unit }) => (
                  <button
                    key={`ongoing-${plan.id}`}
                    type="button"
                    className="sp-ongoing-card"
                    onClick={() => openPlan(plan)}
                  >
                    <div className="sp-ongoing-top">
                      <div className={`sp-ongoing-icon sp-hero-theme-${plan.colorTheme || "blue"}`}>
                        {renderPlanIcon(plan.iconName, 20)}
                      </div>
                      <div className="sp-ongoing-info">
                        <div className="sp-ongoing-title">{plan.title}</div>
                        <div className="sp-ongoing-sub">
                          {done} / {total} {unit} ({pct}%)
                        </div>
                      </div>
                    </div>
                    <div className="sp-ongoing-bar-track">
                      <div className="sp-ongoing-bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Featured Section */}
          {featuredStudyPlans.length > 0 ? (
            <div className="sp-section">
              <h3 className="sp-section-title sp-section-title--featured">Featured</h3>
              <div className="sp-featured-grid">
                {featuredStudyPlans.map((plan) => {
                  const isNonCoding = plan.planType && plan.planType !== "coding";
                  const planProbs = problemsList.filter((p) => String(p.studyPlanId || "") === String(plan.id));
                  const planSolved = planProbs.filter((p) => p.solved).length;
                  const planPct = planProbs.length > 0 ? Math.round((planSolved / planProbs.length) * 100) : 0;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      className={`sp-featured-hero-card sp-hero-theme-${plan.colorTheme || "blue"}`}
                      onClick={() => openPlan(plan, false)}
                    >
                      <div className="sp-hero-top">
                        <div className="sp-hero-title">{plan.title}</div>
                        <div className="sp-hero-sub">
                          {plan.subtitle ? `${plan.subtitle} • ` : ""}
                          {isNonCoding
                            ? `${plan.totalItems || 0} Questions`
                            : `${planProbs.length} Problems • ${planSolved} Solved (${planPct}%)`}
                        </div>
                      </div>
                      <div className="sp-hero-graphic">
                        {renderPlanIcon(plan.iconName, 86)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : studyPlans.length === 0 ? (
            <div className="sp-section">
              <div
                style={{
                  padding: "36px 24px",
                  borderRadius: "14px",
                  border: "1px dashed #cbd5e1",
                  background: "#f8fafc",
                  textAlign: "center",
                  color: "#64748b",
                  fontSize: "14px",
                  fontWeight: 500,
                }}
              >
                No practice plans have been published yet. Plans created by your admin will appear here.
              </div>
            </div>
          ) : null}

          {/* Practice Sections (Java, MySQL, DSA, etc.) */}
          {sectionCards.length > 0 && (
            <div className="sp-section">
              <h3 className="sp-section-title">Practice Sections</h3>
              <div className="sp-compact-grid">
                {sectionCards.map((sec) => (
                  <button
                    key={sec.key}
                    type="button"
                    className="sp-compact-card"
                    onClick={() => {
                      setSelectedSection(sec.key);
                      setSelectedStudyPlan("All");
                      setSelectedTopic("All");
                      setSelectedDifficulty("All");
                      setStatusFilter("All");
                      setViewMode("problems");
                      navigate("/student/practice", { state: { viewMode: "problems" } });
                    }}
                  >
                    <div className="sp-compact-icon">
                      {renderPlanIcon(sec.icon, 18)}
                    </div>
                    <div className="sp-compact-info">
                      <div className="sp-compact-title">{sec.label}</div>
                      <div className="sp-compact-sub">{sec.solved} / {sec.total} Solved</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Difficulty Tracks Section */}
          {problemsList.length > 0 && (
            <div className="sp-section">
              <h3 className="sp-section-title">Difficulty Tracks</h3>
              <div className="sp-compact-grid">
                {[
                  { diff: "Easy", label: "Easy Foundation", total: easyProblems.length, solved: easySolved },
                  { diff: "Medium", label: "Medium Interview Prep", total: mediumProblems.length, solved: mediumSolved },
                  { diff: "Hard", label: "Hard Mastery", total: hardProblems.length, solved: hardSolved },
                ].map((item) => (
                  <button
                    key={item.diff}
                    type="button"
                    className="sp-compact-card"
                    onClick={() => {
                      setSelectedSection("All");
                      setSelectedStudyPlan("All");
                      setSelectedTopic("All");
                      setSelectedDifficulty(item.diff);
                      setStatusFilter("All");
                      setViewMode("problems");
                      navigate("/student/practice", { state: { viewMode: "problems" } });
                    }}
                  >
                    <div className={`sp-diff-dot sp-diff-${item.diff.toLowerCase()}`}>
                      {item.diff[0]}
                    </div>
                    <div className="sp-compact-info">
                      <div className="sp-compact-title">{item.label}</div>
                      <div className="sp-compact-sub">{item.solved} / {item.total} Solved</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="sp-plan-top-header">
            <div className="sp-plan-top-left">
              <button
                type="button"
                className="sp-icon-back-btn"
                title="Back to Study Plans"
                aria-label="Back to Study Plans"
                onClick={() => {
                  setSelectedSection("All");
                  setViewMode("hub");
                  navigate("/student/practice");
                }}
              >
                <ArrowLeft size={17} />
              </button>
              <div>
                <h2 className="student-header-title" style={{ margin: 0 }}>
                  <Terminal size={22} style={{ color: "#2563eb", flexShrink: 0, marginRight: "8px" }} />
                  <span>Coding Practice &amp; Daily Challenges</span>
                </h2>
                <p className="student-header-desc" style={{ marginTop: "3px" }}>
                  Solve daily coding tasks, maintain your daily streak, and master Data Structures &amp; Algorithms.
                </p>
              </div>
            </div>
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
              {studyPlans.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                  <span className="filter-label">Study Plan</span>
                  <CustomSelect
                    value={selectedStudyPlan}
                    onChange={(val) => setSelectedStudyPlan(val)}
                    options={[
                      { value: "All", label: "All Study Plans" },
                      ...studyPlans.map((sp) => ({
                        value: String(sp.id),
                        label: sp.title,
                      })),
                    ]}
                  />
                </div>
              )}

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

          {/* Selected Calendar Date Streak Activity Banner */}
          {selectedDateSolvedProblems.length > 0 ? (
            <div className="lc-daily-task-banner">
              <div className="lc-daily-left">
                <div className="lc-daily-badge" style={{ background: "#dcfce7", color: "#15803d" }}>
                  <CheckCircle2 size={13} />
                  <span>Solved on {selectedDate === todayIso ? `Today (${selectedDate})` : selectedDate}</span>
                </div>
                <div className="lc-daily-title">
                  {selectedDateSolvedProblems.map((p) => `${p.srNo}. ${p.title}`).join(" • ")}
                </div>
                <div className="lc-daily-meta">
                  <span className="topic-badge">{selectedDateSolvedProblems[0].topic}</span>
                  <span className={`diff-badge diff-${selectedDateSolvedProblems[0].difficulty.toLowerCase()}`}>
                    {selectedDateSolvedProblems[0].difficulty}
                  </span>
                  <span className="lc-daily-pts">+{selectedDateSolvedProblems[0].points} XP</span>
                </div>
              </div>
              <Button
                size="sm"
                className="solve-btn"
                onClick={() => launchProblem(selectedDateSolvedProblems[0])}
              >
                <Terminal size={14} />
                <span>Review</span>
              </Button>
            </div>
          ) : selectedDate === todayIso ? (
            <div className="lc-daily-task-banner">
              <div className="lc-daily-left">
                <div className="lc-daily-badge">
                  <CalendarIcon size={13} />
                  <span>Today ({todayIso}) • Streak Pending</span>
                </div>
                <div className="lc-daily-title" style={{ fontSize: "14px", fontWeight: 600 }}>
                  Solve any problem below to complete today&apos;s streak and turn the dot green.
                </div>
              </div>
            </div>
          ) : isSelectedBrokenStreak ? (
            <div className="lc-daily-task-banner" style={{ borderColor: "#fecaca", background: "#fef2f2" }}>
              <div className="lc-daily-left">
                <div className="lc-daily-badge" style={{ background: "#fee2e2", color: "#b91c1c" }}>
                  <AlertCircle size={13} />
                  <span>Streak Broken ({selectedDate})</span>
                </div>
                <div className="lc-daily-title" style={{ fontSize: "14px", fontWeight: 600, color: "#7f1d1d" }}>
                  No problem was solved on {selectedDate}.
                </div>
              </div>
            </div>
          ) : null}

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
                    <th style={{ width: 36 }}></th>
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
                    paginatedProblems.map((prob) => {
                      const isSolved = prob.solved || prob.solveStatus === "Solved";
                      const isPartial = prob.solveStatus === "Partial";
                      const hasAttempted = prob.solveStatus === "Attempted";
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
                            <span className="topic-badge" title={prob.topic}>{prob.topic}</span>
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
            {filteredProblems.length > ITEMS_PER_PAGE && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "12px",
                  padding: "14px 18px",
                  borderTop: "1px solid #e2e8f0",
                  background: "#f8fafc",
                }}
              >
                <span style={{ fontSize: "13px", color: "#64748b", fontWeight: 500 }}>
                  Showing {(safePage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(safePage * ITEMS_PER_PAGE, filteredProblems.length)} of {filteredProblems.length} problems
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      background: safePage <= 1 ? "#f1f5f9" : "#ffffff",
                      color: safePage <= 1 ? "#94a3b8" : "#334155",
                      fontSize: "13px",
                      fontWeight: 600,
                      cursor: safePage <= 1 ? "not-allowed" : "pointer",
                    }}
                  >
                    Previous
                  </button>
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setCurrentPage(pageNum)}
                      style={{
                        minWidth: "34px",
                        height: "34px",
                        padding: "0 8px",
                        borderRadius: "8px",
                        border: pageNum === safePage ? "1px solid #2563eb" : "1px solid #cbd5e1",
                        background: pageNum === safePage ? "#2563eb" : "#ffffff",
                        color: pageNum === safePage ? "#ffffff" : "#334155",
                        fontSize: "13px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {pageNum}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      background: safePage >= totalPages ? "#f1f5f9" : "#ffffff",
                      color: safePage >= totalPages ? "#94a3b8" : "#334155",
                      fontSize: "13px",
                      fontWeight: 600,
                      cursor: safePage >= totalPages ? "not-allowed" : "pointer",
                    }}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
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
                <div className="lc-cal-sub">Click a date to view streak activity</div>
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
                const isToday = cell.iso === todayIso;
                const isBrokenDay =
                  !isSolvedDay &&
                  cell.iso < todayIso &&
                  Boolean(earliestSolvedDate && cell.iso >= earliestSolvedDate);
                const isSelected = cell.iso === selectedDate;
                const dotColorClass = isSolvedDay
                  ? "lc-cal-dot--green"
                  : isToday
                  ? "lc-cal-dot--blue"
                  : isBrokenDay
                  ? "lc-cal-dot--red"
                  : "";
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDate(cell.iso)}
                    className={[
                      "lc-cal-day",
                      isSolvedDay ? "solved" : "",
                      isBrokenDay ? "broken" : "",
                      isToday ? "today" : "",
                      isSelected ? "selected" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    title={
                      isSolvedDay
                        ? `Solved on ${cell.iso} — click to view`
                        : isToday
                        ? "Today — solve a problem to turn green"
                        : isBrokenDay
                        ? `Streak broken on ${cell.iso}`
                        : cell.iso
                    }
                  >
                    <span>{cell.day}</span>
                    {dotColorClass && <i className={`lc-cal-dot ${dotColorClass}`} />}
                  </button>
                );
              })}
            </div>

            <div className="lc-cal-legend">
              <span><i className="dot-solved" /> Solved</span>
              <span><i className="dot-task" /> Today</span>
              <span><i className="dot-broken" /> Broken</span>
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
        </>
      )}
    </div>
  );
}
