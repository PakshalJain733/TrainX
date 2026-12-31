import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Link, useParams, useNavigate } from "react-router-dom";
import { Users, Calendar, Clock, BookOpen, ArrowUpRight, Code2, Database, Layers, CheckCircle2, FileText, Video, PlayCircle, AlertCircle, Clock3, CalendarDays, CheckSquare, Square, Award, Flame, Check, X, KeyRound, Loader2, ArrowRight, Medal, Crown, RotateCcw, Lock } from "lucide-react";
import { Badge } from "../../../components/ui/Badge";
import { getApiBaseUrl, getAuthToken } from "../../../utils/api.js";
import "../Styles/ST_Batches.css";

const API_BASE = getApiBaseUrl();

function getAuthHeaders() {
  const token = getAuthToken() || "";

  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

const getStoredUserName = () => {
  try {
    const raw = sessionStorage.getItem("user");
    if (!raw) return "Student";
    const u = JSON.parse(raw);
    return u.name || u.fullName || u.full_name || u.email?.split("@")[0] || "Student";
  } catch {
    return "Student";
  }
};

const getInitials = (name) => {
  const clean = String(name || "").replace(/\s*\(You\)\s*$/i, "").trim();
  if (!clean) return "S";
  return clean.charAt(0).toUpperCase();
};

const parseDeadlineMs = (deadline) => {
  if (!deadline) return null;
  const clean = String(deadline).replace(/^due\s+/i, '').trim();
  if (!clean || ['no deadline', 'none', 'flexible deadline'].includes(clean.toLowerCase())) return null;
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
  if (m) {
    const yr = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10) - 1;
    const dy = parseInt(m[3], 10);
    if (m[4] !== undefined && m[5] !== undefined) {
      return new Date(yr, mo, dy, parseInt(m[4], 10), parseInt(m[5], 10), 0, 0).getTime();
    }
    return new Date(yr, mo, dy, 23, 59, 59, 999).getTime();
  }
  const d = new Date(clean);
  if (isNaN(d.getTime())) return null;
  return d.getTime();
};

