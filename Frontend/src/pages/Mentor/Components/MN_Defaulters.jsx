import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch } from '../../../utils/api';
import {
  AlertCircle,
  Search,
  Filter,
  ShieldAlert,
  UserX,
  UserPlus,
  CheckCircle2,
  XCircle,
  Clock,
  X,
  Download,
  Loader2,
} from "lucide-react";
import CustomSelect from '../../../components/ui/CustomSelect';
import { exportReportToExcel } from '../../../utils/reportExporter';
import "../Styles/MN_Defaulters.css";

const unwrap = (response) => {
  if (!response || response.error) return null;
  return response.data !== undefined ? response.data : response;
};

const getPayload = (response) => {
  const payload = unwrap(response);
  return payload && typeof payload === "object" ? payload : {};
};

const getDefaulters = (response) => {
  const payload = getPayload(response);
  if (Array.isArray(payload.defaulters)) return payload.defaulters;
  if (Array.isArray(payload.queue)) return payload.queue;
  if (Array.isArray(payload.records)) return payload.records;
  if (Array.isArray(response?.data)) return response.data;
  return [];
};

const textValue = (value) => {
  if (value === undefined || value === null) return null;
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
  const cleaned = typeof value === "string" ? value.replace(/%/g, "").trim() : value;
  if (cleaned === "") return null;
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : null;
};

const formatNumber = (value, suffix = "") => {
  const number = asNumber(value);
  return number === null ? "N/A" : `${number}${suffix}`;
};

const riskClass = (risk) => {
  const value = textValue(risk)?.toLowerCase() || "";
  if (value.includes("high") || value.includes("critical")) return "mentor-defaulter-risk-badge--high";
  if (value.includes("low")) return "mentor-defaulter-risk-badge--low";
  return "mentor-defaulter-risk-badge--medium";
};

const resolveStudentRiskLevel = (student) => {
  const raw = textValue(firstValue(student, ["riskLevel", "risk_level", "risk", "priority"]));
  const low = raw ? raw.toLowerCase() : "";
  if (low.includes("high") || low.includes("critical")) return "High Risk";
  if (low.includes("moderate") || low.includes("medium")) return "Moderate Risk";
  if (low.includes("low")) return "Low Risk";

  const att = asNumber(firstValue(student, ["attendance", "attendance_score", "attendancePct"]));
  const score = asNumber(firstValue(student, ["lastTestScore", "last_test_score", "overall_score", "overallScore"]));
  const batchText = textValue(firstValue(student, ["batch", "batchName", "batch_name"])) || "";
  const batchJoined = student.batchJoined !== undefined ? Boolean(student.batchJoined) : !/^(not joined|unassigned|not enrolled)$/i.test(batchText);
  const totalT = Number(student.totalTasks || 0);
  const doneT = Number(student.tasksCompleted || 0);
  const taskPct = totalT > 0 ? Math.round((doneT / totalT) * 100) : null;

  if (!batchJoined || (att !== null && att < 50) || (score !== null && score < 40) || (taskPct !== null && taskPct < 30)) {
    return "High Risk";
  }
  if ((att !== null && att < 75) || (score !== null && score < 60) || (taskPct !== null && taskPct < 60)) {
    return "Moderate Risk";
  }
  return "Low Risk";
};

const statusPillStyle = (status) => {
  const s = String(status || "").toLowerCase();
  if (s === "approved") {
    return { background: "#dcfce7", color: "#15803d", border: "1px solid #bbf7d0" };
  }
  if (s === "rejected") {
    return { background: "#fee2e2", color: "#b91c1c", border: "1px solid #fecaca" };
  }
  return { background: "#fef3c7", color: "#b45309", border: "1px solid #fde68a" };
};

