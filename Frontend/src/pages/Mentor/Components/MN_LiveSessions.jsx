import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { apiFetch, getApiBaseUrl } from '../../../utils/api';
import {
  Video,
  Plus,
  Clock,
  ExternalLink,
  X,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Trash2,
  RefreshCw,
  Calendar,
  BookOpen
} from "lucide-react";
import { getLocalTodayISO, formatLocalDate } from '../../../utils/dateTime';
import CustomSelect from '../../../components/ui/CustomSelect';
import "../Styles/MN_LiveSessions.css";

export default function LiveSessions() {
  const [sessions, setSessions] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [googleStatus, setGoogleStatus] = useState({ connected: false, email: '' });
  const [googleLoading, setGoogleLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  const [formData, setFormData] = useState({
    title: '',
    subject: 'General',
    batch: 'All Batches',
    date: getLocalTodayISO(),
    time: '04:00 PM - 05:00 PM',
    duration: '60 mins',
    meetingLink: '',
  });

  const loadSessions = () => {
    setLoading(true);
    apiFetch("/mentor/live-sessions")
      .then((res) => {
        if (res && res.data && Array.isArray(res.data)) {
          setSessions(res.data);
        } else {
          setSessions([]);
        }
      })
      .catch(() => setSessions([]))
      .finally(() => setLoading(false));
  };

  const loadBatches = () => {
    apiFetch("/mentor/batches")
      .then((res) => {
        const list = res?.data?.batches || res?.data || (Array.isArray(res) ? res : []);
        if (Array.isArray(list)) {
          setBatches(list);
        }
      })
      .catch(() => {});
  };

  const checkGoogleStatus = () => {
    apiFetch("/google/auth/user-status")
      .then((res) => {
        if (res && res.success) {
          setGoogleStatus({
            connected: Boolean(res.connected),
            email: res.email || '',
          });
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadSessions();
    loadBatches();
    checkGoogleStatus();

    // Check if returning from Google OAuth redirect
    if (typeof window !== "undefined") {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get("google_connected") === "true") {
        const email = urlParams.get("email");
        setToastMsg(`Google Meet connected successfully${email ? ` (${decodeURIComponent(email)})` : ''}!`);
        window.history.replaceState({}, document.title, window.location.pathname);
        checkGoogleStatus();
      }
    }
  }, []);

  const handleConnectGoogle = async () => {
    try {
      const res = await apiFetch("/google/auth/initiate", {
        method: "POST",
        body: JSON.stringify({ returnTo: window.location.pathname }),
      });
      if (res?.authUrl) {
        window.location.href = res.authUrl;
      } else {
        setToastMsg(res?.message || "Failed to start Google authorization.");
      }
    } catch (err) {
      setToastMsg(err?.message || "Failed to start Google authorization.");
    }
  };

  const handleDisconnectGoogle = async () => {
    if (!window.confirm("Are you sure you want to disconnect your Google account?")) return;
    try {
      setGoogleLoading(true);
      await apiFetch("/google/auth/disconnect", { method: "POST" });
      setGoogleStatus({ connected: false, email: '' });
      setToastMsg("Google account disconnected successfully.");
    } catch (err) {
      console.error("Failed to disconnect Google:", err);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleScheduleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      setFormError("Session title is required.");
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      await apiFetch("/mentor/live-sessions", {
        method: "POST",
        body: JSON.stringify(formData),
      });
      setShowModal(false);
      setFormData({
        title: '',
        subject: 'General',
        batch: 'All Batches',
        date: getLocalTodayISO(),
        time: '04:00 PM - 05:00 PM',
        duration: '60 mins',
        meetingLink: '',
      });
      setToastMsg("Live class scheduled successfully.");
      loadSessions();
    } catch (err) {
      console.error("Failed to save live session to DB:", err);
      setFormError(err?.message || "Failed to schedule live session. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSession = async (sessionId) => {
    if (!window.confirm("Remove this scheduled live session?")) return;
    setDeletingId(sessionId);
    try {
      await apiFetch(`/mentor/live-sessions/${sessionId}`, { method: "DELETE" });
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setToastMsg("Live session removed.");
    } catch (err) {
      console.error("Failed to delete live session:", err);
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopyLink = (id, link) => {
    if (!link) return;
    navigator.clipboard.writeText(link).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  const batchOptions = [
    { value: "All Batches", label: "All Batches" },
    ...batches
      .map((b) => b.name || b.batch_name)
      .filter(Boolean)
      .filter((name, idx, arr) => arr.indexOf(name) === idx)
      .map((name) => ({ value: name, label: name }))
  ];

  const upcomingCount = sessions.filter((s) => {
    const st = String(s.status || "Upcoming").toLowerCase();
    return st !== "completed" && st !== "cancelled";
  }).length;

  return (
    <div className="mentor-livesessions-container" style={{ gap: "20px" }}>
      {/* Toast Notification */}
      {toastMsg && (
        <div className="mentor-toast-alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={16} />
            <span>{toastMsg}</span>
          </div>
          <button
            onClick={() => setToastMsg('')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="mentor-page-header" style={{ flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h2 className="mentor-page-title">
            <Video size={20} color="#4f46e5" />
            <span>Live Classes &amp; Sessions</span>
          </h2>
          <p className="mentor-page-subtitle">
            Schedule live lecture sessions, auto-create Google Meet rooms, and launch meetings for your assigned batches
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <button
            type="button"
            onClick={loadSessions}
            disabled={loading}
            style={{
              padding: "9px 14px",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#334155",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px"
            }}
          >
            <RefreshCw size={14} className={loading ? "mentor-spin" : ""} />
            <span>Refresh</span>
          </button>
          <button className="mentor-btn-primary" onClick={() => { setFormError(''); setShowModal(true); }}>
            <Plus size={16} />
            <span>Schedule Live Class</span>
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
        gap: "14px"
      }}>
        <div style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "14px",
          padding: "16px 18px",
          display: "flex",
          alignItems: "center",
          gap: "14px"
        }}>
          <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: "#eef2ff", color: "#4f46e5", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Video size={19} />
          </div>
          <div>
            <div style={{ fontSize: "20px", fontWeight: 800, color: "#0f172a", lineHeight: 1.1 }}>{sessions.length}</div>
            <div style={{ fontSize: "12px", fontWeight: 600, color: "#64748b", marginTop: "3px" }}>Total Scheduled</div>
          </div>
        </div>

        <div style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "14px",
          padding: "16px 18px",
          display: "flex",
          alignItems: "center",
          gap: "14px"
        }}>
          <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: "#ecfdf5", color: "#059669", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Calendar size={19} />
          </div>
          <div>
            <div style={{ fontSize: "20px", fontWeight: 800, color: "#0f172a", lineHeight: 1.1 }}>{upcomingCount}</div>
            <div style={{ fontSize: "12px", fontWeight: 600, color: "#64748b", marginTop: "3px" }}>Upcoming Sessions</div>
          </div>
        </div>

        <div style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "14px",
          padding: "16px 18px",
          display: "flex",
          alignItems: "center",
          gap: "14px"
        }}>
          <div style={{ width: "40px", height: "40px", borderRadius: "10px", background: googleStatus.connected ? "#dcfce7" : "#f1f5f9", color: googleStatus.connected ? "#16a34a" : "#64748b", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <CheckCircle2 size={19} />
          </div>
          <div>
            <div style={{ fontSize: "14px", fontWeight: 800, color: googleStatus.connected ? "#15803d" : "#334155", lineHeight: 1.2 }}>
              {googleStatus.connected ? "Connected" : "Not Connected"}
            </div>
            <div style={{ fontSize: "12px", fontWeight: 600, color: "#64748b", marginTop: "3px" }}>Google Meet Sync</div>
          </div>
        </div>
      </div>

      {/* Google Meet Connection Status Banner */}
      <div className={`mentor-google-banner ${googleStatus.connected ? 'mentor-google-banner--connected' : ''}`}>
        <div className="mentor-google-banner-left">
          <div className="mentor-google-icon-wrap">
            <Video size={18} color={googleStatus.connected ? "#16a34a" : "#4f46e5"} />
          </div>
          <div>
            <div className="mentor-google-banner-title">
              {googleStatus.connected ? (
                <span>Google Meet Connected · <strong style={{ fontWeight: 600 }}>{googleStatus.email}</strong></span>
              ) : (
                <span>Connect Your Google Account for Live Sessions</span>
              )}
            </div>
            <div className="mentor-google-banner-sub">
              {googleStatus.connected
                ? "Live sessions you schedule will automatically generate real Google Meet rooms on your personal Google Calendar."
                : "Connect your Google Calendar once so real Google Meet rooms are automatically created whenever you schedule a class."}
            </div>
          </div>
        </div>
        <div className="mentor-google-banner-right">
          {googleStatus.connected ? (
            <button
              type="button"
              onClick={handleDisconnectGoogle}
              disabled={googleLoading}
              className="mentor-google-btn-disconnect"
            >
              {googleLoading ? "Disconnecting..." : "Disconnect"}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConnectGoogle}
              className="mentor-google-btn-connect"
            >
              Connect Google Meet
            </button>
          )}
        </div>
      </div>

      {/* Scheduled Live Sessions Section */}
      <div className="mentor-column-block">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
          <h3 className="mentor-col-heading" style={{ fontSize: "16px" }}>Upcoming Live Sessions</h3>
          {sessions.length > 0 && (
            <span style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>
              Showing {sessions.length} {sessions.length === 1 ? "session" : "sessions"}
            </span>
          )}
        </div>

        {loading ? (
          <div style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "16px",
            padding: "40px 24px",
            textAlign: "center",
            color: "#64748b",
            fontSize: "14px"
          }}>
            Loading scheduled sessions...
          </div>
        ) : sessions.length === 0 ? (
          <div style={{
            background: "#ffffff",
            border: "1px dashed #cbd5e1",
            borderRadius: "16px",
            padding: "48px 24px",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "10px"
          }}>
            <div style={{
              width: "52px",
              height: "52px",
              borderRadius: "14px",
              background: "#eef2ff",
              color: "#4f46e5",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}>
              <Video size={24} />
            </div>
            <h4 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
              No live sessions scheduled yet
            </h4>
            <p style={{ margin: 0, fontSize: "13.5px", color: "#64748b", maxWidth: "420px" }}>
              Schedule a live lecture or doubt-clearing session to generate a meeting room for your batch students.
            </p>
            <button
              type="button"
              className="mentor-btn-primary"
              style={{ marginTop: "6px" }}
              onClick={() => { setFormError(''); setShowModal(true); }}
            >
              <Plus size={15} />
              <span>Schedule Your First Class</span>
            </button>
          </div>
        ) : (
          <div className="mentor-livesessions-grid">
            {(Array.isArray(sessions) ? sessions : []).map((s) => {
              const meetingUrl = s.meeting_link || s.link || "";
              return (
                <div key={s.id} className="mentor-session-card">
                  <div className="mentor-session-top">
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <span className="mentor-batch-code-tag">{s.batch || "All Batches"}</span>
                      {s.subject && (
                        <span style={{
                          fontSize: "11px",
                          fontWeight: 600,
                          padding: "3px 8px",
                          borderRadius: "6px",
                          background: "#f1f5f9",
                          color: "#475569",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px"
                        }}>
                          <BookOpen size={11} /> {s.subject}
                        </span>
                      )}
                    </div>
                    <span className="mentor-status-tag mentor-status-tag--indigo">
                      {s.status || 'Upcoming'}
                    </span>
                  </div>

                  <h4 className="mentor-session-title">{s.title}</h4>

                  <p className="mentor-session-time">
                    <Clock size={14} color="#4f46e5" />
                    <span>
                      {s.date ? `${formatLocalDate(s.date, s.date)} · ${s.time}` : s.time}
                      {s.duration ? ` (${s.duration})` : ""}
                    </span>
                  </p>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "4px" }}>
                    {meetingUrl ? (
                      <>
                        <a
                          href={meetingUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mentor-session-launch-btn"
                          style={{ flex: 1 }}
                        >
                          <span>Launch Meeting Room</span>
                          <ExternalLink size={14} />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopyLink(s.id, meetingUrl)}
                          title="Copy meeting link"
                          style={{
                            padding: "9px 12px",
                            borderRadius: "10px",
                            border: "1px solid #cbd5e1",
                            background: copiedId === s.id ? "#dcfce7" : "#ffffff",
                            color: copiedId === s.id ? "#15803d" : "#334155",
                            fontSize: "12px",
                            fontWeight: 600,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px"
                          }}
                        >
                          {copiedId === s.id ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedId === s.id ? "Copied" : "Copy"}</span>
                        </button>
                      </>
                    ) : (
                      <div style={{
                        flex: 1,
                        padding: "9px 12px",
                        borderRadius: "10px",
                        background: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        color: "#64748b",
                        fontSize: "12px",
                        fontWeight: 600,
                        textAlign: "center"
                      }}>
                        No meeting link added
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteSession(s.id)}
                      disabled={deletingId === s.id}
                      title="Delete session"
                      style={{
                        padding: "9px 11px",
                        borderRadius: "10px",
                        border: "1px solid #fecaca",
                        background: "#fef2f2",
                        color: "#dc2626",
                        cursor: deletingId === s.id ? "not-allowed" : "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Schedule Live Class Modal */}
      {showModal && createPortal(
        <div className="modal-backdrop" style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }} onClick={(e) => { if (e.target === e.currentTarget) setShowModal(false); }}>
          <div className="modal-content" style={{ maxWidth: '500px', width: '100%', padding: '24px', background: '#ffffff', borderRadius: '16px', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>Schedule Live Lecture</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowModal(false)}
                title="Close Modal"
                aria-label="Close Modal"
                style={{ background: '#f1f5f9', border: 'none', borderRadius: '8px', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>
            {formError && (
              <div style={{ marginBottom: '12px', padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '12.5px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertCircle size={15} />
                <span>{formError}</span>
              </div>
            )}
            <form onSubmit={handleScheduleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>Session Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. System Design & Microservices"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13.5px', boxSizing: 'border-box' }}
                />
              </div>
              <div className="form-grid-2 mobile-pair-2" style={{ gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>Subject</label>
                  <input
                    type="text"
                    value={formData.subject}
                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13.5px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>Target Batch</label>
                  <CustomSelect
                    value={formData.batch}
                    onChange={(val) => setFormData({ ...formData, batch: val })}
                    options={batchOptions}
                  />
                </div>
              </div>
              <div className="form-grid-2 mobile-pair-2" style={{ gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>Date</label>
                  <input
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13.5px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>Duration</label>
                  <CustomSelect
                    value={formData.duration}
                    onChange={(val) => setFormData({ ...formData, duration: val })}
                    options={["30 mins", "45 mins", "60 mins", "90 mins", "120 mins"]}
                  />
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>Time Slot</label>
                <input
                  type="text"
                  value={formData.time}
                  onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13.5px', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                  Meeting Link
                  {googleStatus.connected && (
                    <span style={{ color: '#16a34a', fontWeight: 500, marginLeft: '6px', fontSize: '12px' }}>
                      (Leave blank to auto-create Google Meet)
                    </span>
                  )}
                </label>
                <input
                  type="url"
                  placeholder={googleStatus.connected ? "Auto-generates Google Meet link if empty" : "https://meet.google.com/xyz-abc"}
                  value={formData.meetingLink}
                  onChange={(e) => setFormData({ ...formData, meetingLink: e.target.value })}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13.5px', boxSizing: 'border-box' }}
                />
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                <button type="button" onClick={() => setShowModal(false)} style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', fontWeight: 600, cursor: 'pointer' }}>Cancel</button>
                <button type="submit" disabled={submitting} style={{ padding: '9px 18px', borderRadius: '8px', border: 'none', background: '#4f46e5', color: '#ffffff', fontWeight: 600, cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.7 : 1 }}>
                  {submitting ? "Scheduling..." : "Schedule Class"}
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
