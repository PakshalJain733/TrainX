import React, { useState, useEffect } from "react";
import { Users, TrendingUp, AlertTriangle, ChevronRight, Search, BarChart3, Code2, MessageSquare, CalendarCheck, Target, CheckCircle2, BookOpen, XCircle, RefreshCw, ArrowUpRight, ArrowDownRight, Filter, Eye, Sparkles, LineChart, AlertCircle, RotateCcw } from "lucide-react";
import { apiFetch } from "../../../utils/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../../../components/ui/Card";
import { Badge } from "../../../components/ui/Badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../../components/ui/Tabs";
import CustomSelect from "../../../components/ui/CustomSelect";
import "../Styles/MN_Performance.css";

// ── Default fallback data ──────────────────────────────────────────────────
const defaultStudents = [];

// ── Helper: status color ────────────────────────────────────────────────────
function statusStyle(score) {
  if (score >= 85) return { color: "#10b981", bg: "rgba(16,185,129,0.1)" };
  if (score >= 70) return { color: "#3b82f6", bg: "rgba(59,130,246,0.1)" };
  if (score >= 55) return { color: "#f59e0b", bg: "rgba(245,158,11,0.1)" };
  return { color: "#ef4444", bg: "rgba(239,68,68,0.1)" };
}

// ── Mini bar ───────────────────────────────────────────────────────────────
function MiniBar({ value, target = 70 }) {
  const isWeak = value < target;
  const color = isWeak ? "#ef4444" : "#10b981";
  return (
    <div className="mentor-perf-score-bar-cell">
      <span className="mentor-perf-score-num" style={{ color }}>{value}%</span>
      <div className="mentor-perf-mini-bar-bg">
        <div className="mentor-perf-mini-bar-fill" style={{ width: `${value}%`, background: color }} />
      </div>
    </div>
  );
}

