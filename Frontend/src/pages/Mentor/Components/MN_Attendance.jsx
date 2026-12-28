import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, Users, Save, CheckCircle2, AlertTriangle, RefreshCw, ShieldCheck, Lock, Info, FileText, Check, X, Clock, Calendar, Paperclip, ExternalLink } from "lucide-react";
import { apiFetch, getApiBaseUrl } from '../../../utils/api';
import { getLocalTodayISO } from '../../../utils/dateTime';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import CustomSelect from '../../../components/ui/CustomSelect';
import "../Styles/MN_Attendance.css";

export default function Attendance() {
  const [searchParams] = useSearchParams();
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [sessionName, setSessionName] = useState('Daily Training Session');
  const [sessionDate, setSessionDate] = useState(() => {
    const paramDate = searchParams.get('date');
    return paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate) ? paramDate : getLocalTodayISO();
  });

  useEffect(() => {
    const paramDate = searchParams.get('date');
    if (paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate)) {
      setSessionDate(paramDate);
    }
  }, [searchParams]);
  
  const [roster, setRoster] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const savedTimerRef = useRef(null);
  const [reasonError, setReasonError] = useState('');
  const [missingReasonIds, setMissingReasonIds] = useState(() => new Set());

  // Student Leave Requests State
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [mentorLeaves, setMentorLeaves] = useState([]);
  const [loadingLeaves, setLoadingLeaves] = useState(false);
  const [leaveFilter, setLeaveFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [actionId, setActionId] = useState(null);

  // Fetch leave requests for mentor's students
  const loadMentorLeaves = useCallback(async () => {
    setLoadingLeaves(true);
    try {
      const res = await apiFetch('/attendance/leave-requests');
      if (res && res.data && Array.isArray(res.data)) {
        setMentorLeaves(res.data);
      }
    } catch (err) {
      console.warn("Failed to load mentor leave requests:", err);
    } finally {
      setLoadingLeaves(false);
    }
  }, []);

  useEffect(() => {
    loadMentorLeaves();
  }, [loadMentorLeaves]);

  // Handle Mentor Accept / Reject
  const handleLeaveAction = async (leaveId, newStatus) => {
    setActionId(leaveId);
    try {
      const res = await apiFetch(`/attendance/leave-requests/${leaveId}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: newStatus })
      });
      if (res && res.success) {
        setMentorLeaves(prev => prev.map(l => l.id === leaveId ? { ...l, status: newStatus } : l));
        // Refresh batches/roster if current session date matches excused leave
        loadBatchesForDate(sessionDate);
      } else {
        alert(res?.message || `Failed to update leave to ${newStatus}`);
      }
    } catch (err) {
      alert(err.message || `Error updating leave to ${newStatus}`);
    } finally {
      setActionId(null);
    }
  };

  // Fetch batches and attendance status for the selected date
  const loadBatchesForDate = useCallback(async (targetDate) => {
    setLoading(true);
    try {
      const res = await apiFetch(`/mentor/attendance/batches?date=${targetDate}`);
      if (res && res.data && res.data.batches) {
        setBatches(res.data.batches);
        if (res.data.batches.length > 0) {
          setSelectedBatchId(prev => {
            const exists = res.data.batches.some(b => b.id === prev || String(b.batchId) === String(prev));
            return exists ? prev : res.data.batches[0].id;
          });
        } else {
          setSelectedBatchId('');
        }
      }
    } catch (err) {
      console.error("Failed to load mentor batches:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBatchesForDate(sessionDate);
  }, [sessionDate, loadBatchesForDate]);

  const activeBatch = batches.find(b => b.id === selectedBatchId || String(b.batchId) === String(selectedBatchId));
  const isAdminMarked = Boolean(activeBatch?.adminMarked);

  // Populate local roster when batch or date changes
  useEffect(() => {
    if (activeBatch && activeBatch.students) {
      setRoster(activeBatch.students.map(st => {
        let initialMark = 'Present';
        if (st.status) {
          initialMark = String(st.status).toLowerCase() === 'present' ? 'Present' : 'Absent';
        } else if (isAdminMarked) {
          initialMark = 'Absent';
        }
        return {
          ...st,
          marked: initialMark,
          reason: initialMark === 'Absent' ? (st.reason || '') : ''
        };
      }));
      setReasonError('');
      setMissingReasonIds(new Set());
    } else {
      setRoster([]);
      setReasonError('');
      setMissingReasonIds(new Set());
    }
  }, [selectedBatchId, batches, isAdminMarked]);

  const handleMarkAll = (status) => {
    if (isAdminMarked) return;
    setRoster(prev => prev.map(st => ({
      ...st,
      marked: status,
      reason: status === 'Absent' ? (st.reason || '') : ''
    })));
    setReasonError('');
    setMissingReasonIds(new Set());
  };

  const handleToggleStudent = (id, status) => {
    if (isAdminMarked) return;
    setRoster(prev => prev.map(st => st.id === id ? { ...st, marked: status, reason: status === 'Absent' ? (st.reason || '') : '' } : st));
    if (status === 'Present') {
      setMissingReasonIds(prev => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleReasonChange = (id, value) => {
    setRoster(prev => prev.map(st => st.id === id ? { ...st, reason: value } : st));
    if (String(value || '').trim()) {
      setMissingReasonIds(prev => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        if (next.size === 0) setReasonError('');
        return next;
      });
    }
  };

  const handleSaveReasonsOnly = async () => {
    const absentStudents = roster.filter(r => r.marked === 'Absent');
    if (absentStudents.length === 0) return;
    const missing = absentStudents.filter(r => !String(r.reason || '').trim());
    if (missing.length > 0) {
      setMissingReasonIds(new Set(missing.map(r => r.id)));
      setReasonError(`Please enter an absence reason for all absent students (${missing.length} missing).`);
      return;
    }
    setReasonError('');
    setMissingReasonIds(new Set());
    setSaving(true);
    setSaveSuccess(false);
    try {
      const numericBatchId = activeBatch?.batchId || selectedBatchId;
      const res = await apiFetch("/mentor/attendance/reasons", {
        method: "POST",
        body: JSON.stringify({
          batchId: numericBatchId,
          date: sessionDate,
          reasons: absentStudents.map(r => ({
            studentId: r.id || r.userId,
            reason: String(r.reason || '').trim()
          }))
        })
      });
      if (res && res.success) {
        await loadBatchesForDate(sessionDate);
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
        setSaveSuccess(true);
        savedTimerRef.current = setTimeout(() => {
          setSaveSuccess(false);
          savedTimerRef.current = null;
        }, 3500);
      } else {
        alert(res?.message || "Failed to save absence reasons");
      }
    } catch (err) {
      alert("Failed to save absence reasons: " + (err.message || "Network error"));
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (isAdminMarked) {
      alert("Attendance for this date was already marked by Admin. Mentors cannot modify it.");
      return;
    }
    const missing = roster.filter(r => r.marked === 'Absent' && !String(r.reason || '').trim());
    if (missing.length > 0) {
      setMissingReasonIds(new Set(missing.map(r => r.id)));
      setReasonError(`Please enter an absence reason for all absent students (${missing.length} missing).`);
      return;
    }
    setReasonError('');
    setMissingReasonIds(new Set());
    setSaving(true);
    setSaveSuccess(false);
    try {
      const numericBatchId = activeBatch?.batchId || selectedBatchId;
      const res = await apiFetch("/mentor/attendance/save", {
        method: "POST",
        body: JSON.stringify({
          batchId: numericBatchId,
          session: sessionName,
          date: sessionDate,
          attendance: roster.map(r => ({
            studentId: r.id || r.userId,
            status: r.marked,
            reason: r.marked === 'Absent' ? String(r.reason || '').trim() : ''
          }))
        })
      });
      if (res && res.success) {
        await loadBatchesForDate(sessionDate);
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
        setSaveSuccess(true);
        savedTimerRef.current = setTimeout(() => {
          setSaveSuccess(false);
          savedTimerRef.current = null;
        }, 3500);
      } else {
        alert(res?.message || "Failed to save attendance");
      }
    } catch (err) {
      alert("Failed to save attendance: " + (err.message || "Attendance already finalized by Admin"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '80px 20px', color: '#64748b' }}>
        <RefreshCw size={28} style={{ animation: 'spin 1.2s linear infinite', color: '#4f46e5', marginBottom: 14 }} />
        <p>Loading attendance rosters...</p>
        <style>{"@keyframes spin { to { transform: rotate(360deg); } }"}</style>
      </div>
    );
  }

  const presentCount = roster.filter(r => r.marked === 'Present').length;
  const absentCount = roster.filter(r => r.marked === 'Absent').length;
  const pendingLeavesCount = mentorLeaves.filter(l => String(l.status || '').toLowerCase() === 'pending').length;

  const filteredLeaves = mentorLeaves.filter(l => {
    if (leaveFilter === 'pending') return String(l.status || '').toLowerCase() === 'pending';
    if (leaveFilter === 'approved') return String(l.status || '').toLowerCase().includes('approved');
    if (leaveFilter === 'rejected') return String(l.status || '').toLowerCase().includes('reject');
    return true;
  });

  return (
    <div className="mentor-attendance-container">
      {/* Mentor Student Leave Requests Modal Portal */}
      {leaveModalOpen && createPortal(
        <div className="mentor-leave-modal-backdrop" onClick={() => setLeaveModalOpen(false)}>
          <div className="mentor-leave-modal-box" onClick={e => e.stopPropagation()}>
            <div className="mentor-leave-modal-header">
              <div className="mentor-leave-modal-title-box">
                <div className="mentor-leave-icon-badge">
                  <FileText size={22} />
                </div>
                <div>
                  <h3 className="mentor-leave-modal-title">Student Leave Applications</h3>
                  <p className="mentor-leave-modal-subtitle">Review, accept or reject student absence requests & excuse attendance</p>
                </div>
              </div>
              <button className="mentor-leave-close-btn" onClick={() => setLeaveModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="mentor-leave-modal-body">
              {/* Filter Tabs */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', borderBottom: '1px solid #f1f5f9', paddingBottom: '12px' }}>
                {[
                  { id: 'all', label: 'All Requests', count: mentorLeaves.length },
                  { id: 'pending', label: 'Pending Review', count: pendingLeavesCount },
                  { id: 'approved', label: 'Approved / Accepted', count: mentorLeaves.filter(l => String(l.status || '').toLowerCase().includes('approved')).length },
                  { id: 'rejected', label: 'Rejected', count: mentorLeaves.filter(l => String(l.status || '').toLowerCase().includes('reject')).length }
                ].map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setLeaveFilter(tab.id)}
                    style={{
                      padding: '6px 14px',
                      borderRadius: '8px',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      border: 'none',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      backgroundColor: leaveFilter === tab.id ? '#4f46e5' : '#f1f5f9',
                      color: leaveFilter === tab.id ? '#ffffff' : '#64748b'
                    }}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>

              {/* Leave List Table */}
              <div style={{ overflowX: 'auto', maxHeight: '52vh', overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead style={{ backgroundColor: '#f8fafc', fontSize: '12px', textTransform: 'uppercase', color: '#64748b', position: 'sticky', top: 0, zIndex: 2 }}>
                    <tr>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Student</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Duration & Category</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Reason / Proof</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Status</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600, textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLeaves.length === 0 ? (
                      <tr>
                        <td colSpan="5" style={{ textAlign: 'center', padding: '40px 16px', color: '#94a3b8' }}>
                          <FileText size={32} style={{ margin: '0 auto 8px', opacity: 0.6 }} />
                          <p style={{ margin: 0, fontSize: '14px', fontWeight: 600, color: '#64748b' }}>
                            {loadingLeaves ? "Loading leave applications..." : "No student leave requests found for this filter."}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      filteredLeaves.map((leave) => {
                        const isPending = String(leave.status).toLowerCase() === 'pending';
                        const isApproved = String(leave.status).toLowerCase().includes('approved');
                        const isRejected = String(leave.status).toLowerCase().includes('reject');

                        return (
                          <tr key={leave.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '12px 16px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <span style={{ fontWeight: 700, color: '#0f172a', fontSize: '13.5px' }}>{leave.studentName}</span>
                                <span style={{ fontSize: '11.5px', color: '#64748b' }}>{leave.rollNo} · {leave.batch}</span>
                              </div>
                            </td>
                            <td style={{ padding: '12px 16px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <span style={{ fontWeight: 600, color: '#334155', fontSize: '12.5px' }}>{leave.category}</span>
                                <span style={{ fontSize: '11px', color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                                  <Calendar size={12} color="#6366f1" />
                                  {leave.startDate} {leave.endDate && leave.endDate !== leave.startDate ? `to ${leave.endDate}` : ''} ({leave.days}d)
                                </span>
                              </div>
                            </td>
                            <td style={{ padding: '12px 16px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', maxWidth: '240px' }}>
                                <span style={{ fontSize: '12.5px', color: '#334155' }}>
                                  {leave.reason || "No explanation provided"}
                                </span>
                                {leave.attachment && (
                                  /^(\/uploads\/|https?:\/\/)/i.test(leave.attachment) ? (
                                    <a
                                      href={leave.attachment.startsWith("http") ? leave.attachment : `${getApiBaseUrl().replace(/\/api(?:\/v\d+)?\/?$/i, "")}${leave.attachment}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      style={{ fontSize: '11px', color: '#2563eb', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '3px', textDecoration: 'underline' }}
                                    >
                                      <Paperclip size={12} /> View Proof
                                    </a>
                                  ) : (
                                    <span style={{ fontSize: '11px', color: '#2563eb', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '3px' }}>
                                      <Paperclip size={12} /> {leave.attachment}
                                    </span>
                                  )
                                )}
                              </div>
                            </td>
                            <td style={{ padding: '12px 16px' }}>
                              <span style={{
                                display: 'inline-block',
                                padding: '3px 10px',
                                borderRadius: '12px',
                                fontSize: '11.5px',
                                fontWeight: 700,
                                background: isApproved ? '#ecfdf5' : isRejected ? '#fef2f2' : '#fffbeb',
                                color: isApproved ? '#059669' : isRejected ? '#dc2626' : '#d97706',
                                border: `1px solid ${isApproved ? '#a7f3d0' : isRejected ? '#fecaca' : '#fde68a'}`
                              }}>
                                {leave.status}
                              </span>
                            </td>
                            <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: '6px' }}>
                                <button
                                  type="button"
                                  onClick={() => handleLeaveAction(leave.id, "Approved")}
                                  disabled={actionId === leave.id || isApproved}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '5px 12px',
                                    borderRadius: '6px',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    background: isApproved ? '#f1f5f9' : '#16a34a',
                                    color: isApproved ? '#94a3b8' : '#ffffff',
                                    border: 'none',
                                    cursor: isApproved ? 'default' : 'pointer',
                                    transition: 'all 0.15s ease'
                                  }}
                                  title="Accept & approve student leave (excuses attendance)"
                                >
                                  {actionId === leave.id ? <RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Check size={13} />}
                                  {isApproved ? 'Accepted' : 'Accept'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleLeaveAction(leave.id, "Rejected")}
                                  disabled={actionId === leave.id || isRejected}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '5px 12px',
                                    borderRadius: '6px',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    background: isRejected ? '#f1f5f9' : '#ef4444',
                                    color: isRejected ? '#94a3b8' : '#ffffff',
                                    border: 'none',
                                    cursor: isRejected ? 'default' : 'pointer',
                                    transition: 'all 0.15s ease'
                                  }}
                                  title="Reject student leave request"
                                >
                                  {actionId === leave.id ? <RefreshCw size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <X size={13} />}
                                  {isRejected ? 'Rejected' : 'Reject'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mentor-leave-modal-footer">
              <span style={{ fontSize: '12px', color: '#15803d', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                <ShieldCheck size={15} color="#16a34a" /> Verified Mentor Portal · Approvals Automatically Excuse Attendance
              </span>
              <Button variant="outline" size="sm" onClick={() => setLeaveModalOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Inline Mentor Attendance Page Header */}
      <div className="mentor-attendance-page-header">
        <div>
          <h2 className="mentor-attendance-page-title">
            <CalendarCheck size={20} color="#4f46e5" />
            <span>Attendance Management</span>
          </h2>
          <p className="mentor-attendance-page-subtitle">
            Record daily live session attendance and monitor student presence
          </p>
        </div>
        <div className="mentor-header-actions">
          <Button
            variant="outline"
            onClick={() => { setLeaveModalOpen(true); loadMentorLeaves(); }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              backgroundColor: pendingLeavesCount > 0 ? "#fffbeb" : "#ffffff",
              borderColor: pendingLeavesCount > 0 ? "#fde68a" : "#cbd5e1",
              color: pendingLeavesCount > 0 ? "#b45309" : "#334155",
              fontWeight: 600,
              fontSize: "13.5px",
              padding: "8px 16px",
              borderRadius: "8px",
              boxShadow: "0 1px 2px rgba(0,0,0,0.05)"
            }}
          >
            <FileText size={17} color={pendingLeavesCount > 0 ? "#d97706" : "#4f46e5"} />
            <span>Student Leaves</span>
            {pendingLeavesCount > 0 && (
              <span className="mentor-leave-badge-count">
                {pendingLeavesCount} Pending
              </span>
            )}
          </Button>
        </div>
      </div>

      {/* Admin Presence Status Banner */}
      {isAdminMarked ? (
        <div style={{ display: 'flex', alignItems: 'center', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', padding: '14px 18px', borderRadius: '10px', color: '#166534', gap: '14px' }}>
          <ShieldCheck size={24} style={{ color: '#16a34a', flexShrink: 0 }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: '14.5px', color: '#14532d' }}>
              Attendance Marked by Admin (QR / Admin Session)
            </div>
            <div style={{ fontSize: '13px', color: '#15803d', marginTop: '2px' }}>
              Admin was present on this day and marked attendance using QR / Admin session. Read-only mode: You can view who was present for your allocated students.
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', backgroundColor: '#eef2ff', border: '1px solid #c7d2fe', padding: '14px 18px', borderRadius: '10px', color: '#3730a3', gap: '14px' }}>
          <CalendarCheck size={24} style={{ color: '#4f46e5', flexShrink: 0 }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: '14.5px', color: '#312e81' }}>
              Admin Absent / Unmarked for this Session
            </div>
            <div style={{ fontSize: '13px', color: '#4338ca', marginTop: '2px' }}>
              Admin has not recorded attendance for this date. You can mark attendance for your allocated students below using the toggle buttons.
            </div>
          </div>
        </div>
      )}

      {saveSuccess && (
        <div style={{ display: 'flex', alignItems: 'center', backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', padding: '12px 16px', borderRadius: '6px', color: '#047857', gap: '8px' }}>
          <CheckCircle2 size={18} />
          <span style={{ fontWeight: 500, fontSize: '14px' }}>Attendance recorded successfully for {activeBatch?.name}!</span>
        </div>
      )}

      <div className="mn-attendance-split-grid">
        
        {/* Controls Sidebar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Card>
            <CardHeader>
              <CardTitle style={{ fontSize: '15px' }}>Session Details</CardTitle>
            </CardHeader>
            <CardContent style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#475569' }}>Select Batch</label>
                <CustomSelect
                  value={selectedBatchId}
                  options={batches.map(b => ({ value: b.id, label: b.name }))}
                  onChange={val => setSelectedBatchId(val)}
                  placeholder="Select batch..."
                  icon={Users}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#475569' }}>Session / Subject</label>
                <input 
                  type="text" 
                  value={sessionName}
                  onChange={e => setSessionName(e.target.value)}
                  disabled={isAdminMarked}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', backgroundColor: isAdminMarked ? '#f8fafc' : '#ffffff' }} 
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#475569' }}>Date</label>
                <input 
                  type="date" 
                  value={sessionDate}
                  onChange={e => setSessionDate(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' }} 
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent style={{ padding: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', fontSize: '14px' }}>
                <span style={{ color: '#64748b' }}>Allocated Students</span>
                <span style={{ fontWeight: 600 }}>{roster.length}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', fontSize: '14px' }}>
                <span style={{ color: '#64748b' }}>Present</span>
                <span style={{ fontWeight: 600, color: '#10b981' }}>{presentCount}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
                <span style={{ color: '#64748b' }}>Absent</span>
                <span style={{ fontWeight: 600, color: '#ef4444' }}>{absentCount}</span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Roster Area */}
        <Card>
          <CardHeader style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '16px', borderBottom: '1px solid #f1f5f9' }}>
            <div>
              <CardTitle style={{ fontSize: '16px', marginBottom: '4px' }}>
                {isAdminMarked ? "View Attendance" : "Mark Attendance"}
              </CardTitle>
              <CardDescription>{activeBatch?.name || "Allocated Students"}</CardDescription>
            </div>
            {!isAdminMarked && (
              <div style={{ display: 'flex', gap: '8px' }}>
                <Button variant="outline" size="sm" onClick={() => handleMarkAll('Present')}>
                  Mark All Present
                </Button>
                <Button variant="outline" size="sm" onClick={() => handleMarkAll('Absent')}>
                  Mark All Absent
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent style={{ padding: 0 }}>
            {roster.length === 0 ? (
              <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
                <Users size={32} style={{ margin: '0 auto 12px', opacity: 0.5 }} />
                <p>No allocated students found for you in this batch.</p>
              </div>
            ) : (
              <>
                {reasonError && (
                  <div style={{ margin: '14px 24px 0', padding: '10px 14px', borderRadius: '8px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <AlertTriangle size={15} />
                    <span>{reasonError}</span>
                  </div>
                )}
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead style={{ backgroundColor: '#f8fafc', fontSize: '12px', textTransform: 'uppercase', color: '#64748b' }}>
                      <tr>
                        <th style={{ padding: '12px 24px', fontWeight: 600 }}>Roll / PRN</th>
                        <th style={{ padding: '12px 24px', fontWeight: 600 }}>Student Name</th>
                        <th style={{ padding: '12px 24px', fontWeight: 600 }}>Absence Reason</th>
                        <th style={{ padding: '12px 24px', fontWeight: 600, textAlign: 'right' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {roster.map((st) => {
                        const isMissingReason = st.marked === 'Absent' && missingReasonIds.has(st.id);
                        return (
                        <tr key={st.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '12px 24px', fontSize: '14px', color: '#64748b' }}>{st.roll || 'N/A'}</td>
                          <td style={{ padding: '12px 24px', fontSize: '14px', fontWeight: 500, color: '#0f172a' }}>{st.name}</td>
                          <td style={{ padding: '12px 24px', minWidth: '240px' }}>
                            {st.marked === 'Absent' ? (
                              <input
                                type="text"
                                maxLength={255}
                                required
                                placeholder="Enter absence reason (required)..."
                                value={st.reason || ''}
                                onChange={(e) => handleReasonChange(st.id, e.target.value)}
                                style={{
                                  width: '100%',
                                  padding: '7px 11px',
                                  fontSize: '13px',
                                  borderRadius: '6px',
                                  border: isMissingReason ? '1.5px solid #ef4444' : '1px solid #cbd5e1',
                                  backgroundColor: isMissingReason ? '#fef2f2' : '#ffffff',
                                  color: '#0f172a',
                                  outline: 'none'
                                }}
                              />
                            ) : (
                              <span style={{ fontSize: '13px', color: '#94a3b8' }}>—</span>
                            )}
                          </td>
                          <td style={{ padding: '12px 24px', textAlign: 'right' }}>
                            {isAdminMarked ? (
                              <span 
                                style={{ 
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '5px 12px',
                                  borderRadius: '9999px',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  backgroundColor: st.marked === 'Present' ? '#dcfce7' : '#fee2e2',
                                  color: st.marked === 'Present' ? '#15803d' : '#b91c1c'
                                }}
                              >
                                {st.marked}
                              </span>
                            ) : (
                              <div style={{ display: 'inline-flex', backgroundColor: '#f1f5f9', borderRadius: '6px', padding: '4px' }}>
                                <button 
                                  type="button"
                                  onClick={() => handleToggleStudent(st.id, 'Present')}
                                  style={{ 
                                    padding: '6px 12px', 
                                    fontSize: '13px', 
                                    fontWeight: 500, 
                                    borderRadius: '4px',
                                    border: 'none',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s',
                                    backgroundColor: st.marked === 'Present' ? '#10b981' : 'transparent',
                                    color: st.marked === 'Present' ? 'white' : '#64748b'
                                  }}
                                >
                                  Present
                                </button>
                                <button 
                                  type="button"
                                  onClick={() => handleToggleStudent(st.id, 'Absent')}
                                  style={{ 
                                    padding: '6px 12px', 
                                    fontSize: '13px', 
                                    fontWeight: 500, 
                                    borderRadius: '4px',
                                    border: 'none',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s',
                                    backgroundColor: st.marked === 'Absent' ? '#ef4444' : 'transparent',
                                    color: st.marked === 'Absent' ? 'white' : '#64748b'
                                  }}
                                >
                                  Absent
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            
            {roster.length > 0 && (
              <div className="mn-att-save-footer" style={{ padding: '16px 20px', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', backgroundColor: '#f8fafc' }}>
                {isAdminMarked ? (
                  <span style={{ fontSize: '13px', color: '#15803d', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600, flex: '1 1 220px' }}>
                    <Lock size={15} color="#16a34a" /> Status locked by Admin — you can still add absence reasons
                  </span>
                ) : (
                  <span style={{ fontSize: '13px', color: '#64748b', flex: '1 1 220px' }}>
                    Click Save to record attendance for your allocated students
                  </span>
                )}
                {isAdminMarked ? (
                  absentCount > 0 && (
                    <Button onClick={handleSaveReasonsOnly} disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', minHeight: '42px', flex: '0 1 auto', background: saveSuccess ? '#16a34a' : undefined }}>
                      {saving ? <RefreshCw size={16} style={{ animation: 'spin 1s linear infinite' }} /> : saveSuccess ? <CheckCircle2 size={16} /> : <Save size={16} />}
                      {saving ? 'Saving...' : saveSuccess ? 'Saved!' : 'Save Absence Reasons'}
                    </Button>
                  )
                ) : (
                  <Button onClick={handleSave} disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', minHeight: '42px', flex: '0 1 auto', background: saveSuccess ? '#16a34a' : undefined }}>
                    {saving ? <RefreshCw size={16} style={{ animation: 'spin 1s linear infinite' }} /> : saveSuccess ? <CheckCircle2 size={16} /> : <Save size={16} />}
                    {saving ? 'Saving...' : saveSuccess ? 'Attendance Saved!' : 'Save Attendance'}
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>

      </div>
    </div>
  );
}
