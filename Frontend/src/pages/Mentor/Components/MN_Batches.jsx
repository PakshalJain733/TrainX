import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../../utils/api';
import {
  Layers,
  Code2,
  ArrowLeft,
  ArrowRight,
  FolderOpen,
  Users,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  Search,
  Filter,
  Copy,
  Check,
  X,
  Terminal,
  RefreshCw,
  Award,
  Calendar,
  Sparkles,
  CheckSquare,
  AlertTriangle,
  FileSpreadsheet,
  Download,
  Maximize2,
  Minimize2,
  MessageSquare
} from "lucide-react";
import { downloadBatchTaskReport } from "../../../utils/batchReportExporter";
import { formatLocalDateTime } from "../../../utils/dateTime";
import CustomSelect from "../../../components/ui/CustomSelect";

import "../Styles/MN_Batches.css";

const unwrap = (response) => {
  if (!response || response.error) return null;
  return response.data !== undefined ? response.data : response;
};

const getBatches = (response) => {
  const payload = unwrap(response);
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.batches)) return payload.batches;
  return [];
};

const textValue = (value) => {
  if (value === undefined || value === null) return null;
  if (typeof value === "object") {
    const nested = value.name || value.code || value.title;
    return nested ? String(nested) : null;
  }
  const text = String(value).trim();
  return text || null;
};

const firstValue = (source, keys) => {
  if (!source || typeof source !== "object") return null;
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return value;
  }
  return null;
};

const asNumber = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const getNumber = (source, keys) => asNumber(firstValue(source, keys));

const getInitials = (name) => {
  if (!name) return "ST";
  const parts = String(name).trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return String(name).slice(0, 2).toUpperCase();
};

const QUICK_FEEDBACK_OPTIONS = [
  "+ Clean solution & optimal time complexity!",
  "+ Check edge cases with empty or 1-element input.",
  "+ Optimize space complexity: aim for O(1) auxiliary memory.",
  "+ Watch out for potential integer overflow or index out of bounds.",
  "+ Good attempt! Consider reviewing time limit constraints."
];

