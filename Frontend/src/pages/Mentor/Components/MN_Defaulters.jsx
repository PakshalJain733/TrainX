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
} from "lucide-react";
import CustomSelect from '../../../components/ui/CustomSelect';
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
  const [bannerMsg, setBannerMsg] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiFetch(apiEndpoint);
      const payload = getPayload(response);
      setDefaulters(getDefaulters(response));
      setMentees(Array.isArray(payload.students) ? payload.students : []);
      setRequests(Array.isArray(payload.requests) ? payload.requests : []);
      setHasAttendanceData(typeof payload.hasAttendanceData === "boolean" ? payload.hasAttendanceData : null);
      setAttendanceThreshold(asNumber(payload.attendanceThreshold));
    } finally {
      setLoading(false);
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
    if (!q) return requests;
    return requests.filter((r) =>
      [r.student_name, r.roll_number, r.mentor_name, r.current_batch_name, r.reason]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [requests, searchTerm]);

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
    setBannerMsg(null);
    try {
      const res = await apiFetch(`/interventions/admin/requests/${requestId}`, {
        method: "PATCH",
        body: JSON.stringify({ action }),
      });
      if (res?.error || res?.success === false) {
        setBannerMsg({ type: "error", text: res?.message || res?.error || "Failed to update request." });
      } else {
        setBannerMsg({
          type: "success",
          text: action === "approve" ? "Defaulter request approved and added to Defaulters." : "Defaulter request rejected.",
        });
        await loadData();
      }
    } catch (err) {
      setBannerMsg({ type: "error", text: err?.message || "Failed to review request." });
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div className="mentor-defaulters-container">
      <div className="mentor-page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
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

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => { setActiveTab("defaulters"); setSearchTerm(""); }}
            style={{
              padding: "8px 14px",
              borderRadius: "10px",
              fontSize: "13px",
              fontWeight: 700,
              cursor: "pointer",
              border: activeTab === "defaulters" ? "1px solid #e11d48" : "1px solid #e2e8f0",
              background: activeTab === "defaulters" ? "#e11d48" : "#ffffff",
              color: activeTab === "defaulters" ? "#ffffff" : "#334155",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <ShieldAlert size={15} />
            <span>Confirmed Defaulters ({defaulters.length})</span>
          </button>

          {isMentorView && (
            <button
              type="button"
              onClick={() => { setActiveTab("add"); setSearchTerm(""); }}
              style={{
                padding: "8px 14px",
                borderRadius: "10px",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
                border: activeTab === "add" ? "1px solid #4f46e5" : "1px solid #e2e8f0",
                background: activeTab === "add" ? "#4f46e5" : "#ffffff",
                color: activeTab === "add" ? "#ffffff" : "#334155",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <UserPlus size={15} />
              <span>Add Student to Defaulter ({mentees.length})</span>
            </button>
          )}

          {isAdminView && (
            <button
              type="button"
              onClick={() => { setActiveTab("approvals"); setSearchTerm(""); }}
              style={{
                padding: "8px 14px",
                borderRadius: "10px",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
                border: activeTab === "approvals" ? "1px solid #4f46e5" : "1px solid #e2e8f0",
                background: activeTab === "approvals" ? "#4f46e5" : "#ffffff",
                color: activeTab === "approvals" ? "#ffffff" : "#334155",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Clock size={15} />
              <span>Mentor Approvals ({pendingRequests.length} Pending)</span>
            </button>
          )}
        </div>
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
                    return (
                      <tr key={st.userId}>
                        <td style={{ fontWeight: 700, color: "#0f172a" }}>{st.name}</td>
                        <td style={{ color: "#475569", fontWeight: 500 }}>{st.rollNo || "N/A"}</td>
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
                    <th>Student Name</th>
                    <th>Roll No</th>
                    <th>Mentor</th>
                    <th>Batch Status</th>
                    <th>Attendance %</th>
                    <th>Tasks Completed</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRequests.map((r) => {
                    const stStatus = String(r.approval_status || "pending").toLowerCase();
                    return (
                      <tr key={r.id}>
                        <td style={{ fontWeight: 700, color: "#0f172a" }}>{r.student_name}</td>
                        <td style={{ color: "#475569", fontWeight: 500 }}>{r.roll_number || "N/A"}</td>
                        <td style={{ color: "#334155", fontWeight: 600 }}>{r.mentor_name || "Mentor"}</td>
                        <td>
                          {r.batch_joined ? (
                            <span style={{ display: "inline-flex", padding: "3px 9px", borderRadius: "999px", fontSize: "12px", fontWeight: 700, background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0" }}>
                              Joined ({r.current_batch_name || r.batch_name})
                            </span>
                          ) : (
                            <span style={{ display: "inline-flex", padding: "3px 9px", borderRadius: "999px", fontSize: "12px", fontWeight: 700, background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca" }}>
                              Not Joined
                            </span>
                          )}
                        </td>
                        <td style={{ fontWeight: 800, color: r.attendance_pct !== null && Number(r.attendance_pct) < 75 ? "#e11d48" : "#0f172a" }}>
                          {r.attendance_pct === null || r.attendance_pct === undefined ? "N/A" : `${Number(r.attendance_pct)}%`}
                        </td>
                        <td style={{ fontWeight: 700, color: "#334155" }}>
                          {r.tasks_completed ?? 0} / {r.total_tasks ?? 0}
                        </td>
                        <td style={{ color: "#475569", maxWidth: "240px", lineHeight: 1.4 }}>
                          {r.reason || <span style={{ color: "#94a3b8", fontStyle: "italic" }}>No reason provided</span>}
                        </td>
                        <td>
                          <span style={{ ...statusPillStyle(stStatus), padding: "3px 10px", borderRadius: "999px", fontSize: "11.5px", fontWeight: 700, textTransform: "capitalize" }}>
                            {stStatus}
                          </span>
                        </td>
                        <td>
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
                                  cursor: "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px",
                                }}
                              >
                                <CheckCircle2 size={13} />
                                <span>Approve</span>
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
                                  cursor: "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px",
                                }}
                              >
                                <XCircle size={13} />
                                <span>Reject</span>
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
                  <th>Batch</th>
                  <th>Attendance</th>
                  <th>Tasks Completed</th>
                  <th>Last Test Score</th>
                  <th>Defaulter Reason</th>
                  <th>Risk Level</th>
                </tr>
              </thead>
              <tbody>
                {filteredDefaulters.map((student, index) => {
                  const name = textValue(firstValue(student, ["name", "student_name", "studentName"])) || "N/A";
                  const rollNo = textValue(firstValue(student, ["rollNo", "rollNumber", "roll_number"])) || "N/A";
                  const batch = textValue(firstValue(student, ["batch", "batchName", "batch_name"])) || "Not Joined";
                  const attendance = formatNumber(firstValue(student, ["attendance", "attendance_score", "attendancePct"]), "%");
                  const tasksDone = student.tasksCompleted !== undefined && student.tasksCompleted !== null
                    ? `${student.tasksCompleted} / ${student.totalTasks ?? 0}`
                    : (() => {
                        const missed = asNumber(firstValue(student, ["missedAssignments", "missed_assignments"]));
                        return missed === null ? "N/A" : `${missed} missed`;
                      })();
                  const lastTestScore = formatNumber(firstValue(student, ["lastTestScore", "last_test_score", "overall_score"]), "%");
                  const rawReason = student.reason ?? student.reasons;
                  const reason = Array.isArray(rawReason) ? (rawReason.join(", ") || "N/A") : (textValue(rawReason) || "N/A");
                  const risk = resolveStudentRiskLevel(student);
                  return (
                    <tr key={textValue(student.id || student.studentId || student.userId) || index}>
                      <td style={{ fontWeight: 700, color: "#0f172a" }}>{name}</td>
                      <td style={{ color: "#475569", fontWeight: 500 }}>{rollNo}</td>
                      <td style={{ color: "#334155", fontWeight: 500 }}>{batch}</td>
                      <td style={{ color: "#e11d48", fontWeight: 800 }}>{attendance}</td>
                      <td style={{ color: "#334155", fontWeight: 700 }}>{tasksDone}</td>
                      <td style={{ color: "#0f172a", fontWeight: 800 }}>{lastTestScore}</td>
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

      {/* Full-Screen Add Student to Defaulter Portal (Mentor) */}
      {modalStudent &&
        createPortal(
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.55)",
              backdropFilter: "blur(4px)",
              display: "flex",
              alignItems: "stretch",
              justifyContent: "stretch",
              padding: "16px",
              zIndex: 99999,
            }}
            onClick={() => setModalStudent(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                height: "100%",
                background: "#f8fafc",
                borderRadius: "16px",
                border: "1px solid #e2e8f0",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                boxShadow: "0 24px 48px rgba(15, 23, 42, 0.22)",
              }}
            >
              {/* Header */}
              <div
                style={{
                  background: "#ffffff",
                  borderBottom: "1px solid #e2e8f0",
                  padding: "18px 24px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <div
                    style={{
                      width: "42px",
                      height: "42px",
                      borderRadius: "12px",
                      background: "#ffe4e6",
                      color: "#e11d48",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <UserPlus size={20} />
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: "19px", fontWeight: 800, color: "#0f172a" }}>
                      Add Student to Defaulter
                    </h2>
                    <p style={{ margin: "2px 0 0", fontSize: "13px", color: "#64748b" }}>
                      {modalStudent.name} ({modalStudent.rollNo || "N/A"}) • {modalStudent.department || "GEN"} — Requires Admin Approval
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalStudent(null)}
                  title="Close"
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "10px",
                    border: "1px solid #e2e8f0",
                    background: "#ffffff",
                    color: "#475569",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div style={{ flex: 1, overflowY: "auto", padding: "24px", display: "flex", justifyContent: "center" }}>
                <div style={{ width: "100%", maxWidth: "820px", display: "flex", flexDirection: "column", gap: "20px" }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px" }}>
                    <div style={{ padding: "18px", borderRadius: "14px", background: "#ffffff", border: "1px solid #e2e8f0" }}>
                      <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>Batch Status</div>
                      <div style={{ fontSize: "16px", fontWeight: 800, color: modalStudent.batchJoined ? "#047857" : "#b91c1c", marginTop: "8px" }}>
                        {modalStudent.batchJoined ? `Joined (${modalStudent.batch})` : "Not Joined"}
                      </div>
                    </div>
                    <div style={{ padding: "18px", borderRadius: "14px", background: "#ffffff", border: "1px solid #e2e8f0" }}>
                      <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>Attendance %</div>
                      <div style={{ fontSize: "22px", fontWeight: 800, color: modalStudent.attendance !== null && modalStudent.attendance < 75 ? "#e11d48" : "#0f172a", marginTop: "6px" }}>
                        {modalStudent.attendance === null || modalStudent.attendance === undefined ? "N/A" : `${modalStudent.attendance}%`}
                      </div>
                    </div>
                    <div style={{ padding: "18px", borderRadius: "14px", background: "#ffffff", border: "1px solid #e2e8f0" }}>
                      <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>Tasks Completed</div>
                      <div style={{ fontSize: "22px", fontWeight: 800, color: "#0f172a", marginTop: "6px" }}>
                        {modalStudent.tasksCompleted ?? 0} / {modalStudent.totalTasks ?? 0}
                      </div>
                    </div>
                  </div>

                  <form
                    onSubmit={handleSubmitDefaulterRequest}
                    style={{
                      background: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: "14px",
                      padding: "22px",
                    }}
                  >
                    <label style={{ display: "block", fontSize: "13.5px", fontWeight: 700, color: "#1e293b", marginBottom: "8px" }}>
                      Reason for Adding to Defaulter <span style={{ color: "#94a3b8", fontWeight: 500 }}>(Optional)</span>
                    </label>
                    <textarea
                      rows={5}
                      value={reasonText}
                      onChange={(e) => setReasonText(e.target.value)}
                      placeholder="Optional: Add reason for flagging this student..."
                      style={{
                        width: "100%",
                        borderRadius: "10px",
                        border: "1px solid #cbd5e1",
                        padding: "12px 14px",
                        fontSize: "14px",
                        resize: "vertical",
                        boxSizing: "border-box",
                        marginBottom: "18px",
                      }}
                    />
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                      <button
                        type="button"
                        onClick={() => setModalStudent(null)}
                        style={{
                          padding: "10px 18px",
                          borderRadius: "10px",
                          border: "1px solid #e2e8f0",
                          background: "#ffffff",
                          color: "#334155",
                          fontSize: "13.5px",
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
                          padding: "10px 20px",
                          borderRadius: "10px",
                          border: "none",
                          background: "#e11d48",
                          color: "#ffffff",
                          fontSize: "13.5px",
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
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