export default function Defaulters({ apiEndpoint = "/mentor/defaulters" }) {
  const isMentorView = apiEndpoint.includes("/mentor/");
  const isAdminView = apiEndpoint.includes("/admin");

  const [activeTab, setActiveTab] = useState("defaulters");
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRisk, setSelectedRisk] = useState('All');
  const [selectedApprovalStatus, setSelectedApprovalStatus] = useState('All');
  const [defaulters, setDefaulters] = useState([]);
  const [mentees, setMentees] = useState([]);
  const [requests, setRequests] = useState([]);
  const [hasAttendanceData, setHasAttendanceData] = useState(null);
  const [attendanceThreshold, setAttendanceThreshold] = useState(null);
  const [loading, setLoading] = useState(true);

  const [modalStudent, setModalStudent] = useState(null);
  const [reasonText, setReasonText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [reviewingAction, setReviewingAction] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [bannerMsg, setBannerMsg] = useState(null);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const response = await apiFetch(apiEndpoint);
      const payload = getPayload(response);
      setDefaulters(getDefaulters(response));
      setMentees(Array.isArray(payload.students) ? payload.students : []);
      setRequests(Array.isArray(payload.requests) ? payload.requests : []);
      setHasAttendanceData(typeof payload.hasAttendanceData === "boolean" ? payload.hasAttendanceData : null);
      setAttendanceThreshold(asNumber(payload.attendanceThreshold));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [apiEndpoint]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pendingRequests = useMemo(
    () => requests.filter((r) => String(r.approval_status || "").toLowerCase() === "pending"),
    [requests]
  );

  const riskLevels = ["All", "High Risk", "Moderate Risk", "Low Risk"];

  const filteredDefaulters = defaulters.filter((student) => {
    const values = [
      student.name,
      student.rollNo,
      student.rollNumber,
      student.batch,
      student.reason,
      student.reasons,
    ].map(textValue);
    const matchesSearch = !searchTerm.trim() || values.some((value) => value?.toLowerCase().includes(searchTerm.trim().toLowerCase()));
    const risk = resolveStudentRiskLevel(student);
    const matchesRisk = selectedRisk === "All" || risk === selectedRisk;
    return matchesSearch && matchesRisk;
  });

  const filteredMentees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return mentees;
    return mentees.filter((s) =>
      [s.name, s.rollNo, s.batch, s.department]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [mentees, searchTerm]);

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return requests.filter((r) => {
      const statusVal = String(r.approval_status || "pending").toLowerCase();
      if (selectedApprovalStatus !== "All" && statusVal !== selectedApprovalStatus) {
        return false;
      }
      if (!q) return true;
      return [r.student_name, r.roll_number, r.department, r.mentor_name, r.current_batch_name, r.reason]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [requests, searchTerm, selectedApprovalStatus]);

  const handleSubmitDefaulterRequest = async (e) => {
    e.preventDefault();
    if (!modalStudent) return;
    setSubmitting(true);
    setBannerMsg(null);
    try {
      const res = await apiFetch("/mentor/defaulters/request", {
        method: "POST",
        body: JSON.stringify({
          studentId: modalStudent.userId,
          reason: reasonText.trim() || null,
        }),
      });
      if (res?.error || res?.success === false) {
        setBannerMsg({ type: "error", text: res?.message || res?.error || "Failed to submit defaulter request." });
      } else {
        setBannerMsg({
          type: "success",
          text: `${modalStudent.name} submitted for Admin approval. They will appear in Defaulters once approved.`,
        });
        setModalStudent(null);
        setReasonText("");
        await loadData();
      }
    } catch (err) {
      setBannerMsg({ type: "error", text: err?.message || "Failed to submit defaulter request." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminReview = async (requestId, action) => {
    setReviewingId(requestId);
    setReviewingAction(action);
    setBannerMsg(null);
    try {
      const res = await apiFetch(`/interventions/admin/requests/${requestId}`, {
        method: "PATCH",
        body: JSON.stringify({ action }),
      });
      if (res?.error || res?.success === false) {
        setBannerMsg({ type: "error", text: res?.message || res?.error || "Failed to update request." });
      } else {
        const nextStatus = action === "approve" ? "approved" : "rejected";
        setRequests((prev) =>
          prev.map((item) => (item.id === requestId ? { ...item, approval_status: nextStatus } : item))
        );
        setBannerMsg({
          type: "success",
          text: action === "approve" ? "Defaulter request approved and added to Defaulters." : "Defaulter request rejected.",
        });
        await loadData({ silent: true });
      }
    } catch (err) {
      setBannerMsg({ type: "error", text: err?.message || "Failed to review request." });
    } finally {
      setReviewingId(null);
      setReviewingAction(null);
    }
  };

  const handleDownloadReport = async () => {
    setDownloading(true);
    try {
      const now = new Date();
      const todayLocal = `${String(now.getDate()).padStart(2, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${now.getFullYear()}`;
      let currentUserName = "";
      try {
        const u = JSON.parse(sessionStorage.getItem("user") || localStorage.getItem("user") || "{}");
        currentUserName = u?.name || "";
      } catch {}

      const batchNames = [...new Set(
        filteredDefaulters
          .map((r) => textValue(firstValue(r, ["batch", "batchName", "batch_name"])))
          .filter((b) => b && !/^(not joined|unassigned|not enrolled)$/i.test(b))
      )];
      const batchLabel = batchNames.length === 1 ? batchNames[0] : (batchNames.length > 1 ? "All Batches" : "Batch");
      let sheetName = "Defaulters";
      let title = `${batchLabel} Defaulters`;
      let fileName = `TrainX_Defaulters_${todayLocal}`;
      let columns = [];
      let rows = [];

      if (activeTab === "add" && isMentorView) {
        sheetName = "Mentees Risk Stats";
        title = "Mentor Mentees Defaulter Eligibility Report";
        fileName = `TrainX_Mentees_Stats_${todayLocal}`;
        columns = [
          { key: "name", label: "Student Name", align: "left", width: 26 },
          { key: "rollNo", label: "Roll No", width: 16 },
          { key: "department", label: "Department", align: "left", width: 22, accessor: (r) => textValue(firstValue(r, ["department", "department_name", "departmentName"])) || "N/A" },
          { key: "batchStatus", label: "Batch Status", width: 24, accessor: (r) => (r.batchJoined ? `Joined (${r.batch})` : "Not Joined") },
          { key: "attendance", label: "Attendance %", width: 14, accessor: (r) => (r.attendance === null || r.attendance === undefined ? "N/A" : `${r.attendance}%`) },
          { key: "tasks", label: "Tasks Completed", width: 16, accessor: (r) => `${r.tasksCompleted ?? 0} / ${r.totalTasks ?? 0}` },
          { key: "requestStatus", label: "Approval Status", width: 20, accessor: (r) => (r.requestStatus ? String(r.requestStatus).toUpperCase() : "—") },
        ];
        rows = filteredMentees;
      } else if (activeTab === "approvals" && isAdminView) {
        sheetName = "Mentor Approvals";
        title = "Mentor Defaulter Approval Requests";
        fileName = `TrainX_Defaulter_Approvals_${todayLocal}`;
        columns = [
          { key: "student_name", label: "Student Name", align: "left", width: 24 },
          { key: "roll_number", label: "Roll No", width: 16 },
          { key: "department", label: "Department", align: "left", width: 22, accessor: (r) => textValue(firstValue(r, ["department", "department_name", "departmentName"])) || "N/A" },
          { key: "mentor_name", label: "Mentor", align: "left", width: 22 },
          { key: "batchStatus", label: "Batch Status", width: 22, accessor: (r) => (r.batch_joined ? `Joined (${r.current_batch_name || r.batch_name})` : "Not Joined") },
          { key: "attendance_pct", label: "Attendance %", width: 14, accessor: (r) => (r.attendance_pct === null || r.attendance_pct === undefined ? "N/A" : `${Number(r.attendance_pct)}%`) },
          { key: "tasks", label: "Tasks Completed", width: 16, accessor: (r) => `${r.tasks_completed ?? 0} / ${r.total_tasks ?? 0}` },
          { key: "reason", label: "Reason", align: "left", width: 32, accessor: (r) => r.reason || "No reason provided" },
          { key: "approval_status", label: "Status", width: 14, accessor: (r) => String(r.approval_status || "pending").toUpperCase() },
        ];
        rows = filteredRequests.filter(
          (r) => String(r.approval_status || "").toLowerCase() === "approved"
        );
      } else {
        columns = [
          { key: "name", label: "Student Name", align: "left", width: 24, accessor: (r) => textValue(firstValue(r, ["name", "student_name", "studentName"])) || "N/A" },
          { key: "rollNo", label: "Roll No", width: 16, accessor: (r) => textValue(firstValue(r, ["rollNo", "rollNumber", "roll_number"])) || "N/A" },
          { key: "department", label: "Department", align: "left", width: 22, accessor: (r) => textValue(firstValue(r, ["department", "department_name", "departmentName"])) || "N/A" },
          { key: "batch", label: "Batch", width: 22, accessor: (r) => textValue(firstValue(r, ["batch", "batchName", "batch_name"])) || "Not Joined" },
          { key: "attendance", label: "Attendance", width: 14, accessor: (r) => formatNumber(firstValue(r, ["attendance", "attendance_score", "attendancePct"]), "%") },
          {
            key: "tasks",
            label: "Tasks Completed",
            width: 16,
            accessor: (r) =>
              r.tasksCompleted !== undefined && r.tasksCompleted !== null
                ? `${r.tasksCompleted} / ${r.totalTasks ?? 0}`
                : (() => {
                    const missed = asNumber(firstValue(r, ["missedAssignments", "missed_assignments"]));
                    return missed === null ? "N/A" : `${missed} missed`;
                  })(),
          },
          {
            key: "quizzesAttempted",
            label: "No. of Quiz Attempted",
            width: 20,
            accessor: (r) => {
              const cnt = firstValue(r, ["quizzesAttempted", "quizzes_attempted", "assessmentAttempts", "quiz_attempts_count"]);
              const tot = firstValue(r, ["totalQuizzes", "total_quizzes", "total_quizzes_count"]);
              const a = cnt !== null && cnt !== undefined ? Number(cnt) : 0;
              const t = tot !== null && tot !== undefined ? Number(tot) : 0;
              return `${a} / ${t}`;
            },
          },
          {
            key: "reason",
            label: "Defaulter Reason",
            align: "left",
            width: 34,
            accessor: (r) => {
              const rawReason = r.reason ?? r.reasons;
              return Array.isArray(rawReason) ? (rawReason.join(", ") || "N/A") : (textValue(rawReason) || "N/A");
            },
          },
        ];
        rows = filteredDefaulters;
      }

      if (rows.length === 0) {
        setBannerMsg({
          type: "error",
          text: activeTab === "approvals" && isAdminView
            ? "No approved mentor requests available to download."
            : "No records available to download.",
        });
        return;
      }

      const trainerLabel = isMentorView && currentUserName ? currentUserName : "All Mentors";
      await exportReportToExcel({
        fileName,
        sheetName,
        title,
        subtitle: `Trainer: ${trainerLabel}`,
        trainerName: trainerLabel,
        reportDate: todayLocal,
        columns,
        rows,
      });
    } catch (err) {
      setBannerMsg({ type: "error", text: err?.message || "Failed to download report." });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mentor-defaulters-container">
      <div className="mentor-page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h2 className="mentor-page-title mentor-defaulter-header-title">
            <AlertCircle size={20} color="#e11d48" />
            <span>Defaulters &amp; Performance Risk Queue</span>
          </h2>
          <p className="mentor-page-subtitle mentor-defaulter-header-sub">
            {isMentorView
              ? "View confirmed defaulters or nominate mentees for admin defaulter approval."
              : "Review mentor defaulter nominations and monitor confirmed defaulters."}
            {attendanceThreshold === null ? "" : ` (${attendanceThreshold}% attendance threshold)`}
          </p>
        </div>

        <button
          type="button"
          disabled={loading || downloading}
          onClick={handleDownloadReport}
          style={{
            padding: "9px 16px",
            borderRadius: "10px",
            fontSize: "13px",
            fontWeight: 700,
            cursor: loading || downloading ? "not-allowed" : "pointer",
            border: "1px solid #059669",
            background: "#059669",
            color: "#ffffff",
            display: "inline-flex",
            alignItems: "center",
            gap: "7px",
            boxShadow: "0 2px 8px rgba(5, 150, 105, 0.2)",
            opacity: loading || downloading ? 0.7 : 1,
          }}
        >
          <Download size={15} />
          <span>{downloading ? "Exporting..." : "Download Report"}</span>
        </button>
      </div>

      {/* Segmented Navigation Tabs */}
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          alignSelf: "flex-start",
          width: "fit-content",
          maxWidth: "100%",
          gap: "4px",
          padding: "4px",
          borderRadius: "12px",
          background: "#f1f5f9",
          border: "1px solid #e2e8f0",
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={() => { setActiveTab("defaulters"); setSearchTerm(""); }}
          style={{
            padding: "8px 14px",
            borderRadius: "9px",
            fontSize: "13px",
            fontWeight: 700,
            cursor: "pointer",
            border: "none",
            background: activeTab === "defaulters" ? "#ffffff" : "transparent",
            color: activeTab === "defaulters" ? "#0f172a" : "#64748b",
            boxShadow: activeTab === "defaulters" ? "0 1px 3px rgba(15, 23, 42, 0.1)" : "none",
            display: "inline-flex",
            alignItems: "center",
            gap: "7px",
          }}
        >
          <ShieldAlert size={15} color={activeTab === "defaulters" ? "#e11d48" : "#64748b"} />
          <span>Confirmed Defaulters</span>
          <span style={{
            fontSize: "11px",
            fontWeight: 700,
            padding: "1px 7px",
            borderRadius: "999px",
            background: activeTab === "defaulters" ? "#ffe4e6" : "#e2e8f0",
            color: activeTab === "defaulters" ? "#be123c" : "#475569",
          }}>
            {defaulters.length}
          </span>
        </button>

        {isMentorView && (
          <button
            type="button"
            onClick={() => { setActiveTab("add"); setSearchTerm(""); }}
            style={{
              padding: "8px 14px",
              borderRadius: "9px",
              fontSize: "13px",
              fontWeight: 700,
              cursor: "pointer",
              border: "none",
              background: activeTab === "add" ? "#ffffff" : "transparent",
              color: activeTab === "add" ? "#0f172a" : "#64748b",
              boxShadow: activeTab === "add" ? "0 1px 3px rgba(15, 23, 42, 0.1)" : "none",
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
            }}
          >
            <UserPlus size={15} color={activeTab === "add" ? "#4f46e5" : "#64748b"} />
            <span>Add Student to Defaulter</span>
            <span style={{
              fontSize: "11px",
              fontWeight: 700,
              padding: "1px 7px",
              borderRadius: "999px",
              background: activeTab === "add" ? "#e0e7ff" : "#e2e8f0",
              color: activeTab === "add" ? "#4338ca" : "#475569",
            }}>
              {mentees.length}
            </span>
          </button>
        )}

        {isAdminView && (
          <button
            type="button"
            onClick={() => { setActiveTab("approvals"); setSearchTerm(""); }}
            style={{
              padding: "8px 14px",
              borderRadius: "9px",
              fontSize: "13px",
              fontWeight: 700,
              cursor: "pointer",
              border: "none",
              background: activeTab === "approvals" ? "#ffffff" : "transparent",
              color: activeTab === "approvals" ? "#0f172a" : "#64748b",
              boxShadow: activeTab === "approvals" ? "0 1px 3px rgba(15, 23, 42, 0.1)" : "none",
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
            }}
          >
            <Clock size={15} color={activeTab === "approvals" ? "#4f46e5" : "#64748b"} />
            <span>Mentor Approvals</span>
            <span style={{
              fontSize: "11px",
              fontWeight: 700,
              padding: "1px 7px",
              borderRadius: "999px",
              background: activeTab === "approvals" ? "#e0e7ff" : "#e2e8f0",
              color: activeTab === "approvals" ? "#4338ca" : "#475569",
            }}>
              {pendingRequests.length} Pending
            </span>
          </button>
        )}
      </div>

      {bannerMsg && (
        <div
          style={{
            marginBottom: "14px",
            padding: "10px 14px",
            borderRadius: "10px",
            fontSize: "13px",
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: bannerMsg.type === "error" ? "#fef2f2" : "#ecfdf5",
            color: bannerMsg.type === "error" ? "#b91c1c" : "#047857",
            border: `1px solid ${bannerMsg.type === "error" ? "#fecaca" : "#a7f3d0"}`,
          }}
        >
          <span>{bannerMsg.text}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            style={{ background: "transparent", border: "none", cursor: "pointer", color: "inherit" }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {hasAttendanceData === false && activeTab === "defaulters" && (
        <div className="mentor-defaulter-alert-banner">
          <AlertCircle size={18} color="#b45309" />
          <span>Attendance data is not available yet.</span>
        </div>
      )}

      <div className="mentor-defaulter-card">
        <div className="mentor-defaulter-controls">
          <div className="mentor-defaulter-search-wrap">
            <Search size={18} className="mentor-defaulter-search-icon" />
            <input
              type="text"
              placeholder={
                activeTab === "add"
                  ? "Search mentee by name, roll number, or batch..."
                  : activeTab === "approvals"
                  ? "Search by student, mentor, batch, or reason..."
                  : "Search defaulters by student name, roll number, or reason..."
              }
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              className="mentor-defaulter-search-input"
            />
          </div>
          {activeTab === "defaulters" && (
            <div className="mentor-defaulter-filter-wrap">
              <Filter size={16} color="#64748b" />
              <CustomSelect
                value={selectedRisk}
                options={riskLevels.map((risk) => ({
                  value: risk,
                  label: risk === "All" ? "All Risk Levels" : risk
                }))}
                onChange={(val) => setSelectedRisk(val)}
                placeholder="All Risk Levels"
              />
            </div>
          )}
          {activeTab === "approvals" && isAdminView && (
            <div className="mentor-defaulter-filter-wrap">
              <Filter size={16} color="#64748b" />
              <CustomSelect
                value={selectedApprovalStatus}
                options={[
                  { value: "All", label: "All Statuses" },
                  { value: "pending", label: "Pending" },
                  { value: "approved", label: "Approved" },
                  { value: "rejected", label: "Rejected" },
                ]}
                onChange={(val) => setSelectedApprovalStatus(val)}
                placeholder="All Statuses"
              />
            </div>
          )}
        </div>

        {loading ? (
          <div className="mentor-defaulter-state-box">
            <p className="mentor-defaulter-state-text">Loading defaulters...</p>
          </div>
        ) : activeTab === "add" && isMentorView ? (
          filteredMentees.length === 0 ? (
            <div className="mentor-defaulter-state-box">
              <UserX size={36} color="#94a3b8" style={{ marginBottom: "0.5rem" }} />
              <p className="mentor-defaulter-state-text">No mentees found.</p>
            </div>
          ) : (
            <div className="mentor-table-responsive">
              <table className="mentor-defaulter-table">
                <thead>
                  <tr>
                    <th>Student Name</th>
                    <th>Roll No</th>
                    <th>Department</th>
                    <th>Batch Status</th>
                    <th>Attendance %</th>
                    <th>Tasks Completed</th>
                    <th>Approval Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMentees.map((st) => {
                    const stStatus = st.requestStatus ? String(st.requestStatus).toLowerCase() : null;
                    const handleDownloadReport = async () => {
    setDownloading(true);
    try {
      const now = new Date();
      const todayLocal = `${String(now.getDate()).padStart(2, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${now.getFullYear()}`;
      let currentUserName = "";
      try {
        const u = JSON.parse(sessionStorage.getItem("user") || localStorage.getItem("user") || "{}");
        currentUserName = u?.name || "";
      } catch {}

      const batchNames = [...new Set(
        filteredDefaulters
          .map((r) => textValue(firstValue(r, ["batch", "batchName", "batch_name"])))
          .filter((b) => b && !/^(not joined|unassigned|not enrolled)$/i.test(b))
      )];
      const batchLabel = batchNames.length === 1 ? batchNames[0] : (batchNames.length > 1 ? "All Batches" : "Batch");
      let sheetName = "Defaulters";
      let title = `${batchLabel} Defaulters`;
      let fileName = `TrainX_Defaulters_${todayLocal}`;
      let columns = [];
      let rows = [];

      if (activeTab === "add" && isMentorView) {
        sheetName = "Mentees Risk Stats";
        title = "Mentor Mentees Defaulter Eligibility Report";
        fileName = `TrainX_Mentees_Stats_${todayLocal}`;
        columns = [
          { key: "name", label: "Student Name", align: "left", width: 26 },
          { key: "rollNo", label: "Roll No", width: 16 },
          { key: "department", label: "Department", align: "left", width: 22, accessor: (r) => textValue(firstValue(r, ["department", "department_name", "departmentName"])) || "N/A" },
          { key: "batchStatus", label: "Batch Status", width: 24, accessor: (r) => (r.batchJoined ? `Joined (${r.batch})` : "Not Joined") },
          { key: "attendance", label: "Attendance %", width: 14, accessor: (r) => (r.attendance === null || r.attendance === undefined ? "N/A" : `${r.attendance}%`) },
          { key: "tasks", label: "Tasks Completed", width: 16, accessor: (r) => `${r.tasksCompleted ?? 0} / ${r.totalTasks ?? 0}` },
          { key: "requestStatus", label: "Approval Status", width: 20, accessor: (r) => (r.requestStatus ? String(r.requestStatus).toUpperCase() : "—") },
        ];
        rows = filteredMentees;
      } else if (activeTab === "approvals" && isAdminView) {
        sheetName = "Mentor Approvals";
        title = "Mentor Defaulter Approval Requests";
        fileName = `TrainX_Defaulter_Approvals_${todayLocal}`;
        columns = [
          { key: "student_name", label: "Student Name", align: "left", width: 24 },
          { key: "roll_number", label: "Roll No", width: 16 },
          { key: "department", label: "Department", align: "left", width: 22, accessor: (r) => textValue(firstValue(r, ["department", "department_name", "departmentName"])) || "N/A" },
          { key: "mentor_name", label: "Mentor", align: "left", width: 22 },
          { key: "batchStatus", label: "Batch Status", width: 22, accessor: (r) => (r.batch_joined ? `Joined (${r.current_batch_name || r.batch_name})` : "Not Joined") },
          { key: "attendance_pct", label: "Attendance %", width: 14, accessor: (r) => (r.attendance_pct === null || r.attendance_pct === undefined ? "N/A" : `${Number(r.attendance_pct)}%`) },
          { key: "tasks", label: "Tasks Completed", width: 16, accessor: (r) => `${r.tasks_completed ?? 0} / ${r.total_tasks ?? 0}` },
          { key: "reason", label: "Reason", align: "left", width: 32, accessor: (r) => r.reason || "No reason provided" },
          { key: "approval_status", label: "Status", width: 14, accessor: (r) => String(r.approval_status || "pending").toUpperCase() },
        ];
        rows = filteredRequests.filter(
          (r) => String(r.approval_status || "").toLowerCase() === "approved"
        );
      } else {
        columns = [
          { key: "name", label: "Student Name", align: "left", width: 24, accessor: (r) => textValue(firstValue(r, ["name", "student_name", "studentName"])) || "N/A" },
          { key: "rollNo", label: "Roll No", width: 16, accessor: (r) => textValue(firstValue(r, ["rollNo", "rollNumber", "roll_number"])) || "N/A" },
          { key: "department", label: "Department", align: "left", width: 22, accessor: (r) => textValue(firstValue(r, ["department", "department_name", "departmentName"])) || "N/A" },
          { key: "batch", label: "Batch", width: 22, accessor: (r) => textValue(firstValue(r, ["batch", "batchName", "batch_name"])) || "Not Joined" },
          { key: "attendance", label: "Attendance", width: 14, accessor: (r) => formatNumber(firstValue(r, ["attendance", "attendance_score", "attendancePct"]), "%") },
          {
            key: "tasks",
            label: "Tasks Completed",
            width: 16,
            accessor: (r) =>
              r.tasksCompleted !== undefined && r.tasksCompleted !== null
                ? `${r.tasksCompleted} / ${r.totalTasks ?? 0}`
                : (() => {
                    const missed = asNumber(firstValue(r, ["missedAssignments", "missed_assignments"]));
                    return missed === null ? "N/A" : `${missed} missed`;
                  })(),
          },
          {
            key: "quizzesAttempted",
            label: "No. of Quiz Attempted",
            width: 20,
            accessor: (r) => {
              const cnt = firstValue(r, ["quizzesAttempted", "quizzes_attempted", "assessmentAttempts", "quiz_attempts_count"]);
              const tot = firstValue(r, ["totalQuizzes", "total_quizzes", "total_quizzes_count"]);
              const a = cnt !== null && cnt !== undefined ? Number(cnt) : 0;
              const t = tot !== null && tot !== undefined ? Number(tot) : 0;
              return `${a} / ${t}`;
            },
          },
          {
            key: "reason",
            label: "Defaulter Reason",
            align: "left",
            width: 34,
            accessor: (r) => {
              const rawReason = r.reason ?? r.reasons;
              return Array.isArray(rawReason) ? (rawReason.join(", ") || "N/A") : (textValue(rawReason) || "N/A");
            },
          },
        ];
        rows = filteredDefaulters;
      }

      if (rows.length === 0) {
        setBannerMsg({
          type: "error",
          text: activeTab === "approvals" && isAdminView
            ? "No approved mentor requests available to download."
            : "No records available to download.",
        });
        return;
      }

      const trainerLabel = isMentorView && currentUserName ? currentUserName : "All Mentors";
      await exportReportToExcel({
        fileName,
        sheetName,
        title,
        subtitle: `Trainer: ${trainerLabel}`,
        trainerName: trainerLabel,
        reportDate: todayLocal,
        columns,
        rows,
      });
    } catch (err) {
      setBannerMsg({ type: "error", text: err?.message || "Failed to download report." });
    } finally {
      setDownloading(false);
    }
  };

  return (
                      <tr key={st.userId}>
                        <td style={{ fontWeight: 700, color: "#0f172a" }}>{st.name}</td>
                        <td style={{ color: "#475569", fontWeight: 500 }}>{st.rollNo || "N/A"}</td>
                        <td style={{ color: "#334155", fontWeight: 500 }}>{textValue(firstValue(st, ["department", "department_name", "departmentName"])) || "N/A"}</td>
                        <td>
                          {st.batchJoined ? (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "3px 9px", borderRadius: "999px", fontSize: "12px", fontWeight: 700, background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0" }}>
                              Joined ({st.batch})
                            </span>
                          ) : (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "3px 9px", borderRadius: "999px", fontSize: "12px", fontWeight: 700, background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca" }}>
                              Not Joined
                            </span>
                          )}
                        </td>
                        <td style={{ fontWeight: 800, color: st.attendance !== null && st.attendance < 75 ? "#e11d48" : "#0f172a" }}>
                          {st.attendance === null || st.attendance === undefined ? "N/A" : `${st.attendance}%`}
                        </td>
                        <td style={{ fontWeight: 700, color: "#334155" }}>
                          {st.tasksCompleted ?? 0} / {st.totalTasks ?? 0}
                        </td>
                        <td>
                          {stStatus ? (
                            <span style={{ ...statusPillStyle(stStatus), padding: "3px 10px", borderRadius: "999px", fontSize: "11.5px", fontWeight: 700, textTransform: "capitalize" }}>
                              {stStatus === "pending" ? "Pending Admin Approval" : stStatus}
                            </span>
                          ) : (
                            <span style={{ color: "#94a3b8", fontSize: "12px" }}>—</span>
                          )}
                        </td>
                        <td>
                          {stStatus === "approved" ? (
                            <span style={{ fontSize: "12px", fontWeight: 700, color: "#15803d" }}>In Defaulters</span>
                          ) : stStatus === "pending" ? (
                            <span style={{ fontSize: "12px", fontWeight: 600, color: "#b45309" }}>Awaiting Admin</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => { setModalStudent(st); setReasonText(st.requestReason || ""); }}
                              style={{
                                padding: "6px 12px",
                                borderRadius: "8px",
                                border: "none",
                                background: "#e11d48",
                                color: "#ffffff",
                                fontSize: "12px",
                                fontWeight: 700,
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                              }}
                            >
                              <UserPlus size={13} />
                              <span>{stStatus === "rejected" ? "Resubmit" : "Add to Defaulter"}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === "approvals" && isAdminView ? (
          filteredRequests.length === 0 ? (
            <div className="mentor-defaulter-state-box">
              <UserX size={36} color="#94a3b8" style={{ marginBottom: "0.5rem" }} />
              <p className="mentor-defaulter-state-text">No mentor defaulter requests yet.</p>
            </div>
          ) : (
            <div className="mentor-table-responsive">
              <table className="mentor-defaulter-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Mentor</th>
                    <th>Batch Status</th>
                    <th>Attendance</th>
                    <th>Tasks</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRequests.map((r) => {
                    const stStatus = String(r.approval_status || "pending").toLowerCase();
                    const dept = textValue(firstValue(r, ["department", "department_name", "departmentName"])) || "N/A";
                    const batchName = r.current_batch_name || r.batch_name || "";
                    return (
                      <tr key={r.id}>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <div style={{ fontWeight: 700, color: "#0f172a", fontSize: "13.5px" }}>
                            {r.student_name}
                          </div>
                          <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px", fontWeight: 500 }}>
                            {r.roll_number || "N/A"} • {dept}
                          </div>
                        </td>
                        <td style={{ color: "#334155", fontWeight: 600, whiteSpace: "nowrap" }}>
                          {r.mentor_name || "Mentor"}
                        </td>
                        <td>
                          {r.batch_joined ? (
                            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "4px" }}>
                              <span style={{ display: "inline-flex", padding: "2px 9px", borderRadius: "999px", fontSize: "11.5px", fontWeight: 700, background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0", whiteSpace: "nowrap" }}>
                                Joined
                              </span>
                              {batchName && (
                                <span style={{ fontSize: "12px", color: "#475569", fontWeight: 500, lineHeight: 1.3, maxWidth: "200px" }}>
                                  {batchName}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span style={{ display: "inline-flex", padding: "2px 9px", borderRadius: "999px", fontSize: "11.5px", fontWeight: 700, background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca", whiteSpace: "nowrap" }}>
                              Not Joined
                            </span>
                          )}
                        </td>
                        <td style={{ fontWeight: 800, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: r.attendance_pct !== null && Number(r.attendance_pct) < 75 ? "#e11d48" : "#0f172a" }}>
                          {r.attendance_pct === null || r.attendance_pct === undefined ? "N/A" : `${Number(r.attendance_pct)}%`}
                        </td>
                        <td style={{ fontWeight: 700, color: "#334155", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                          {r.tasks_completed ?? 0} / {r.total_tasks ?? 0}
                        </td>
                        <td style={{ color: "#475569", minWidth: "180px", maxWidth: "260px", lineHeight: 1.45 }}>
                          {r.reason || <span style={{ color: "#94a3b8", fontStyle: "italic" }}>No reason provided</span>}
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <span style={{ ...statusPillStyle(stStatus), padding: "3px 10px", borderRadius: "999px", fontSize: "11.5px", fontWeight: 700, textTransform: "capitalize", display: "inline-block" }}>
                            {stStatus}
                          </span>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          {stStatus === "pending" ? (
                            <div style={{ display: "flex", gap: "6px" }}>
                              <button
                                type="button"
                                disabled={reviewingId === r.id}
                                onClick={() => handleAdminReview(r.id, "approve")}
                                style={{
                                  padding: "5px 10px",
                                  borderRadius: "8px",
                                  border: "none",
                                  background: "#16a34a",
                                  color: "#ffffff",
                                  fontSize: "12px",
                                  fontWeight: 700,
                                  cursor: reviewingId === r.id ? "not-allowed" : "pointer",
                                  opacity: reviewingId === r.id ? 0.8 : 1,
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px",
                                }}
                              >
                                {reviewingId === r.id && reviewingAction === "approve" ? (
                                  <>
                                    <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />
                                    <span>Approving...</span>
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 size={13} />
                                    <span>Approve</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={reviewingId === r.id}
                                onClick={() => handleAdminReview(r.id, "reject")}
                                style={{
                                  padding: "5px 10px",
                                  borderRadius: "8px",
                                  border: "1px solid #fecaca",
                                  background: "#fef2f2",
                                  color: "#b91c1c",
                                  fontSize: "12px",
                                  fontWeight: 700,
                                  cursor: reviewingId === r.id ? "not-allowed" : "pointer",
                                  opacity: reviewingId === r.id ? 0.7 : 1,
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px",
                                }}
                              >
                                {reviewingId === r.id && reviewingAction === "reject" ? (
                                  <>
                                    <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />
                                    <span>Rejecting...</span>
                                  </>
                                ) : (
                                  <>
                                    <XCircle size={13} />
                                    <span>Reject</span>
                                  </>
                                )}
                              </button>
                            </div>
                          ) : (
                            <span style={{ color: "#94a3b8", fontSize: "12px" }}>Reviewed</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : filteredDefaulters.length === 0 ? (
          <div className="mentor-defaulter-state-box">
            <UserX size={36} color="#94a3b8" style={{ marginBottom: "0.5rem" }} />
            <p className="mentor-defaulter-state-text">
              {defaulters.length === 0 ? "No confirmed defaulter records yet." : "No records match the current filters."}
            </p>
          </div>
        ) : (
          <div className="mentor-table-responsive">
            <table className="mentor-defaulter-table">
              <thead>
                <tr>
                  <th>Student Name</th>
                  <th>Roll No</th>
                  <th>Department</th>
                  <th>Batch</th>
                  <th>Attendance</th>
                  <th>Tasks Completed</th>
                  <th>Quiz Attempted</th>
                  <th>Defaulter Reason</th>
                  <th>Risk Level</th>
                </tr>
              </thead>
              <tbody>
                {filteredDefaulters.map((student, index) => {
                  const name = textValue(firstValue(student, ["name", "student_name", "studentName"])) || "N/A";
                  const rollNo = textValue(firstValue(student, ["rollNo", "rollNumber", "roll_number"])) || "N/A";
                  const department = textValue(firstValue(student, ["department", "department_name", "departmentName"])) || "N/A";
                  const batch = textValue(firstValue(student, ["batch", "batchName", "batch_name"])) || "Not Joined";
                  const attendance = formatNumber(firstValue(student, ["attendance", "attendance_score", "attendancePct"]), "%");
                  const tasksDone = student.tasksCompleted !== undefined && student.tasksCompleted !== null
                    ? `${student.tasksCompleted} / ${student.totalTasks ?? 0}`
                    : (() => {
                        const missed = asNumber(firstValue(student, ["missedAssignments", "missed_assignments"]));
                        return missed === null ? "N/A" : `${missed} missed`;
                      })();
                  const quizzesAttemptedVal = firstValue(student, ["quizzesAttempted", "quizzes_attempted", "assessmentAttempts", "quiz_attempts_count"]);
                  const totalQuizzesVal = firstValue(student, ["totalQuizzes", "total_quizzes", "total_quizzes_count"]);
                  const quizzesAttempted = `${quizzesAttemptedVal !== null && quizzesAttemptedVal !== undefined ? quizzesAttemptedVal : 0} / ${totalQuizzesVal !== null && totalQuizzesVal !== undefined ? totalQuizzesVal : 0}`;
                  const rawReason = student.reason ?? student.reasons;
                  const reason = Array.isArray(rawReason) ? (rawReason.join(", ") || "N/A") : (textValue(rawReason) || "N/A");
                  const risk = resolveStudentRiskLevel(student);
                  const handleDownloadReport = async () => {
    setDownloading(true);
    try {
      const now = new Date();
      const todayLocal = `${String(now.getDate()).padStart(2, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${now.getFullYear()}`;
      let currentUserName = "";
      try {
        const u = JSON.parse(sessionStorage.getItem("user") || localStorage.getItem("user") || "{}");
        currentUserName = u?.name || "";
      } catch {}

      const batchNames = [...new Set(
        filteredDefaulters
          .map((r) => textValue(firstValue(r, ["batch", "batchName", "batch_name"])))
          .filter((b) => b && !/^(not joined|unassigned|not enrolled)$/i.test(b))
      )];
      const batchLabel = batchNames.length === 1 ? batchNames[0] : (batchNames.length > 1 ? "All Batches" : "Batch");
      let sheetName = "Defaulters";
      let title = `${batchLabel} Defaulters`;
      let fileName = `TrainX_Defaulters_${todayLocal}`;
      let columns = [];
      let rows = [];

      if (activeTab === "add" && isMentorView) {
        sheetName = "Mentees Risk Stats";
        title = "Mentor Mentees Defaulter Eligibility Report";
        fileName = `TrainX_Mentees_Stats_${todayLocal}`;
        columns = [
          { key: "name", label: "Student Name", align: "left", width: 26 },
          { key: "rollNo", label: "Roll No", width: 16 },
          { key: "department", label: "Department", align: "left", width: 22, accessor: (r) => textValue(firstValue(r, ["department", "department_name", "departmentName"])) || "N/A" },
          { key: "batchStatus", label: "Batch Status", width: 24, accessor: (r) => (r.batchJoined ? `Joined (${r.batch})` : "Not Joined") },
          { key: "attendance", label: "Attendance %", width: 14, accessor: (r) => (r.attendance === null || r.attendance === undefined ? "N/A" : `${r.attendance}%`) },
          { key: "tasks", label: "Tasks Completed", width: 16, accessor: (r) => `${r.tasksCompleted ?? 0} / ${r.totalTasks ?? 0}` },
          { key: "requestStatus", label: "Approval Status", width: 20, accessor: (r) => (r.requestStatus ? String(r.requestStatus).toUpperCase() : "—") },
        ];
        rows = filteredMentees;
      } else if (activeTab === "approvals" && isAdminView) {
        sheetName = "Mentor Approvals";
        title = "Mentor Defaulter Approval Requests";
        fileName = `TrainX_Defaulter_Approvals_${todayLocal}`;
        columns = [
          { key: "student_name", label: "Student Name", align: "left", width: 24 },
          { key: "roll_number", label: "Roll No", width: 16 },
          { key: "department", label: "Department", align: "left", width: 22, accessor: (r) => textValue(firstValue(r, ["department", "department_name", "departmentName"])) || "N/A" },
          { key: "mentor_name", label: "Mentor", align: "left", width: 22 },
          { key: "batchStatus", label: "Batch Status", width: 22, accessor: (r) => (r.batch_joined ? `Joined (${r.current_batch_name || r.batch_name})` : "Not Joined") },
          { key: "attendance_pct", label: "Attendance %", width: 14, accessor: (r) => (r.attendance_pct === null || r.attendance_pct === undefined ? "N/A" : `${Number(r.attendance_pct)}%`) },
          { key: "tasks", label: "Tasks Completed", width: 16, accessor: (r) => `${r.tasks_completed ?? 0} / ${r.total_tasks ?? 0}` },
          { key: "reason", label: "Reason", align: "left", width: 32, accessor: (r) => r.reason || "No reason provided" },
          { key: "approval_status", label: "Status", width: 14, accessor: (r) => String(r.approval_status || "pending").toUpperCase() },
        ];
        rows = filteredRequests.filter(
          (r) => String(r.approval_status || "").toLowerCase() === "approved"
        );
      } else {
        columns = [
          { key: "name", label: "Student Name", align: "left", width: 24, accessor: (r) => textValue(firstValue(r, ["name", "student_name", "studentName"])) || "N/A" },
          { key: "rollNo", label: "Roll No", width: 16, accessor: (r) => textValue(firstValue(r, ["rollNo", "rollNumber", "roll_number"])) || "N/A" },
          { key: "department", label: "Department", align: "left", width: 22, accessor: (r) => textValue(firstValue(r, ["department", "department_name", "departmentName"])) || "N/A" },
          { key: "batch", label: "Batch", width: 22, accessor: (r) => textValue(firstValue(r, ["batch", "batchName", "batch_name"])) || "Not Joined" },
          { key: "attendance", label: "Attendance", width: 14, accessor: (r) => formatNumber(firstValue(r, ["attendance", "attendance_score", "attendancePct"]), "%") },
          {
            key: "tasks",
            label: "Tasks Completed",
            width: 16,
            accessor: (r) =>
              r.tasksCompleted !== undefined && r.tasksCompleted !== null
                ? `${r.tasksCompleted} / ${r.totalTasks ?? 0}`
                : (() => {
                    const missed = asNumber(firstValue(r, ["missedAssignments", "missed_assignments"]));
                    return missed === null ? "N/A" : `${missed} missed`;
                  })(),
          },
          {
            key: "quizzesAttempted",
            label: "No. of Quiz Attempted",
            width: 20,
            accessor: (r) => {
              const cnt = firstValue(r, ["quizzesAttempted", "quizzes_attempted", "assessmentAttempts", "quiz_attempts_count"]);
              const tot = firstValue(r, ["totalQuizzes", "total_quizzes", "total_quizzes_count"]);
              const a = cnt !== null && cnt !== undefined ? Number(cnt) : 0;
              const t = tot !== null && tot !== undefined ? Number(tot) : 0;
              return `${a} / ${t}`;
            },
          },
          {
            key: "reason",
            label: "Defaulter Reason",
            align: "left",
            width: 34,
            accessor: (r) => {
              const rawReason = r.reason ?? r.reasons;
              return Array.isArray(rawReason) ? (rawReason.join(", ") || "N/A") : (textValue(rawReason) || "N/A");
            },
          },
        ];
        rows = filteredDefaulters;
      }

      if (rows.length === 0) {
        setBannerMsg({
          type: "error",
          text: activeTab === "approvals" && isAdminView
            ? "No approved mentor requests available to download."
            : "No records available to download.",
        });
        return;
      }

      const trainerLabel = isMentorView && currentUserName ? currentUserName : "All Mentors";
      await exportReportToExcel({
        fileName,
        sheetName,
        title,
        subtitle: `Trainer: ${trainerLabel}`,
        trainerName: trainerLabel,
        reportDate: todayLocal,
        columns,
        rows,
      });
    } catch (err) {
      setBannerMsg({ type: "error", text: err?.message || "Failed to download report." });
    } finally {
      setDownloading(false);
    }
  };

  return (
                    <tr key={textValue(student.id || student.studentId || student.userId) || index}>
                      <td style={{ fontWeight: 700, color: "#0f172a" }}>{name}</td>
                      <td style={{ color: "#475569", fontWeight: 500 }}>{rollNo}</td>
                      <td style={{ color: "#334155", fontWeight: 500 }}>{department}</td>
                      <td style={{ color: "#334155", fontWeight: 500 }}>{batch}</td>
                      <td style={{ color: "#e11d48", fontWeight: 800 }}>{attendance}</td>
                      <td style={{ color: "#334155", fontWeight: 700 }}>{tasksDone}</td>
                      <td style={{ color: "#0f172a", fontWeight: 800 }}>{quizzesAttempted}</td>
                      <td style={{ color: "#be123c", fontWeight: 600, maxWidth: "280px", lineHeight: 1.4 }}>{reason}</td>
                      <td>
                        <span className={`mentor-defaulter-risk-badge ${riskClass(risk)}`}>
                          <ShieldAlert size={13} />
                          {risk}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Centered Modal over Full-Screen Backdrop (like Join Code) */}
      {modalStudent &&
        createPortal(
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.55)",
              backdropFilter: "blur(4px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "20px",
              zIndex: 99999,
            }}
            onClick={() => setModalStudent(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: "500px",
                background: "#ffffff",
                borderRadius: "16px",
                border: "1px solid #e2e8f0",
                padding: "24px",
                boxShadow: "0 24px 48px rgba(15, 23, 42, 0.22)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", marginBottom: "16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <div
                    style={{
                      width: "40px",
                      height: "40px",
                      borderRadius: "10px",
                      background: "#ffe4e6",
                      color: "#e11d48",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <UserPlus size={19} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: "17px", fontWeight: 800, color: "#0f172a" }}>
                      Add Student to Defaulter
                    </h3>
                    <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "#64748b" }}>
                      {modalStudent.name} ({modalStudent.rollNo || "N/A"}) — Requires Admin Approval
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalStudent(null)}
                  title="Close"
                  style={{
                    width: "32px",
                    height: "32px",
                    borderRadius: "8px",
                    border: "1px solid #e2e8f0",
                    background: "#ffffff",
                    color: "#64748b",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "10px", marginBottom: "16px" }}>
                <div style={{ padding: "11px", borderRadius: "10px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>Batch Status</div>
                  <div style={{ fontSize: "12.5px", fontWeight: 800, color: modalStudent.batchJoined ? "#047857" : "#b91c1c", marginTop: "4px" }}>
                    {modalStudent.batchJoined ? `Joined (${modalStudent.batch})` : "Not Joined"}
                  </div>
                </div>
                <div style={{ padding: "11px", borderRadius: "10px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>Attendance %</div>
                  <div style={{ fontSize: "15px", fontWeight: 800, color: modalStudent.attendance !== null && modalStudent.attendance < 75 ? "#e11d48" : "#0f172a", marginTop: "4px" }}>
                    {modalStudent.attendance === null || modalStudent.attendance === undefined ? "N/A" : `${modalStudent.attendance}%`}
                  </div>
                </div>
                <div style={{ padding: "11px", borderRadius: "10px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: "11px", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>Tasks Completed</div>
                  <div style={{ fontSize: "15px", fontWeight: 800, color: "#0f172a", marginTop: "4px" }}>
                    {modalStudent.tasksCompleted ?? 0} / {modalStudent.totalTasks ?? 0}
                  </div>
                </div>
              </div>

              <form onSubmit={handleSubmitDefaulterRequest}>
                <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
                  Reason for Adding to Defaulter <span style={{ color: "#94a3b8", fontWeight: 500 }}>(Optional)</span>
                </label>
                <textarea
                  rows={3}
                  value={reasonText}
                  onChange={(e) => setReasonText(e.target.value)}
                  placeholder="Optional: Add reason for flagging this student..."
                  style={{
                    width: "100%",
                    borderRadius: "10px",
                    border: "1px solid #cbd5e1",
                    padding: "10px 12px",
                    fontSize: "13px",
                    resize: "vertical",
                    boxSizing: "border-box",
                    marginBottom: "16px",
                  }}
                />
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
                  <button
                    type="button"
                    onClick={() => setModalStudent(null)}
                    style={{
                      padding: "8px 15px",
                      borderRadius: "9px",
                      border: "1px solid #e2e8f0",
                      background: "#ffffff",
                      color: "#334155",
                      fontSize: "13px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    style={{
                      padding: "8px 17px",
                      borderRadius: "9px",
                      border: "none",
                      background: "#e11d48",
                      color: "#ffffff",
                      fontSize: "13px",
                      fontWeight: 700,
                      cursor: submitting ? "not-allowed" : "pointer",
                      opacity: submitting ? 0.7 : 1,
                    }}
                  >
                    {submitting ? "Submitting..." : "Submit for Admin Approval"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