const formatDateDMY = (raw) => {
  if (!raw) return "";
  const str = String(raw).trim();
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(str);
  if (isNaN(d.getTime())) return str;
  return `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
};

const formatDeadlineDMY = (raw) => {
  if (!raw) return "No Deadline";
  const clean = String(raw).replace(/^due\s+/i, "").trim();
  if (!clean || ["no deadline", "none", "flexible deadline"].includes(clean.toLowerCase())) {
    return "No Deadline";
  }
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
  if (m) {
    const datePart = `${m[3]}-${m[2]}-${m[1]}`;
    if (m[4] !== undefined && m[5] !== undefined) {
      let hh = parseInt(m[4], 10);
      const min = m[5];
      const ampm = hh >= 12 ? "PM" : "AM";
      hh = hh % 12 || 12;
      return `Due ${datePart} till ${String(hh).padStart(2, "0")}:${min} ${ampm}`;
    }
    return `Due ${datePart}`;
  }
  return `Due ${clean}`;
};

const isDeadlinePassed = (deadline) => {
  const ms = parseDeadlineMs(deadline);
  return ms !== null && ms < Date.now();
};

function mapApiBatch(b) {
  const code = b.join_code || b.code || `BATCH-${b.id}`;
  const userName = getStoredUserName();
  const userInitials = getInitials(userName);
  const isInactive = b.status === "inactive" || b.status === "Inactive";
  const initialXp = Number(b.xp || b.user_xp || b.earned_xp) || 0;

  return {
    id: b.id || `batch-${b.id}`,
    title: b.name || b.title,
    code: code,
    track: b.track || "Training Batch",
    trainer: b.mentor || b.trainer || "Faculty Lead",
    timing: b.schedule || b.timing || "Regular Sessions",
    studentsEnrolled: b.students || b.studentsEnrolled || 1,
    progress: b.progress || 0,
    status: isInactive ? "Inactive" : (b.status === "active" ? "Active" : b.status || "Active"),
    color: isInactive ? "#64748b" : "#2563eb",
    bg: isInactive ? "#f1f5f9" : "#eff6ff",
    icon: Code2,
    description: b.description || `${b.name} training batch curriculum and assignments.`,
    stats: { completedTasks: 0, pendingTasks: 0, urgentTaskNumber: "None", urgentTaskDeadline: "No Deadline" },
    leaderboard: [
      { rank: 1, name: `${userName} (You)`, xp: initialXp, initials: userInitials, self: true },
    ],
    modules: [],
    apiTasks: [],
  };
}

const toBatchSlug = (batch) => `batch-${batch.id}`;

const toTaskSlug = (task) => `task-${String(task.id).padStart(2, "0")}`;

export default function Batches() {
  const { batchSlug } = useParams();
  const navigate = useNavigate();
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [enrolledBatches, setEnrolledBatches] = useState([]);
  const [sessionHours, setSessionHours] = useState(8);
  const [myAvatarUrl, setMyAvatarUrl] = useState(null);
  const [loading, setLoading] = useState(true);

  // Modal State
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [joining, setJoining] = useState(false);
  const [modalError, setModalError] = useState("");
  const [modalSuccess, setModalSuccess] = useState("");

  // Fetch enrolled batches from backend API
  const fetchMyBatches = async () => {
    setLoading(true);
    try {
      const [res, settingsRes] = await Promise.all([
        fetch(`${API_BASE}/batches/my-batches`, { headers: getAuthHeaders() }),
        fetch(`${API_BASE}/attendance/settings`, { headers: getAuthHeaders() }).catch(() => null),
      ]);
      if (settingsRes) {
        const sData = await settingsRes.json().catch(() => null);
        if (sData?.data?.hoursPerSession) {
          setSessionHours(Number(sData.data.hoursPerSession) || 8);
        }
      }
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        const activeOnly = data.data.filter(b => {
          const st = (b.status || "").toLowerCase();
          return st !== "deleted";
        });
        const mapped = activeOnly.map(mapApiBatch);
        setEnrolledBatches(mapped);
      } else {
        setEnrolledBatches([]);
      }
    } catch (err) {
      console.error("Failed to load enrolled batches:", err);
      setEnrolledBatches([]);
    } finally {
      setLoading(false);
    }
  };

  // Handle batch selection and load assigned tasks dynamically
  const handleOpenBatch = async (batch, { skipNav = false } = {}) => {
    if (!skipNav) {
      navigate(`/student/batches/${toBatchSlug(batch)}`);
    }
    setSelectedBatch(batch);
    try {
      const res = await fetch(`${API_BASE}/batches/${batch.id}/tasks`, { headers: getAuthHeaders() });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        const customTasks = data.data.map((t, idx) => {
          const isExpired = Boolean(t.isExpired) || (isDeadlinePassed(t.deadline) && !t.alreadySubmitted && (t.status || '').toLowerCase() !== 'completed');
          const finalStatus = (t.status || '').toLowerCase() === 'completed' || t.alreadySubmitted ? 'Completed' : (isExpired ? 'Overdue' : (t.status || 'Pending'));
          const deadlineMs = parseDeadlineMs(t.deadline);
          const nowDate = new Date();
          const endOfTodayMs = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), 23, 59, 59, 999).getTime();
          const rawTaskDate = t.task_date || t.taskDate || t.date || "";
          const isNearDeadline = Boolean(
            finalStatus !== 'Completed' &&
            deadlineMs !== null &&
            deadlineMs <= endOfTodayMs
          );
          return {
            id: t.id,
            taskNumber: `Task ${String(idx + 1).padStart(2, "0")}`,
            title: t.title,
            type: `${t.difficulty || "Medium"} · ${t.topic || "Assignment"} (${t.points || 100} pts)`,
            taskDate: formatDateDMY(rawTaskDate),
            due: formatDeadlineDMY(t.deadline),
            deadline: t.deadline || "",
            deadlineMs,
            urgent: isNearDeadline || finalStatus === 'Overdue',
            status: finalStatus,
            isExpired,
            isLocked: Boolean(t.isLocked),
            lockReason: t.lockReason || "",
            platform: t.platform || "coding",
            points: Number(t.points) || 100,
            scoreObtained: t.scoreObtained ?? t.marksObtained ?? null,
            alreadySubmitted: Boolean(t.alreadySubmitted),
            retakeAvailable: Boolean(t.retakeAvailable),
            language: t.language || "",
            description: t.description || t.desc || "",
            testCases: t.testCases || t.test_cases || [],
            batch_id: t.batch_id || batch.id,
          };
        });

        // Sort nearest pending deadlines to the top automatically
        customTasks.sort((a, b) => {
          const aDone = a.status === "Completed" ? 1 : 0;
          const bDone = b.status === "Completed" ? 1 : 0;
          if (aDone !== bDone) return aDone - bDone;
          if (a.deadlineMs !== null && b.deadlineMs !== null) return a.deadlineMs - b.deadlineMs;
          if (a.deadlineMs !== null) return -1;
          if (b.deadlineMs !== null) return 1;
          return 0;
        });

        // Batch XP calculates according to task marks obtained
        const completedXp = customTasks
          .reduce((sum, t) => sum + (t.scoreObtained != null ? Number(t.scoreObtained) : ((t.status || "").toLowerCase() === "completed" ? (t.points || 100) : 0)), 0);

        let finalLeaderboard = [];
        try {
          const currentUserName = getStoredUserName();
          let currentSessionUser = null;
          try {
            currentSessionUser = JSON.parse(sessionStorage.getItem("user") || localStorage.getItem("user") || "{}");
          } catch {}

          const stRes = await fetch(`${API_BASE}/batches/${batch.id}/students`, { headers: getAuthHeaders() });
          const stData = await stRes.json();

          if (stData && stData.success && Array.isArray(stData.data) && stData.data.length > 0) {
            const myIds = new Set(
              [currentSessionUser?.id, currentSessionUser?.userId, currentSessionUser?.user_id, currentSessionUser?.student_id]
                .filter(Boolean)
                .map(String)
            );
            const myEmail = (currentSessionUser?.email || "").trim().toLowerCase();
            const myName = (currentUserName || currentSessionUser?.name || "").trim().toLowerCase();

            let foundSelf = false;
            const mapped = stData.data.map((st, idx) => {
              const stIds = [st.id, st.user_id, st.userId, st.student_id].filter(Boolean).map(String);
              const hasIdMatch = stIds.some(id => myIds.has(id));
              const hasEmailMatch = Boolean(myEmail && st.email && myEmail === st.email.trim().toLowerCase());
              const hasNameMatch = Boolean(myName && st.name && myName === st.name.trim().toLowerCase());

              const isSelf = hasIdMatch || hasEmailMatch || hasNameMatch;
              if (isSelf) foundSelf = true;

              const studentXp = isSelf
                ? Math.max(completedXp, Number(st.xp || 0))
                : (st.xp != null && !isNaN(Number(st.xp)) ? Number(st.xp) : Math.max(20, 240 - idx * 45));

              return {
                id: st.id || idx + 1,
                name: isSelf ? `${st.name || currentUserName} (You)` : (st.name || `Student ${idx + 1}`),
                rawName: st.name || currentUserName,
                email: st.email || "",
                xp: studentXp,
                initials: getInitials(st.name || currentUserName),
                avatar: st.avatar || st.avatar_url || (isSelf ? (myAvatarUrl || currentSessionUser?.avatar || currentSessionUser?.avatar_url || null) : null),
                self: isSelf,
                department: st.department || "COMPS",
                rollNo: st.rollNo || st.roll_number || `STU-${idx + 1}`,
              };
            });

            if (!foundSelf) {
              const alreadyExists = mapped.some(m => 
                (myName && m.rawName && myName === m.rawName.trim().toLowerCase()) ||
                (myEmail && m.email && myEmail === m.email.trim().toLowerCase())
              );
              if (alreadyExists) {
                const item = mapped.find(m => 
                  (myName && m.rawName && myName === m.rawName.trim().toLowerCase()) ||
                  (myEmail && m.email && myEmail === m.email.trim().toLowerCase())
                );
                if (item) {
                  item.self = true;
                  item.name = `${item.rawName || currentUserName} (You)`;
                  item.xp = Math.max(completedXp, Number(item.xp || 0));
                }
              } else {
                mapped.push({
                  id: currentSessionUser?.id || "me",
                  name: `${currentUserName} (You)`,
                  rawName: currentUserName,
                  email: myEmail,
                  xp: completedXp,
                  initials: getInitials(currentUserName),
                  avatar: myAvatarUrl || currentSessionUser?.avatar || currentSessionUser?.avatar_url || null,
                  self: true,
                  department: currentSessionUser?.department || "Enrolled Student",
                  rollNo: currentSessionUser?.roll_number || "Self",
                });
              }
            }

            // Strict deduplication: no student can ever be listed twice
            const uniqueMap = new Map();
            for (const item of mapped) {
              const normName = (item.rawName || item.name || "").replace(/\s*\(you\)$/i, "").trim().toLowerCase();
              const emailKey = item.email ? item.email.trim().toLowerCase() : "";
              const key = emailKey || normName || String(item.id);

              if (!uniqueMap.has(key)) {
                uniqueMap.set(key, item);
              } else {
                const existing = uniqueMap.get(key);
                if (item.self) {
                  uniqueMap.set(key, { ...item, xp: Math.max(item.xp, existing.xp) });
                } else {
                  existing.xp = Math.max(existing.xp, item.xp);
                }
              }
            }

            const dedupedList = Array.from(uniqueMap.values());
            dedupedList.sort((a, b) => b.xp - a.xp);
            finalLeaderboard = dedupedList.map((item, i) => ({
              ...item,
              rank: i + 1,
            }));
          }
        } catch (stErr) {
          console.warn("Could not retrieve batch enrolled student leaderboard:", stErr);
        }

        if (finalLeaderboard.length === 0) {
          finalLeaderboard = [
            {
              rank: 1,
              name: `${getStoredUserName()} (You)`,
              xp: completedXp,
              initials: getInitials(getStoredUserName()),
              self: true,
              department: "Enrolled Batch",
            }
          ];
        }

        setSelectedBatch((prev) => ({
          ...prev,
          apiTasks: customTasks,
          leaderboard: finalLeaderboard,
          stats: {
            ...prev.stats,
            pendingTasks: customTasks.filter(t => t.status !== "Completed").length,
            completedTasks: customTasks.filter(t => t.status === "Completed").length,
            urgentTaskNumber: (() => {
              const nextTask =
                customTasks.find(t => t.status === "Pending" && t.deadlineMs !== null) ||
                customTasks.find(t => t.status === "Overdue" && t.deadlineMs !== null) ||
                customTasks.find(t => t.deadlineMs !== null);
              return nextTask ? nextTask.taskNumber : "None";
            })(),
            urgentTaskDeadline: (() => {
              const nextTask =
                customTasks.find(t => t.status === "Pending" && t.deadlineMs !== null) ||
                customTasks.find(t => t.status === "Overdue" && t.deadlineMs !== null) ||
                customTasks.find(t => t.deadlineMs !== null);
              return nextTask ? nextTask.due : "No Deadline";
            })(),
          }
        }));
      }
    } catch (err) {
      console.error("Failed to load batch tasks:", err);
    }
  };

  useEffect(() => {
    fetch(`${API_BASE}/auth/me`, { headers: getAuthHeaders() })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data) {
          sessionStorage.setItem("user", JSON.stringify(data.data));
          if (data.data.avatar_url || data.data.avatar) {
            setMyAvatarUrl(data.data.avatar_url || data.data.avatar);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        fetchMyBatches();
      });

    const syncSessionHours = () => {
      fetch(`${API_BASE}/attendance/settings`, { headers: getAuthHeaders() })
        .then((r) => r.json())
        .then((sData) => {
          if (sData?.data?.hoursPerSession) {
            setSessionHours(Number(sData.data.hoursPerSession) || 8);
          }
        })
        .catch(() => {});
    };

    window.addEventListener("batchJoined", fetchMyBatches);
    window.addEventListener("portal_batch_updated", fetchMyBatches);
    window.addEventListener("focus", syncSessionHours);
    return () => {
      window.removeEventListener("batchJoined", fetchMyBatches);
      window.removeEventListener("portal_batch_updated", fetchMyBatches);
      window.removeEventListener("focus", syncSessionHours);
    };
  }, []);

  useEffect(() => {
    if (!batchSlug) {
      if (selectedBatch) setSelectedBatch(null);
      return;
    }
    if (enrolledBatches.length === 0) return;
    const idMatch = String(batchSlug).match(/^batch-(\d+)/i);
    const idPrefix = idMatch ? idMatch[1] : String(batchSlug).split("-")[0];
    const matched = enrolledBatches.find(
      (b) => String(b.id) === idPrefix || toBatchSlug(b) === batchSlug
    );
    if (matched && String(selectedBatch?.id) !== String(matched.id)) {
      handleOpenBatch(matched, { skipNav: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchSlug, enrolledBatches]);

  // Handle batch join submission
  const handleJoinSubmit = async (e) => {
    e.preventDefault();
    const cleanCode = (joinCodeInput || "").trim().toUpperCase();
    if (!cleanCode) {
      setModalError("Please enter a valid batch code.");
      return;
    }

    const token = getAuthToken();
    if (!token) {
      setModalError("Authentication session not found. Please log in again to join a batch.");
      return;
    }

    setJoining(true);
    setModalError("");
    setModalSuccess("");

    try {
      const res = await fetch(`${API_BASE}/batches/join`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          join_code: cleanCode,
          joinCode: cleanCode,
          code: cleanCode
        }),
      });
      const data = await res.json();

      if (data.success) {
        setModalSuccess(data.message || "Successfully joined batch!");
        setJoinCodeInput("");
        await fetchMyBatches();
        window.dispatchEvent(new Event("batchJoined"));
        window.dispatchEvent(new Event("portal_batch_updated"));
        setTimeout(() => {
          setShowJoinModal(false);
          setModalSuccess("");
        }, 1200);
      } else {
        if (data.message && data.message.toLowerCase().includes("already joined")) {
          fetchMyBatches();
        }
        setModalError(data.message || "Failed to join batch. Please check code.");
      }
    } catch (err) {
      setModalError("Server connection error. Please try again.");
    } finally {
      setJoining(false);
    }
  };

  if (selectedBatch) {
    const batchTasksList = selectedBatch.apiTasks || selectedBatch.modules.flatMap(m => m.tasks);
    const totalBatchTasks = batchTasksList.length;
    return (
      <div className="student-page-inner coursework-view-container">
        {selectedBatch.status === "Inactive" && (
          <div style={{
            background: '#fff1f2',
            border: '1px solid #fecdd3',
            color: '#9f1239',
            padding: '12px 16px',
            borderRadius: '10px',
            marginBottom: '20px',
            fontWeight: 500,
            fontSize: '14px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px'
          }}>
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>This batch has been marked as <strong>Inactive</strong> by Admin. New registrations and modifications for this batch are disabled.</span>
          </div>
        )}

        {/* 4 KPI Stats Row */}
        <div className="cw-stats-row">
          <div className="cw-stat-card">
            <div className="cw-stat-icon-wrap cw-stat-icon--emerald">
              <CheckCircle2 size={20} />
            </div>
            <div className="cw-stat-info-col">
              <p className="cw-stat-label">Completed Tasks</p>
              <h4 className="cw-stat-value">{selectedBatch.stats.completedTasks}</h4>
            </div>
          </div>

          <div className="cw-stat-card">
            <div className="cw-stat-icon-wrap cw-stat-icon--amber">
              <Clock3 size={20} />
            </div>
            <div className="cw-stat-info-col">
              <p className="cw-stat-label">Pending Tasks</p>
              <h4 className="cw-stat-value">{selectedBatch.stats.pendingTasks}</h4>
            </div>
          </div>

          <div className="cw-stat-card">
            <div className="cw-stat-icon-wrap cw-stat-icon--blue">
              <CheckSquare size={20} />
            </div>
            <div className="cw-stat-info-col">
              <p className="cw-stat-label">Task Completion Rate</p>
              <h4 className="cw-stat-value">
                {totalBatchTasks > 0 ? Math.round((selectedBatch.stats.completedTasks / totalBatchTasks) * 100) : 0}%
              </h4>
            </div>
          </div>

          {(() => {
            const deadlineVal = selectedBatch.stats.urgentTaskDeadline;
            const taskNum = selectedBatch.stats.urgentTaskNumber;
            const hasDeadline = Boolean(deadlineVal && deadlineVal !== "No Deadline");
            const hasTaskNum = Boolean(taskNum && taskNum !== "None");
            return (
              <div className="cw-stat-card">
                <div className={`cw-stat-icon-wrap ${hasDeadline ? "cw-stat-icon--red" : "cw-stat-icon--emerald"}`}>
                  {hasDeadline ? <AlertCircle size={20} /> : <CheckCircle2 size={20} />}
                </div>
                <div className="cw-stat-info-col">
                  <p className="cw-stat-label">
                    Next Deadline{hasTaskNum ? ` (${taskNum})` : ""}
                  </p>
                  <div className="cw-stat-due-wrapper">
                    <span
                      className="cw-stat-due-text"
                      style={{ color: hasDeadline ? "#ef4444" : "#059669" }}
                    >
                      {hasDeadline ? deadlineVal : "All Clear"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Split Arena */}
        <div className="cw-content-split-grid">
          <div className="cw-left-pane">
            <div className={`cw-unified-container ${batchTasksList.length === 0 ? "cw-unified-container--empty" : ""}`}>
              <div className="cw-unified-header">
                <div className="cw-unified-title-wrap">
                  <BookOpen size={20} className="cw-unified-title-icon" />
                  <h3 className="cw-unified-title">Coursework & Tasks</h3>
                </div>
                <Badge variant="primary">{totalBatchTasks} Total Tasks Assigned</Badge>
              </div>

              <div className="cw-unified-modules-stack">
                <div className={`cw-module-items-stack ${batchTasksList.length === 0 ? "cw-module-items-stack--empty" : ""}`}>
                  {batchTasksList.length === 0 ? (
                    <div className="admin-empty-state-card" style={{ padding: "30px 20px", minHeight: "180px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                      <BookOpen size={36} className="admin-empty-state-icon" style={{ margin: "0 auto 8px" }} />
                      <p className="admin-empty-state-title">No tasks assigned</p>
                      <p className="admin-empty-state-sub">Your mentor/admin will post new problem sets and assignments here.</p>
                    </div>
                  ) : (
                    batchTasksList.map((task, idx) => {
                      const platform = task.platform || "coding";
                      const batchBaseUrl = `/student/batches/${toBatchSlug(selectedBatch)}`;
                      let taskHref = `${batchBaseUrl}/${toTaskSlug(task)}`;
                      if (platform === "mcq") taskHref = `/student/quiz`;
                      else if (platform === "gd") taskHref = `/student/ai-interview`;
                      else if (platform === "submission") taskHref = `${batchBaseUrl}/${toTaskSlug(task)}`;

                      const isLocked = Boolean(task.isLocked);
                      const rowContent = (
                        <>
                          <div className="cw-item-left">
                            <span className="cw-task-num-badge">{task.taskNumber}</span>
                            {isLocked ? (
                              <Lock size={18} style={{ color: "#64748b", flexShrink: 0 }} />
                            ) : task.status === "Completed" ? (
                              <CheckCircle2 size={18} className="cw-item-icon-done" />
                            ) : (task.status === "Overdue" || task.status === "Expired" || task.status === "Failed") ? (
                              <AlertCircle size={18} style={{ color: "#dc2626", flexShrink: 0 }} />
                            ) : (
                              <Clock3 size={18} className="cw-item-icon-pending" />
                            )}
                            <div className="cw-item-title-col">
                              <h5 className="cw-item-title">{task.title}</h5>
                              <p className="cw-item-meta-sub">
                                <span>{task.type}</span>
                                {task.taskDate && (
                                  <>
                                    <span>•</span>
                                    <span style={{ color: "#4f46e5", fontWeight: 600 }}>Date: {task.taskDate}</span>
                                  </>
                                )}
                                <span>•</span>
                                <span className={(!isLocked && (task.status === "Overdue" || task.status === "Expired" || task.urgent)) ? "cw-item-due--urgent" : ""}>
                                  {task.due}
                                </span>
                                {isLocked && (
                                  <>
                                    <span>•</span>
                                    <span style={{ color: "#64748b", fontWeight: 600 }}>
                                      {task.lockReason || "Complete previous day's tasks to unlock"}
                                    </span>
                                  </>
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="cw-item-right" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            {!isLocked && task.retakeAvailable && (
                              <span
                                style={{
                                  fontSize: "11px",
                                  fontWeight: 700,
                                  backgroundColor: "#fef3c7",
                                  color: "#b45309",
                                  border: "1px solid #fde68a",
                                  padding: "3px 8px",
                                  borderRadius: "6px",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px"
                                }}
                              >
                                <RotateCcw size={11} /> Retake Available
                              </span>
                            )}
                            {task.scoreObtained != null && (
                              <span style={{ fontSize: "12px", fontWeight: 700, color: task.status === "Completed" ? "#16a34a" : "#d97706", whiteSpace: "nowrap" }}>
                                {task.scoreObtained} / {task.points} pts
                              </span>
                            )}
                            {isLocked ? (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "5px",
                                  padding: "4px 10px",
                                  borderRadius: "9999px",
                                  fontSize: "11.5px",
                                  fontWeight: 700,
                                  background: "#f1f5f9",
                                  color: "#475569",
                                  border: "1px solid #cbd5e1"
                                }}
                              >
                                <Lock size={12} /> Locked
                              </span>
                            ) : (
                              <Badge
                                variant={
                                  task.status === "Completed"
                                    ? "success"
                                    : (task.status === "Overdue" || task.status === "Expired" || task.status === "Failed")
                                    ? "danger"
                                    : task.status === "Partial"
                                    ? "warning"
                                    : task.urgent
                                    ? "danger"
                                    : "secondary"
                                }
                              >
                                {task.status}
                              </Badge>
                            )}
                          </div>
                        </>
                      );

                      if (isLocked) {
                        return (
                          <div
                            key={idx}
                            title={task.lockReason || "Complete previous day's tasks to unlock"}
                            className="cw-item-row"
                            style={{
                              opacity: 0.72,
                              cursor: "not-allowed",
                              background: "#f8fafc"
                            }}
                          >
                            {rowContent}
                          </div>
                        );
                      }

                      return (
                        <Link
                          to={taskHref}
                          state={{ task: { ...task, retakeAvailable: Boolean(task.retakeAvailable) }, batchTasks: batchTasksList, batchId: selectedBatch?.id, fromBatchCoursework: true, enterFullscreen: true, isRetake: Boolean(task.retakeAvailable) }}
                          key={idx}
                          className={`cw-item-row ${task.urgent ? "cw-item-row--urgent" : ""}`}
                        >
                          {rowContent}
                        </Link>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const averageCompletion = (() => {
    if (!enrolledBatches || enrolledBatches.length === 0) return 0;
    const totalProg = enrolledBatches.reduce((acc, b) => {
      const p = typeof b.progress === "number" ? b.progress : parseFloat(b.progress || 0);
      return acc + (isNaN(p) ? 0 : p);
    }, 0);
    return Math.round(totalProg / enrolledBatches.length);
  })();

  const sessionHoursText = `${sessionHours} Hrs / Session`;

  return (
    <div className="student-page-inner batches-page-container">
      <div className="student-header-box">
        <div className="student-header-left">
          <h2 className="student-header-title" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Code2 size={24} style={{ color: "#2563eb", flexShrink: 0 }} />
            <span>Enrolled Training Batches</span>
          </h2>
          <p className="student-header-desc">
            View your active C2C batches, faculty-led sessions, curriculum completion rates, and learning resources.
          </p>
        </div>

      </div>

      {/* Summary KPI Bar */}
      <div className="batches-summary-grid">
        <div className="batches-summary-card">
          <div className="batches-summary-icon-box batches-summary-icon-box--blue">
            <Users size={22} />
          </div>
          <div>
            <p className="batches-summary-label">Total Enrolled</p>
            <h4 className="batches-summary-val">{enrolledBatches.length} Batch{enrolledBatches.length !== 1 ? "es" : ""}</h4>
          </div>
        </div>

        <div className="batches-summary-card">
          <div className="batches-summary-icon-box batches-summary-icon-box--emerald">
            <CheckCircle2 size={22} />
          </div>
          <div>
            <p className="batches-summary-label">Average Completion</p>
            <h4 className="batches-summary-val">{averageCompletion}%</h4>
          </div>
        </div>

        <div className="batches-summary-card">
          <div className="batches-summary-icon-box batches-summary-icon-box--purple">
            <Clock size={22} />
          </div>
          <div>
            <p className="batches-summary-label">Session Hours</p>
            <h4 className="batches-summary-val">{sessionHoursText}</h4>
          </div>
        </div>
      </div>

      {/* Batches Content / Grid */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "40px", color: "#64748b" }}>
          Loading enrolled batches...
        </div>
      ) : enrolledBatches.length === 0 ? (
        /* Empty state when student is not enrolled in any batch */
        <div className="batches-empty-state">
          <div className="batches-empty-icon-wrap">
            <Users size={32} />
          </div>
          <h3 className="batches-empty-title">No Batches Joined</h3>
          <p className="batches-empty-desc">
            You haven't been enrolled in any training batches yet. Once your faculty coordinator assigns you to a batch, it will appear here.
          </p>
          <button
            type="button"
            className="batches-empty-join-btn"
            onClick={() => {
              setModalError("");
              setModalSuccess("");
              setShowJoinModal(true);
            }}
          >
            <KeyRound size={15} />
            <span>Join with Access Code</span>
          </button>
        </div>
      ) : (
        /* Enrolled Batches Grid */
        <div className="batches-cards-grid">
          {enrolledBatches.map((b) => {
            const Icon = b.icon;
            return (
              <div key={b.id} className="batch-card" style={{ "--accent-color": b.color, "--accent-bg": b.bg }}>
                <div>
                  <div className="batch-card-top">
                    <div
                      className="batch-card-icon-wrap"
                      style={{ background: b.bg, color: b.color }}
                    >
                      <Icon size={22} />
                    </div>
                    <Badge
                      variant={b.status === "Inactive" ? "destructive" : (b.status === "Active" ? "primary" : "success")}
                      className="batch-card-status-badge"
                    >
                      {b.status}
                    </Badge>
                  </div>

                  <h3 className="batch-card-title">{b.title}</h3>
                  <p className="batch-card-desc">{b.description}</p>
                </div>

                <div className="batch-meta-list">
                  <div className="batch-meta-item">
                    <span className="batch-meta-label">
                      <BookOpen size={14} /> Batch Code
                    </span>
                    <span className="batch-meta-value">{b.code}</span>
                  </div>

                  <div className="batch-meta-item">
                    <span className="batch-meta-label">
                      <Users size={14} /> Instructor
                    </span>
                    <span className="batch-meta-value">{b.trainer}</span>
                  </div>

                  <div className="batch-meta-item">
                    <span className="batch-meta-label">
                      <Calendar size={14} /> Schedule
                    </span>
                    <span className="batch-meta-value">{b.timing}</span>
                  </div>
                </div>

                <div className="batch-progress-section">
                  <div className="batch-progress-top">
                    <span className="batch-progress-label">Task Completion Rate</span>
                    <span className="batch-progress-pct">{b.progress}%</span>
                  </div>
                  <div className="batch-progress-bar-bg">
                    <div
                      className="batch-progress-bar-fill"
                      style={{
                        width: `${b.progress}%`,
                        background:
                          b.status === "Completed"
                            ? "linear-gradient(90deg, #059669 0%, #10b981 100%)"
                            : "linear-gradient(90deg, #1d4ed8 0%, #2563eb 100%)",
                      }}
                    />
                  </div>
                </div>

                <div className="batch-card-actions">
                  <button
                    type="button"
                    className="batch-open-btn"
                    onClick={() => handleOpenBatch(b)}
                  >
                    <span>Open Coursework</span>
                    <ArrowUpRight size={15} />
                  </button>
                </div>
              </div>
            );
          })}

          {/* Join Another Batch Card */}
          <div
            className="batch-card batch-card--join"
            onClick={() => {
              setModalError("");
              setModalSuccess("");
              setShowJoinModal(true);
            }}
            role="button"
            tabIndex={0}
          >
            <div className="batch-card-join-header">
              <h3 className="batch-card-title">Join Another Batch</h3>
              <p className="batch-card-desc">
                Have an access code for another batch or training module? Enter your code to enroll in new coursework.
              </p>
            </div>

            <div className="batch-card-join-hint-box">
              <KeyRound size={15} />
              <span>Enter enrollment code from your instructor</span>
            </div>

            <div className="batch-card-actions">
              <button
                type="button"
                className="batch-card-join-action-btn"
              >
                <span>Enter Join Code</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Join Batch Flash Overlay Modal ───────────────────────── */}
      {showJoinModal && createPortal(
        <div className="modal-overlay join-batch-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowJoinModal(false); }}>
          <div className="modal-dialog">
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--indigo">
                  <KeyRound size={20} />
                </div>
                <div>
                  <h2 className="modal-title">Join a Training Batch</h2>
                  <p className="modal-subtitle">Enter secret join access code assigned to your batch.</p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setShowJoinModal(false)} title="Close Modal">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleJoinSubmit}>
              <div className="modal-body">
                {modalError && (
                  <div className={`modal-feedback-alert ${modalError.toLowerCase().includes("already") ? "modal-feedback--warning" : "modal-feedback--error"}`}>
                    {modalError}
                  </div>
                )}
                {modalSuccess && <div className="modal-feedback-alert modal-feedback--success">{modalSuccess}</div>}

                <div className="form-group-admin">
                  <label>Enter Batch Join Code *</label>
                  <div className="modal-input-wrapper">
                    <KeyRound size={17} className="modal-input-icon" />
                    <input
                      type="text"
                      className="form-input-admin modal-input-with-icon"
                      placeholder="e.g. PYSH-MTQZ"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      required
                      autoFocus
                    />
                  </div>
                  <span className="modal-helper-text">
                    Codes are case-insensitive and assigned by administrators (e.g. PYSH-MTQZ).
                  </span>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="submit"
                  className="btn-modal-submit"
                  disabled={joining}
                >
                  {joining ? (
                    <>
                      <Loader2 size={16} className="animate-spin" /> Joining...
                    </>
                  ) : (
                    "Join Batch"
                  )}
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

