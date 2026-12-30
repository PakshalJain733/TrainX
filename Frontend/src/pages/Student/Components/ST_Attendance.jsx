import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import jsQR from "jsqr";
import { apiFetch, getApiBaseUrl, getAuthToken } from "../../../utils/api";
import { formatLocalDate, parsePortalDate } from "../../../utils/dateTime";
import { Upload, ShieldCheck, CheckCircle2, XCircle, TrendingUp, AlertTriangle, Calendar, Clock, BookOpen, UserCheck, Info, Award, FileText, Paperclip, Send, CalendarDays, CalendarCheck, Clock3, Sparkles, CheckCircle, Search, Filter, GraduationCap, RefreshCw, ChevronRight, ChevronDown, Check, Layers, Code2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../components/ui/Card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../../components/ui/Tabs";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Progress } from "../../../components/ui/Progress";
import { Input, Label, Textarea } from "../../../components/ui/Form";
import "../Styles/ST_Attendance.css";

/* ── Inline dropdown for Student Attendance (CSS: Attendance.css .student-att-select-*) ── */
function StudentAttSelect({ value, options = [], onChange, placeholder = 'Select...', icon: Icon }) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef(null);
  const safeOptions = Array.isArray(options) ? options : [];
  const selected = safeOptions.find(o => String(o.value) === String(value));
  useEffect(() => {
    const h = e => { if (ref.current && !ref.current.contains(e.target)) setIsOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  return (
    <div className={`student-att-select-wrap${isOpen ? ' student-att-select-wrap--open' : ''}`} ref={ref}>
      <button type="button" onClick={() => setIsOpen(v => !v)} className={`student-att-select-trigger${isOpen ? ' student-att-select-trigger--open' : ''}`}>
        {Icon && <Icon className="student-att-select-icon" />}
        <span className="student-att-select-text">{selected ? selected.label : <span className="student-att-select-placeholder">{placeholder}</span>}</span>
        <ChevronDown className={`student-att-select-arrow${isOpen ? ' student-att-select-arrow--rotate' : ''}`} />
      </button>
      {isOpen && (
        <div className="student-att-select-dropdown">
          {safeOptions.map(opt => {
            const isSel = String(opt.value) === String(value);
            return (
              <div key={opt.value} onClick={() => { onChange(opt.value); setIsOpen(false); }} className={`student-att-select-option${isSel ? ' student-att-select-option--selected' : ''}`}>
                <span className="student-att-select-option-label">{opt.label}</span>
                {isSel && <Check className="student-att-select-check" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Clean initial data structure for student attendance (100% database driven)
const defaultAttendanceData = {
  overallPercentage: 0,
  attendedClasses: 0,
  missedClasses: 0,
  totalClasses: 0,
  hoursPerSession: 8,
  requiredThreshold: 75,
  status: "Good",
  isLowAttendance: false,
  warningMessage: "⚠ Attendance is below the required 75% threshold.",
  subjects: [],
  attendanceHistory: [],
  verifications: []
};



export default function Attendance() {
  const [data, setData] = useState(defaultAttendanceData);

  // History Filter States (Task 2)
  const [monthFilter, setMonthFilter] = useState("All");
  const [subjectFilter, setSubjectFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  // QR Modal State (auto-open if navigated with ?scan=1)
  const [qrModalOpen, setQrModalOpen] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("scan") === "1"
  );
  const [cameraStatus, setCameraStatus] = useState("idle");
  const [scanResult, setScanResult] = useState("");
  const [cameraError, setCameraError] = useState("");
  const [manualCode, setManualCode] = useState("");
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const scanIntervalRef = useRef(null);

  // Leave Form state
  const [leaveCategory, setLeaveCategory] = useState("Medical Leave");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [reason, setReason] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("All Subjects");
  const [attachedFileName, setAttachedFileName] = useState("");
  const [attachedFile, setAttachedFile] = useState(null);
  const [formSubmitted, setFormSubmitted] = useState(false);

  const [verifications, setVerifications] = useState(defaultAttendanceData.verifications);

  // Fetch Attendance Data from Backend API (strictly scanned or manually marked records)
  const fetchAttendance = useCallback(async (silent = false) => {
    try {
      const res = await apiFetch("/attendance/history");
      if (res && res.data) {
        const summary = res.data.summary || {};
        const rawHistory = Array.isArray(res.data.history) ? res.data.history : [];

        // STRICT FILTER: Only show attendance that was actually scanned via QR or manually marked Present/Late
        const formattedHistory = rawHistory
          .filter((item) => {
            const rawStatus = item.status ? String(item.status).toLowerCase().trim() : "";
            return rawStatus === "present" || rawStatus === "late";
          })
          .map((item) => {
            const rawDate = item.session_date || item.created_at || item.date;
            const formattedDate = rawDate
              ? formatLocalDate(rawDate, "Today")
              : "Today";
            const parsedDt = rawDate ? parsePortalDate(rawDate) : null;
            const monthName = parsedDt
              ? parsedDt.toLocaleDateString("en-IN", { month: "long" })
              : "October";

            return {
              id: item.id || Math.random(),
              date: formattedDate,
              month: monthName,
              subject: item.batch_name || item.session_title || item.subject || "Training Session",
              status: "Present",
              slot: item.session_code || item.slot || "Regular",
              faculty: item.marked_by_name || item.faculty || "Course Instructor",
              remarks: item.remarks || ""
            };
          });

        const total = Number(summary.total_classes ?? summary.totalSessions ?? 0);
        const present = Number(summary.present_count ?? summary.present ?? 0);
        const missed = Number(summary.absent_count ?? summary.absent ?? Math.max(0, total - present));
        const pct = Math.round(Number(summary.attendance_percentage ?? summary.percentage ?? (total > 0 ? (present / total) * 100 : 0)));
        const hoursPerSession = Number(res.data.hoursPerSession ?? summary.hoursPerSession ?? 8) || 8;

        setData({
          overallPercentage: pct,
          attendedClasses: present,
          missedClasses: missed,
          totalClasses: total,
          hoursPerSession,
          requiredThreshold: 75,
          status: pct >= 75 ? "Good" : "Low",
          isLowAttendance: pct < 75 && total > 0,
          warningMessage: "⚠ Attendance is below the required 75% threshold.",
          subjects: (res.data.batches && Array.isArray(res.data.batches) && res.data.batches.length > 0)
            ? res.data.batches
            : (res.data.subjects && Array.isArray(res.data.subjects) && res.data.subjects.length > 0)
              ? res.data.subjects
              : [],
          attendanceHistory: formattedHistory,
          verifications: res.data.verifications || []
        });

        if (res.data.verifications && res.data.verifications.length > 0) {
          setVerifications(res.data.verifications);
        }
      }
    } catch (err) {
      if (!silent) console.warn("Failed to fetch student attendance:", err);
    }
  }, []);

  // Real-time synchronization: initial load + auto-sync every 3.5s + on focus / storage
  useEffect(() => {
    fetchAttendance();

    // Fast sync interval so changes on mobile reflect instantly on desktop and vice-versa
    const interval = setInterval(() => {
      fetchAttendance(true);
    }, 3500);

    const handleSync = () => fetchAttendance(true);
    const handleStorage = (e) => {
      if (e.key === "student_attendance_last_sync" || e.key === "admin_live_qr_scans") {
        fetchAttendance(true);
      }
    };

    window.addEventListener("focus", handleSync);
    document.addEventListener("visibilitychange", handleSync);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("attendanceUpdated", handleSync);
    window.addEventListener("portal_attendance_updated", handleSync);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleSync);
      document.removeEventListener("visibilitychange", handleSync);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("attendanceUpdated", handleSync);
      window.removeEventListener("portal_attendance_updated", handleSync);
    };
  }, [fetchAttendance]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
  }, []);

  const handleScanSuccess = useCallback((codeVal) => {
    if (!codeVal) return;
    setScanResult(codeVal);
    setCameraStatus("submitting");
    stopCamera();

    apiFetch("/attendance/mark", {
      method: "POST",
      body: JSON.stringify({ code: codeVal })
    })
      .then(async (res) => {
        if (res?.error || (res?.status && res.status >= 400) || res?.success === false) {
          const errMsg = res?.error || res?.message || "Failed to mark attendance. Please verify the QR code.";
          setCameraStatus("error");
          setCameraError(errMsg);
          return;
        }

        setCameraStatus("success");

        // Broadcast real-time scan event for Admin/Mentor live dashboards
        try {
          const studentSummary = res?.data?.summary || {};
          const studentName = studentSummary.studentName || studentSummary.student_name || "Student User";
          const studentId = studentSummary.studentId || studentSummary.student_id || studentSummary.userId || studentSummary.user_id;
          const scanEvent = { studentName, studentId, code: codeVal, timestamp: Date.now() };
          localStorage.setItem("admin_live_qr_scans", JSON.stringify([scanEvent]));
          localStorage.setItem("student_attendance_last_sync", String(Date.now()));
          window.dispatchEvent(new CustomEvent("qr_scan_completed", { detail: scanEvent }));
        } catch (_) {}

        // Immediate fast database sync (replaces dummy placeholders with actual DB records)
        await fetchAttendance();

        window.dispatchEvent(new Event('attendanceUpdated'));
        window.dispatchEvent(new Event('portal_attendance_updated'));
      })
      .catch((err) => {
        console.error("MARK ATTENDANCE ERROR:", err);
        setCameraStatus("error");
        setCameraError(err.message || "Failed to mark attendance. Please verify the code.");
      });
  }, [stopCamera, fetchAttendance]);

  const startCamera = useCallback(async () => {
    setCameraStatus("loading");
    setCameraError("");
    setScanResult("");

    if (!navigator || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraStatus("error");
      setCameraError("Camera access requires an HTTPS or localhost connection on mobile browsers. Please enter code manually below.");
      return;
    }

    try {
      let stream = null;
      const constraintOptions = [
        { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
        { video: { facingMode: "environment" }, audio: false },
        { video: true, audio: false },
      ];
      let lastCamErr = null;
      for (const constraints of constraintOptions) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
          if (stream) break;
        } catch (cErr) {
          lastCamErr = cErr;
        }
      }
      if (!stream) throw lastCamErr || new Error("Unable to access camera.");

      streamRef.current = stream;
      if (videoRef.current) {
        const videoEl = videoRef.current;
        videoEl.setAttribute("playsinline", "true");
        videoEl.setAttribute("webkit-playsinline", "true");
        videoEl.muted = true;
        videoEl.srcObject = stream;
        await videoEl.play();
        setCameraStatus("active");

        // Universal frame scanner loop using jsQR (downscaled for iOS Safari performance) + BarcodeDetector fallback
        scanIntervalRef.current = setInterval(() => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          const video = videoRef.current;
          try {
            const canvas = canvasRef.current || document.createElement("canvas");
            if (video.videoWidth > 0 && video.videoHeight > 0) {
              const maxDim = 640;
              const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
              canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
              canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const qrCode = jsQR(imageData.data, imageData.width, imageData.height, {
                  inversionAttempts: "dontInvert"
                });
                if (qrCode && qrCode.data && qrCode.data.trim().length > 0) {
                  handleScanSuccess(qrCode.data.trim());
                  return;
                }
              }
            }

            if ("BarcodeDetector" in window) {
              const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
              detector.detect(video).then((codes) => {
                if (codes && codes.length > 0 && codes[0].rawValue) {
                  handleScanSuccess(codes[0].rawValue);
                }
              }).catch(() => {});
            }
          } catch (_) {}
        }, 300);
      }
    } catch (err) {
      setCameraStatus("error");
      setCameraError(err.message || "Camera access denied or device not supported.");
    }
  }, [handleScanSuccess]);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (manualCode && manualCode.trim()) {
      handleScanSuccess(manualCode.trim());
    }
  };

  const closeModal = useCallback(() => {
    stopCamera();
    setCameraStatus("idle");
    setScanResult("");
    setCameraError("");
    setManualCode("");
    setQrModalOpen(false);
    fetchAttendance(true);
  }, [stopCamera, fetchAttendance]);

  useEffect(() => {
    if (qrModalOpen) startCamera();
    return () => {
      if (!qrModalOpen) stopCamera();
    };
  }, [qrModalOpen, startCamera, stopCamera]);

  const handleFileUpload = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 5 * 1024 * 1024) {
        setLeaveError("Supporting document must be 5MB or smaller.");
        return;
      }
      setLeaveError("");
      setAttachedFile(file);
      setAttachedFileName(file.name);
    }
  };

  const [leaveSuccessModal, setLeaveSuccessModal] = useState(null);
  const [isSubmittingLeave, setIsSubmittingLeave] = useState(false);
  const [leaveError, setLeaveError] = useState("");

  // Handle Leave Submission
  const handleLeaveSubmit = async (e) => {
    e.preventDefault();
    setLeaveError("");

    if (!fromDate) {
      setLeaveError("Please select a start date (From Date).");
      return;
    }
    if (!reason || !reason.trim()) {
      setLeaveError("Please enter a valid reason for your leave request.");
      return;
    }
    if (toDate && new Date(toDate) < new Date(fromDate)) {
      setLeaveError("End date (To Date) cannot be earlier than start date (From Date).");
      return;
    }
    if (!attachedFileName) {
      setLeaveError("Please upload a supporting document or proof.");
      return;
    }

    const calcDays = fromDate && toDate
      ? Math.max(1, Math.round((new Date(toDate) - new Date(fromDate)) / (1000 * 60 * 60 * 24)) + 1)
      : 1;

    setIsSubmittingLeave(true);

    try {
      const formData = new FormData();
      formData.append("category", leaveCategory);
      formData.append("startDate", fromDate);
      formData.append("endDate", toDate || fromDate);
      formData.append("days", String(calcDays));
      formData.append("reason", reason.trim());
      if (attachedFileName) formData.append("attachment", attachedFileName);
      if (attachedFile) formData.append("attachmentFile", attachedFile);

      const token = getAuthToken();
      const rawRes = await fetch(`${getApiBaseUrl()}/student/attendance/leave`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const res = await rawRes.json().catch(() => ({}));
      if (!rawRes.ok || res?.success === false) {
        throw new Error(res?.message || "Failed to submit leave application.");
      }

      const mentorName = res.data?.mentor || "Assigned Mentor";
      const newLeave = {
        id: res.data?.id || `LV-2026-${Math.floor(100 + Math.random() * 900)}`,
        title: `${leaveCategory} · ${reason.trim().substring(0, 30)}`,
        category: leaveCategory,
        startDate: fromDate,
        endDate: toDate || fromDate,
        days: calcDays,
        status: "Pending",
        mentor: mentorName,
        remarks: `Submitted and routed to ${mentorName} for verification`,
        currentStep: 2
      };

      setVerifications([newLeave, ...verifications]);
      setLeaveSuccessModal({
        id: newLeave.id,
        category: leaveCategory,
        days: calcDays,
        mentor: mentorName,
        startDate: fromDate,
        endDate: toDate || fromDate,
      });

      setFromDate("");
      setToDate("");
      setReason("");
      setAttachedFile(null);
      setAttachedFileName("");
    } catch (err) {
      setLeaveError(err.message || "Failed to submit leave application. Please check your network and try again.");
    } finally {
      setIsSubmittingLeave(false);
    }
  };

  // Compute overall percentage & status based on backend data
  const displayPercentage = data.overallPercentage;
  const displayAttended = data.attendedClasses;
  const displayMissed = data.missedClasses;
  const displayStatus = data.status || (displayPercentage >= 75 ? "Good" : "Low");

  // Determine if low attendance warning should be shown based on backend threshold & status
  const isLowAttendance =
    displayStatus === "Low" ||
    displayStatus === "Warning" ||
    displayStatus === "Critical" ||
    displayPercentage < data.requiredThreshold;

  // Filter Attendance History
  const filteredHistory = (data.attendanceHistory || []).filter((item) => {
    const matchesMonth = monthFilter === "All" || !item.month || item.month.toLowerCase().includes(monthFilter.toLowerCase());
    const matchesSubject = subjectFilter === "All" || !item.subject || item.subject.toLowerCase().includes(subjectFilter.toLowerCase());
    const matchesStatus = statusFilter === "All" || !item.status || item.status.toLowerCase() === statusFilter.toLowerCase();
    return matchesMonth && matchesSubject && matchesStatus;
  });

  return (
    <div className="student-page-inner stack-6">
      {/* QR Scanner Modal Portal (Covering full screen & top bar) */}
      {qrModalOpen && createPortal(
        <div className="qr-modal-backdrop" onClick={closeModal}>
          <div className="qr-modal-box" onClick={e => e.stopPropagation()}>
            <div className="qr-modal-header">
              <div className="qr-modal-title-row">
                <div className="qr-modal-icon">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" />
                    <path d="M14 14h3v3" /><path d="M17 17h4" /><path d="M14 21h4" />
                  </svg>
                </div>
                <div>
                  <h3 className="qr-modal-title">Scan Attendance QR</h3>
                  <p className="qr-modal-subtitle">Point your camera at the QR code displayed in class</p>
                </div>
              </div>
              <button className="qr-modal-close" onClick={closeModal}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="qr-scanner-viewport">
              {(cameraStatus === "loading" || cameraStatus === "submitting") && (
                <div className="qr-camera-placeholder">
                  <div className="qr-spinner" />
                  <p>{cameraStatus === "submitting" ? "Marking attendance..." : "Starting camera..."}</p>
                </div>
              )}

              {cameraStatus === "error" && (
                <div className="qr-camera-placeholder qr-camera-error">
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="1.5"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
                  <p style={{ fontSize: "12.5px", padding: "0 16px", color: "#f87171", margin: "4px 0 10px" }}>{cameraError}</p>

                  <div style={{ width: "100%", padding: "12px 16px", background: "rgba(15, 23, 42, 0.6)", borderRadius: "10px", border: "1px solid #334155", display: "flex", flexDirection: "column", gap: "8px" }}>
                    <p style={{ fontSize: "11.5px", color: "#cbd5e1", margin: 0, textAlign: "left", fontWeight: "600" }}>Enter session code manually:</p>
                    <form onSubmit={handleManualSubmit} style={{ display: "flex", gap: "6px" }}>
                      <input
                        type="text"
                        placeholder="Enter Session Code"
                        value={manualCode}
                        onChange={(e) => setManualCode(e.target.value)}
                        style={{ flex: 1, padding: "8px 10px", borderRadius: "6px", border: "1px solid #475569", background: "#0f172a", color: "#ffffff", fontSize: "12.5px" }}
                      />
                      <button type="submit" style={{ padding: "8px 14px", background: "#2563eb", color: "#ffffff", border: "none", borderRadius: "6px", fontWeight: "600", fontSize: "12px", cursor: "pointer" }}>
                        Verify
                      </button>
                    </form>
                  </div>
                  <button className="qr-retry-btn" onClick={startCamera} style={{ marginTop: "10px" }}>Try Camera Again</button>
                </div>
              )}

              {cameraStatus === "success" && (
                <div className="qr-camera-placeholder qr-camera-success">
                  <svg width="50" height="50" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
                  <p className="qr-scanned-title">QR Code Scanned!</p>
                  {scanResult && <p className="qr-scanned-code">Code: {scanResult}</p>}
                </div>
              )}

              <div className={cameraStatus === "active" ? "qr-video-container" : "qr-video-container--hidden"}>
                <video ref={videoRef} className="qr-video-feed" autoPlay playsInline muted />
                <div className="qr-overlay">
                  <span className="qr-corner qr-corner--tl" />
                  <span className="qr-corner qr-corner--tr" />
                  <span className="qr-corner qr-corner--bl" />
                  <span className="qr-corner qr-corner--br" />
                  <div className="qr-scan-line" />
                </div>
              </div>

              {cameraStatus === "active" && (
                <p className="qr-scanner-hint">Align the QR code within the corners</p>
              )}
            </div>

            <div className="qr-modal-footer">
              {cameraStatus === "active" && (
                <div className="qr-status-pill">
                  <span className="qr-status-dot" />
                  Scanning...
                </div>
              )}
              {cameraStatus === "submitting" && (
                <div className="qr-status-pill">
                  <span className="qr-status-dot" />
                  Verifying QR...
                </div>
              )}
              {cameraStatus === "success" && (
                <div className="qr-status-pill qr-status-pill--success">
                  <span className="qr-status-dot qr-status-dot--success" />
                  Attendance Marked!
                </div>
              )}
              {(cameraStatus === "idle" || cameraStatus === "error") && <div />}
              {cameraStatus === "loading" && <div />}

              {cameraStatus === "success" && (
                <button className="qr-enter-code-btn qr-done-btn" onClick={closeModal}>Done</button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Header Row */}
      <div className="attendance-header-row">
        <div className="student-header-box">
          <h2 className="student-header-title">
          <CalendarCheck size={24} style={{ color: "#2563eb", flexShrink: 0, marginRight: "10px" }} />
          <span>My Attendance & Reports</span>
          </h2>
          <p className="student-header-desc">
            Track your daily class attendance history, overall eligibility percentage, and submit absence leave requests.
          </p>
        </div>
        <div style={{ display: "flex", gap: "10px" }}>
          <button className="qr-scan-trigger-btn" onClick={() => setQrModalOpen(true)}>
            <Sparkles size={16} />
            <span>Scan QR for Attendance</span>
          </button>
        </div>
      </div>

      {/* Task 3: Attendance Warning Banner */}
      {isLowAttendance && (
        <div className="attendance-warning-banner" role="alert">
          <AlertTriangle size={18} className="warning-banner-icon" />
          <div className="warning-banner-body">
            <h4 className="warning-banner-title">
              Low Attendance Alert (Required: {data.requiredThreshold}%)
            </h4>
            <p className="warning-banner-desc">
              Your attendance is currently below the required threshold. Regular attendance is needed to remain eligible for examinations and placement drives.
            </p>
          </div>
        </div>
      )}

      {/* Task 1: Student "My Attendance" Screen Summary Cards */}
      <div className="my-attendance-summary-card">
        <div className="my-attendance-header-title">
          <GraduationCap size={20} color="#4f46e5" />
          <h3>My Attendance Summary</h3>
        </div>

        <div className="my-attendance-metrics-grid">
          {/* Overall Percentage */}
          <div className="metric-box">
            <span className="metric-lbl">Overall Attendance</span>
            <div className="metric-val-row">
              <span className="metric-num">
                {displayPercentage}%
              </span>
              <Badge className="badge-status-neutral">
                Status: {displayStatus}
              </Badge>
            </div>
            <div className="metric-progress-bg">
              <div
                className="metric-progress-fill"
                style={{
                  width: `${displayPercentage}%`,
                  backgroundColor: "#0f172a"
                }}
              ></div>
            </div>
          </div>

          {/* Classes Attended */}
          <div className="metric-box">
            <span className="metric-lbl">Classes Attended</span>
            <span className="metric-num">{displayAttended}</span>
            <span className="metric-sub">
              Out of {data.totalClasses} sessions ({Number((displayAttended * (data.hoursPerSession || 8)).toFixed(1))}h / {Number((data.totalClasses * (data.hoursPerSession || 8)).toFixed(1))}h)
            </span>
          </div>

          {/* Classes Missed */}
          <div className="metric-box">
            <span className="metric-lbl">Classes Missed</span>
            <span className="metric-num">{displayMissed}</span>
            <span className="metric-sub">
              {Number((displayMissed * (data.hoursPerSession || 8)).toFixed(1))}h missed ({data.hoursPerSession || 8}h/session)
            </span>
          </div>

          {/* Total Classes */}
          <div className="metric-box">
            <span className="metric-lbl">Total Classes</span>
            <span className="metric-num">{data.totalClasses}</span>
            <span className="metric-sub">
              {Number((data.totalClasses * (data.hoursPerSession || 8)).toFixed(1))}h conducted ({data.hoursPerSession || 8}h/session)
            </span>
          </div>
        </div>
      </div>

      
      {/* Navigation Tabs (Moved Up): Batch-Wise Breakdown (Apply Leave hidden for now) */}
      <Tabs defaultValue="batch" className="attendance-main-tabs">
        <TabsList className="attendance-nav-tabs-list">
          <TabsTrigger value="batch">Batch-Wise Breakdown</TabsTrigger>
          {/* Temporarily hidden from student dashboard (code kept intact) */}
          {/* <TabsTrigger value="leave">Apply Leave / Absence</TabsTrigger> */}
        </TabsList>

        {/* Tab 1: Batch-Wise Breakdown (Joined Batches Attendance + History) */}
        <TabsContent value="batch" className="stack-6">
          <div className="attendance-subject-grid">
            {(!data.subjects || data.subjects.length === 0) ? (
              <div className="attendance-empty-batch-box">
                <Layers size={36} color="#94a3b8" />
                <h4>No Enrolled Batches Found</h4>
                <p>You have not joined any training batches yet or no sessions have been conducted.</p>
              </div>
            ) : (
              data.subjects.map((s) => (
                <Card key={s.id || s.code} className="attendance-subject-card">
                  <CardContent className="attendance-subject-content">
                    <div className="attendance-subject-header">
                      <div>
                        <p className="attendance-subject-code">{s.code}</p>
                        <h4 className="attendance-subject-name">{s.name}</h4>
                      </div>
                      <Badge variant={s.pct >= 75 ? "secondary" : "destructive"}>
                        {s.pct}%
                      </Badge>
                    </div>
                    <div className="attendance-progress-wrapper">
                      <Progress value={s.pct} />
                    </div>
                    <div className="attendance-subject-stats-row">
                      <div className="attendance-stat-box">
                        <span className="attendance-stat-label">Conducted</span>
                        <span className="attendance-stat-val">{s.total}</span>
                      </div>
                      <div className="attendance-stat-box">
                        <span className="attendance-stat-label">Attended</span>
                        <span className="attendance-stat-val attendance-val-green">{s.attended}</span>
                      </div>
                      <div className="attendance-stat-box">
                        <span className="attendance-stat-label">Absent</span>
                        <span className="attendance-stat-val attendance-val-red">{s.total - s.attended}</span>
                      </div>
                    </div>
                    <div className="attendance-margin-footer">
                      <Info size={13} />
                      <span>{s.safeMargin}</span>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>

          {/* Attendance History Section (Always Visible) */}
      <Card className="attendance-log-card">
        <CardHeader className="attendance-log-header">
          <div className="attendance-row-between flex-wrap gap-4">
            <div>
              <CardTitle className="attendance-chart-title">
                <Calendar size={18} color="#4f46e5" /> Recent Attendance History Logs
              </CardTitle>
              <CardDescription>Date-wise session presence records retrieved live from database</CardDescription>
            </div>

            {/* Task 2 Filters Toolbar */}
            <div className="history-filters-toolbar">
              {/* Month Filter */}
              <div className="history-filter-item">
                <span className="filter-label">Month:</span>
                <StudentAttSelect
                  value={monthFilter}
                  options={[
                    { value: "All", label: "All Months" },
                    { value: "January", label: "January" },
                    { value: "February", label: "February" },
                    { value: "March", label: "March" },
                    { value: "April", label: "April" },
                    { value: "May", label: "May" },
                    { value: "June", label: "June" },
                    { value: "July", label: "July" },
                    { value: "August", label: "August" },
                    { value: "September", label: "September" },
                    { value: "October", label: "October" },
                    { value: "November", label: "November" },
                    { value: "December", label: "December" },
                  ]}
                  onChange={(val) => setMonthFilter(val)}
                />
              </div>

              {/* Status Filter */}
              <div className="history-filter-item">
                <span className="filter-label">Status:</span>
                <StudentAttSelect
                  value={statusFilter}
                  options={[
                    { value: "All", label: "All Statuses" },
                    { value: "Present", label: "Present" },
                    { value: "Absent", label: "Absent" },
                  ]}
                  onChange={(val) => setStatusFilter(val)}
                />
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          <div className="attendance-table-responsive">
            <table className="attendance-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Session / Subject</th>
                  <th>Time Slot</th>
                  <th>Mentor</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="attendance-empty-table-cell">
                      No attendance logs found in database.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="attendance-cell-datetime">
                          <span className="attendance-date">{item.date}</span>
                        </div>
                      </td>
                      <td className="attendance-font-medium">{item.subject}</td>
                      <td>
                        <Badge variant="outline">{item.slot}</Badge>
                      </td>
                      <td className="attendance-text-muted">{item.faculty}</td>
                      <td>
                        <Badge
                          className={
                            item.status === "Present"
                              ? "attendance-status-badge-present"
                              : item.status === "Absent"
                                ? "attendance-status-badge-absent"
                                : "attendance-status-badge-excused"
                          }
                        >
                          {item.status === "Present" && <CheckCircle2 size={12} />}
                          {item.status === "Absent" && <XCircle size={12} />}
                          {item.status}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
        </TabsContent>

        {/* Tab 2: Apply Leave / Absence */}
        <TabsContent value="leave" className="attendance-leave-container">
          <div className="attendance-leave-layout">
            {/* Left Column: Form Card */}
            <Card className="attendance-leave-form-card">
              <CardHeader>
                <div className="attendance-row-between" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <CardTitle className="attendance-chart-title">
                      <FileText size={18} color="#4f46e5" /> Apply for Absence / Leave
                    </CardTitle>
                    <CardDescription>Submit formal leave request for mentor verification & attendance credit</CardDescription>
                  </div>
                  {fromDate && (
                    <Badge variant="outline" style={{ background: '#eef2ff', color: '#4f46e5', borderColor: '#c7d2fe', fontWeight: 600, padding: '4px 10px', fontSize: '12px' }}>
                      {fromDate && toDate ? `${Math.max(1, Math.round((new Date(toDate) - new Date(fromDate)) / (1000 * 60 * 60 * 24)) + 1)} Day(s) Leave` : '1 Day Leave'}
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleLeaveSubmit} className="attendance-stack-4">
                  {/* Category Selection */}
                  <div className="attendance-stack-2">
                    <Label className="attendance-label-bold">Select Leave Category *</Label>
                    <div className="attendance-category-pills">
                      {[
                        { id: "Medical Leave", title: "Medical Leave", desc: "Illness, doctor checkup, recovery", icon: ShieldCheck },
                        { id: "Academic / Duty", title: "Academics", desc: "Hackathons, workshops, sports", icon: Award },
                        { id: "Casual / Personal", title: "Casual / Personal", desc: "Family emergency, urgent travel", icon: BookOpen },
                      ].map((cat) => {
                        const Icon = cat.icon;
                        const isSelected = leaveCategory === cat.id;
                        return (
                          <div
                            key={cat.id}
                            className={`attendance-category-pill${isSelected ? " pill-active" : ""}`}
                            onClick={() => setLeaveCategory(cat.id)}
                            style={{ cursor: "pointer" }}
                          >
                            <Icon size={18} color={isSelected ? "#4f46e5" : "#64748b"} />
                            <div>
                              <div className="pill-title">{cat.title}</div>
                              <div className="pill-desc">{cat.desc}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Date Grid */}
                  <div className="attendance-grid-2">
                    <div className="attendance-stack-2">
                      <Label className="attendance-label-bold">From Date *</Label>
                      <Input
                        type="date"
                        value={fromDate}
                        onChange={(e) => setFromDate(e.target.value)}
                        required
                        className="attendance-date-input"
                      />
                    </div>
                    <div className="attendance-stack-2">
                      <Label className="attendance-label-bold">To Date</Label>
                      <Input
                        type="date"
                        value={toDate}
                        min={fromDate || undefined}
                        onChange={(e) => setToDate(e.target.value)}
                        className="attendance-date-input"
                      />
                    </div>
                  </div>

                  {/* Reason Field */}
                  <div className="attendance-stack-2">
                    <Label className="attendance-label-bold">Reason & Specific Details *</Label>
                    <Textarea
                      rows={3}
                      placeholder="Please describe the reason for your absence (e.g. Doctor consultation, hackathon team representation, family emergency)..."
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      required
                    />
                  </div>

                  {/* Document Attachment Dropzone */}
                  <div className="attendance-stack-2">
                    <Label className="attendance-label-bold">Supporting Document / Proof *</Label>
                    <div className="attendance-file-dropzone">
                      <input
                        type="file"
                        id="leave-attachment-input"
                        className="attendance-file-hidden"
                        onChange={handleFileUpload}
                        accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                      />
                      <label htmlFor="leave-attachment-input" className="attendance-dropzone-label">
                        {attachedFileName ? (
                          <div className="attendance-file-attached" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <CheckCircle2 size={18} color="#10b981" />
                              <span style={{ color: '#0f172a', fontWeight: 600 }}>{attachedFileName}</span>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); setAttachedFile(null); setAttachedFileName(""); }}
                              style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '12px', fontWeight: 600, cursor: 'pointer', padding: '4px 8px' }}
                            >
                              Remove
                            </button>
                          </div>
                        ) : (
                          <>
                            <Upload className="attendance-dropzone-icon" size={20} />
                            <div>
                              <span className="attendance-upload-text">Click to upload document or certificate</span>
                              <span className="attendance-upload-hint">Medical slip, duty letter or permission certificate (PDF, JPG, PNG up to 5MB)</span>
                            </div>
                          </>
                        )}
                      </label>
                    </div>
                  </div>

                  {/* Mentor Routing Box */}
                  <div className="attendance-mentor-info-box">
                    <UserCheck size={18} color="#4f46e5" style={{ flexShrink: 0 }} />
                    <span>Your leave application is forwarded directly to your assigned <strong>Course Mentor</strong> for formal review and attendance credit.</span>
                  </div>

                  {/* Error Banner */}
                  {leaveError && (
                    <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <AlertTriangle size={16} />
                      <span>{leaveError}</span>
                    </div>
                  )}

                  {/* Submit Button */}
                  <Button
                    type="submit"
                    className="attendance-submit-btn"
                    disabled={isSubmittingLeave}
                    style={{ height: '42px', fontSize: '14px', fontWeight: 600, background: '#4f46e5', color: '#ffffff', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', cursor: 'pointer' }}
                  >
                    {isSubmittingLeave ? (
                      <>
                        <RefreshCw size={15} className="animate-spin" /> Submitting Request...
                      </>
                    ) : (
                      <>
                        <Send size={15} /> Submit Leave Request
                      </>
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Right Column: Policies & Attendance Impact */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Guidelines Card */}
              <Card className="attendance-policy-card">
                <CardHeader style={{ paddingBottom: '12px' }}>
                  <CardTitle style={{ fontSize: '14.5px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <ShieldCheck size={17} color="#4f46e5" /> Leave Guidelines & Policy
                  </CardTitle>
                </CardHeader>
                <CardContent style={{ paddingTop: 0 }}>
                  <ul className="attendance-policy-list" style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12.5px', lineHeight: 1.5 }}>
                    <li>
                      <strong>Medical Leave:</strong> Sickness exceeding 2 consecutive days requires a registered medical certificate.
                    </li>
                    <li>
                      <strong>On-Duty (OD):</strong> For hackathons, sports, or academic competitions, attach approval letter.
                    </li>
                    <li>
                      <strong>Review SLA:</strong> Mentors process and verify requests within 24 to 48 hours.
                    </li>
                    <li>
                      <strong>Attendance Threshold:</strong> Verified excused leaves protect your minimum 75% semester criteria.
                    </li>
                  </ul>
                </CardContent>
              </Card>

              {/* Attendance Buffer Card */}
              <Card className="attendance-quota-card" style={{ background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                <CardHeader style={{ paddingBottom: '10px' }}>
                  <CardTitle style={{ fontSize: '14.5px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <TrendingUp size={17} color="#10b981" /> Attendance Status
                  </CardTitle>
                </CardHeader>
                <CardContent style={{ paddingTop: 0 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '13px', color: '#64748b' }}>Current Attendance:</span>
                      <strong style={{ fontSize: '14px', color: displayPercentage >= 75 ? '#10b981' : '#ef4444' }}>{displayPercentage}%</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '13px', color: '#64748b' }}>Required Minimum:</span>
                      <span style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>75%</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '13px', color: '#64748b' }}>Total Conducted:</span>
                      <span style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>
                        {data.totalClasses} Sessions ({Number((data.totalClasses * (data.hoursPerSession || 8)).toFixed(1))}h · {data.hoursPerSession || 8}h/session)
                      </span>
                    </div>
                    <div style={{ padding: '8px 10px', borderRadius: '6px', background: '#eff6ff', border: '1px solid #bfdbfe', fontSize: '11.5px', color: '#1e40af' }}>
                      💡 Once approved by your mentor, excused leave dates will not count against your 75% threshold.
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Previous Leave Applications / Verification Tracker */}
          <div style={{ marginTop: '24px' }}>
            <Card style={{ borderRadius: '14px' }}>
              <CardHeader>
                <div className="attendance-row-between" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <CardTitle style={{ fontSize: '16px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Clock3 size={18} color="#4f46e5" /> Submitted Leave Requests
                    </CardTitle>
                    <CardDescription>Track verification status and mentor feedback</CardDescription>
                  </div>
                  <Badge variant="outline" style={{ fontSize: '12px', fontWeight: 600 }}>
                    {verifications.length} Request{verifications.length === 1 ? '' : 's'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                {verifications.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '32px 16px', color: '#94a3b8' }}>
                    <CalendarDays size={36} style={{ margin: '0 auto 8px', opacity: 0.6 }} />
                    <p style={{ fontSize: '14px', fontWeight: 600, color: '#64748b', margin: 0 }}>No leave applications submitted yet</p>
                    <p style={{ fontSize: '12px', margin: '4px 0 0' }}>Your submitted requests and approval progress will appear here.</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {verifications.map((v) => (
                      <div
                        key={v.id}
                        style={{
                          border: '1px solid #e2e8f0',
                          borderRadius: '10px',
                          padding: '14px 16px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: '12px',
                          background: '#ffffff'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div style={{ width: 38, height: 38, borderRadius: '8px', background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#4f46e5' }}>
                            <FileText size={18} />
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ fontSize: '13.5px', fontWeight: 700, color: '#0f172a' }}>{v.title || v.category}</span>
                              <Badge variant="outline" style={{ fontSize: '11px', color: '#4f46e5', borderColor: '#c7d2fe' }}>{v.id}</Badge>
                            </div>
                            <div style={{ fontSize: '12px', color: '#64748b', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Calendar size={13} />
                              <span>{v.startDate} {v.endDate && v.endDate !== v.startDate ? `to ${v.endDate}` : ''} ({v.days} day{v.days > 1 ? 's' : ''})</span>
                              <span>•</span>
                              <span>Mentor: <strong>{v.mentor}</strong></span>
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <Badge
                            style={{
                              padding: '5px 10px',
                              fontSize: '12px',
                              fontWeight: 600,
                              background: String(v.status).toLowerCase().includes('approved')
                                ? '#ecfdf5'
                                : String(v.status).toLowerCase().includes('reject')
                                  ? '#fef2f2'
                                  : '#fffbeb',
                              color: String(v.status).toLowerCase().includes('approved')
                                ? '#059669'
                                : String(v.status).toLowerCase().includes('reject')
                                  ? '#dc2626'
                                  : '#d97706',
                              border: `1px solid ${
                                String(v.status).toLowerCase().includes('approved')
                                  ? '#a7f3d0'
                                  : String(v.status).toLowerCase().includes('reject')
                                    ? '#fecaca'
                                    : '#fde68a'
                              }`
                            }}
                          >
                            {String(v.status).toLowerCase().includes('approved') && <CheckCircle2 size={13} style={{ marginRight: 4 }} />}
                            {String(v.status).toLowerCase().includes('reject') && <XCircle size={13} style={{ marginRight: 4 }} />}
                            {(!String(v.status).toLowerCase().includes('approved') && !String(v.status).toLowerCase().includes('reject')) && <Clock size={13} style={{ marginRight: 4 }} />}
                            {v.status || 'Pending Verification'}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
  

      {/* Leave Application Confirmation Modal */}
      {leaveSuccessModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.65)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '16px' }} onClick={() => setLeaveSuccessModal(null)}>
          <div style={{ background: '#fff', borderRadius: '16px', maxWidth: '440px', width: '100%', padding: '24px', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#ecfdf5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <CheckCircle2 size={32} />
            </div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', margin: '0 0 8px' }}>Leave Application Submitted!</h3>
            <p style={{ fontSize: '0.875rem', color: '#64748b', margin: '0 0 16px', lineHeight: 1.5 }}>
              Your leave request for <strong>{leaveSuccessModal.days} day(s)</strong> ({leaveSuccessModal.category}) has been submitted and forwarded to <strong>{leaveSuccessModal.mentor}</strong> for verification and approval.
            </p>
            <div style={{ background: '#f8fafc', borderRadius: '8px', padding: '12px', fontSize: '0.8rem', color: '#475569', marginBottom: '20px', textAlign: 'left', border: '1px solid #e2e8f0' }}>
              <div><strong>Application ID:</strong> {leaveSuccessModal.id}</div>
              <div style={{ marginTop: '4px' }}><strong>Duration:</strong> {leaveSuccessModal.startDate} to {leaveSuccessModal.endDate}</div>
              <div style={{ marginTop: '4px' }}><strong>Approval Routing:</strong> {leaveSuccessModal.mentor}</div>
              <div style={{ marginTop: '4px' }}><strong>Status:</strong> <span style={{ color: '#d97706', fontWeight: 600 }}>Pending Verification</span></div>
            </div>
            <button
              onClick={() => setLeaveSuccessModal(null)}
              style={{ width: '100%', padding: '10px 16px', borderRadius: '8px', background: '#4f46e5', color: '#fff', fontWeight: 600, border: 'none', cursor: 'pointer', fontSize: '0.9rem' }}
            >
              Done & Return to Attendance
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
