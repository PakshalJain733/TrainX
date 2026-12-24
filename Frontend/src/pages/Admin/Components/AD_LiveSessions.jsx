import React, { useState, useEffect, useMemo } from "react";
import {
  Video,
  Calendar,
  Clock,
  Plus,
  Copy,
  Check,
  ExternalLink,
  Mail,
  Users,
  RefreshCw,
  X,
  Unlink,
  Link2,
  Search,
  Eye,
  XCircle,
  AlertTriangle,
  History,
  CheckCircle2,
} from "lucide-react";
import { apiFetch } from "../../../utils/api";
import "../Styles/AD_LiveSessions.css";

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function AD_LiveSessions() {
  const [sessions, setSessions] = useState([]);
  const [summary, setSummary] = useState({ total: 0, upcoming: 0, completed: 0, cancelled: 0, failedEmails: 0 });
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [googleStatus, setGoogleStatus] = useState({ connected: false, email: "", hasSystemToken: false, hasCredentials: true });
  const [targets, setTargets] = useState({ departments: [], batches: [], mentors: [], trainers: [] });
  const [batchStudents, setBatchStudents] = useState([]);
  const [loadingBatchStudents, setLoadingBatchStudents] = useState(false);

  const [toast, setToast] = useState({ type: "", message: "" });
  const [copiedId, setCopiedId] = useState(null);
  const [disconnecting, setDisconnecting] = useState(false);

  // Create Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const defaultForm = {
    title: "",
    description: "",
    departmentId: "",
    batchId: "",
    targetType: "batch",
    studentIds: [],
    assignedMentorId: "",
    assignedTrainerId: "",
    date: getTodayISO(),
    time: "11:00 AM",
    duration: "60",
    autoCreateMeet: true,
    meetingLink: "",
    notes: "",
  };
  const [form, setForm] = useState(defaultForm);

  // Details Modal
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState(null); // { session, deliveries, auditLogs }
  const [detailTab, setDetailTab] = useState("info");
  const [showReschedule, setShowReschedule] = useState(false);
  const [rescheduleForm, setRescheduleForm] = useState({ date: "", time: "", duration: "60", notes: "" });
  const [actionBusy, setActionBusy] = useState(false);

  const showNotice = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast((prev) => (prev.message === message ? { type: "", message: "" } : prev)), 6000);
  };

  const fetchSessions = async (filter = statusFilter) => {
    setLoading(true);
    try {
      const qs = filter && filter !== "all" ? `?status=${encodeURIComponent(filter)}` : "";
      const res = await apiFetch(`/admin/live-sessions${qs}`);
      const data = res?.data || {};
      setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      if (data.summary) setSummary(data.summary);
      if (data.googleStatus) setGoogleStatus(data.googleStatus);
    } catch (err) {
      showNotice("error", err?.message || "Failed to load online sessions.");
    } finally {
      setLoading(false);
    }
  };

  const fetchTargets = async () => {
    try {
      const res = await apiFetch("/admin/live-sessions/targets");
      const data = res?.data || {};
      setTargets({
        departments: Array.isArray(data.departments) ? data.departments : [],
        batches: Array.isArray(data.batches) ? data.batches : [],
        mentors: Array.isArray(data.mentors) ? data.mentors : [],
        trainers: Array.isArray(data.trainers) ? data.trainers : [],
      });
    } catch (_) {}
  };

  useEffect(() => {
    fetchSessions(statusFilter);
  }, [statusFilter]);

  useEffect(() => {
    fetchTargets();
    const params = new URLSearchParams(window.location.search);
    if (params.get("google_connected") === "true") {
      const email = params.get("email");
      showNotice("success", `Google Calendar connected${email ? ` (${decodeURIComponent(email)})` : ""}!`);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // Load ONLY students belonging to the selected batch & college
  useEffect(() => {
    if (!form.batchId) {
      setBatchStudents([]);
      return;
    }
    let cancelled = false;
    setLoadingBatchStudents(true);
    apiFetch(`/admin/live-sessions/targets?batchId=${encodeURIComponent(form.batchId)}`)
      .then((res) => {
        if (!cancelled) {
          setBatchStudents(Array.isArray(res?.data?.students) ? res.data.students : []);
        }
      })
      .catch(() => {
        if (!cancelled) setBatchStudents([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingBatchStudents(false);
      });
    return () => { cancelled = true; };
  }, [form.batchId]);

  const filteredBatches = useMemo(() => {
    if (!form.departmentId) return targets.batches;
    return targets.batches.filter((b) => String(b.department_id) === String(form.departmentId));
  }, [targets.batches, form.departmentId]);

  const filteredBatchStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return batchStudents;
    return batchStudents.filter((s) => `${s.name} ${s.email} ${s.roll_number}`.toLowerCase().includes(q));
  }, [batchStudents, studentSearch]);

  const recipientCountPreview = useMemo(() => {
    const stuCount = form.targetType === "students" ? form.studentIds.length : batchStudents.length;
    const mentorAdd = form.assignedMentorId ? 1 : 0;
    const trainerAdd = form.assignedTrainerId && form.assignedTrainerId !== form.assignedMentorId ? 1 : 0;
    return { stuCount, total: stuCount + mentorAdd + trainerAdd };
  }, [form.targetType, form.studentIds, form.assignedMentorId, form.assignedTrainerId, batchStudents]);

  const handleConnectGoogle = async () => {
    try {
      const res = await apiFetch("/google/auth/initiate", {
        method: "POST",
        body: JSON.stringify({ returnTo: window.location.pathname }),
      });
      if (res?.authUrl) {
        window.location.href = res.authUrl;
      } else {
        showNotice("error", res?.message || "Failed to start Google Calendar authorization.");
      }
    } catch (err) {
      showNotice("error", err?.message || "Failed to start Google Calendar authorization.");
    }
  };

  const handleDisconnectGoogle = async () => {
    if (!window.confirm("Disconnect your Google Calendar account?")) return;
    setDisconnecting(true);
    try {
      await apiFetch("/google/auth/disconnect", { method: "POST" });
      setGoogleStatus((prev) => ({ ...prev, connected: false, email: "" }));
      showNotice("success", "Google Calendar disconnected.");
    } catch (err) {
      showNotice("error", err?.message || "Failed to disconnect Google Calendar.");
    } finally {
      setDisconnecting(false);
    }
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return showNotice("error", "Session title is required.");
    if (!form.batchId) return showNotice("error", "Please select a batch.");
    if (form.targetType === "students" && form.studentIds.length === 0) {
      return showNotice("error", "Please select at least one student from this batch.");
    }
    setSubmitting(true);
    try {
      const res = await apiFetch("/admin/live-sessions", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          duration: `${form.duration || 60} mins`,
        }),
      });
      showNotice("success", res?.message || "Session scheduled and emails queued!");
      setShowCreateModal(false);
      setForm(defaultForm);
      fetchSessions(statusFilter);
    } catch (err) {
      showNotice("error", err?.message || "Failed to schedule session.");
    } finally {
      setSubmitting(false);
    }
  };

  const openDetails = async (sessionId) => {
    setDetailLoading(true);
    setDetailTab("info");
    setShowReschedule(false);
    try {
      const res = await apiFetch(`/admin/live-sessions/${sessionId}`);
      const d = res?.data;
      setDetailData(d);
      setRescheduleForm({
        date: d?.session?.date || getTodayISO(),
        time: d?.session?.time || "11:00 AM",
        duration: String(parseInt(d?.session?.duration || "60", 10) || 60),
        notes: d?.session?.notes || "",
      });
    } catch (err) {
      showNotice("error", err?.message || "Failed to load session details.");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCopyLink = (id, link) => {
    if (!link) return;
    navigator.clipboard?.writeText(link);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
  };

  const handleReschedule = async (e) => {
    e.preventDefault();
    if (!detailData?.session?.id) return;
    setActionBusy(true);
    try {
      const res = await apiFetch(`/admin/live-sessions/${detailData.session.id}/reschedule`, {
        method: "PUT",
        body: JSON.stringify({ ...rescheduleForm, duration: `${rescheduleForm.duration || 60} mins` }),
      });
      showNotice("success", res?.message || "Session rescheduled!");
      setShowReschedule(false);
      await openDetails(detailData.session.id);
      fetchSessions(statusFilter);
    } catch (err) {
      showNotice("error", err?.message || "Failed to reschedule session.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleStatusChange = async (sessionId, newStatus) => {
    try {
      await apiFetch(`/admin/live-sessions/${sessionId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      });
      showNotice("success", `Session status updated to ${newStatus}.`);
      fetchSessions(statusFilter);
    } catch (err) {
      showNotice("error", err?.message || "Failed to update status.");
    }
  };

  const handleCancelSession = async () => {
    if (!detailData?.session?.id) return;
    if (!window.confirm(`Cancel "${detailData.session.title}"? This removes the Google Calendar event and emails all recipients.`)) return;
    setActionBusy(true);
    try {
      const res = await apiFetch(`/admin/live-sessions/${detailData.session.id}/cancel`, { method: "POST" });
      showNotice(res?.data?.calendar_sync_status === "FAILED" ? "error" : "success", res?.message || "Session cancelled.");
      await openDetails(detailData.session.id);
      fetchSessions(statusFilter);
    } catch (err) {
      showNotice("error", err?.message || "Failed to cancel session.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleRetryCalendarCancel = async () => {
    if (!detailData?.session?.id) return;
    setActionBusy(true);
    try {
      const res = await apiFetch(`/admin/live-sessions/${detailData.session.id}/retry-calendar-cancel`, { method: "POST" });
      showNotice("success", res?.message || "Google Calendar event cancelled.");
      await openDetails(detailData.session.id);
      fetchSessions(statusFilter);
    } catch (err) {
      showNotice("error", err?.message || "Calendar cancel retry failed.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleRetryEmails = async () => {
    if (!detailData?.session?.id) return;
    setActionBusy(true);
    try {
      const res = await apiFetch(`/admin/live-sessions/${detailData.session.id}/retry-emails`, { method: "POST" });
      showNotice("success", res?.message || "Retried pending/failed emails.");
      await openDetails(detailData.session.id);
      fetchSessions(statusFilter);
    } catch (err) {
      showNotice("error", err?.message || "Retry failed.");
    } finally {
      setActionBusy(false);
    }
  };

  const activeSession = detailData?.session;

  return (
    <div className="als-page">
      <div className="als-header">
        <div>
          <h1 className="als-title">Online Sessions &amp; Google Calendar</h1>
          <p className="als-subtitle">
            Schedule online training sessions, auto-generate Google Meet links, and track individual student email deliveries.
          </p>
        </div>
        <button type="button" className="als-btn-primary" onClick={() => setShowCreateModal(true)}>
          <Plus size={16} /> Schedule Online Session
        </button>
      </div>

      {toast.message && (
        <div className={`als-toast als-toast--${toast.type === "error" ? "error" : "success"}`}>
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast({ type: "", message: "" })} style={{ background: "transparent", border: "none", cursor: "pointer", color: "inherit" }}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* Google Calendar Banner */}
      <div className={`als-gcal-banner ${googleStatus.connected ? "als-gcal-banner--connected" : ""}`}>
        <div className="als-gcal-left">
          <div className="als-gcal-icon">
            <Calendar size={20} />
          </div>
          <div>
            <div className="als-gcal-title">
              {googleStatus.connected
                ? "Google Calendar Connected"
                : googleStatus.hasSystemToken
                ? "Using System Google Calendar Token"
                : "Connect Google Calendar"}
            </div>
            <div className="als-gcal-desc">
              {googleStatus.connected
                ? `Linked: ${googleStatus.email || "Authorized Account"} — Meet links are generated automatically (Asia/Kolkata).`
                : "Authorize your Google account once to create real Google Calendar events and Google Meet links."}
            </div>
          </div>
        </div>
        <div>
          {googleStatus.connected ? (
            <button type="button" className="als-btn-secondary" disabled={disconnecting} onClick={handleDisconnectGoogle}>
              <Unlink size={14} /> {disconnecting ? "Disconnecting..." : "Disconnect"}
            </button>
          ) : (
            <button type="button" className="als-btn-primary" onClick={handleConnectGoogle}>
              <Link2 size={15} /> Connect Google Calendar
            </button>
          )}
        </div>
      </div>

      {/* 5 KPI Cards */}
      <div className="als-stats-grid">
        <div className="als-stat-card">
          <div className="als-stat-icon" style={{ background: "#eef2ff", color: "#4f46e5" }}><Video size={18} /></div>
          <div><div className="als-stat-label">Total Sessions</div><div className="als-stat-value">{summary.total}</div></div>
        </div>
        <div className="als-stat-card">
          <div className="als-stat-icon" style={{ background: "#dbeafe", color: "#2563eb" }}><Clock size={18} /></div>
          <div><div className="als-stat-label">Upcoming</div><div className="als-stat-value">{summary.upcoming}</div></div>
        </div>
        <div className="als-stat-card">
          <div className="als-stat-icon" style={{ background: "#dcfce7", color: "#16a34a" }}><CheckCircle2 size={18} /></div>
          <div><div className="als-stat-label">Completed</div><div className="als-stat-value">{summary.completed}</div></div>
        </div>
        <div className="als-stat-card">
          <div className="als-stat-icon" style={{ background: "#fee2e2", color: "#dc2626" }}><XCircle size={18} /></div>
          <div><div className="als-stat-label">Cancelled</div><div className="als-stat-value">{summary.cancelled}</div></div>
        </div>
        <div className="als-stat-card">
          <div className="als-stat-icon" style={{ background: "#fef3c7", color: "#d97706" }}><AlertTriangle size={18} /></div>
          <div><div className="als-stat-label">Failed Emails</div><div className="als-stat-value">{summary.failedEmails}</div></div>
        </div>
      </div>

      {/* Sessions Table */}
      <div className="als-table-card">
        <div className="als-table-header">
          <div className="als-filter-tabs">
            {[
              { id: "all", label: "All Sessions" },
              { id: "Upcoming", label: "Upcoming" },
              { id: "Completed", label: "Completed" },
              { id: "Cancelled", label: "Cancelled" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                className={`als-filter-tab ${statusFilter === t.id ? "active" : ""}`}
                onClick={() => setStatusFilter(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button type="button" className="als-btn-secondary" onClick={() => fetchSessions(statusFilter)} disabled={loading}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        {loading ? (
          <div className="als-empty">Loading online sessions...</div>
        ) : sessions.length === 0 ? (
          <div className="als-empty">
            <Video size={36} style={{ color: "#94a3b8", marginBottom: "8px" }} />
            <div style={{ fontWeight: 700, color: "#1e293b" }}>No sessions found</div>
            <div style={{ fontSize: "13px", marginTop: "4px" }}>Click &ldquo;Schedule Online Session&rdquo; to create a Google Meet link and email students.</div>
          </div>
        ) : (
          <div className="als-table-wrap">
            <table className="als-table" style={{ minWidth: "1040px" }}>
              <thead>
                <tr>
                  <th>Session Title</th>
                  <th>Dept / Batch</th>
                  <th>Students</th>
                  <th>Mentor / Trainer</th>
                  <th>Date &amp; Time (IST)</th>
                  <th>Meet Status</th>
                  <th>Email Status</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => {
                  const sent = Number(s.delivery_sent_count ?? s.emailed_count ?? 0);
                  const failed = Number(s.delivery_failed_count ?? s.email_failed_count ?? 0);
                  const pending = Number(s.delivery_pending_count ?? 0);
                  const statusCls = s.status === "Cancelled" ? "als-badge--cancelled" : s.status === "Completed" ? "als-badge--completed" : s.status === "Live" ? "als-badge--live" : "als-badge--upcoming";
                  return (
                    <tr key={s.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: "#0f172a" }}>{s.title}</div>
                        <div style={{ fontSize: "11.5px", color: "#64748b" }}>Online</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{s.batch || "—"}</div>
                        <div style={{ fontSize: "11.5px", color: "#64748b" }}>{s.department_name || s.target_department || "—"}</div>
                      </td>
                      <td>
                        <span className="als-badge als-badge--target">
                          <Users size={12} /> {s.targeted_student_count || 0}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontSize: "12.5px" }}>{s.mentor_name || s.creator_name || "—"}</div>
                        {s.trainer_name && <div style={{ fontSize: "11.5px", color: "#64748b" }}>Trainer: {s.trainer_name}</div>}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{s.date}</div>
                        <div style={{ fontSize: "11.5px", color: "#64748b" }}>{s.time}{s.end_time ? ` – ${s.end_time}` : ""}</div>
                      </td>
                      <td>
                        <span className={`als-badge ${s.calendar_sync_status === "FAILED" ? "als-badge--failed" : s.calendar_sync_status === "CANCELLED" ? "als-badge--cancelled" : s.meeting_link ? "als-badge--synced" : "als-badge--pending"}`}>
                          {s.calendar_sync_status === "FAILED" ? "Sync Failed" : s.calendar_sync_status === "CANCELLED" ? "Cal Cancelled" : s.meeting_link ? (s.meet_status === "MANUAL" ? "Manual Link" : "Meet Ready") : "Pending"}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontSize: "12px", fontWeight: 600, color: "#15803d" }}>{sent} Sent</div>
                        {failed > 0 && <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#b91c1c" }}>{failed} Failed</div>}
                        {pending > 0 && <div style={{ fontSize: "11.5px", color: "#b45309" }}>{pending} Pending</div>}
                      </td>
                      <td>
                        {s.status === "Cancelled" ? (
                          <span className={`als-badge ${statusCls}`}>{s.status}</span>
                        ) : (
                          <select
                            className="als-select"
                            aria-label="Session status"
                            style={{ padding: "5px 8px", fontSize: "12px", width: "auto" }}
                            value={s.status || "Upcoming"}
                            onChange={(e) => handleStatusChange(s.id, e.target.value)}
                          >
                            <option value="Upcoming">Upcoming</option>
                            <option value="Live">Live</option>
                            <option value="Completed">Completed</option>
                          </select>
                        )}
                      </td>
                      <td>
                        <div className="als-actions-row">
                          <button type="button" className="als-btn-secondary" style={{ padding: "6px 10px", fontSize: "12px" }} onClick={() => openDetails(s.id)}>
                            <Eye size={13} /> Details
                          </button>
                          {s.meeting_link && s.status !== "Cancelled" && (
                            <>
                              <a href={s.meeting_link} target="_blank" rel="noopener noreferrer" className="als-btn-secondary" style={{ textDecoration: "none", padding: "6px 10px", fontSize: "12px", color: "#4f46e5", borderColor: "#c7d2fe" }}>
                                <ExternalLink size={13} /> Join
                              </a>
                              <button type="button" className="als-btn-secondary" style={{ padding: "6px 8px" }} onClick={() => handleCopyLink(s.id, s.meeting_link)} title="Copy Meet link">
                                {copiedId === s.id ? <Check size={13} color="#16a34a" /> : <Copy size={13} />}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Session Modal */}
      {showCreateModal && (
        <div className="als-modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="als-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="als-modal-header">
              <h3>Schedule Online Session (Google Meet)</h3>
              <button type="button" className="als-btn-secondary" style={{ padding: "6px 8px" }} onClick={() => setShowCreateModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleCreateSession} style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
              <div className="als-modal-body">
                <div className="als-grid-2">
                  <div className="als-field">
                    <label>Session Title *</label>
                    <input className="als-input" required placeholder="e.g. DSA Live Practice" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} />
                  </div>
                  <div className="als-field">
                    <label>Session Type</label>
                    <input className="als-input" value="Online (Google Meet)" disabled style={{ background: "#f1f5f9", color: "#475569" }} />
                  </div>
                </div>

                <div className="als-field">
                  <label>Session Description</label>
                  <textarea rows={2} className="als-textarea" placeholder="Topics covered and objectives..." value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
                </div>

                <div className="als-grid-2">
                  <div className="als-field">
                    <label>Department</label>
                    <select className="als-select" value={form.departmentId} onChange={(e) => setForm((p) => ({ ...p, departmentId: e.target.value, batchId: "", studentIds: [] }))}>
                      <option value="">All Departments</option>
                      {targets.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </div>
                  <div className="als-field">
                    <label>Batch *</label>
                    <select className="als-select" required value={form.batchId} onChange={(e) => setForm((p) => ({ ...p, batchId: e.target.value, studentIds: [] }))}>
                      <option value="">-- Select Batch --</option>
                      {filteredBatches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.student_count || 0} students)</option>)}
                    </select>
                  </div>
                </div>

                <div className="als-grid-2">
                  <div className="als-field">
                    <label>Assigned Mentor</label>
                    <select className="als-select" value={form.assignedMentorId} onChange={(e) => setForm((p) => ({ ...p, assignedMentorId: e.target.value }))}>
                      <option value="">-- None --</option>
                      {targets.mentors.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.email})</option>)}
                    </select>
                  </div>
                  <div className="als-field">
                    <label>Assigned Trainer</label>
                    <select className="als-select" value={form.assignedTrainerId} onChange={(e) => setForm((p) => ({ ...p, assignedTrainerId: e.target.value }))}>
                      <option value="">-- None --</option>
                      {targets.trainers.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.email})</option>)}
                    </select>
                  </div>
                </div>

                {form.batchId && (
                  <div className="als-field">
                    <label>Student Targeting — {recipientCountPreview.stuCount} student(s) • {recipientCountPreview.total} total recipient(s)</label>
                    <div className="als-target-pills" style={{ marginBottom: "8px" }}>
                      <button type="button" className={`als-target-pill ${form.targetType === "batch" ? "active" : ""}`} onClick={() => setForm((p) => ({ ...p, targetType: "batch", studentIds: [] }))}>
                        Entire Batch ({batchStudents.length})
                      </button>
                      <button type="button" className={`als-target-pill ${form.targetType === "students" ? "active" : ""}`} onClick={() => setForm((p) => ({ ...p, targetType: "students" }))}>
                        Specific Students ({form.studentIds.length})
                      </button>
                    </div>
                    {form.targetType === "students" && (
                      <>
                        <div style={{ position: "relative", marginBottom: "6px" }}>
                          <Search size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                          <input className="als-input" style={{ paddingLeft: "32px" }} placeholder="Search students in this batch..." value={studentSearch} onChange={(e) => setStudentSearch(e.target.value)} />
                        </div>
                        <div className="als-students-box">
                          {loadingBatchStudents ? (
                            <div style={{ fontSize: "12.5px", padding: "8px" }}>Loading batch students...</div>
                          ) : filteredBatchStudents.length === 0 ? (
                            <div style={{ fontSize: "12.5px", padding: "8px", color: "#64748b" }}>No students found in this batch.</div>
                          ) : (
                            filteredBatchStudents.map((st) => (
                              <label key={st.id} className="als-student-row">
                                <input
                                  type="checkbox"
                                  checked={form.studentIds.includes(st.id)}
                                  onChange={() => setForm((p) => ({
                                    ...p,
                                    studentIds: p.studentIds.includes(st.id) ? p.studentIds.filter((x) => x !== st.id) : [...p.studentIds, st.id],
                                  }))}
                                />
                                <span style={{ fontWeight: 600 }}>{st.name}</span>
                                <span style={{ fontSize: "12px", color: "#64748b" }}>{st.roll_number ? `${st.roll_number} • ` : ""}{st.email}</span>
                              </label>
                            ))
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                <div className="als-grid-3">
                  <div className="als-field">
                    <label>Date *</label>
                    <input type="date" className="als-input" required value={form.date} onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))} />
                  </div>
                  <div className="als-field">
                    <label>Start Time (IST) *</label>
                    <input className="als-input" required placeholder="11:00 AM" value={form.time} onChange={(e) => setForm((p) => ({ ...p, time: e.target.value }))} />
                  </div>
                  <div className="als-field">
                    <label>Duration (mins)</label>
                    <input type="number" min="15" max="360" className="als-input" value={form.duration} onChange={(e) => setForm((p) => ({ ...p, duration: e.target.value }))} />
                  </div>
                </div>

                <div className="als-toggle-box">
                  <label className="als-toggle-row">
                    <input type="checkbox" checked={form.autoCreateMeet} onChange={(e) => setForm((p) => ({ ...p, autoCreateMeet: e.target.checked }))} />
                    <span>
                      <strong>Auto-create Google Calendar Event &amp; Google Meet link</strong>
                      <span className="als-toggle-hint">Individual private emails are sent via TrainX (students are not added as public Calendar attendees).</span>
                    </span>
                  </label>
                  {!form.autoCreateMeet && (
                    <input className="als-input" placeholder="https://meet.google.com/xxx-xxxx-xxx" value={form.meetingLink} onChange={(e) => setForm((p) => ({ ...p, meetingLink: e.target.value }))} />
                  )}
                </div>

                <div className="als-field">
                  <label>Instructions / Notes (Optional)</label>
                  <textarea rows={2} className="als-textarea" placeholder="Pre-session instructions included in email..." value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} />
                </div>
              </div>
              <div className="als-modal-footer">
                <button type="button" className="als-btn-secondary" onClick={() => setShowCreateModal(false)}>Cancel</button>
                <button type="submit" className="als-btn-primary" disabled={submitting}>
                  <Video size={15} /> {submitting ? "Scheduling..." : `Schedule & Email (${recipientCountPreview.total})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Session Details Modal */}
      {(detailLoading || detailData) && (
        <div className="als-modal-overlay" onClick={() => setDetailData(null)}>
          <div className="als-modal-card" style={{ width: "min(860px, 100%)" }} onClick={(e) => e.stopPropagation()}>
            <div className="als-modal-header">
              <h3>{activeSession ? activeSession.title : "Loading session..."}</h3>
              <button type="button" className="als-btn-secondary" style={{ padding: "6px 8px" }} onClick={() => setDetailData(null)}><X size={16} /></button>
            </div>
            <div className="als-modal-body">
              {detailLoading ? (
                <div className="als-empty">Loading session details...</div>
              ) : activeSession && (
                <>
                  {activeSession.calendar_sync_status === "FAILED" && (
                    <div className="als-toast als-toast--error" style={{ flexWrap: "wrap" }}>
                      <span>Google Calendar sync failed: {activeSession.calendar_sync_error || "External error"}</span>
                      <button type="button" className="als-btn-secondary" disabled={actionBusy} onClick={handleRetryCalendarCancel}>
                        <RefreshCw size={13} /> Retry Calendar Sync
                      </button>
                    </div>
                  )}

                  <div className="als-detail-tabs">
                    <button type="button" className={`als-detail-tab ${detailTab === "info" ? "active" : ""}`} onClick={() => setDetailTab("info")}>Session Info</button>
                    <button type="button" className={`als-detail-tab ${detailTab === "deliveries" ? "active" : ""}`} onClick={() => setDetailTab("deliveries")}>
                      Email Deliveries ({detailData.deliveries?.length || 0})
                    </button>
                    <button type="button" className={`als-detail-tab ${detailTab === "audit" ? "active" : ""}`} onClick={() => setDetailTab("audit")}>
                      Audit History ({detailData.auditLogs?.length || 0})
                    </button>
                  </div>

                  {detailTab === "info" && (
                    <>
                      <div className="als-grid-2" style={{ fontSize: "13px" }}>
                        <div><strong>Department:</strong> {activeSession.department_name || "—"}</div>
                        <div><strong>Batch:</strong> {activeSession.batch || "—"}</div>
                        <div><strong>Date:</strong> {activeSession.date}</div>
                        <div><strong>Time (IST):</strong> {activeSession.time}{activeSession.end_time ? ` – ${activeSession.end_time}` : ""}</div>
                        <div><strong>Mentor:</strong> {activeSession.mentor_name || "—"}</div>
                        <div><strong>Trainer:</strong> {activeSession.trainer_name || "—"}</div>
                        <div><strong>Calendar Sync:</strong> {activeSession.calendar_sync_status || "—"}</div>
                        <div><strong>Session Status:</strong> {activeSession.status}</div>
                      </div>
                      {activeSession.meeting_link && (
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", padding: "10px 12px", background: "#eef2ff", borderRadius: "10px" }}>
                          <span style={{ fontSize: "12.5px", fontWeight: 600, wordBreak: "break-all", flex: 1 }}>{activeSession.meeting_link}</span>
                          <button type="button" className="als-btn-secondary" onClick={() => handleCopyLink(activeSession.id, activeSession.meeting_link)}>
                            {copiedId === activeSession.id ? <Check size={13} color="#16a34a" /> : <Copy size={13} />} Copy
                          </button>
                          <a href={activeSession.meeting_link} target="_blank" rel="noopener noreferrer" className="als-btn-primary" style={{ textDecoration: "none", padding: "7px 12px", fontSize: "12.5px" }}>
                            <ExternalLink size={13} /> Join Meet
                          </a>
                        </div>
                      )}

                      {showReschedule && activeSession.status !== "Cancelled" && (
                        <form onSubmit={handleReschedule} className="als-toggle-box">
                          <strong style={{ fontSize: "13px" }}>Reschedule Session (preserves existing Meet link)</strong>
                          <div className="als-grid-3">
                            <input type="date" className="als-input" required value={rescheduleForm.date} onChange={(e) => setRescheduleForm((p) => ({ ...p, date: e.target.value }))} />
                            <input className="als-input" required placeholder="11:00 AM" value={rescheduleForm.time} onChange={(e) => setRescheduleForm((p) => ({ ...p, time: e.target.value }))} />
                            <input type="number" min="15" max="360" className="als-input" value={rescheduleForm.duration} onChange={(e) => setRescheduleForm((p) => ({ ...p, duration: e.target.value }))} />
                          </div>
                          <textarea rows={2} className="als-textarea" placeholder="Updated notes..." value={rescheduleForm.notes} onChange={(e) => setRescheduleForm((p) => ({ ...p, notes: e.target.value }))} />
                          <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                            <button type="button" className="als-btn-secondary" onClick={() => setShowReschedule(false)}>Close</button>
                            <button type="submit" className="als-btn-primary" disabled={actionBusy}>{actionBusy ? "Updating..." : "Save & Notify"}</button>
                          </div>
                        </form>
                      )}

                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        {activeSession.status !== "Cancelled" && (
                          <>
                            <button type="button" className="als-btn-secondary" onClick={() => setShowReschedule((v) => !v)}>
                              <Calendar size={14} /> Reschedule
                            </button>
                            <button type="button" className="als-btn-danger" disabled={actionBusy} onClick={handleCancelSession}>
                              <XCircle size={14} /> Cancel Session
                            </button>
                          </>
                        )}
                        <button type="button" className="als-btn-secondary" disabled={actionBusy} onClick={handleRetryEmails}>
                          <Mail size={14} /> Retry Failed / Pending Emails
                        </button>
                      </div>
                    </>
                  )}

                  {detailTab === "deliveries" && (
                    <>
                      <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        <button type="button" className="als-btn-secondary" disabled={actionBusy} onClick={handleRetryEmails}>
                          <RefreshCw size={13} /> Retry Failed / Pending
                        </button>
                      </div>
                      <div className="als-table-wrap">
                        <table className="als-table" style={{ minWidth: "680px" }}>
                          <thead>
                            <tr><th>Recipient</th><th>Role</th><th>Type</th><th>Status</th><th>Retries</th><th>Sent / Failure</th></tr>
                          </thead>
                          <tbody>
                            {(detailData.deliveries || []).map((d) => (
                              <tr key={d.id}>
                                <td>
                                  <div style={{ fontWeight: 600 }}>{d.recipient_name || "User"}</div>
                                  <div style={{ fontSize: "11.5px", color: "#64748b" }}>{d.recipient_email}</div>
                                </td>
                                <td style={{ textTransform: "capitalize" }}>{d.recipient_role}</td>
                                <td style={{ textTransform: "capitalize" }}>{d.notification_type}</td>
                                <td>
                                  <span className={`als-badge ${d.status === "Sent" ? "als-badge--synced" : d.status === "Failed" ? "als-badge--failed" : "als-badge--pending"}`}>
                                    {d.status}
                                  </span>
                                </td>
                                <td>{d.retry_count || 0}</td>
                                <td style={{ fontSize: "11.5px", color: d.failure_reason ? "#b91c1c" : "#64748b" }}>
                                  {d.failure_reason || (d.sent_at ? String(d.sent_at).replace("T", " ").slice(0, 19) : "—")}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}

                  {detailTab === "audit" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {(detailData.auditLogs || []).length === 0 ? (
                        <div className="als-empty" style={{ padding: "24px" }}>No audit logs recorded yet.</div>
                      ) : (
                        detailData.auditLogs.map((a) => (
                          <div key={a.id} className="als-audit-item">
                            <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", fontWeight: 700 }}>
                              <span><History size={12} style={{ marginRight: "5px" }} />{a.action}</span>
                              <span style={{ fontSize: "11.5px", color: "#64748b" }}>{a.created_at ? String(a.created_at).replace("T", " ").slice(0, 19) : ""}</span>
                            </div>
                            <div style={{ color: "#475569", marginTop: "3px" }}>By: {a.actor_name || "Admin"}</div>
                            {a.notes && <div style={{ color: "#334155", marginTop: "4px" }}>{a.notes}</div>}
                            {a.previous_values && <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "4px", wordBreak: "break-word" }}>Prev: {JSON.stringify(a.previous_values)}</div>}
                            {a.new_values && <div style={{ fontSize: "11.5px", color: "#0f172a", marginTop: "2px", wordBreak: "break-word" }}>New: {JSON.stringify(a.new_values)}</div>}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="als-modal-footer">
              <button type="button" className="als-btn-secondary" onClick={() => setDetailData(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