// ── Student Detail Panel ───────────────────────────────────────────────────
function StudentDetailPanel({ student, onClose }) {
  if (!student) return null;
  const overallVal = student.overallScore ?? 0;
  const { color: oc, bg: obg } = statusStyle(overallVal);
  const fmtPct = (val) => (val !== null && val !== undefined && Number.isFinite(Number(val)) ? `${val}%` : "0%");
  const numPct = (val) => (val !== null && val !== undefined && Number.isFinite(Number(val)) ? Math.min(100, Math.max(0, Number(val))) : 0);
  const subParts = [student.department, student.batch || "No Batch"].filter(Boolean);
  const initials = String(student.name || "S").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "S";

  const kpis = [
    {
      label: "Overall Score",
      value: fmtPct(student.overallScore),
      pct: numPct(student.overallScore),
      color: oc,
      sub: student.status || "Good"
    },
    {
      label: "Assessment",
      value: fmtPct(student.assessment),
      pct: numPct(student.assessment),
      color: "#4f46e5",
      sub: `${student.assessmentAttempts || 0} attempts`
    },
    {
      label: "Coding",
      value: fmtPct(student.coding),
      pct: numPct(student.coding),
      color: "#0284c7",
      sub: `${student.codingSubmissions || 0} submissions`
    },
    {
      label: "Interview",
      value: fmtPct(student.interview),
      pct: numPct(student.interview),
      color: "#7c3aed",
      sub: `${student.interviewSessions || 0} sessions`
    },
    {
      label: "Attendance",
      value: fmtPct(student.attendance),
      pct: numPct(student.attendance),
      color: numPct(student.attendance) >= 75 ? "#16a34a" : "#d97706",
      sub: `${student.attendancePresent || 0}/${student.attendanceSessions || 0} present`
    },
    ...(student.milestone !== null && student.milestone !== undefined
      ? [{ label: "Milestone", value: fmtPct(student.milestone), pct: numPct(student.milestone), color: "#059669", sub: "Roadmap progress" }]
      : []),
  ];

  return (
    <div className="mentor-perf-detail-panel">
      <div className="mentor-perf-panel-header">
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div style={{
            width: "46px",
            height: "46px",
            borderRadius: "12px",
            background: "#eef2ff",
            color: "#4f46e5",
            fontWeight: 800,
            fontSize: "16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0
          }}>
            {initials}
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <h3 className="mentor-perf-panel-title" style={{ margin: 0 }}>{student.name}</h3>
              {student.rollNo && (
                <span style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: "6px",
                  background: "#f1f5f9",
                  color: "#475569",
                  fontFamily: "monospace"
                }}>
                  {student.rollNo}
                </span>
              )}
              {student.status && (
                <span style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  padding: "2px 9px",
                  borderRadius: "9999px",
                  background: obg,
                  color: oc
                }}>
                  {student.status}
                </span>
              )}
            </div>
            <p className="mentor-perf-panel-sub" style={{ marginTop: "3px" }}>{subParts.join(" · ")}</p>
          </div>
        </div>
        <button className="mentor-perf-panel-close" onClick={onClose}>← Back to List</button>
      </div>

      {/* KPI Grid */}
      <div className="mentor-perf-detail-grid">
        {kpis.map((k, i) => (
          <div key={i} className="mentor-perf-detail-kpi" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <span className="mentor-perf-detail-kpi-label">{k.label}</span>
            <span className="mentor-perf-detail-kpi-val" style={{ color: k.color || "#0f172a" }}>{k.value}</span>
            <div style={{ width: "100%", height: "5px", borderRadius: "9999px", background: "#e2e8f0", overflow: "hidden" }}>
              <div style={{ width: `${k.pct}%`, height: "100%", borderRadius: "9999px", background: k.color || "#4f46e5", transition: "width 0.3s ease" }} />
            </div>
            <span style={{ fontSize: "11px", color: "#64748b", fontWeight: 500 }}>{k.sub}</span>
          </div>
        ))}
      </div>

      {/* Weak Areas */}
      <div className="mentor-perf-section-wrap">
        <h4 className="mentor-perf-section-title">
          <AlertTriangle size={16} color="#f59e0b" /> Weak Areas
        </h4>
        {(!student.weakAreas || student.weakAreas.length === 0) ? (
          <div className="mentor-perf-no-weak">
            <CheckCircle2 size={16} /> No weak areas detected — student is on track!
          </div>
        ) : (
          <div className="mentor-perf-weak-list">
            {student.weakAreas.map((w, i) => {
              const areaLabel = w.area || w.skill || w.name || "Skill Area";
              const gap = Math.max(0, Number(w.target || 0) - Number(w.score || 0));
              return (
                <div key={i} className="mentor-perf-weak-item" style={{ justifyContent: "space-between", gap: "12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <AlertTriangle size={15} color="#ef4444" style={{ flexShrink: 0 }} />
                    <span className="mentor-perf-weak-item-name" style={{ fontWeight: 700, color: "#991b1b" }}>
                      {areaLabel}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span className="mentor-perf-weak-item-score" style={{ fontWeight: 700 }}>{w.score}%</span>
                    <span className="mentor-perf-weak-target">Target: {w.target}%</span>
                    {gap > 0 && (
                      <span style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "9999px",
                        background: "#fee2e2",
                        color: "#b91c1c"
                      }}>
                        -{gap}% gap
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recommendations */}
      <div>
        <h4 className="mentor-perf-section-title">
          <BookOpen size={16} color="#4f46e5" /> Recommendations
        </h4>
        <div className="mentor-perf-recs-grid">
          {(!student.recommendations || student.recommendations.length === 0) ? (
            <div className="mentor-perf-rec-item">Maintain regular practice and attend upcoming milestone reviews.</div>
          ) : (
            student.recommendations.map((r, i) => (
              <div key={i} className="mentor-perf-rec-item">
                <ChevronRight size={14} className="mentor-perf-rec-icon" />
                {r}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main Component ──────────────────────────────────────────────────────────
export default function MentorPerformance() {
  const [students, setStudents] = useState(defaultStudents);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [activeTab, setActiveTab] = useState("all");

  const loadPerformanceData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/mentor/students/performance");
      let list = [];
      if (res && res.data && Array.isArray(res.data.students)) {
        list = res.data.students;
      } else if (res && Array.isArray(res.data)) {
        list = res.data;
      } else if (Array.isArray(res)) {
        list = res;
      } else if (res && res.students && Array.isArray(res.students)) {
        list = res.students;
      }
      setStudents(list);
    } catch (err) {
      console.warn("[MentorPerformance] Failed to load student performance:", err);
      setError("Unable to load performance metrics right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPerformanceData();
  }, []);

  // Compute batch stats
  const totalStudents = students.length;
  const avgOverall = totalStudents ? Math.round(students.reduce((a, s) => a + (s.overallScore || 0), 0) / totalStudents) : 0;
  const needsImprovement = students.filter(s => (s.overallScore || 0) < 60).length;
  const excellent = students.filter(s => (s.overallScore || 0) >= 85).length;
  const batches = ["All", ...new Set(students.map(s => s.batch).filter(Boolean))];

  // Filter students
  const filtered = students.filter(s => {
    const sName = String(s.name || "").toLowerCase();
    const sDept = String(s.department || "").toLowerCase();
    const q = search.toLowerCase();
    const matchSearch = sName.includes(q) || sDept.includes(q);
    const matchBatch = batchFilter === "All" || s.batch === batchFilter;
    const matchStatus = statusFilter === "All" || s.status === statusFilter;
    const matchTab = activeTab === "all" || (activeTab === "weak" && (s.overallScore || 0) < 65) || (activeTab === "excel" && (s.overallScore || 0) >= 80);
    return matchSearch && matchBatch && matchStatus && matchTab;
  });

  const scoreColor = (v, target = 70) => v < target ? "#ef4444" : v >= 85 ? "#10b981" : "#3b82f6";

  const clearFilters = () => {
    setSearch("");
    setBatchFilter("All");
    setStatusFilter("All");
    setActiveTab("all");
  };

  if (selectedStudent) {
    return (
      <div className="student-page-inner stack-6">
        <StudentDetailPanel
          student={selectedStudent}
          onClose={() => setSelectedStudent(null)}
        />
      </div>
    );
  }

  return (
    <div className="student-page-inner stack-6">
      {/* ── Page Header ── */}
      <div className="mentor-perf-page-header">
        <div className="mentor-perf-header-left">
          <h2 className="mentor-perf-page-title">
            <LineChart size={22} className="mentor-perf-title-icon" />
            <span>Student Performance</span>
          </h2>
          <p className="mentor-perf-page-subtitle">
            Monitor overall performance, identify students who need intervention, and view individual score breakdowns with recommendations.
          </p>
        </div>
        <div className="mentor-perf-header-actions">
          <button
            type="button"
            className="mentor-perf-refresh-btn"
            onClick={loadPerformanceData}
            disabled={loading}
            title="Refresh student performance records"
          >
            <RefreshCw size={14} className={loading ? "mentor-perf-spin" : ""} />
            <span>{loading ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </div>

      {/* ── Error Banner if any ── */}
      {error && !loading && (
        <div className="mentor-perf-error-banner">
          <AlertCircle size={18} className="mentor-perf-error-icon" />
          <div className="mentor-perf-error-text">
            <strong>Error loading performance metrics:</strong> {error}
          </div>
          <button type="button" className="mentor-perf-retry-btn" onClick={loadPerformanceData}>
            <RotateCcw size={13} /> Retry
          </button>
        </div>
      )}

      {/* ── Overview Stats ── */}
      <div className="mentor-perf-stats-row">
        {loading ? (
          [1, 2, 3, 4].map((i) => (
            <div key={i} className="mentor-perf-stat-card mentor-perf-stat-skeleton">
              <div className="mentor-perf-skeleton-line" style={{ width: "55%", height: "12px" }} />
              <div className="mentor-perf-skeleton-line" style={{ width: "35%", height: "26px" }} />
              <div className="mentor-perf-skeleton-line" style={{ width: "70%", height: "11px" }} />
            </div>
          ))
        ) : (
          <>
            <div className="mentor-perf-stat-card">
              <span className="mentor-perf-stat-label">Total Students</span>
              <span className="mentor-perf-stat-value">{totalStudents}</span>
              <span className="mentor-perf-stat-sub">Assigned to your batches</span>
            </div>
            <div className="mentor-perf-stat-card">
              <span className="mentor-perf-stat-label">Batch Average</span>
              <span className="mentor-perf-stat-value" style={{ color: scoreColor(avgOverall, 70) }}>{avgOverall}%</span>
              <span className="mentor-perf-stat-sub">Consolidated performance</span>
            </div>
            <div className="mentor-perf-stat-card">
              <span className="mentor-perf-stat-label">Need Attention</span>
              <span className="mentor-perf-stat-value" style={{ color: "#ef4444" }}>{needsImprovement}</span>
              <span className="mentor-perf-stat-sub">Score below 60%</span>
            </div>
            <div className="mentor-perf-stat-card">
              <span className="mentor-perf-stat-label">Top Performers</span>
              <span className="mentor-perf-stat-value" style={{ color: "#10b981" }}>{excellent}</span>
              <span className="mentor-perf-stat-sub">Score above 85%</span>
            </div>
          </>
        )}
      </div>

      {/* ── Filter Bar ── */}
      <div className="mentor-perf-filter-bar">
        <div className="mentor-perf-search-wrap">
          <Search size={15} className="mentor-perf-search-icon" />
          <input
            type="text"
            placeholder="Search student or department…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="mentor-perf-search-input"
            disabled={loading}
          />
        </div>
        <div className="mentor-perf-filter-select-wrap">
          <CustomSelect
            value={batchFilter}
            options={batches.map(b => ({ value: b, label: b === "All" ? "All Batches" : b }))}
            onChange={val => setBatchFilter(val)}
            placeholder="All Batches"
            icon={Filter}
            disabled={loading}
          />
        </div>
        <div className="mentor-perf-filter-select-wrap">
          <CustomSelect
            value={statusFilter}
            options={["All", "Excellent", "Good", "Average", "Needs Work"].map(s => ({ value: s, label: s === "All" ? "All Statuses" : s }))}
            onChange={val => setStatusFilter(val)}
            placeholder="All Statuses"
            icon={Target}
            disabled={loading}
          />
        </div>
      </div>

      {/* ── Tabs ── */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="all">All Students ({loading ? "..." : students.length})</TabsTrigger>
          <TabsTrigger value="weak">Needs Attention ({loading ? "..." : students.filter(s => (s.overallScore || 0) < 65).length})</TabsTrigger>
          <TabsTrigger value="excel">Top Performers ({loading ? "..." : students.filter(s => (s.overallScore || 0) >= 80).length})</TabsTrigger>
        </TabsList>

        <TabsContent value={activeTab} className="stack-4">
          <Card className="mentor-perf-table-card">
            <CardContent className="mentor-perf-card-content">
              <div className="mentor-perf-table-responsive">
                <table className="mentor-perf-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Overall</th>
                      <th>Assessment</th>
                      <th>Coding</th>
                      <th>Interview</th>
                      <th>Attendance</th>
                      <th>Trend</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      [1, 2, 3, 4, 5].map((idx) => (
                        <tr key={idx} className="mentor-perf-skeleton-tr">
                          <td>
                            <div className="mentor-perf-student-cell">
                              <div className="mentor-perf-skeleton-avatar" />
                              <div className="mentor-perf-skeleton-col">
                                <div className="mentor-perf-skeleton-line" style={{ width: "130px", height: "13px" }} />
                                <div className="mentor-perf-skeleton-line" style={{ width: "85px", height: "10px" }} />
                              </div>
                            </div>
                          </td>
                          <td><div className="mentor-perf-skeleton-line" style={{ width: "42px", height: "14px" }} /></td>
                          <td><div className="mentor-perf-skeleton-line" style={{ width: "68px", height: "12px" }} /></td>
                          <td><div className="mentor-perf-skeleton-line" style={{ width: "68px", height: "12px" }} /></td>
                          <td><div className="mentor-perf-skeleton-line" style={{ width: "68px", height: "12px" }} /></td>
                          <td><div className="mentor-perf-skeleton-line" style={{ width: "68px", height: "12px" }} /></td>
                          <td><div className="mentor-perf-skeleton-line" style={{ width: "32px", height: "14px" }} /></td>
                          <td><div className="mentor-perf-skeleton-line" style={{ width: "88px", height: "26px", borderRadius: "8px" }} /></td>
                        </tr>
                      ))
                    ) : filtered.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="mentor-perf-table-empty">
                          <div className="mentor-perf-empty-state">
                            <div className="mentor-perf-empty-icon-wrap">
                              <Users size={32} />
                            </div>
                            <h4 className="mentor-perf-empty-title">
                              {totalStudents === 0
                                ? "No Student Records Assigned Yet"
                                : "No students match your criteria"}
                            </h4>
                            <p className="mentor-perf-empty-sub">
                              {totalStudents === 0
                                ? "As students in your assigned batches complete quizzes, coding challenges, and mock interview drills, their consolidated scores will appear here automatically."
                                : "Try clearing your search query or adjusting your batch and status filters."}
                            </p>
                            {totalStudents > 0 && (
                              <button
                                type="button"
                                className="mentor-perf-empty-action-btn"
                                onClick={clearFilters}
                              >
                                Clear All Filters
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filtered.map(s => {
                        const { color: sc } = statusStyle(s.overallScore || 0);
                        return (
                          <tr key={s.id}>
                            <td>
                              <div className="mentor-perf-student-cell">
                                <div className="mentor-perf-avatar">
                                  {String(s.name || "S").split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2)}
                                </div>
                                <div>
                                  <div className="mentor-perf-student-name">{s.name}</div>
                                  <div className="mentor-perf-student-sub">{s.department || "General"} · {s.batch || "No Batch"}</div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className="mentor-perf-overall-score" style={{ color: sc }}>{s.overallScore || 0}%</span>
                            </td>
                            <td><MiniBar value={s.assessment || 0} target={75} /></td>
                            <td><MiniBar value={s.coding || 0} target={70} /></td>
                            <td><MiniBar value={s.interview || 0} target={65} /></td>
                            <td><MiniBar value={s.attendance || 0} target={75} /></td>
                            <td>
                              <span className={`mentor-perf-trend-wrap ${s.trend === "up" ? "mentor-perf-trend--up" : s.trend === "down" ? "mentor-perf-trend--down" : "mentor-perf-trend--neutral"}`}>
                                {s.trend === "up" ? <ArrowUpRight size={14} /> : s.trend === "down" ? <ArrowDownRight size={14} /> : "—"}
                                {s.trendDelta || ""}
                              </span>
                            </td>
                            <td>
                              <button
                                className="mentor-perf-view-btn"
                                onClick={() => setSelectedStudent(s)}
                                id={`view-student-${s.id}`}
                              >
                                <Eye size={13} /> View Report
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