export default function Batches() {
  const navigate = useNavigate();
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);

  // Selected batch detail view state
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [batchDetails, setBatchDetails] = useState(null);
  const [batchSearchTerm, setBatchSearchTerm] = useState("");
  const [batchStatusTab, setBatchStatusTab] = useState("all");
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [detailTab, setDetailTab] = useState("students"); // 'students' | 'submissions' | 'tasks'

  // Search & filter states inside batch detail
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Code inspection modal state
  const [viewingCodeSubmission, setViewingCodeSubmission] = useState(null);
  const [viewingTaskQuestion, setViewingTaskQuestion] = useState(null);
  const [viewingTaskSolution, setViewingTaskSolution] = useState(null);
  const [solutionCopied, setSolutionCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [isCodeFullScreen, setIsCodeFullScreen] = useState(false);
  const [reviewFeedbackText, setReviewFeedbackText] = useState("");
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [feedbackSuccess, setFeedbackSuccess] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [reportFeedback, setReportFeedback] = useState({ type: "", message: "" });

  const handleDownloadTaskReport = async () => {
    if (!selectedBatch?.id) return;
    setDownloadingReport(true);
    setReportFeedback({ type: "", message: "" });
    try {
      const result = await downloadBatchTaskReport(selectedBatch.id, selectedBatch.name);
      setReportFeedback({
        type: result.success ? "success" : "error",
        message: result.message,
      });
      setTimeout(() => setReportFeedback({ type: "", message: "" }), 5000);
    } catch (err) {
      setReportFeedback({
        type: "error",
        message: err.message || "Failed to download task submission report.",
      });
      setTimeout(() => setReportFeedback({ type: "", message: "" }), 5000);
    } finally {
      setDownloadingReport(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    apiFetch("/mentor/batches")
      .then((res) => {
        if (!mounted) return;
        const list = getBatches(res);
        setBatches(list);
      })
      .catch(() => {
        if (mounted) setBatches([]);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleOpenBatch = async (batch) => {
    setSelectedBatch(batch);
    setLoadingDetails(true);
    setBatchDetails(null);
    setDetailTab("students");
    setSearchTerm("");
    setStatusFilter("all");

    const batchIdParam = batch.batchId || batch.id;
    try {
      const res = await apiFetch(`/mentor/batches/${batchIdParam}/details`);
      const data = unwrap(res);
      if (data) {
        setBatchDetails(data);
      } else {
        setBatchDetails({
          batch: batch,
          students: [],
          tasks: [],
          submissions: [],
          summary: { totalAllocatedStudents: 0, totalTasks: 0, totalSubmissions: 0, totalPendingTasks: 0 }
        });
      }
    } catch (err) {
      console.error("Failed to load batch details:", err);
      setBatchDetails({
        batch: batch,
        students: [],
        tasks: [],
        submissions: [],
        summary: { totalAllocatedStudents: 0, totalTasks: 0, totalSubmissions: 0, totalPendingTasks: 0 }
      });
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleBackToBatches = () => {
    setSelectedBatch(null);
    setBatchDetails(null);
    setViewingCodeSubmission(null);
  };

  const handleOpenCodeModal = (submission) => {
    setViewingCodeSubmission(submission);
    setCodeCopied(false);
    setIsCodeFullScreen(false);
    setReviewFeedbackText(submission.instructor_feedback || "");
    setFeedbackSuccess(false);
  };

  const downloadSubmissionCode = (sub) => {
    if (!sub) return;
    const code = sub.code_submission || sub.submitted_code || "";
    const lang = (sub.language || "java").toLowerCase();
    const ext = lang === "python" ? "py" : lang.includes("c++") || lang.includes("cpp") ? "cpp" : "java";
    const studentName = (sub.name || "Student").replace(/[^a-zA-Z0-9]/g, "_");
    const taskName = (sub.task_title || "Solution").replace(/[^a-zA-Z0-9]/g, "_");
    const filename = `${studentName}_${taskName}.${ext}`;
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleAddQuickFeedback = (text) => {
    const clean = text.replace(/^\+\s*/, "");
    setReviewFeedbackText((prev) => (prev ? `${prev}\n• ${clean}` : `• ${clean}`));
  };

  const handleSaveFeedback = async () => {
    if (!viewingCodeSubmission) return;
    setSavingFeedback(true);
    setFeedbackSuccess(false);
    try {
      await apiFetch(`/mentor/submissions/${viewingCodeSubmission.id}/feedback`, {
        method: "POST",
        body: JSON.stringify({
          instructor_feedback: reviewFeedbackText,
          submission_type: viewingCodeSubmission.submission_type
        })
      });

      // Update state locally without touching auto-evaluation feedback
      if (batchDetails && Array.isArray(batchDetails.submissions)) {
        setBatchDetails((prev) => ({
          ...prev,
          submissions: prev.submissions.map((sub) =>
            sub.id === viewingCodeSubmission.id ? { ...sub, instructor_feedback: reviewFeedbackText } : sub
          )
        }));
      }
      setViewingCodeSubmission((prev) => (prev ? { ...prev, instructor_feedback: reviewFeedbackText } : null));
      setFeedbackSuccess(true);
      setTimeout(() => setFeedbackSuccess(false), 3000);
    } catch (err) {
      console.error("Failed to save feedback:", err);
      alert("Failed to save feedback. Please try again.");
    } finally {
      setSavingFeedback(false);
    }
  };

  const handleCopyCode = (code) => {
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    });
  };

  const classifySubmissionResult = (sub) => {
    if (!sub || sub.isMissed) {
      return { key: "missed", label: "Missed", statusClass: "mentor-sub-status--missed", color: "#64748b" };
    }
    const statusLower = String(sub.status || "").toLowerCase();
    const marksVal = Number(sub.marks_obtained ?? sub.score ?? 0);
    const maxPoints = Number(sub.total_marks || 100);

    if (statusLower === "partial" || (marksVal > 0 && marksVal < maxPoints)) {
      return { key: "partial", label: "Partially Submitted", statusClass: "mentor-sub-status--partial", color: "#d97706" };
    }
    if (
      statusLower === "passed" ||
      statusLower === "completed" ||
      statusLower === "accepted" ||
      (maxPoints > 0 && marksVal >= maxPoints)
    ) {
      return { key: "submitted", label: "Submitted", statusClass: "mentor-sub-status--passed", color: "#16a34a" };
    }
    return { key: "failed", label: "Failed", statusClass: "mentor-sub-status--failed", color: "#dc2626" };
  };

  // Combine actual submissions with Missed (student, task) pairs
  const allSubmissionsWithMissed = useMemo(() => {
    if (!batchDetails) return [];
    const actualSubs = Array.isArray(batchDetails.submissions) ? batchDetails.submissions : [];
    const studentsList = Array.isArray(batchDetails.students) ? batchDetails.students : [];
    const tasksList = Array.isArray(batchDetails.tasks) ? batchDetails.tasks : [];

    const submittedKeys = new Set();
    actualSubs.forEach((sub) => {
      submittedKeys.add(`${Number(sub.user_id)}_${Number(sub.task_id)}`);
    });

    const missedRows = [];
    studentsList.forEach((st) => {
      tasksList.forEach((t) => {
        const key = `${Number(st.userId)}_${Number(t.id)}`;
        if (!submittedKeys.has(key)) {
          missedRows.push({
            id: `missed-${st.userId}-${t.id}`,
            user_id: st.userId,
            task_id: t.id,
            name: st.name || "Student",
            email: st.email || "",
            roll_number: st.rollNumber || "N/A",
            task_title: t.title || `Task #${t.id}`,
            language: t.language || "Java",
            status: "Missed",
            marks_obtained: 0,
            total_marks: Number(t.points || 100),
            submitted_at: null,
            isMissed: true,
          });
        }
      });
    });

    return [...actualSubs, ...missedRows];
  }, [batchDetails]);

  // Filtered submissions
  const filteredSubmissions = useMemo(() => {
    return allSubmissionsWithMissed.filter((sub) => {
      const q = searchTerm.toLowerCase().trim();
      const matchSearch =
        !q ||
        (sub.name && sub.name.toLowerCase().includes(q)) ||
        (sub.roll_number && sub.roll_number.toLowerCase().includes(q)) ||
        (sub.task_title && sub.task_title.toLowerCase().includes(q)) ||
        (sub.language && sub.language.toLowerCase().includes(q));

      let matchStatus = true;
      if (statusFilter !== "all") {
        matchStatus = classifySubmissionResult(sub).key === statusFilter;
      }

      return matchSearch && matchStatus;
    });
  }, [allSubmissionsWithMissed, searchTerm, statusFilter]);

  // Filtered students
  const filteredStudents = useMemo(() => {
    if (!batchDetails || !Array.isArray(batchDetails.students)) return [];
    return batchDetails.students.filter((st) => {
      const q = searchTerm.toLowerCase().trim();
      if (!q) return true;
      return (
        (st.name && st.name.toLowerCase().includes(q)) ||
        (st.rollNumber && st.rollNumber.toLowerCase().includes(q)) ||
        (st.email && st.email.toLowerCase().includes(q)) ||
        (st.department && st.department.toLowerCase().includes(q))
      );
    });
  }, [batchDetails, searchTerm]);

  const safeBatches = Array.isArray(batches) ? batches : [];

  const displayBatches = useMemo(() => {
    return safeBatches.filter((b) => {
      const q = batchSearchTerm.trim().toLowerCase();
      const name = (textValue(firstValue(b, ["name", "batchName", "batch_name"])) || "").toLowerCase();
      const code = (textValue(firstValue(b, ["code", "batchCode", "batch_code", "programCode"])) || "").toLowerCase();
      const dept = (textValue(firstValue(b, ["department", "dept", "branch"])) || "").toLowerCase();
      const matchesSearch = !q || name.includes(q) || code.includes(q) || dept.includes(q);

      const status = (textValue(firstValue(b, ["status", "state"])) || "Active").toLowerCase();
      let matchesStatus = true;
      if (batchStatusTab === "active") {
        matchesStatus = status !== "inactive";
      } else if (batchStatusTab === "inactive") {
        matchesStatus = status === "inactive";
      }

      return matchesSearch && matchesStatus;
    });
  }, [safeBatches, batchSearchTerm, batchStatusTab]);

  return (
    <div className="mentor-batches-container">
      {/* ─────────────────────────────────────────────────────────────
          VIEW 1: DETAILED BATCH VIEW (OPENED BATCH)
      ───────────────────────────────────────────────────────────── */}
      {selectedBatch ? (
        <div className="mentor-batch-detail-view">
          {/* Header & Back Navigation */}
          <div className="mentor-batch-detail-header">
            <button type="button" onClick={handleBackToBatches} className="mentor-batch-back-btn">
              <ArrowLeft size={16} />
              <span>Back to All Batches</span>
            </button>

            <div className="mentor-batch-title-row">
              <div className="mentor-batch-heading-block">
                <div className="mentor-batch-eyebrow">
                  <span className="mentor-batch-code-pill">
                    {textValue(firstValue(selectedBatch, ["code", "batchCode", "batch_code"])) || "BATCH"}
                  </span>
                  <span className="mentor-status-tag mentor-status-tag--active">
                    {selectedBatch.status || "Active"}
                  </span>
                </div>
                <h1 className="mentor-batch-detail-title">{selectedBatch.name || "Batch Workspace"}</h1>
                <p className="mentor-batch-detail-meta">
                  {selectedBatch.college || "College"} • {selectedBatch.schedule || "Regular Schedule"}
                </p>
              </div>

              <div className="mentor-batch-quick-refresh" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <button
                  type="button"
                  onClick={handleDownloadTaskReport}
                  disabled={downloadingReport}
                  className="mentor-refresh-btn"
                  style={{
                    background: "#059669",
                    color: "#ffffff",
                    borderColor: "#059669",
                    fontWeight: "600",
                    cursor: downloadingReport ? "not-allowed" : "pointer"
                  }}
                  title="Download Assigned Students Task Report (.xlsx)"
                >
                  <FileSpreadsheet size={15} />
                  <span>{downloadingReport ? "Generating..." : "Download Report"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenBatch(selectedBatch)}
                  className="mentor-refresh-btn"
                  title="Reload Batch Data"
                >
                  <RefreshCw size={15} className={loadingDetails ? "mentor-spin" : ""} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {reportFeedback.message && (
              <div style={{
                margin: "0 0 16px 0",
                padding: "10px 16px",
                borderRadius: "8px",
                fontSize: "13px",
                fontWeight: "600",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                background: reportFeedback.type === "success" ? "#dcfce7" : "#fee2e2",
                color: reportFeedback.type === "success" ? "#166534" : "#991b1b",
                border: `1px solid ${reportFeedback.type === "success" ? "#bbf7d0" : "#fecaca"}`
              }}>
                {reportFeedback.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                <span>{reportFeedback.message}</span>
              </div>
            )}

            {/* KPI Cards Summary */}
            <div className="mentor-batch-kpis-grid">
              <div className="mentor-kpi-card mentor-kpi-card--indigo">
                <div className="mentor-kpi-icon-wrap">
                  <Users size={20} />
                </div>
                <div className="mentor-kpi-info">
                  <span className="mentor-kpi-num">
                    {batchDetails?.summary?.totalAllocatedStudents ?? selectedBatch.enrolledStudents ?? 0}
                  </span>
                  <span className="mentor-kpi-label">Allocated Students</span>
                </div>
              </div>

              <div className="mentor-kpi-card mentor-kpi-card--blue">
                <div className="mentor-kpi-icon-wrap">
                  <FileText size={20} />
                </div>
                <div className="mentor-kpi-info">
                  <span className="mentor-kpi-num">
                    {batchDetails?.summary?.totalTasks ?? batchDetails?.tasks?.length ?? 0}
                  </span>
                  <span className="mentor-kpi-label">Tasks Assigned</span>
                </div>
              </div>

              <div className="mentor-kpi-card mentor-kpi-card--emerald">
                <div className="mentor-kpi-icon-wrap">
                  <CheckCircle2 size={20} />
                </div>
                <div className="mentor-kpi-info">
                  <span className="mentor-kpi-num">
                    {batchDetails?.summary?.totalSubmissions ?? batchDetails?.submissions?.length ?? 0}
                  </span>
                  <span className="mentor-kpi-label">Code Submissions</span>
                </div>
              </div>

              <div className="mentor-kpi-card mentor-kpi-card--amber">
                <div className="mentor-kpi-icon-wrap">
                  <Clock size={20} />
                </div>
                <div className="mentor-kpi-info">
                  <span className="mentor-kpi-num">
                    {batchDetails?.summary?.totalPendingTasks ?? 0}
                  </span>
                  <span className="mentor-kpi-label">Tasks Pending</span>
                </div>
              </div>
            </div>

            {/* Detail Tabs Navigation */}
            <div className="mentor-batch-tabs-bar">
              <button
                type="button"
                className={`mentor-tab-pill ${detailTab === "students" ? "mentor-tab-pill--active" : ""}`}
                onClick={() => {
                  setDetailTab("students");
                  setSearchTerm("");
                }}
              >
                <Users size={16} />
                <span>Allocated Students & Task Progress</span>
                <span className="mentor-tab-count">
                  {batchDetails?.students?.length ?? 0}
                </span>
              </button>

              <button
                type="button"
                className={`mentor-tab-pill ${detailTab === "submissions" ? "mentor-tab-pill--active" : ""}`}
                onClick={() => {
                  setDetailTab("submissions");
                  setSearchTerm("");
                }}
              >
                <Code2 size={16} />
                <span>Student Code Submissions</span>
                <span className="mentor-tab-count">
                  {batchDetails?.submissions?.length ?? 0}
                </span>
              </button>

              <button
                type="button"
                className={`mentor-tab-pill ${detailTab === "tasks" ? "mentor-tab-pill--active" : ""}`}
                onClick={() => {
                  setDetailTab("tasks");
                  setSearchTerm("");
                }}
              >
                <CheckSquare size={16} />
                <span>Assigned Tasks</span>
                <span className="mentor-tab-count">
                  {batchDetails?.tasks?.length ?? 0}
                </span>
              </button>
            </div>
          </div>

          {/* Tab Content Section */}
          <div className="mentor-batch-tab-body">
            {loadingDetails ? (
              <div className="mentor-batch-empty" style={{ padding: "64px 20px" }}>
                <RefreshCw size={32} className="mentor-spin" style={{ color: "#4f46e5" }} />
                <p className="mentor-batch-empty-title">Loading batch records & submissions...</p>
                <p className="mentor-batch-empty-sub">Fetching your allocated students and code history</p>
              </div>
            ) : detailTab === "students" ? (
              /* ─── TAB 1: ALLOCATED STUDENTS & PENDING TASKS ─── */
              <div className="mentor-tab-container">
                <div className="mentor-filter-head">
                  <div>
                    <h3 className="mentor-sub-heading">Allocated Students & Pending Work</h3>
                    <p className="mentor-sub-desc">
                      Tasks completed vs pending for each student assigned to you in this batch
                    </p>
                  </div>
                  <div className="mentor-search-wrapper">
                    <Search size={16} className="mentor-search-icon" />
                    <input
                      type="text"
                      placeholder="Search by student name, roll no..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="mentor-search-input"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => setSearchTerm("")}
                        className="mentor-search-clear-btn"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {filteredStudents.length === 0 ? (
                  <div className="mentor-batch-empty">
                    <Users size={36} />
                    <p className="mentor-batch-empty-title">No allocated students found</p>
                    <p className="mentor-batch-empty-sub">
                      {searchTerm
                        ? "No students match your search filter."
                        : "No students are currently allocated to you in this batch."}
                    </p>
                  </div>
                ) : (
                  <div className="mentor-table-card">
                    <div className="mentor-table-responsive">
                      <table className="mentor-data-table">
                        <thead>
                          <tr>
                            <th>Student Details</th>
                            <th>Roll Number</th>
                            <th>Assigned Tasks</th>
                            <th>Completed Tasks</th>
                            <th>Pending Tasks</th>
                            <th>Completion Rate</th>
                            <th style={{ textAlign: "center" }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredStudents.map((st) => {
                            const computedPending = Math.max(0, (st.totalAssignedTasks || 0) - (st.completedTasksCount || 0));
                            const pendingCount = Math.max(Number(st.pendingTasksCount || 0), computedPending);
                            const isAllDone = pendingCount === 0 && (st.completedTasksCount || 0) >= (st.totalAssignedTasks || 0);
                            return (
                              <tr key={st.userId}>
                                <td>
                                  <div className="mentor-student-cell">
                                    <div className="mentor-student-avatar">
                                      {getInitials(st.name)}
                                    </div>
                                    <div>
                                      <div className="mentor-student-name">{st.name}</div>
                                      <div className="mentor-student-email">{st.email}</div>
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <span className="mentor-roll-badge">{st.rollNumber}</span>
                                </td>
                                <td>
                                  <span className="mentor-badge-neutral">
                                    {st.totalAssignedTasks} {st.totalAssignedTasks === 1 ? "task" : "tasks"}
                                  </span>
                                </td>
                                <td>
                                  <span className="mentor-badge-success">
                                    <CheckCircle2 size={13} />
                                    <span>{st.completedTasksCount} Completed</span>
                                  </span>
                                </td>
                                <td>
                                  {isAllDone ? (
                                    <span className="mentor-badge-success-solid">
                                      <Check size={12} />
                                      <span>All Done (0 Pending)</span>
                                    </span>
                                  ) : (
                                    <div className="mentor-pending-stack">
                                      <span className="mentor-badge-warning-solid">
                                        <Clock size={12} />
                                        <span>{pendingCount} Pending</span>
                                      </span>
                                    </div>
                                  )}
                                </td>
                                <td style={{ minWidth: "150px" }}>
                                  <div className="mentor-progress-wrapper">
                                    <div className="mentor-progress-head-sm">
                                      <span>{st.completionPercentage}%</span>
                                    </div>
                                    <div className="mentor-progress-track">
                                      <div
                                        className={`mentor-progress-fill ${
                                          st.completionPercentage === 100
                                            ? "mentor-progress-fill--emerald"
                                            : st.completionPercentage >= 50
                                            ? "mentor-progress-fill--indigo"
                                            : "mentor-progress-fill--amber"
                                        }`}
                                        style={{ width: `${st.completionPercentage}%` }}
                                      />
                                    </div>
                                  </div>
                                </td>
                                <td style={{ textAlign: "center" }}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDetailTab("submissions");
                                      setSearchTerm(st.name);
                                    }}
                                    className="mentor-row-btn"
                                    title={`View code submissions by ${st.name}`}
                                  >
                                    <Code2 size={13} />
                                    <span>View Submissions ({st.submissionsCount})</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            ) : detailTab === "submissions" ? (
              /* ─── TAB 2: CODE SUBMISSIONS OF ALLOCATED STUDENTS ONLY ─── */
              <div className="mentor-tab-container">
                <div className="mentor-filter-head">
                  <div>
                    <h3 className="mentor-sub-heading">Code Submissions</h3>
                    <p className="mentor-sub-desc">
                      Submissions made by your allocated students for this batch. Click "View Code" to review their code and provide feedback.
                    </p>
                  </div>
                  <div className="mentor-controls-row">
                    <div className="mentor-search-wrapper">
                      <Search size={16} className="mentor-search-icon" />
                      <input
                        type="text"
                        placeholder="Search student, roll no, problem..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="mentor-search-input"
                      />
                      {searchTerm && (
                        <button
                          type="button"
                          onClick={() => setSearchTerm("")}
                          className="mentor-search-clear-btn"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>

                    <div style={{ minWidth: "205px" }}>
                      <CustomSelect
                        value={statusFilter}
                        onChange={(val) => setStatusFilter(val)}
                        icon={Filter}
                        options={[
                          { value: "all", label: "All Results" },
                          { value: "submitted", label: "Submitted" },
                          { value: "partial", label: "Partially Submitted" },
                          { value: "failed", label: "Failed" },
                          { value: "missed", label: "Missed" }
                        ]}
                      />
                    </div>
                  </div>
                </div>

                {filteredSubmissions.length === 0 ? (
                  <div className="mentor-batch-empty">
                    <Code2 size={36} />
                    <p className="mentor-batch-empty-title">No code submissions found</p>
                    <p className="mentor-batch-empty-sub">
                      {searchTerm || statusFilter !== "all"
                        ? "No code submissions matched your filter criteria."
                        : "Your allocated students have not submitted code for this batch's tasks yet."}
                    </p>
                  </div>
                ) : (
                  <div className="mentor-table-card">
                    <div className="mentor-table-responsive">
                      <table className="mentor-data-table">
                        <thead>
                          <tr>
                            <th>Student Details</th>
                            <th>Roll Number</th>
                            <th>Problem / Task</th>
                            <th>Submission Result</th>
                            <th>Marks / Score</th>
                            <th>Submitted At</th>
                            <th style={{ textAlign: "center" }}>Code Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredSubmissions.map((sub) => {
                            const resultInfo = classifySubmissionResult(sub);
                            const marksVal = sub.marks_obtained ?? sub.score ?? 0;
                            const maxPoints = sub.total_marks || 100;

                            return (
                              <tr key={sub.id}>
                                <td>
                                  <div className="mentor-student-cell">
                                    <div className="mentor-student-avatar mentor-student-avatar--sub">
                                      {getInitials(sub.name)}
                                    </div>
                                    <div>
                                      <div className="mentor-student-name">{sub.name || "Student"}</div>
                                      <div className="mentor-student-email">{sub.email}</div>
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <span className="mentor-roll-badge">{sub.roll_number || "N/A"}</span>
                                </td>
                                <td>
                                  <div className="mentor-task-title-cell">
                                    <span className="mentor-task-name">{sub.task_title || "Assignment"}</span>
                                    <span className="mentor-task-lang-tag">
                                      {sub.language || "Java"}
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <span className={`mentor-sub-status-badge ${resultInfo.statusClass}`}>
                                    <span className="mentor-sub-dot"></span>
                                    <span>{resultInfo.label}</span>
                                  </span>
                                </td>
                                <td>
                                  <div
                                    className="mentor-marks-text"
                                    style={{ color: resultInfo.color }}
                                  >
                                    {marksVal} / {maxPoints} pts
                                  </div>
                                  {sub.feedback && (
                                    <div className="mentor-has-feedback-badge" title={sub.feedback}>
                                      Feedback provided
                                    </div>
                                  )}
                                </td>
                                <td style={{ fontSize: "12.5px", color: "#64748b" }}>
                                  {sub.submitted_at ? formatLocalDateTime(sub.submitted_at, "—") : "—"}
                                </td>
                                <td style={{ textAlign: "center" }}>
                                  {sub.isMissed ? (
                                    <span style={{ fontSize: "12px", color: "#94a3b8", fontWeight: 500 }}>Not Submitted</span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenCodeModal(sub)}
                                      className="mentor-view-code-btn"
                                    >
                                      <Code2 size={13} />
                                      <span>View Code</span>
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* ─── TAB 3: ASSIGNED TASKS ─── */
              <div className="mentor-tab-container">
                <div className="mentor-filter-head">
                  <div>
                    <h3 className="mentor-sub-heading">Curriculum Tasks</h3>
                    <p className="mentor-sub-desc">
                      All coding tasks, problems, and practice assignments assigned to this batch
                    </p>
                  </div>
                </div>

                {(!batchDetails?.tasks || batchDetails.tasks.length === 0) ? (
                  <div className="mentor-batch-empty">
                    <FileText size={36} />
                    <p className="mentor-batch-empty-title">No tasks assigned to this batch yet</p>
                    <p className="mentor-batch-empty-sub">
                      There are no active tasks registered for this batch yet.
                    </p>
                  </div>
                ) : (
                  <div className="mentor-tasks-grid">
                    {batchDetails.tasks.map((task) => {
                      const totalStudents = batchDetails?.students?.length || 1;
                      const completedCount = task.submittedStudentsCount ?? task.totalSubmissions ?? task.passedSubmissions ?? 0;
                      const pct = totalStudents > 0 ? Math.min(100, Math.round((completedCount / totalStudents) * 100)) : 0;
                      const hasRefSolution = Boolean(task.reference_solution && String(task.reference_solution).trim());
                      return (
                        <div key={task.id} className="mentor-task-card">
                          <div className="mentor-task-card-top">
                            <span className="mentor-task-difficulty-tag mentor-task-difficulty-tag--medium">
                              {task.difficulty || "Medium"}
                            </span>
                            <span className="mentor-task-points-tag">
                              {task.points || 100} pts
                            </span>
                          </div>

                          <h4 className="mentor-task-card-title">{task.title}</h4>
                          <p className="mentor-task-card-topic">{task.topic || "General Assignment"}</p>

                          {(task.task_date || task.taskDate || task.date) && (
                            <div className="mentor-task-deadline-row" style={{ color: "#4f46e5", marginBottom: "4px" }}>
                              <Calendar size={13} />
                              <span>Scheduled: {task.task_date || task.taskDate || task.date}</span>
                            </div>
                          )}

                          {task.deadline && (
                            <div className="mentor-task-deadline-row">
                              <Calendar size={13} />
                              <span>{task.deadline.startsWith("Due") ? task.deadline : `Due: ${task.deadline}`}</span>
                            </div>
                          )}

                          <div className="mentor-task-progress-box">
                            <div className="mentor-task-progress-labels">
                              <span>Allocated Submissions:</span>
                              <strong>
                                {completedCount} / {totalStudents} completed ({pct}%)
                              </strong>
                            </div>
                            <div className="mentor-progress-track">
                              <div
                                className="mentor-progress-fill mentor-progress-fill--indigo"
                                style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                              />
                            </div>
                          </div>

                          <div className="mentor-task-card-footer" style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                            <button
                              type="button"
                              onClick={() => setViewingTaskQuestion(task)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: "6px",
                                padding: "8px 12px",
                                borderRadius: "10px",
                                border: "1px solid #cbd5e1",
                                background: "#f8fafc",
                                color: "#334155",
                                fontSize: "12.5px",
                                fontWeight: 700,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                                transition: "all 0.15s ease"
                              }}
                              onMouseEnter={(e) => { e.currentTarget.style.background = "#eef2ff"; e.currentTarget.style.borderColor = "#a5b4fc"; e.currentTarget.style.color = "#4f46e5"; }}
                              onMouseLeave={(e) => { e.currentTarget.style.background = "#f8fafc"; e.currentTarget.style.borderColor = "#cbd5e1"; e.currentTarget.style.color = "#334155"; }}
                            >
                              <FileText size={13} />
                              <span>View Question</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSolutionCopied(false);
                                setViewingTaskSolution(task);
                              }}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: "6px",
                                padding: "8px 12px",
                                borderRadius: "10px",
                                border: hasRefSolution ? "1px solid #bbf7d0" : "1px solid #cbd5e1",
                                background: hasRefSolution ? "#f0fdf4" : "#f8fafc",
                                color: hasRefSolution ? "#15803d" : "#64748b",
                                fontSize: "12.5px",
                                fontWeight: 700,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                                transition: "all 0.15s ease"
                              }}
                              title={hasRefSolution ? "View admin reference solution" : "No reference solution added yet"}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.background = hasRefSolution ? "#dcfce7" : "#eef2ff";
                                e.currentTarget.style.borderColor = hasRefSolution ? "#86efac" : "#a5b4fc";
                                e.currentTarget.style.color = hasRefSolution ? "#166534" : "#4f46e5";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.background = hasRefSolution ? "#f0fdf4" : "#f8fafc";
                                e.currentTarget.style.borderColor = hasRefSolution ? "#bbf7d0" : "#cbd5e1";
                                e.currentTarget.style.color = hasRefSolution ? "#15803d" : "#64748b";
                              }}
                            >
                              <Code2 size={13} />
                              <span>View Solution</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigate(`/mentor/coding-platform/task-${task.id}`, {
                                  state: {
                                    task: { ...task, source: 'batch_task' },
                                    fromBatchCoursework: true,
                                    batchTasks: batchDetails.tasks,
                                    batchId: batchDetails.id || selectedBatch?.id,
                                    isMentorPreview: true,
                                  },
                                });
                              }}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: "6px",
                                padding: "8px 12px",
                                borderRadius: "10px",
                                border: "1px solid #c7d2fe",
                                background: "#eef2ff",
                                color: "#4338ca",
                                fontSize: "12.5px",
                                fontWeight: 700,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                                transition: "all 0.15s ease"
                              }}
                              title="Open this task in the coding compiler (unlocked mentor view)"
                              onMouseEnter={(e) => {
                                e.currentTarget.style.background = "#e0e7ff";
                                e.currentTarget.style.borderColor = "#a5b4fc";
                                e.currentTarget.style.color = "#3730a3";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.background = "#eef2ff";
                                e.currentTarget.style.borderColor = "#c7d2fe";
                                e.currentTarget.style.color = "#4338ca";
                              }}
                            >
                              <Terminal size={13} />
                              <span>Try Compiler</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDetailTab("submissions");
                                setSearchTerm(task.title);
                              }}
                              className="mentor-task-view-sub-btn"
                              style={{ flex: 1, minWidth: "150px" }}
                            >
                              <span>Inspect Submissions</span>
                              <ArrowRight size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ─────────────────────────────────────────────────────────────
            VIEW 2: MAIN LIST OF ALLOCATED BATCHES (CARDS)
        ───────────────────────────────────────────────────────────── */
        <>
          <div className="mentor-page-header">
            <div>
              <h2 className="mentor-page-title">
                <Code2 size={20} color="#4f46e5" />
                <span>My Allocated Batches</span>
              </h2>
              <p className="mentor-page-subtitle">
                Assigned course records, schedules, allocated students, and code submission tracking ({safeBatches.length} Total Assigned)
              </p>
            </div>
          </div>

          {safeBatches.length > 0 && (
            <div className="mentor-batches-toolbar">
              <div className="mentor-batches-search-box">
                <Search size={16} className="mentor-batches-search-icon" />
                <input
                  type="text"
                  className="mentor-batches-search-input"
                  placeholder="Search assigned batches by name or code..."
                  value={batchSearchTerm}
                  onChange={(e) => setBatchSearchTerm(e.target.value)}
                />
                {batchSearchTerm && (
                  <button
                    type="button"
                    className="mentor-batches-search-clear"
                    onClick={() => setBatchSearchTerm("")}
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="mentor-batches-status-tabs">
                {[
                  { id: "all", label: `All (${safeBatches.length})` },
                  { id: "active", label: `Active (${safeBatches.filter(b => (b.status || "").toLowerCase() !== "inactive").length})` },
                  { id: "inactive", label: `Inactive (${safeBatches.filter(b => (b.status || "").toLowerCase() === "inactive").length})` }
                ].map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setBatchStatusTab(tab.id)}
                    className={`mentor-batches-status-tab ${batchStatusTab === tab.id ? "is-active" : ""}`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading ? (
            <div className="mentor-batch-empty">
              <Layers size={28} />
              <p className="mentor-batch-empty-title">Loading assigned batches...</p>
            </div>
          ) : safeBatches.length === 0 ? (
            <div className="mentor-batch-empty">
              <Layers size={28} />
              <p className="mentor-batch-empty-title">No records yet</p>
              <p className="mentor-batch-empty-sub">No assigned batches were returned for your account.</p>
            </div>
          ) : (
            <div className="mentor-batches-grid">
              {displayBatches.map((batch, index) => {
                const code =
                  textValue(firstValue(batch, ["code", "batchCode", "batch_code", "programCode"])) || "N/A";
                const name = textValue(firstValue(batch, ["name", "batchName", "batch_name"])) || "N/A";
                const college =
                  textValue(firstValue(batch, ["college", "collegeName", "college_name", "institution"])) || "N/A";
                const department =
                  textValue(firstValue(batch, ["department", "dept", "branch"])) || "N/A";
                const status = textValue(firstValue(batch, ["status", "state"])) || "Active";
                const enrolled =
                  getNumber(batch, [
                    "enrolledStudents",
                    "studentCount",
                    "studentsCount",
                    "totalStudents",
                    "assignedStudents"
                  ]) ?? (Array.isArray(batch.students) ? batch.students.length : 0);
                const topicsCovered = getNumber(batch, ["topicsCovered", "modulesCovered", "completedTopics"]);
                const totalTopics = getNumber(batch, ["totalTopics", "moduleCount", "topicCount"]);
                const schedule =
                  textValue(firstValue(batch, ["schedule", "classSchedule", "timing"])) || "Mon";
                const progress = getNumber(batch, [
                  "progress",
                  "completion",
                  "completionPercentage",
                  "overallProgress"
                ]);

                return (
                  <div
                    key={textValue(firstValue(batch, ["id", "batchId", "batch_id"])) || index}
                    className="mentor-batch-card-main"
                  >
                    <div className="mentor-batch-top-row">
                      <span className="mentor-batch-code-tag">{code}</span>
                      <span className="mentor-status-tag mentor-status-tag--active">{status}</span>
                    </div>

                    <div className="mentor-batch-details-block">
                      <h3 className="mentor-batch-main-title">{name}</h3>
                      <p className="mentor-batch-college-sub">{college}</p>
                    </div>

                    <div className="mentor-batch-stats-stack">
                      <div className="mentor-batch-stat-line">
                        <span>Enrolled Students:</span>
                        <span className="mentor-batch-stat-strong">{enrolled}</span>
                      </div>
                      <div className="mentor-batch-stat-line">
                        <span>Modules Covered:</span>
                        <span className="mentor-batch-stat-strong">
                          {topicsCovered === null || totalTopics === null
                            ? "N/A"
                            : `${topicsCovered} / ${totalTopics}`}
                        </span>
                      </div>
                      <div className="mentor-batch-stat-line">
                        <span>Class Schedule:</span>
                        <span className="mentor-batch-schedule-text">{schedule}</span>
                      </div>
                    </div>

                    <div className="mentor-progress-section">
                      <div className="mentor-progress-head">
                        <span className="mentor-progress-label">Overall Completion</span>
                        <span className="mentor-progress-val">
                          {progress === null ? "N/A" : `${progress}%`}
                        </span>
                      </div>
                      {progress === null ? null : (
                        <div className="mentor-progress-track">
                          <div
                            className="mentor-progress-fill"
                            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                          />
                        </div>
                      )}
                    </div>

                    {/* Batch Action: Open Batch Option */}
                    <div className="mentor-batch-card-actions">
                      <button
                        type="button"
                        onClick={() => handleOpenBatch(batch)}
                        className="mentor-batch-open-btn"
                      >
                        <FolderOpen size={16} />
                        <span>Open Batch & Submissions</span>
                        <ArrowRight size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: VIEW CODE SUBMISSION & MENTOR REVIEW FEEDBACK
      ───────────────────────────────────────────────────────────── */}
      {viewingTaskQuestion && (() => {
        const parseJsonList = (val) => {
          if (Array.isArray(val)) return val;
          if (!val || typeof val !== "string") return [];
          try {
            const parsed = JSON.parse(val);
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        };

        const testCases = parseJsonList(viewingTaskQuestion.test_cases);
        const examples = parseJsonList(viewingTaskQuestion.examples_list);
        const constraints = parseJsonList(viewingTaskQuestion.constraints_list);
        const hints = parseJsonList(viewingTaskQuestion.hints);

        return createPortal(
          <div
            style={{
              position: "fixed",
              inset: 0,
              backgroundColor: "rgba(15, 23, 42, 0.65)",
              backdropFilter: "blur(8px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 100000,
              padding: "16px"
            }}
            onClick={() => setViewingTaskQuestion(null)}
          >
            <div
              style={{
                background: "#ffffff",
                borderRadius: "16px",
                width: "min(820px, calc(100vw - 32px))",
                maxHeight: "90vh",
                display: "flex",
                flexDirection: "column",
                boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.25)",
                overflow: "hidden",
                border: "1px solid #cbd5e1"
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div style={{
                padding: "16px 24px",
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "16px",
                background: "#ffffff",
                flexShrink: 0
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0, flex: 1 }}>
                  <div style={{
                    width: "40px",
                    height: "40px",
                    borderRadius: "10px",
                    background: "rgba(79, 70, 229, 0.08)",
                    color: "#4f46e5",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0
                  }}>
                    <FileText size={20} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ fontSize: "17px", fontWeight: 800, color: "#0f172a", margin: 0 }}>
                      {viewingTaskQuestion.title || "Task Question"}
                    </h3>
                    <p style={{ fontSize: "12px", color: "#64748b", margin: "3px 0 0 0", lineHeight: 1.4 }}>
                      {viewingTaskQuestion.topic || "General Assignment"}
                      {viewingTaskQuestion.task_date ? ` • Scheduled: ${viewingTaskQuestion.task_date}` : ""}
                      {viewingTaskQuestion.deadline
                        ? ` • Due: ${formatLocalDateTime(viewingTaskQuestion.deadline, viewingTaskQuestion.deadline)}`
                        : ""}
                    </p>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0, whiteSpace: "nowrap" }}>
                  <span style={{
                    background: "#fef3c7",
                    color: "#b45309",
                    padding: "4px 10px",
                    borderRadius: "6px",
                    fontWeight: 700,
                    fontSize: "11.5px"
                  }}>
                    {viewingTaskQuestion.difficulty || "Medium"}
                  </span>
                  <span style={{
                    background: "#e0f2fe",
                    color: "#0369a1",
                    padding: "4px 10px",
                    borderRadius: "6px",
                    fontWeight: 700,
                    fontSize: "11.5px"
                  }}>
                    {viewingTaskQuestion.points || 100} pts
                  </span>
                  <span style={{
                    background: "#4f46e5",
                    color: "#ffffff",
                    padding: "4px 10px",
                    borderRadius: "6px",
                    fontWeight: 700,
                    fontSize: "11.5px"
                  }}>
                    {String(viewingTaskQuestion.language || "Java").toUpperCase()}
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewingTaskQuestion(null)}
                    style={{
                      background: "#f1f5f9",
                      border: "none",
                      borderRadius: "6px",
                      width: "32px",
                      height: "32px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#64748b",
                      cursor: "pointer"
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div style={{
                padding: "20px 24px",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: "16px",
                background: "#f8fafc"
              }}>
                {/* Problem Statement / Description */}
                <div style={{
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "16px"
                }}>
                  <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#4f46e5", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
                    Problem Statement / Question
                  </div>
                  <div style={{ fontSize: "13.5px", color: "#1e293b", lineHeight: 1.65, whiteSpace: "pre-wrap" }}>
                    {viewingTaskQuestion.description || "No problem description provided."}
                  </div>
                </div>

                {/* Examples */}
                {examples.length > 0 && (
                  <div style={{
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    padding: "16px"
                  }}>
                    <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "10px" }}>
                      Examples ({examples.length})
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      {examples.map((ex, i) => (
                        <div key={i} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "10px 12px", fontSize: "12.5px" }}>
                          {ex.input !== undefined && (
                            <div style={{ marginBottom: "4px" }}>
                              <strong style={{ color: "#475569" }}>Input: </strong>
                              <code style={{ fontFamily: "monospace", color: "#0f172a" }}>{String(ex.input)}</code>
                            </div>
                          )}
                          {ex.output !== undefined && (
                            <div style={{ marginBottom: ex.explanation ? "4px" : 0 }}>
                              <strong style={{ color: "#475569" }}>Output: </strong>
                              <code style={{ fontFamily: "monospace", color: "#0f172a" }}>{String(ex.output)}</code>
                            </div>
                          )}
                          {ex.explanation && (
                            <div style={{ color: "#64748b", marginTop: "4px" }}>
                              <strong>Explanation:</strong> {ex.explanation}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Constraints */}
                {constraints.length > 0 && (
                  <div style={{
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    padding: "16px"
                  }}>
                    <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
                      Constraints
                    </div>
                    <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "13px", color: "#334155", lineHeight: 1.6 }}>
                      {constraints.map((c, i) => (
                        <li key={i}>{typeof c === "string" ? c : JSON.stringify(c)}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Test Cases */}
                {testCases.length > 0 && (
                  <div style={{
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    padding: "16px"
                  }}>
                    <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "10px" }}>
                      Test Cases ({testCases.length})
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      {testCases.map((tc, i) => (
                        <div key={i} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "10px 12px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                            <span style={{ fontSize: "12px", fontWeight: 700, color: "#334155" }}>Test Case #{i + 1}</span>
                            <span style={{
                              fontSize: "11px",
                              fontWeight: 600,
                              padding: "2px 8px",
                              borderRadius: "9999px",
                              background: tc.isHidden ? "#fef3c7" : "#dcfce7",
                              color: tc.isHidden ? "#b45309" : "#15803d"
                            }}>
                              {tc.isHidden ? "Hidden" : "Sample"}
                            </span>
                          </div>
                          {(() => {
                            const rawInput = tc.input ?? tc.stdin ?? "";
                            const hasInput = String(rawInput).trim() !== "";
                            const rawExpected = tc.expectedOutput ?? tc.expected_output ?? tc.output ?? "";
                            const hasExpected = String(rawExpected).trim() !== "";
                            return (
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", alignItems: "stretch" }}>
                                <div style={{ display: "flex", flexDirection: "column" }}>
                                  <div style={{ fontSize: "11px", fontWeight: 600, color: "#64748b", marginBottom: "4px" }}>Input</div>
                                  <pre style={{
                                    flex: 1,
                                    margin: 0,
                                    padding: "10px 12px",
                                    borderRadius: "8px",
                                    background: "#0f172a",
                                    color: hasInput ? "#e2e8f0" : "#64748b",
                                    fontStyle: hasInput ? "normal" : "italic",
                                    fontSize: "12px",
                                    fontFamily: "monospace",
                                    whiteSpace: "pre-wrap",
                                    wordBreak: "break-word",
                                    minHeight: "42px",
                                    boxSizing: "border-box"
                                  }}>
                                    {hasInput ? rawInput : "(No input)"}
                                  </pre>
                                </div>
                                <div style={{ display: "flex", flexDirection: "column" }}>
                                  <div style={{ fontSize: "11px", fontWeight: 600, color: "#64748b", marginBottom: "4px" }}>Expected Output</div>
                                  <pre style={{
                                    flex: 1,
                                    margin: 0,
                                    padding: "10px 12px",
                                    borderRadius: "8px",
                                    background: "#0f172a",
                                    color: hasExpected ? "#86efac" : "#64748b",
                                    fontStyle: hasExpected ? "normal" : "italic",
                                    fontSize: "12px",
                                    fontFamily: "monospace",
                                    whiteSpace: "pre-wrap",
                                    wordBreak: "break-word",
                                    minHeight: "42px",
                                    boxSizing: "border-box"
                                  }}>
                                    {hasExpected ? rawExpected : "(No output)"}
                                  </pre>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Hints */}
                {hints.length > 0 && (
                  <div style={{
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "10px",
                    padding: "16px"
                  }}>
                    <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>
                      Hints
                    </div>
                    <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "13px", color: "#334155", lineHeight: 1.6 }}>
                      {hints.map((h, i) => (
                        <li key={i}>{typeof h === "string" ? h : JSON.stringify(h)}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div style={{
                padding: "12px 24px",
                borderTop: "1px solid #e2e8f0",
                background: "#ffffff",
                display: "flex",
                justifyContent: "flex-end",
                flexShrink: 0
              }}>
                <button
                  type="button"
                  onClick={() => setViewingTaskQuestion(null)}
                  style={{
                    padding: "8px 18px",
                    background: "#e2e8f0",
                    color: "#334155",
                    border: "none",
                    borderRadius: "8px",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: "pointer"
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: VIEW REFERENCE SOLUTION
      ───────────────────────────────────────────────────────────── */}
      {viewingTaskSolution && (() => {
        const refCode = String(viewingTaskSolution.reference_solution || "").trim();
        const refLang = String(viewingTaskSolution.reference_language || viewingTaskSolution.language || "Java").toUpperCase();

        const handleCopySolution = async () => {
          if (!refCode) return;
          try {
            await navigator.clipboard.writeText(refCode);
            setSolutionCopied(true);
            setTimeout(() => setSolutionCopied(false), 2000);
          } catch (_) {}
        };

        return createPortal(
          <div
            style={{
              position: "fixed",
              inset: 0,
              backgroundColor: "rgba(15, 23, 42, 0.65)",
              backdropFilter: "blur(8px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 100000,
              padding: "16px"
            }}
            onClick={() => setViewingTaskSolution(null)}
          >
            <div
              style={{
                background: "#ffffff",
                borderRadius: "16px",
                width: "min(820px, calc(100vw - 32px))",
                maxHeight: "90vh",
                display: "flex",
                flexDirection: "column",
                boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.25)",
                overflow: "hidden",
                border: "1px solid #cbd5e1"
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div style={{
                padding: "16px 24px",
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                background: "#f8fafc"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                  <div style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "10px",
                    background: "#dcfce7",
                    color: "#15803d",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0
                  }}>
                    <Code2 size={18} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
                      {viewingTaskSolution.title || "Task"} — Reference Solution
                    </h3>
                    <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                      {viewingTaskSolution.topic || "General Assignment"} • {refLang}
                    </p>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                  {refCode && (
                    <button
                      type="button"
                      onClick={handleCopySolution}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "6px 12px",
                        borderRadius: "8px",
                        border: "1px solid #cbd5e1",
                        background: solutionCopied ? "#dcfce7" : "#ffffff",
                        color: solutionCopied ? "#15803d" : "#334155",
                        fontSize: "12px",
                        fontWeight: 700,
                        cursor: "pointer"
                      }}
                    >
                      {solutionCopied ? <Check size={13} /> : <Copy size={13} />}
                      <span>{solutionCopied ? "Copied" : "Copy"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewingTaskSolution(null)}
                    style={{
                      width: "32px",
                      height: "32px",
                      borderRadius: "8px",
                      border: "1px solid #e2e8f0",
                      background: "#ffffff",
                      color: "#475569",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer"
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div style={{ padding: "20px 24px", overflowY: "auto", flex: 1, background: "#f8fafc" }}>
                {refCode ? (
                  <pre style={{
                    margin: 0,
                    padding: "16px",
                    borderRadius: "12px",
                    background: "#0f172a",
                    color: "#e2e8f0",
                    fontSize: "13px",
                    lineHeight: 1.6,
                    fontFamily: "Consolas, 'Fira Code', monospace",
                    overflowX: "auto",
                    whiteSpace: "pre"
                  }}>
                    <code>{refCode}</code>
                  </pre>
                ) : (
                  <div style={{
                    padding: "36px 20px",
                    textAlign: "center",
                    background: "#ffffff",
                    borderRadius: "12px",
                    border: "1px dashed #cbd5e1",
                    color: "#64748b"
                  }}>
                    <Code2 size={28} style={{ margin: "0 auto 10px", opacity: 0.5 }} />
                    <p style={{ margin: 0, fontSize: "14px", fontWeight: 600, color: "#334155" }}>
                      No reference solution added yet
                    </p>
                    <p style={{ margin: "4px 0 0", fontSize: "12.5px" }}>
                      Once the admin adds a Reference Solution to this task, it will appear here automatically.
                    </p>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div style={{
                padding: "12px 24px",
                borderTop: "1px solid #e2e8f0",
                background: "#ffffff",
                display: "flex",
                justifyContent: "flex-end",
                flexShrink: 0
              }}>
                <button
                  type="button"
                  onClick={() => setViewingTaskSolution(null)}
                  style={{
                    padding: "8px 18px",
                    background: "#e2e8f0",
                    color: "#334155",
                    border: "none",
                    borderRadius: "8px",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: "pointer"
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {viewingCodeSubmission && (() => {
        const rawCode = viewingCodeSubmission.code_submission || viewingCodeSubmission.submitted_code || "";
        const submissionLang = (viewingCodeSubmission.language || "java").toLowerCase();
        const fileExtension = submissionLang === "python" ? "py" : submissionLang.includes("c++") || submissionLang.includes("cpp") ? "cpp" : "java";
        const fileName = `Solution.${fileExtension}`;
        const isPassed = viewingCodeSubmission.status === "Passed" || viewingCodeSubmission.status === "Completed";
        const isPartial = viewingCodeSubmission.status === "Partial";
        const marksVal = viewingCodeSubmission.marks_obtained ?? viewingCodeSubmission.score ?? 0;
        const maxPoints = viewingCodeSubmission.total_marks || 100;

        return createPortal(
          <div
            style={{
              position: "fixed",
              inset: 0,
              backgroundColor: "rgba(15, 23, 42, 0.65)",
              backdropFilter: "blur(8px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 100000,
              padding: isCodeFullScreen ? "0px" : "16px",
              transition: "all 0.2s ease"
            }}
            onClick={() => {
              setViewingCodeSubmission(null);
              setIsCodeFullScreen(false);
            }}
          >
            <div
              style={{
                background: "#ffffff",
                borderRadius: isCodeFullScreen ? "0px" : "16px",
                width: isCodeFullScreen ? "100vw" : "min(940px, calc(100vw - 32px))",
                height: isCodeFullScreen ? "100vh" : "auto",
                maxWidth: isCodeFullScreen ? "100vw" : "940px",
                maxHeight: isCodeFullScreen ? "100vh" : "90vh",
                display: "flex",
                flexDirection: "column",
                boxShadow: "0 25px 50px -12px rgba(15, 23, 42, 0.25)",
                overflow: "hidden",
                border: isCodeFullScreen ? "none" : "1px solid #cbd5e1"
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Clean Header Bar */}
              <div style={{
                padding: "16px 24px",
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "#ffffff",
                flexWrap: "wrap",
                gap: "12px",
                flexShrink: 0
              }}>
                {/* Left: Student Info */}
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <div style={{
                    width: "40px",
                    height: "40px",
                    borderRadius: "10px",
                    background: "rgba(79, 70, 229, 0.08)",
                    color: "#4f46e5",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center"
                  }}>
                    <Code2 size={22} />
                  </div>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <h3 style={{ fontSize: "17px", fontWeight: "800", color: "#0f172a", margin: 0 }}>
                        {viewingCodeSubmission.name || "Student"}&apos;s Submitted Code
                      </h3>
                      <span style={{
                        fontSize: "11.5px",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "6px",
                        background: "#f1f5f9",
                        color: "#334155",
                        fontFamily: "monospace"
                      }}>
                        {viewingCodeSubmission.roll_number || "N/A"}
                      </span>
                    </div>
                    <p style={{ fontSize: "12px", color: "#64748b", margin: "2px 0 0 0" }}>
                      Task: <strong style={{ color: "#334155" }}>{viewingCodeSubmission.task_title || "Assignment"}</strong>
                      {viewingCodeSubmission.department ? ` • ${viewingCodeSubmission.department}` : ""}
                    </p>
                  </div>
                </div>

                {/* Right: Badges & Actions */}
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{
                    background: "#4f46e5",
                    color: "#ffffff",
                    padding: "4px 10px",
                    borderRadius: "6px",
                    fontWeight: 700,
                    fontSize: "11.5px"
                  }}>
                    {(viewingCodeSubmission.language || "Java").toUpperCase()}
                  </span>
                  <span style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "4px 10px",
                    borderRadius: "6px",
                    fontWeight: 700,
                    fontSize: "11.5px",
                    background: isPassed ? "#dcfce7" : isPartial ? "#fef3c7" : "#fee2e2",
                    color: isPassed ? "#15803d" : isPartial ? "#b45309" : "#b91c1c",
                    border: `1px solid ${isPassed ? "#bbf7d0" : isPartial ? "#fde68a" : "#fecaca"}`
                  }}>
                    <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "currentColor" }} />
                    {viewingCodeSubmission.status || "Submitted"}
                  </span>
                  <span style={{
                    background: "#f8fafc",
                    color: "#0f172a",
                    padding: "4px 10px",
                    borderRadius: "6px",
                    fontWeight: 700,
                    fontSize: "12px",
                    border: "1px solid #e2e8f0"
                  }}>
                    Score: {marksVal} / {maxPoints} pts
                  </span>

                  <button
                    type="button"
                    onClick={() => handleCopyCode(rawCode)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      padding: "5px 12px",
                      background: codeCopied ? "#16a34a" : "#ffffff",
                      color: codeCopied ? "#ffffff" : "#334155",
                      border: `1px solid ${codeCopied ? "#16a34a" : "#cbd5e1"}`,
                      borderRadius: "6px",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                      transition: "all 0.15s ease"
                    }}
                  >
                    {codeCopied ? <Check size={13} /> : <Copy size={13} />}
                    {codeCopied ? "Copied!" : "Copy Code"}
                  </button>

                  <button
                    type="button"
                    onClick={() => downloadSubmissionCode(viewingCodeSubmission)}
                    title="Download Solution"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      padding: "5px 12px",
                      background: "#ffffff",
                      color: "#334155",
                      border: "1px solid #cbd5e1",
                      borderRadius: "6px",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer"
                    }}
                  >
                    <Download size={13} />
                    Download
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsCodeFullScreen(!isCodeFullScreen)}
                    title={isCodeFullScreen ? "Exit Fullscreen" : "Fullscreen"}
                    style={{
                      background: "#ffffff",
                      border: "1px solid #cbd5e1",
                      borderRadius: "6px",
                      width: "32px",
                      height: "32px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#475569",
                      cursor: "pointer"
                    }}
                  >
                    {isCodeFullScreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setViewingCodeSubmission(null);
                      setIsCodeFullScreen(false);
                    }}
                    style={{
                      background: "#f1f5f9",
                      border: "none",
                      borderRadius: "6px",
                      width: "32px",
                      height: "32px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#64748b",
                      cursor: "pointer"
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "#fee2e2"; e.currentTarget.style.color = "#dc2626"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "#f1f5f9"; e.currentTarget.style.color = "#64748b"; }}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Modal Body: Plain Code + Auto-Evaluation + Instructor Feedback */}
              <div style={{
                padding: "20px 24px",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: "16px",
                background: "#f8fafc"
              }}>
                {/* Plain Code Snippet Box */}
                <div style={{
                  flexShrink: 0,
                  display: "flex",
                  flexDirection: "column",
                  borderRadius: "10px",
                  overflow: "hidden",
                  border: "1px solid #1e293b",
                  background: "#0f172a",
                  boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1)"
                }}>
                  <div style={{
                    padding: "8px 16px",
                    background: "#1e293b",
                    borderBottom: "1px solid #334155",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center"
                  }}>
                    <span style={{ fontSize: "12px", color: "#94a3b8", fontFamily: "monospace", fontWeight: 600 }}>
                      {fileName}
                    </span>
                    <span style={{ fontSize: "11px", color: "#64748b", fontFamily: "monospace" }}>
                      {rawCode.length} characters
                    </span>
                  </div>
                  <pre style={{
                    margin: 0,
                    padding: "16px 20px",
                    color: "#f8fafc",
                    fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, Monaco, monospace",
                    fontSize: "13.5px",
                    lineHeight: "1.65",
                    whiteSpace: "pre",
                    maxHeight: isCodeFullScreen ? "calc(100vh - 280px)" : "420px",
                    overflowY: "auto",
                    overflowX: "auto",
                    scrollbarWidth: "thin",
                    scrollbarColor: "#64748b #0f172a"
                  }}>
                    <code>{rawCode || "// No code submitted by student"}</code>
                  </pre>
                </div>

                {/* Auto-Evaluation Result Banner */}
                <div style={{
                  flexShrink: 0,
                  padding: "12px 16px",
                  borderRadius: "10px",
                  background: isPassed ? "#f0fdf4" : viewingCodeSubmission.status === "Compilation Error" ? "#fef2f2" : "#ffffff",
                  border: `1px solid ${isPassed ? "#bbf7d0" : viewingCodeSubmission.status === "Compilation Error" ? "#fecaca" : "#e2e8f0"}`
                }}>
                  <div style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    marginBottom: viewingCodeSubmission.feedback ? "8px" : "0"
                  }}>
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "13px",
                      fontWeight: 700,
                      color: isPassed ? "#15803d" : viewingCodeSubmission.status === "Compilation Error" ? "#991b1b" : "#334155"
                    }}>
                      <Terminal size={15} />
                      <span>
                        {viewingCodeSubmission.status === "Compilation Error"
                          ? "Compilation / Runtime Error Details"
                          : "Auto-Evaluation: " + (viewingCodeSubmission.status || "Submitted")}
                      </span>
                    </div>
                    <span style={{
                      fontSize: "12px",
                      fontWeight: 700,
                      color: isPassed ? "#15803d" : "#475569"
                    }}>
                      Score: {marksVal} / {maxPoints} pts
                    </span>
                  </div>
                  {viewingCodeSubmission.feedback && (
                    <pre style={{
                      margin: 0,
                      padding: "10px 14px",
                      background: "#0f172a",
                      color: isPassed ? "#86efac" : viewingCodeSubmission.status === "Compilation Error" ? "#fca5a5" : "#94a3b8",
                      borderRadius: "8px",
                      fontFamily: "monospace",
                      fontSize: "12px",
                      lineHeight: "1.5",
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                      maxHeight: "160px",
                      overflow: "auto",
                      scrollbarWidth: "thin",
                      scrollbarColor: "#64748b #0f172a"
                    }}>
                      {viewingCodeSubmission.feedback}
                    </pre>
                  )}
                </div>

                {/* Instructor & Mentor Code Review Feedback (Optional) */}
                <div style={{
                  flexShrink: 0,
                  borderRadius: "10px",
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  padding: "16px",
                  boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)"
                }}>
                  <div style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: "6px"
                  }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <MessageSquare size={16} color="#4f46e5" />
                      <span style={{ fontSize: "13.5px", fontWeight: 700, color: "#0f172a" }}>
                        Instructor &amp; Mentor Feedback
                      </span>
                      <span style={{
                        fontSize: "11px",
                        fontWeight: 600,
                        padding: "2px 8px",
                        borderRadius: "9999px",
                        background: "#f1f5f9",
                        color: "#64748b"
                      }}>
                        Optional
                      </span>
                    </div>
                    {feedbackSuccess && (
                      <span style={{
                        fontSize: "12px",
                        fontWeight: 600,
                        color: "#16a34a",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px"
                      }}>
                        <Check size={14} /> Feedback saved successfully!
                      </span>
                    )}
                  </div>
                  <p style={{ fontSize: "12px", color: "#64748b", margin: "0 0 10px 0" }}>
                    Give optional comments, edge-case suggestions, or performance feedback to the student.
                  </p>

                  {/* Quick Feedback Suggestions */}
                  <div className="mentor-quick-feedback-row" style={{ marginBottom: "10px" }}>
                    {QUICK_FEEDBACK_OPTIONS.map((opt, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleAddQuickFeedback(opt)}
                        className="mentor-quick-feedback-pill"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>

                  <textarea
                    value={reviewFeedbackText}
                    onChange={(e) => setReviewFeedbackText(e.target.value)}
                    placeholder="Write code feedback, suggestions, or pointers for the student (optional)..."
                    rows={3}
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: "8px",
                      border: "1px solid #cbd5e1",
                      fontSize: "13px",
                      fontFamily: "inherit",
                      outline: "none",
                      resize: "vertical",
                      background: "#f8fafc",
                      color: "#0f172a",
                      boxSizing: "border-box",
                      transition: "border-color 0.15s ease"
                    }}
                    onFocus={(e) => (e.target.style.borderColor = "#4f46e5")}
                    onBlur={(e) => (e.target.style.borderColor = "#cbd5e1")}
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "8px" }}>
                    <button
                      type="button"
                      onClick={handleSaveFeedback}
                      disabled={savingFeedback}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "6px 16px",
                        background: "#4f46e5",
                        color: "#ffffff",
                        border: "none",
                        borderRadius: "6px",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: savingFeedback ? "not-allowed" : "pointer",
                        opacity: savingFeedback ? 0.7 : 1,
                        transition: "all 0.15s ease"
                      }}
                      onMouseEnter={(e) => { if (!savingFeedback) e.currentTarget.style.background = "#4338ca"; }}
                      onMouseLeave={(e) => { if (!savingFeedback) e.currentTarget.style.background = "#4f46e5"; }}
                    >
                      {savingFeedback ? <RefreshCw size={12} className="mentor-spin" /> : <Check size={12} />}
                      {savingFeedback ? "Saving..." : viewingCodeSubmission.instructor_feedback ? "Update Feedback" : "Save Feedback"}
                    </button>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div style={{
                padding: "12px 24px",
                borderTop: "1px solid #e2e8f0",
                background: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexShrink: 0
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "#64748b", fontSize: "12px" }}>
                  <Clock size={14} />
                  <span>Submitted: {viewingCodeSubmission.submitted_at ? formatLocalDateTime(viewingCodeSubmission.submitted_at, "N/A") : "N/A"}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setViewingCodeSubmission(null);
                    setIsCodeFullScreen(false);
                  }}
                  style={{
                    padding: "8px 18px",
                    background: "#e2e8f0",
                    color: "#334155",
                    border: "none",
                    borderRadius: "8px",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: "pointer"
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "#cbd5e1")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "#e2e8f0")}
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}
    </div>
  );
}
