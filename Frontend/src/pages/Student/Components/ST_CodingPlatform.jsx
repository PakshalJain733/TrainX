import React, { useState, useEffect, useRef } from "react";
import { Link, useParams, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Play, CheckCircle2, XCircle, Terminal, Code2, FileText, Check, Settings, Layout, ChevronDown, ChevronLeft, ChevronRight, Maximize2, Minimize2, Lock, AlertCircle, ShieldAlert, User, LogOut, BookOpen, ExternalLink, Sparkles, HelpCircle, X, Award, RotateCcw, Plus, Copy } from "lucide-react";
import MonacoCodeEditor from "../../../components/ui/MonacoCodeEditor";
import { parseJsonSafe, parseCaseInputsToParams, renderInlineMarkdown } from "../../../utils/leetcodeHelpers";
import { useSystemMaintenance } from "../../../context/SystemMaintenanceContext";
import { EVENTS } from "../../../utils/sharedStore";
import { formatLocalDate, formatLocalDateTime } from "../../../utils/dateTime";
import { apiFetch } from "../../../utils/api";
import PreTaskSystemCheckModal from "./PreTaskSystemCheckModal";
import "../Styles/ST_CodingPlatform.css";

/* ── Inline dropdown for Coding Platform (CSS: CodingPlatform.css .student-cp-select-*) ── */
function StudentCpSelect({ value, options = [], onChange, placeholder = 'Select...', icon: Icon, disabled = false, disabledTooltip = '' }) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = React.useRef(null);
  const safeOptions = Array.isArray(options) ? options : [];
  const selected = safeOptions.find(o => String(o.value) === String(value));
  useEffect(() => {
    const h = e => { if (ref.current && !ref.current.contains(e.target)) setIsOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  return (
    <div className={`student-cp-select-wrap${isOpen ? ' student-cp-select-wrap--open' : ''}${disabled ? ' student-cp-select-wrap--disabled' : ''}`} ref={ref} title={disabled ? (disabledTooltip || 'Language locked for this assignment') : ''}>
      <button 
        type="button" 
        onClick={() => { if (!disabled) setIsOpen(v => !v); }} 
        className={`student-cp-select-trigger${isOpen ? ' student-cp-select-trigger--open' : ''}`}
        disabled={disabled}
        style={disabled ? { opacity: 0.9, cursor: 'not-allowed', background: '#f8fafc', borderColor: '#cbd5e1' } : {}}
      >
        {Icon && <Icon className="student-cp-select-icon" />}
        <span className="student-cp-select-text">{selected ? selected.label : <span className="student-cp-select-placeholder">{placeholder}</span>}</span>
        {disabled ? (
          <span style={{ fontSize: '11px', background: '#e0e7ff', color: '#4338ca', padding: '1px 6px', borderRadius: '4px', marginLeft: '6px', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
            <Lock size={10} /> Assigned
          </span>
        ) : (
          <ChevronDown className={`student-cp-select-arrow${isOpen ? ' student-cp-select-arrow--rotate' : ''}`} />
        )}
      </button>
      {isOpen && !disabled && (
        <div className="student-cp-select-dropdown">
          {safeOptions.map(opt => {
            const isSel = String(opt.value) === String(value);
            return (
              <div key={opt.value} onClick={() => { onChange(opt.value); setIsOpen(false); }} className={`student-cp-select-option${isSel ? ' student-cp-select-option--selected' : ''}`}>
                <span className="student-cp-select-option-label">{opt.label}</span>
                {isSel && <Check className="student-cp-select-check" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { getApiBaseUrl, getAuthToken, getBackendOrigin } from "../../../utils/api.js";
import { io } from "socket.io-client";

const API_BASE = getApiBaseUrl();

function getAuthHeaders() {
  let token = getAuthToken();
  if (!token) {
    try {
      const uSession = JSON.parse(
        sessionStorage.getItem("user") || localStorage.getItem("user") || "{}"
      );
      token = uSession.token || uSession.authToken || uSession.auth_token || uSession.accessToken || uSession.jwt;
    } catch (e) {}
  }

  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function getDynamicProblemDescription(title = "Coding Problem", topic = "Algorithms", originalDesc = "") {
  if (originalDesc && originalDesc.trim() && !originalDesc.includes("No problem description provided")) {
    return originalDesc;
  }

  const cleanTitle = (title || "").trim();
  const lower = cleanTitle.toLowerCase();
  
  if (lower.includes("return first element")) {
    return `Given an array of integers, write a program or function that returns the very first element of the array.\n\nInput Format:\n- Line 1: An integer N representing the size of the array.\n- Line 2: N space-separated integers.\n\nOutput Format:\n- Print a single integer representing the first element of the input array.\n\nConstraints:\n- 1 <= N <= 10^5\n- -10^9 <= Array[i] <= 10^9`;
  }
  
  if (lower.includes("multiply two numbers")) {
    return `Write a program that takes two integers as input and prints their product.\n\nInput Format:\n- A single line containing two space-separated integers A and B.\n\nOutput Format:\n- Print the product of A and B as a single integer.\n\nConstraints:\n- -10^6 <= A, B <= 10^6`;
  }

  if (lower.includes("even") || lower.includes("odd")) {
    return `Write a program to determine whether a given integer N is Even or Odd.\n\nInput Format:\n- A single integer N.\n\nOutput Format:\n- Print 'Even' if N is divisible by 2, otherwise print 'Odd'.\n\nConstraints:\n- -10^9 <= N <= 10^9`;
  }

  return `Write an optimal solution for '${cleanTitle}' in the domain of ${topic}.\n\nProblem Statement:\nImplement a program to process standard input according to the problem requirements for '${cleanTitle}' and print the evaluated output.\n\nInput Format:\n- Standard input formatted as required for ${cleanTitle}.\n\nOutput Format:\n- Output the calculated answer.`;
}

function getDynamicSampleTestCases(title = "", existingCases = []) {
  let casesArr = [];
  if (Array.isArray(existingCases)) {
    casesArr = existingCases;
  } else if (typeof existingCases === "string" && existingCases.trim()) {
    try {
      const parsed = JSON.parse(existingCases);
      if (Array.isArray(parsed)) casesArr = parsed;
    } catch {
      casesArr = [];
    }
  }
  if (casesArr.length > 0) {
    return casesArr.filter(tc => tc && !(tc.is_hidden === true || tc.is_hidden === 1 || String(tc.is_hidden).toLowerCase() === 'true' || tc.isHidden === true || String(tc.isHidden) === 'true'));
  }
  
  const lower = (title || "").toLowerCase();

  if (lower.includes("return first element")) {
    return [
      { input: "3\n5 1 2", expected_output: "5", is_hidden: false },
      { input: "4\n42 10 9 3", expected_output: "42", is_hidden: false }
    ];
  }
  if (lower.includes("multiply two numbers")) {
    return [
      { input: "4 5", expected_output: "20", is_hidden: false },
      { input: "-3 7", expected_output: "-21", is_hidden: false }
    ];
  }
  if (lower.includes("even") || lower.includes("odd")) {
    return [
      { input: "4", expected_output: "Even", is_hidden: false },
      { input: "7", expected_output: "Odd", is_hidden: false }
    ];
  }

  return [];
}

function isDeadlinePassed(deadline) {
  if (!deadline) return false;
  const clean = String(deadline).replace(/^due\s+/i, '').trim();
  if (!clean || clean.toLowerCase() === 'no deadline' || clean.toLowerCase() === 'flexible deadline' || clean.toLowerCase() === 'none') return false;
  const d = new Date(clean);
  if (isNaN(d.getTime())) return false;
  if (!clean.includes(':') && !clean.includes('T')) {
    d.setHours(23, 59, 59, 999);
  }
  return d.getTime() < Date.now();
}

const STARTER_TEMPLATES = {
  python: `# Write your code here
`,
  node: `// Write your code here
`,
  cpp: `#include <iostream>
using namespace std;

int main() {
    // Write your code here
    
    return 0;
}
`,
  c: `#include <stdio.h>

int main() {
    // Write your code here
    
    return 0;
}
`,
  java: `class Main {
    public static void main(String[] args) {
        // Write your code here
        
    }
}
`,
  sql: `-- Write your SQL query here
`
};

function normalizeLanguageKey(lang = "") {
  if (!lang) return null;
  const l = String(lang).toLowerCase().trim();
  if (l === "any" || l === "any language" || l === "all" || l === "none" || l === "") return null;
  if (l.includes("py")) return "python";
  if (l.includes("java") && !l.includes("script")) return "java";
  if (l.includes("c++") || l.includes("cpp")) return "cpp";
  if (l === "c") return "c";
  if (l.includes("node") || l.includes("js") || l.includes("script") || l.includes("ts") || l.includes("type")) return "node";
  if (l.includes("sql")) return "sql";
  return null;
}

const ALL_LANGUAGE_OPTIONS = [
  { value: "python", label: "Python 3.10" },
  { value: "node", label: "Node.js 18" },
  { value: "java", label: "Java 17" },
  { value: "cpp", label: "C++ 20" },
  { value: "c", label: "C (C11)" },
  { value: "sql", label: "SQL (SQLite3)" },
];

export default function CodingPlatform() {
  const { taskId, batchSlug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const isPractice = Boolean(
    location.state?.source === 'practice' ||
    location.state?.task?.source === 'practice_problem' ||
    String(taskId || '').startsWith('practice-')
  );

  const isRetakeRequested = Boolean(
    location.state?.task?.retakeAvailable ||
    location.state?.isRetake ||
    location.state?.task?.isRetake
  );

  const initialTask = location.state?.task ? {
    ...location.state.task,
    language: location.state?.task?.language || location.state?.task?.lang || "",
    source: location.state?.source || location.state?.task?.source || (location.state?.task?.batch_id ? 'batch_task' : 'practice_problem'),
    function_name: location.state?.task?.function_name || location.state?.task?.functionName || null,
    starter_templates: location.state?.task?.starter_templates || null,
    description: getDynamicProblemDescription(location.state.task.title, location.state.task.topic || location.state.task.category, location.state.task.description),
    testCases: getDynamicSampleTestCases(location.state.task.title, location.state.task.testCases || location.state.task.test_cases || []),
    alreadySubmitted: isRetakeRequested
      ? false
      : (isPractice
          ? Boolean(location.state?.task?.attemptsCount >= 3)
          : Boolean(location.state?.task?.alreadySubmitted || location.state?.task?.status === 'Completed' || location.state?.task?.status === 'submitted')),
    retakeAvailable: isRetakeRequested || Boolean(location.state?.task?.retakeAvailable)
  } : null;

  const { isModuleActive, getModuleConfig } = useSystemMaintenance();
  const [taskData, setTaskData] = useState(initialTask);
  const [loading, setLoading] = useState(!initialTask);
  const [notFound, setNotFound] = useState(false);
  const initialLangKey = normalizeLanguageKey(initialTask?.language) || "java";
  const [selectedLang, setSelectedLang] = useState(initialLangKey);
  const [code, setCode] = useState(() => initialTask?.starter_templates?.[initialLangKey] || initialTask?.starterCode || STARTER_TEMPLATES[initialLangKey] || STARTER_TEMPLATES.java || "");
  const [hasSubmitted, setHasSubmitted] = useState(() => Boolean(initialTask?.alreadySubmitted && !initialTask?.retakeAvailable));
  const [consoleOutput, setConsoleOutput] = useState("");
  const [consoleStatus, setConsoleStatus] = useState("");
  const [runResult, setRunResult] = useState(null);
  const [activeCaseIdx, setActiveCaseIdx] = useState(0);
  const [consoleTab, setConsoleTab] = useState("output");
  const [customInput, setCustomInput] = useState("");
  const [useCustomInput, setUseCustomInput] = useState(false);
  const [interactiveRunning, setInteractiveRunning] = useState(false);
  const [interactiveStarted, setInteractiveStarted] = useState(false);
  const [interactiveLog, setInteractiveLog] = useState("");
  const [interactiveInput, setInteractiveInput] = useState("");
  const [interactiveStatus, setInteractiveStatus] = useState(""); // "", "running", "done", "error"
  const [interactiveVerdict, setInteractiveVerdict] = useState(null);
  const [interactiveWaitingOutput, setInteractiveWaitingOutput] = useState(false);
  const [interactiveError, setInteractiveError] = useState(null);
  const interactiveSocketRef = useRef(null);
  const interactiveInputRef = useRef(null);
  const interactiveLogEndRef = useRef(null);
  const interactiveStderrRef = useRef("");
  const activeInteractiveSessionIdRef = useRef(null);
  const interactiveReadyTimerRef = useRef(null);
  const interactiveExecStartedRef = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState("description");
  const [mobileView, setMobileView] = useState("problem");
  const [submissions, setSubmissions] = useState([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const [isProctorActive, setIsProctorActive] = useState(false);
  const [proctorTerminated, setProctorTerminated] = useState(false);
  const [terminationReason, setTerminationReason] = useState("");
  const [clipboardWarning, setClipboardWarning] = useState("");
  const [proctorConfirmModal, setProctorConfirmModal] = useState(null); // { title, message, onConfirm, isDanger }
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [systemCheckPassed, setSystemCheckPassed] = useState(false);
  const proctorArmedRef = useRef(false);
  const proctorViolationsRef = useRef(0);
  const lastViolationTimeRef = useRef(0);
  const hasAutoSubmittedRef = useRef(false);
  const hasInitializedAttemptRef = useRef(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef(null);

  const user = (() => {
    try {
      return JSON.parse(sessionStorage.getItem("user") || localStorage.getItem("user") || "{}");
    } catch {
      return {};
    }
  })();

  const isMentorView = Boolean(
    location.state?.isMentorPreview ||
    location.pathname?.startsWith('/mentor/coding-platform') ||
    String(user?.role || '').toLowerCase() === 'mentor'
  );

  const isBatchCoursework = Boolean(
    batchSlug ||
    location.state?.fromBatchCoursework ||
    location.state?.task?.batch_id ||
    taskData?.source === 'batch_task' ||
    taskData?.batch_id ||
    String(taskId || '').toLowerCase().startsWith('task-')
  );

  const isPracticeProblem = Boolean(
    location.state?.source === 'practice' ||
    location.state?.task?.source === 'practice_problem' ||
    taskData?.source === 'practice_problem' ||
    String(taskId || '').toLowerCase().startsWith('practice')
  );

  const isPracticeArena = !isBatchCoursework && Boolean(
    String(taskId || '').toLowerCase().startsWith('practice-') ||
    taskData?.source === 'practice' ||
    location.state?.source === 'practice' ||
    taskId
  );

  const isBatch = isBatchCoursework;

  // Disable proctoring on localhost / 127.0.0.1 so local testing & screenshots don't trigger auto-submit;
  // stays 100% active on the live portal domain.
  const isLocalhost =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

  // Per-student admin exemptions (copy-paste & proctoring overrides)
  const [allowCopyPaste, setAllowCopyPaste] = useState(isMentorView);
  const [disableProctoring, setDisableProctoring] = useState(isMentorView);

  // Both Batch Coursework and Practice Problems are monitored under examination proctoring
  // unless an admin has explicitly waived proctoring for this student & task (or opened by a mentor).
  const isProctoredSession = !isMentorView && !isLocalhost && !disableProctoring && Boolean(isBatchCoursework || isPracticeProblem || isPracticeArena);

  // Fetch student's active copy-paste / proctoring exemptions for this task/problem
  useEffect(() => {
    if (isMentorView) {
      setAllowCopyPaste(true);
      setDisableProctoring(true);
      return;
    }
    const cleanId = parseInt(String(taskId || '').replace(/[^0-9]/g, ''), 10);
    if (!cleanId) return;
    const tType = isBatchCoursework ? 'task' : 'practice';
    let cancelled = false;
    apiFetch(`/retakes/exemptions/my?target_type=${tType}&target_id=${cleanId}`)
      .then((res) => {
        if (cancelled) return;
        const d = res?.data || res || {};
        setAllowCopyPaste(Boolean(d.allowCopyPaste));
        setDisableProctoring(Boolean(d.disableProctoring));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [taskId, isBatchCoursework, isMentorView]);

  // Helper to determine if current session was launched via browser page reload (F5 / Ctrl+R)
  const isPageReload = () => {
    try {
      const navEntries = window.performance?.getEntriesByType?.('navigation');
      if (navEntries && navEntries.length > 0) {
        return navEntries[0].type === 'reload';
      }
      return window.performance?.navigation?.type === 1;
    } catch {
      return false;
    }
  };

  // Scoped key generator for proctoring strikes in sessionStorage
  const getProctorStorageKey = () => {
    const sId = user?.userId || user?.id || "guest";
    const tId = String(taskId || taskData?.id || "unknown");
    return isPracticeArena
      ? `proctor_strikes_practice_${sId}_${tId}`
      : `proctor_strikes_${sId}_${tId}`;
  };

  const getProctorAttemptInitKey = () => {
    const sId = user?.userId || user?.id || "guest";
    const tId = String(taskId || taskData?.id || "unknown");
    return isPracticeArena
      ? `proctor_initialized_practice_${sId}_${tId}`
      : `proctor_initialized_${sId}_${tId}`;
  };

  const getStoredProctorStrikes = () => {
    try {
      const val = sessionStorage.getItem(getProctorStorageKey());
      const num = parseInt(val, 10);
      return !isNaN(num) && num >= 0 ? num : 0;
    } catch {
      return 0;
    }
  };

  const setStoredProctorStrikes = (count) => {
    try {
      sessionStorage.setItem(getProctorStorageKey(), String(count));
    } catch {}
  };

  const taskStartTimeRef = useRef(Date.now());

  const clearStoredProctorStrikes = () => {
    try {
      sessionStorage.removeItem(getProctorStorageKey());
      sessionStorage.removeItem(getProctorAttemptInitKey());
    } catch {}
  };

  // Fix 1: Sync ref with persisted storage on mount/task change.
  // - If this is a page reload (F5) within the same active attempt, preserve strikes.
  // - If this is a genuinely new task or practice attempt (navigation), reset stale strikes to zero.
  // - Do not reset strikes merely because React re-renders or the component remounts during the same attempt.
  useEffect(() => {
    setIsProctorActive(false);
    setSystemCheckPassed(false);
    if (isProctoredSession) {
      proctorViolationsRef.current = getStoredProctorStrikes();
    }
  }, [taskId, isProctoredSession]);

  const handleProctorViolation = (reason, description) => {
    if (!isProctoredSession || hasSubmitted || !proctorArmedRef.current) return;

    if (reason === "exit_fullscreen") {
      const isFsNow = Boolean(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
      );
      if (isFsNow) {
        return;
      }
    }

    // Debounce to prevent duplicate strikes (1500ms duplicate event protection)
    const now = Date.now();
    if (now - lastViolationTimeRef.current < 1500) {
      return;
    }
    lastViolationTimeRef.current = now;

    const currentStrikes = getStoredProctorStrikes() + 1;
    proctorViolationsRef.current = currentStrikes;
    setStoredProctorStrikes(currentStrikes);

    if (currentStrikes < 3) {
      const remaining = 3 - currentStrikes;
      showClipboardToast(
        `⚠️ Warning ${currentStrikes}/2: ${description} You have ${remaining} chance${remaining === 1 ? '' : 's'} left before automatic submission.`
      );
    } else {
      clearStoredProctorStrikes();
      endTaskDueToViolation(reason, `${description} Maximum violation limit (2 warnings) reached.`);
    }
  };

  // Batch tasks list from navigation state (guaranteed isolated from practice problems)
  const batchTasksList = Array.isArray(location.state?.batchTasks) ? location.state.batchTasks : [];

  const currentBatchIndex = isBatchCoursework && batchTasksList.length > 0
    ? batchTasksList.findIndex((bt) => {
        const slug = String(bt.taskNumber || '').replace(/\s+/g, '-').toLowerCase();
        return slug === String(taskId || '').toLowerCase() || `task-${bt.id}` === String(taskId || '').toLowerCase() || String(bt.id) === String(taskData?.id);
      })
    : -1;

  const canNavigatePrev = isBatchCoursework
    ? (currentBatchIndex > 0)
    : (parseInt(String(taskId || '').replace(/[^0-9]/g, '') || '1', 10) > 1);

  const canNavigateNext = isBatchCoursework
    ? (currentBatchIndex >= 0 && currentBatchIndex < batchTasksList.length - 1)
    : false;

  const handlePrevNavigation = () => {
    clearStoredProctorStrikes();
    proctorViolationsRef.current = 0;
    const basePrefix = isMentorView ? '/mentor/coding-platform' : '/student/coding-platform';
    if (isBatchCoursework) {
      if (canNavigatePrev && currentBatchIndex > 0) {
        const prevTask = batchTasksList[currentBatchIndex - 1];
        navigate(`${basePrefix}/task-${prevTask.id}`, {
          state: {
            task: prevTask,
            batchTasks: batchTasksList,
            batchId: location.state?.batchId || taskData?.batch_id,
            fromBatchCoursework: true,
            enterFullscreen: !isMentorView,
            isMentorPreview: isMentorView,
          }
        });
      }
    } else {
      const num = parseInt(String(taskId || '').replace(/[^0-9]/g, '') || '1', 10);
      navigate(`${basePrefix}/practice-${Math.max(1, num - 1)}`, {
        state: { source: 'practice', isMentorPreview: isMentorView }
      });
    }
  };

  const handleNextNavigation = () => {
    clearStoredProctorStrikes();
    proctorViolationsRef.current = 0;
    const basePrefix = isMentorView ? '/mentor/coding-platform' : '/student/coding-platform';
    if (isBatchCoursework) {
      if (canNavigateNext && currentBatchIndex >= 0 && currentBatchIndex < batchTasksList.length - 1) {
        const nextTask = batchTasksList[currentBatchIndex + 1];
        navigate(`${basePrefix}/task-${nextTask.id}`, {
          state: {
            task: nextTask,
            batchTasks: batchTasksList,
            batchId: location.state?.batchId || taskData?.batch_id,
            fromBatchCoursework: true,
            enterFullscreen: !isMentorView,
            isMentorPreview: isMentorView,
          }
        });
      }
    }
  };

  const showClipboardToast = (msg) => {
    setClipboardWarning(msg);
    setTimeout(() => setClipboardWarning(""), 3500);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
      if (isProctoredSession) setIsProctorActive(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleEnterFullscreenAndStart = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      setIsFullscreen(true);
      setIsProctorActive(true);
    } catch (err) {
      console.warn("Fullscreen permission error:", err);
      setIsFullscreen(true);
      setIsProctorActive(true);
    }
  };

  const handleToggleFullscreenClick = () => {
    if (isProctoredSession && !hasSubmitted) {
      const strikes = getStoredProctorStrikes();
      const nextStrike = strikes + 1;
      if (nextStrike < 3) {
        setProctorConfirmModal({
          title: "Exit Full-Screen Mode?",
          message: `Exiting full-screen is an examination violation. This action will count as Warning ${nextStrike}/2. Are you sure you want to proceed?`,
          isDanger: false,
          onConfirm: () => {
            setProctorConfirmModal(null);
            if (document.fullscreenElement) {
              document.exitFullscreen?.().catch(() => {});
            } else {
              handleProctorViolation("exit_fullscreen", "Full-screen mode was exited!");
            }
          }
        });
      } else {
        setProctorConfirmModal({
          title: "Final Warning: Submission Will Trigger",
          message: "Exiting full-screen now will exceed your 2 allowed warnings. Your task will be ended and your current code will be automatically submitted. Proceed?",
          isDanger: true,
          onConfirm: () => {
            setProctorConfirmModal(null);
            if (document.fullscreenElement) {
              document.exitFullscreen?.().catch(() => {});
            } else {
              handleProctorViolation("exit_fullscreen", "Full-screen mode was exited!");
            }
          }
        });
      }
      return;
    }
    toggleFullscreen();
  };

  const endTaskDueToViolation = (reason, description) => {
    if (hasAutoSubmittedRef.current || hasSubmitted) return;
    hasAutoSubmittedRef.current = true;
    proctorArmedRef.current = false;
    setProctorTerminated(true);
    setTerminationReason(reason);
    setHasSubmitted(true);

    setConsoleStatus("error");
    const reasonLabel = reason === "exit_fullscreen"
      ? "⚠️ Full-screen exited! Solution automatically submitted as per exam guidelines."
      : "⚠️ Tab switch detected! Solution automatically submitted as per exam guidelines.";
    setConsoleOutput(`${reasonLabel}\nEvaluating test cases in Docker sandbox...`);

    if (submitRef.current && !isSubmitting) {
      submitRef.current({ isAutoSubmit: true, reason, description });
    }

    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Fullscreen change listener
  useEffect(() => {
    const handleFsChange = () => {
      const isFs = Boolean(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
      );
      setIsFullscreen(isFs);
      if (isFs) {
        setIsProctorActive(true);
      }

      if (isProctoredSession && !hasSubmitted && proctorArmedRef.current && !isFs) {
        handleProctorViolation("exit_fullscreen", "Full-screen mode was exited!");
      }
    };

    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    document.addEventListener("mozfullscreenchange", handleFsChange);
    document.addEventListener("MSFullscreenChange", handleFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
      document.removeEventListener("mozfullscreenchange", handleFsChange);
      document.removeEventListener("MSFullscreenChange", handleFsChange);
    };
  }, [isProctoredSession, hasSubmitted]);

  // Tab switching, blur, and anti-cheat keyboard shortcuts
  useEffect(() => {
    if (!isProctoredSession || hasSubmitted) return;

    let armTimer = null;
    let blurTimer = null;
    // For batch coursework tasks, arm proctoring after initialization even if browser is not native fullscreen.
    // For practice sessions, keep fullscreen-based arming.
    if (isProctorActive && (isFullscreen || isBatchCoursework)) {
      armTimer = setTimeout(() => {
        proctorArmedRef.current = true;
      }, 1500);
    } else {
      proctorArmedRef.current = false;
    }

    const handleTabSwitchEvent = () => {
      if (proctorArmedRef.current && !hasSubmitted) {
        handleProctorViolation("tab_switch", "Tab switch or screen turned off / leaving the examination window detected!");
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden && proctorArmedRef.current && !hasSubmitted) {
        if (blurTimer) {
          clearTimeout(blurTimer);
          blurTimer = null;
        }
        handleTabSwitchEvent();
      }
    };

    const handleWindowFocus = () => {
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
    };

    const handleWindowBlur = () => {
      // Short 300ms debounce avoids micro-glitches while immediately catching
      // 3-finger trackpad swipes, Task View, virtual desktop switches, and app switches
      // where document.hidden can remain false on Windows/macOS.
      if (!proctorArmedRef.current || hasSubmitted) return;
      if (document.hidden) {
        if (blurTimer) {
          clearTimeout(blurTimer);
          blurTimer = null;
        }
        handleTabSwitchEvent();
        return;
      }
      if (blurTimer) clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        blurTimer = null;
        if (proctorArmedRef.current && !hasSubmitted && !document.hasFocus()) {
          handleProctorViolation("window_blur", "Focus left the examination window (window switch / gesture detected).");
        }
      }, 300);
    };

    const handleKeyDown = (e) => {
      const isMod = e.ctrlKey || e.metaKey;
      const key = (e.key || "").toLowerCase();
      const code = e.code || "";

      if (e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        showClipboardToast("⚠️ Alt key navigation is disabled during proctored tasks.");
        return;
      }

      if (isMod && (key === "tab" || code === "Tab" || key === "w" || key === "t" || key === "n")) {
        e.preventDefault();
        e.stopPropagation();
        showClipboardToast("⚠️ Tab switching shortcuts are disabled during this task.");
        return;
      }

      if (key === "f11" || code === "F11" || key === "f12" || code === "F12") {
        e.preventDefault();
        e.stopPropagation();
        if (key === "f12" || code === "F12") {
          showClipboardToast("⚠️ Developer Tools (Inspect / Console) is disabled during proctored tasks.");
        }
        return;
      }

      // Block DevTools / Inspect / Console / View Source shortcuts
      // (Ctrl+Shift+I/J/C/K, Cmd+Option+I/J/C/U, Ctrl+U)
      const isDevToolsShortcut =
        (isMod && e.shiftKey && ["i", "j", "c", "k"].includes(key)) ||
        (isMod && e.shiftKey && ["KeyI", "KeyJ", "KeyC", "KeyK"].includes(code)) ||
        (isMod && (key === "u" || code === "KeyU"));
      if (isDevToolsShortcut) {
        e.preventDefault();
        e.stopPropagation();
        showClipboardToast("⚠️ Developer Tools (Inspect / Console) is disabled during proctored tasks.");
        return;
      }

      if (
        !allowCopyPaste &&
        ((isMod && (key === "v" || code === "KeyV" || key === "c" || code === "KeyC" || key === "x" || code === "KeyX")) ||
        (e.shiftKey && (key === "insert" || code === "Insert")))
      ) {
        e.preventDefault();
        e.stopPropagation();
        showClipboardToast("⚠️ Copying, cutting, and pasting is disabled in the compiler! Type your code manually.");
        return;
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleWindowFocus);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("keydown", handleKeyDown, true);

    // Detect docked DevTools (Inspect / Console) opened via browser menu
    let devToolsTriggered = false;
    const devToolsTimer = setInterval(() => {
      if (!proctorArmedRef.current || hasSubmitted || devToolsTriggered) return;
      if (typeof window === "undefined" || window.innerWidth <= 900) return;
      const widthDiff = window.outerWidth - window.innerWidth;
      const heightDiff = window.outerHeight - window.innerHeight;
      if (widthDiff > 220 || heightDiff > 220) {
        devToolsTriggered = true;
        handleProctorViolation(
          "devtools_open",
          "Developer Tools (Inspect / Console) detected during the proctored task."
        );
      }
    }, 1500);

    return () => {
      if (armTimer) clearTimeout(armTimer);
      if (blurTimer) clearTimeout(blurTimer);
      clearInterval(devToolsTimer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleWindowFocus);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isProctoredSession, hasSubmitted, isProctorActive, isFullscreen, isBatchCoursework, allowCopyPaste]);

  // Global clipboard and drag/drop blockers (disabled on localhost, mentor view, or when admin grants copy-paste)
  useEffect(() => {
    if (isLocalhost || allowCopyPaste || isMentorView) return;

    const blockClipboard = (e) => {
      e.preventDefault();
      e.stopPropagation();
      showClipboardToast("⚠️ Copying, cutting, and pasting is strictly disabled in the compiler! You must type your solution manually.");
    };

    const blockContext = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };

    const blockDragDrop = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };

    document.addEventListener("copy", blockClipboard, true);
    document.addEventListener("cut", blockClipboard, true);
    document.addEventListener("paste", blockClipboard, true);
    document.addEventListener("contextmenu", blockContext, true);
    document.addEventListener("dragstart", blockDragDrop, true);
    document.addEventListener("drop", blockDragDrop, true);

    return () => {
      document.removeEventListener("copy", blockClipboard, true);
      document.removeEventListener("cut", blockClipboard, true);
      document.removeEventListener("paste", blockClipboard, true);
      document.removeEventListener("contextmenu", blockContext, true);
      document.removeEventListener("dragstart", blockDragDrop, true);
      document.removeEventListener("drop", blockDragDrop, true);
    };
  }, [isLocalhost, allowCopyPaste, isMentorView]);

  const getInitials = (name) => {
    if (!name || typeof name !== "string") return "ST";
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length > 1) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  useEffect(() => {
    taskStartTimeRef.current = Date.now();
    // Reset per-task editor and lock state whenever taskId changes (e.g. Next/Prev arrows)
    // so previous task code or submitted-lock status never leaks into the new task.
    const nextTaskState = location.state?.task || null;
    const nextLangKey = normalizeLanguageKey(nextTaskState?.language || "") || selectedLang;
    setHasSubmitted(false);
    setSubmissions([]);
    setActiveTab("description");
    setProctorTerminated(false);
    setTerminationReason("");
    hasAutoSubmittedRef.current = false;
    setCode(STARTER_TEMPLATES[nextLangKey] || "");
    if (nextTaskState?.language) {
      setSelectedLang(nextLangKey);
    }

    const fetchTaskDetails = async () => {
      setLoading(true);
      setNotFound(false);
      setRunResult(null);
      setConsoleOutput("");
      setConsoleStatus("");
      setInteractiveLog("");
      setInteractiveInput("");
      setInteractiveError(null);
      setInteractiveVerdict(null);
      setInteractiveRunning(false);
      setInteractiveStarted(false);
      setInteractiveWaitingOutput(false);
      if (interactiveSocketRef.current) {
        try { interactiveSocketRef.current.emit("code:interactive:stop"); } catch (_) {}
      }
      const requested = String(taskId || '');
      const rawNumeric = requested.match(/^(?:task|practice)-(\d+)/i)?.[1] || requested.replace(/[^0-9]/g, '');
      const numeric = rawNumeric ? String(parseInt(rawNumeric, 10)) : '';

      // Strict determination: Batch Coursework Task vs Practice Problem
      const isBatchTarget = Boolean(
        location.state?.fromBatchCoursework ||
        location.state?.task?.batch_id ||
        taskData?.source === 'batch_task' ||
        taskData?.batch_id ||
        requested.toLowerCase().startsWith('task-')
      );

      try {
        if (isBatchTarget) {
          // ── 1. STRICT BATCH TASK PIPELINE ──
          // Never touch practice problems and never fallback to practice problems
          try {
            const res = await fetch(`${API_BASE}/batches/tasks/detail/${numeric ? `task-${numeric}` : taskId}`, { headers: getAuthHeaders() });
            const data = await res.json();
            if (res.ok && data?.success && data?.data) {
              const t = data.data;
              const rawCases = t.testCases || t.test_cases || [];
              const taskLang = t.language || "";
              const taskNormKey = normalizeLanguageKey(taskLang);
              if (taskNormKey) {
                setSelectedLang(taskNormKey);
              }
              const isRetakeActive = Boolean(t.retakeAvailable);
              if (!isMentorView && t.alreadySubmitted && !isRetakeActive) {
                setHasSubmitted(true);
                const prevCode = t.submission?.submitted_code || t.submission?.code_submission || t.submission?.code;
                if (prevCode) {
                  setCode(prevCode);
                }
              } else {
                setHasSubmitted(false);
                if (taskNormKey) {
                  setCode(STARTER_TEMPLATES[taskNormKey] || "");
                }
              }
              setTaskData({
                id: t.id,
                batch_id: t.batch_id,
                title: t.title,
                topic: t.topic || "General Assignment",
                difficulty: t.difficulty || "Medium",
                points: t.points || 100,
                deadline: t.deadline || "",
                description: getDynamicProblemDescription(t.title, t.topic, t.description || t.desc),
                testCases: getDynamicSampleTestCases(t.title, rawCases),
                source: "batch_task",
                language: taskLang,
                alreadySubmitted: Boolean(t.alreadySubmitted),
                retakeAvailable: isRetakeActive,
                retakePermission: t.retakePermission || null,
                submissions: Array.isArray(t.submissions) ? t.submissions : (t.submission ? [t.submission] : []),
                isExpired: Boolean(t.isExpired),
                execution_mode: t.execution_mode || t.executionMode || "testcase",
                executionMode: t.executionMode || t.execution_mode || "testcase",
                hasReferenceSolution: Boolean(t.hasReferenceSolution),
              });
              return;
            }
          } catch (err) {
            console.warn("Failed fetching batch task detail:", err);
          }

          if (initialTask && (initialTask.source === 'batch_task' || initialTask.batch_id || isBatchTarget)) {
            setTaskData(initialTask);
            return;
          }

          // If the batch task is not found, show Not Found! DO NOT fall back to practice problems!
          setNotFound(true);
          return;
        }

        // ── 2. STRICT PRACTICE PROBLEM PIPELINE ──
        if (numeric) {
          try {
            const probRes = await fetch(`${API_BASE}/student/practice-problems/${numeric}`, { headers: getAuthHeaders() });
            const probData = await probRes.json();
            if (probRes.ok && probData.success && probData.data) {
              const p = probData.data;
              const rawCases = p.testCases || p.cases || p.test_cases || [];
              const taskLang = p.language || "";
              const taskNormKey = normalizeLanguageKey(taskLang);
              if (taskNormKey) {
                setSelectedLang(taskNormKey);
                setCode((prevCode) => {
                  const prev = typeof prevCode === "string" ? prevCode : "";
                  const isDefaultStarter = !prev.trim() || Object.values(STARTER_TEMPLATES).some((t) => t.trim() === prev.trim());
                  return isDefaultStarter ? (STARTER_TEMPLATES[taskNormKey] || "") : prev;
                });
              }
              const isRetakeActive = Boolean(p.retakeAvailable);
              if (isRetakeActive) {
                setHasSubmitted(false);
              }
              setTaskData({
                id: p.id,
                title: p.title,
                topic: p.category || p.topic || "General DSA",
                difficulty: p.difficulty || "Medium",
                points: p.points || 100,
                deadline: p.due_date ? formatLocalDate(p.due_date, "") : (p.dueDate || ""),
                description: getDynamicProblemDescription(p.title, p.category || p.topic, p.description),
                testCases: getDynamicSampleTestCases(p.title, rawCases),
                source: "practice_problem",
                language: taskLang,
                retakeAvailable: isRetakeActive,
                isExpired: Boolean(p.isExpired || p.is_expired),
                execution_mode: p.execution_mode || p.executionMode || "testcase",
                executionMode: p.executionMode || p.execution_mode || "testcase",
                starter_code: p.starter_code || p.starterCode || null,
                function_signature: p.function_signature || p.functionSignature || null,
                examples_list: p.examples_list || p.examplesList || null,
                sample_input: p.sample_input || p.sampleInput || "",
                sample_output: p.sample_output || p.sampleOutput || "",
                hasReferenceSolution: Boolean(p.hasReferenceSolution),
              });
              return;
            }
          } catch (err) {
            console.warn("Failed fetching practice problem details:", err);
          }
        }

        if (initialTask && initialTask.source === 'practice_problem') {
          setTaskData(initialTask);
          return;
        }

        setNotFound(true);
      } catch (err) {
        console.error("Failed to fetch task details:", err);
        if (initialTask) {
          setTaskData(initialTask);
        } else {
          setNotFound(true);
        }
      } finally {
        setLoading(false);
      }
    };

    if (taskId) {
      fetchTaskDetails();
    }
  }, [taskId]);

  // Line numbers array (safely guarded against any non-string values)
  const safeCode = typeof code === "string" ? code : String(code ?? "");
  const lineCount = safeCode.split('\n').length;
  const lines = Array.from({ length: Math.max(15, lineCount) }, (_, i) => i + 1);

  const currentTaskNum = taskId ? parseInt(taskId.replace(/[^0-9]/g, '')) || 1 : 1;

  const assignedLangKey = normalizeLanguageKey(taskData?.language || location.state?.task?.language);
  const isLanguageLocked = Boolean(assignedLangKey);

  const rawDeadline = taskData?.deadline || location.state?.task?.deadline || location.state?.task?.dueDate || location.state?.task?.due;
  const isRetakeActive = Boolean(taskData?.retakeAvailable);
  const isDeadlinePassedVal = isDeadlinePassed(rawDeadline);
  const isTaskExpired = !isMentorView && !isRetakeActive && Boolean(
    taskData?.isExpired ||
    location.state?.task?.isExpired ||
    (isDeadlinePassedVal && !hasSubmitted)
  );
  const isCompilerLocked = isBatch && !isMentorView && hasSubmitted && !isRetakeActive;

  const handleLanguageChange = (newLang) => {
    if (isLanguageLocked && newLang !== assignedLangKey) {
      return;
    }
    setSelectedLang(newLang);
    setCode((prevCode) => {
      const prev = typeof prevCode === "string" ? prevCode : "";
      const starterObj = parseJsonSafe(taskData?.starter_code, null);
      const isDefaultTemplate =
        !prev.trim() ||
        Object.values(STARTER_TEMPLATES).some((t) => t.trim() === prev.trim()) ||
        (starterObj && typeof starterObj === "object" && Object.values(starterObj).some((t) => typeof t === "string" && t.trim() === prev.trim()));
      if (isDefaultTemplate) {
        return (starterObj && typeof starterObj === "object" && starterObj[newLang]) || STARTER_TEMPLATES[newLang] || "";
      }
      return prev;
    });
  };
  
  useEffect(() => {
    if (interactiveLogEndRef.current) {
      interactiveLogEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
    if (interactiveRunning) {
      interactiveInputRef.current?.focus();
    }
  }, [interactiveLog, interactiveRunning]);

  useEffect(() => {
    return () => {
      if (interactiveSocketRef.current) {
        try {
          interactiveSocketRef.current.emit("code:interactive:stop");
          interactiveSocketRef.current.disconnect();
        } catch (_) {}
        interactiveSocketRef.current = null;
      }
    };
  }, []);

  const ensureInteractiveSocket = () => {
    if (interactiveSocketRef.current && interactiveSocketRef.current.connected) {
      return interactiveSocketRef.current;
    }
    if (interactiveSocketRef.current) {
      try { interactiveSocketRef.current.disconnect(); } catch (_) {}
    }
    const token = getAuthToken();
    const backendHost = getBackendOrigin();
    const socketTarget = `${backendHost.replace(/\/api\/v1\/?$/, "").replace(/\/$/, "")}/code`;

    const sock = io(socketTarget, {
      auth: { token },
      query: { token },
      extraHeaders: token ? { Authorization: `Bearer ${token}` } : undefined,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 3,
      timeout: 15000,
    });

    sock.on("code:interactive:started", ({ sessionId } = {}) => {
      activeInteractiveSessionIdRef.current = sessionId || null;
      interactiveExecStartedRef.current = false;
      setInteractiveRunning(true);
      setInteractiveStatus("running");
      setConsoleStatus("running");
    });

    sock.on("code:interactive:exec_started", ({ sessionId } = {}) => {
      if (sessionId && activeInteractiveSessionIdRef.current && sessionId !== activeInteractiveSessionIdRef.current) return;
      interactiveExecStartedRef.current = true;
      if (interactiveReadyTimerRef.current) clearTimeout(interactiveReadyTimerRef.current);
      // Real process state: compile finished and process is alive; wait 450ms idle before showing stdin box
      interactiveReadyTimerRef.current = setTimeout(() => {
        setInteractiveStarted(true);
        setTimeout(() => interactiveInputRef.current?.focus(), 30);
      }, 450);
    });

    sock.on("code:interactive:stdout", ({ sessionId, data } = {}) => {
      if (sessionId && activeInteractiveSessionIdRef.current && sessionId !== activeInteractiveSessionIdRef.current) return;
      if (data) {
        setInteractiveLog((prev) => prev + data);
        setInteractiveWaitingOutput(false);
        if (interactiveExecStartedRef.current) {
          if (interactiveReadyTimerRef.current) clearTimeout(interactiveReadyTimerRef.current);
          // Process produced output; wait 250ms idle (no exit) to confirm it is waiting for stdin
          interactiveReadyTimerRef.current = setTimeout(() => {
            setInteractiveStarted(true);
            setTimeout(() => interactiveInputRef.current?.focus(), 30);
          }, 250);
        }
      }
    });

    sock.on("code:interactive:stderr", ({ sessionId, data } = {}) => {
      if (sessionId && activeInteractiveSessionIdRef.current && sessionId !== activeInteractiveSessionIdRef.current) return;
      if (data) interactiveStderrRef.current += data;
    });

    sock.on("code:interactive:compile_error", ({ sessionId, error } = {}) => {
      if (sessionId && activeInteractiveSessionIdRef.current && sessionId !== activeInteractiveSessionIdRef.current) return;
      if (interactiveReadyTimerRef.current) { clearTimeout(interactiveReadyTimerRef.current); interactiveReadyTimerRef.current = null; }
      setInteractiveRunning(false);
      setInteractiveStarted(false);
      setInteractiveStatus("error");
      setConsoleStatus("ce");
      setInteractiveError({
        title: "Compile Error",
        message: error || "Syntax error.",
      });
    });

    sock.on("code:interactive:error", ({ sessionId, message } = {}) => {
      if (sessionId && activeInteractiveSessionIdRef.current && sessionId !== activeInteractiveSessionIdRef.current) return;
      if (interactiveReadyTimerRef.current) { clearTimeout(interactiveReadyTimerRef.current); interactiveReadyTimerRef.current = null; }
      setInteractiveRunning(false);
      setInteractiveStarted(false);
      setInteractiveStatus("error");
      setConsoleStatus("error");
      setInteractiveError({
        title: "Execution Error",
        message: message || "Execution failed.",
      });
    });

    sock.on("code:interactive:evaluating", ({ sessionId } = {}) => {
      if (sessionId && activeInteractiveSessionIdRef.current && sessionId !== activeInteractiveSessionIdRef.current) return;
      setInteractiveWaitingOutput(true);
      setInteractiveStarted(false);
    });

    sock.on("code:interactive:exit", ({ sessionId, exitCode, timedOut, verdict, expectedOutput, errorDetail, sampleMatchMessage, summary, testCasesRan, passedCount, totalCount, caseResults } = {}) => {
      if (sessionId && activeInteractiveSessionIdRef.current && sessionId !== activeInteractiveSessionIdRef.current) return;
      if (interactiveReadyTimerRef.current) { clearTimeout(interactiveReadyTimerRef.current); interactiveReadyTimerRef.current = null; }
      setInteractiveRunning(false);
      setInteractiveStarted(false);
      setInteractiveWaitingOutput(false);
      const isFail = timedOut || exitCode !== 0 || verdict === "Wrong Answer";
      setInteractiveStatus(isFail ? "error" : "done");
      setConsoleStatus(timedOut ? "tle" : isFail ? "error" : "success");
      setInteractiveVerdict((verdict || summary) ? { verdict, expectedOutput, errorDetail, sampleMatchMessage, summary, testCasesRan, passedCount, totalCount, caseResults } : null);
      if (timedOut) {
        setInteractiveError({
          title: "Time Limit Exceeded",
          message: "Your code took too long to execute.",
        });
      } else if (exitCode !== 0) {
        setInteractiveError({
          title: `Runtime Error (exit code ${exitCode})`,
          message: interactiveStderrRef.current.trim() || `Process exited with code ${exitCode}`,
        });
      }
    });

    sock.on("code:interactive:verdict", ({ sessionId, verdict, expectedOutput, errorDetail, sampleMatchMessage, summary, testCasesRan, passedCount, totalCount, caseResults } = {}) => {
      if (sessionId && activeInteractiveSessionIdRef.current && sessionId !== activeInteractiveSessionIdRef.current) return;
      if (!verdict && !summary) return;
      const isFail = verdict === "Wrong Answer";
      setInteractiveStatus(isFail ? "error" : "done");
      setConsoleStatus(isFail ? "error" : "success");
      setInteractiveVerdict({ verdict, expectedOutput, errorDetail, sampleMatchMessage, summary, testCasesRan, passedCount, totalCount, caseResults });
    });

    sock.on("code:interactive:stopped", () => {
      setInteractiveRunning(false);
      setInteractiveStatus("done");
    });

    interactiveSocketRef.current = sock;
    return sock;
  };

  const isInteractiveMode = (taskData?.execution_mode || taskData?.executionMode || "testcase") === "interactive";
  const isLeetCodeMode =
    (taskData?.execution_mode || taskData?.executionMode || "testcase") === "leetcode" ||
    (isLocalhost && new URLSearchParams(location.search || "").get("mode") === "leetcode");

  const lcSignature = React.useMemo(() => {
    const raw = parseJsonSafe(taskData?.function_signature, null);
    if (raw && raw.functionName && Array.isArray(raw.params)) return raw;
    return null;
  }, [taskData]);
  const hasValidLcSignature = Boolean(lcSignature);

  const [lcCustomCases, setLcCustomCases] = useState([]);
  const [lcBaseCases, setLcBaseCases] = useState([]);
  const [lcActiveCaseIdx, setLcActiveCaseIdx] = useState(0);
  const [lcActiveResultIdx, setLcActiveResultIdx] = useState(0);
  const [lcResult, setLcResult] = useState(null);
  const [lcCopiedKey, setLcCopiedKey] = useState(null);
  const [lcSelectedSubId, setLcSelectedSubId] = useState(null);

  useEffect(() => {
    if (!isLeetCodeMode) return;
    setConsoleTab("lc_testcase");
    setLcResult(null);
    setLcCustomCases([]);
    setLcActiveCaseIdx(0);
    if (!lcSignature) {
      setLcBaseCases([]);
      return;
    }
    const rawList = Array.isArray(taskData?.testCases) ? taskData.testCases : (Array.isArray(taskData?.test_cases) ? taskData.test_cases : []);
    const visible = rawList.filter(tc => !(tc.is_hidden === true || tc.is_hidden === 1 || String(tc.is_hidden).toLowerCase() === 'true' || tc.isHidden === true || String(tc.isHidden) === 'true'));
    setLcBaseCases(
      visible.map((tc, i) => ({
        id: tc.id || `base-${i}`,
        params: parseCaseInputsToParams(tc.input, lcSignature.params),
        expectedOutput: tc.expected_output ?? tc.expectedOutput ?? "",
        isCustom: false,
      }))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLeetCodeMode, taskData?.id, lcSignature]);

  const lcAllCases = React.useMemo(() => [...lcBaseCases, ...lcCustomCases], [lcBaseCases, lcCustomCases]);
  const getLcDraftKey = (langKey) => `lc_code_${taskData?.id || taskId || "default"}_${langKey}`;

  useEffect(() => {
    if (!taskData?.id) return;
    const starterObj = parseJsonSafe(taskData?.starter_code, null);
    const hasCustomStarter = Boolean(starterObj && typeof starterObj === "object" && starterObj[selectedLang]);
    if (!isLeetCodeMode && !hasCustomStarter) return;
    const saved = localStorage.getItem(getLcDraftKey(selectedLang));
    if (saved !== null) {
      setCode(saved);
    } else if (hasCustomStarter) {
      setCode(starterObj[selectedLang]);
    } else if (hasValidLcSignature) {
      setCode("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLeetCodeMode, taskData?.id, taskData?.starter_code, selectedLang, hasValidLcSignature]);

  useEffect(() => {
    if (!isLeetCodeMode || !taskData?.id) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(getLcDraftKey(selectedLang), typeof code === "string" ? code : String(code ?? ""));
      } catch { /* ignore */ }
    }, 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, isLeetCodeMode, taskData?.id, selectedLang]);

  useEffect(() => {
    if (isInteractiveMode) {
      setConsoleTab("output");
      ensureInteractiveSocket();
    } else if (consoleTab === "interactive") {
      setConsoleTab("output");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInteractiveMode]);

  const handleStartInteractive = () => {
    if (!code || !String(code).trim()) return;
    if (interactiveReadyTimerRef.current) {
      clearTimeout(interactiveReadyTimerRef.current);
      interactiveReadyTimerRef.current = null;
    }
    activeInteractiveSessionIdRef.current = null;
    setConsoleTab(isInteractiveMode ? "output" : "interactive");
    setInteractiveLog("");
    setInteractiveInput("");
    setInteractiveVerdict(null);
    setInteractiveError(null);
    interactiveStderrRef.current = "";
    setInteractiveStatus("running");
    setConsoleStatus("running");
    setInteractiveRunning(true);
    setInteractiveStarted(false);
    setInteractiveWaitingOutput(false);
    interactiveExecStartedRef.current = false;

    const sock = ensureInteractiveSocket();
    const startPayload = {
      language: selectedLang,
      code: typeof code === "string" ? code : String(code ?? ""),
      function_name: taskData?.function_name || taskData?.functionName || null,
      problem_id: taskData?.id,
      source: isBatch ? 'batch_task' : 'practice_problem',
      task_id: taskId,
    };

    if (sock.connected) {
      sock.emit("code:interactive:start", startPayload);
    } else {
      sock.once("connect", () => {
        sock.emit("code:interactive:start", startPayload);
      });
      sock.once("connect_error", (err) => {
        setInteractiveRunning(false);
        setInteractiveStatus("error");
        setInteractiveLog(`Connection error: ${err?.message || "Could not connect to interactive runner."}`);
      });
    }
  };

  const handleSendInteractiveInput = (e) => {
    if (e) e.preventDefault();
    if (!interactiveRunning || !interactiveSocketRef.current) return;
    const line = interactiveInput;
    interactiveSocketRef.current.emit("code:interactive:stdin", { data: `${line}\n` });
    setInteractiveLog((prev) => prev + `${line}\n`);
    setInteractiveInput("");
    setInteractiveWaitingOutput(true);
    if (interactiveReadyTimerRef.current) clearTimeout(interactiveReadyTimerRef.current);
    interactiveReadyTimerRef.current = setTimeout(() => {
      setInteractiveWaitingOutput(false);
      setTimeout(() => interactiveInputRef.current?.focus(), 30);
    }, 2500);
  };

  const handleRun = async () => {
    if (isRunning || isSubmitting) return;
    if (hasSubmitted && !isRetakeActive) {
      setConsoleStatus("error");
      setConsoleOutput(
        isBatch
          ? "🔒 You have already submitted this batch task. The compiler is locked."
          : "🔒 Maximum submission limit reached (3 attempts allowed per problem)."
      );
      return;
    }
    if (!isModuleActive("codingCompiler")) {
      setConsoleStatus("error");
      setConsoleOutput(`⚠️ Compiler service disabled:\n${getModuleConfig("codingCompiler")?.message || "Code Execution is currently undergoing maintenance."}`);
      return;
    }
    const currentCode = (typeof code === "string" ? code : String(code ?? "")).trim();
    if (!currentCode) {
      setConsoleOutput("⚠️  Write some code before running.");
      setConsoleStatus("error");
      return;
    }
    if (isLeetCodeMode) {
      if (!hasValidLcSignature) {
        setConsoleTab("lc_result");
        setConsoleStatus("error");
        setLcResult({
          verdict: "Configuration Error",
          formattedError: "This problem has no function signature configured. Ask your trainer to set it up.",
        });
        return;
      }
      setIsRunning(true);
      setConsoleTab("lc_result");
      setConsoleStatus("running");
      setLcResult(null);
      setLcActiveResultIdx(0);
      try {
        const casesPayload = lcAllCases.map((tc) => {
          const obj = {};
          lcSignature.params.forEach((p) => {
            const raw = tc.params?.[p.name] ?? "";
            obj[p.name] = parseJsonSafe(raw, raw);
          });
          return {
            input: JSON.stringify(obj),
            params: obj,
            expectedOutput: tc.isCustom ? null : tc.expectedOutput,
            isCustom: tc.isCustom,
          };
        });
        const res = await fetch(`${API_BASE}/code/run`, {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            execution_mode: "leetcode",
            language: selectedLang,
            code: typeof code === "string" ? code : String(code ?? ""),
            function_signature: lcSignature,
            testCases: casesPayload,
            problem_id: taskData?.id,
            source: isBatch ? "batch_task" : "practice_problem",
            task_id: taskId,
          }),
        });
        const json = await res.json();
        const d = json?.data || json;
        if (!res.ok) {
          setConsoleStatus("error");
          setLcResult({ verdict: "Runtime Error", formattedError: json?.message || "Execution failed." });
        } else {
          setLcResult(d);
          setConsoleStatus(d.allPassed || d.verdict === "Accepted" ? "success" : d.compileError ? "ce" : d.timedOut ? "tle" : "error");
        }
      } catch (err) {
        setConsoleStatus("error");
        setLcResult({ verdict: "Runtime Error", formattedError: err?.message || "Network error during execution." });
      } finally {
        setIsRunning(false);
      }
      return;
    }

    if (isInteractiveMode || consoleTab === "interactive") {
      handleStartInteractive();
      return;
    }
    const publicTcs = (taskData?.testCases || taskData?.test_cases || [])
      .filter((tc) => !(tc.is_hidden === true || tc.is_hidden === 1 || String(tc.is_hidden).toLowerCase() === 'true' || tc.isHidden === true || String(tc.isHidden) === 'true'));
    const sampleTc = publicTcs[0];

    if (useCustomInput && sampleTc?.input != null) {
      const sampleRaw = String(sampleTc.input).trim();
      const sampleLines = sampleRaw ? sampleRaw.split(/\r?\n/).filter((l) => l.trim() !== "") : [];
      const customRaw = String(customInput || "").trim();
      const customLines = customRaw ? customRaw.split(/\r?\n/).filter((l) => l.trim() !== "") : [];

      if (sampleLines.length > 1) {
        const expectedCount = sampleLines.length;
        const providedCount =
          customLines.length === 1 && customRaw
            ? customRaw.split(/\s+/).filter(Boolean).length
            : customLines.length;

        if (providedCount !== expectedCount) {
          setConsoleTab("output");
          setConsoleStatus("error");
          setRunResult({
            verdict: "Invalid Testcase",
            isError: true,
            errorText: `Expected ${expectedCount} input value(s), but received ${providedCount}.`,
          });
          setConsoleOutput("");
          return;
        }
      }
    }

    setIsRunning(true);
    setRunResult(null);
    setConsoleStatus("running");
    setConsoleOutput("Running code...");
    setMobileView("code");
    setConsoleTab("output");

    const stdin = useCustomInput ? customInput : (sampleTc?.input ?? "");

    const runSingleCode = async (runStdin, skipRef = false) => {
      const res = await fetch(`${API_BASE}/code/run`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          language: selectedLang,
          code: typeof code === "string" ? code : String(code ?? ""),
          stdin: runStdin,
          function_name: taskData?.function_name || taskData?.functionName || null,
          problem_id: taskData?.id,
          source: isBatch ? 'batch_task' : 'practice_problem',
          task_id: taskId,
          skipReference: skipRef,
        }),
      });
      const data = await res.json();
      return { res, data };
    };

    const isCustomDifferent =
      useCustomInput &&
      sampleTc?.input != null &&
      customInput.trim() !== String(sampleTc.input).trim();

    try {
      if (!useCustomInput && taskData?.id) {
        const evalResp = await fetch(`${API_BASE}/code/run`, {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            language: selectedLang,
            code: typeof code === "string" ? code : String(code ?? ""),
            stdin: "",
            function_name: taskData?.function_name || taskData?.functionName || null,
            problem_id: taskData?.id,
            source: isBatch ? 'batch_task' : 'practice_problem',
            task_id: taskId,
            run_problem_cases: true,
          }),
        });
        const evalJson = await evalResp.json();
        const evalData = evalJson?.data || evalJson;
        if (!evalResp.ok) {
          setConsoleStatus("error");
          if (evalJson?.message?.includes("Docker") || evalJson?.message?.includes("unavailable")) {
            setConsoleOutput(`⚠️ Compiler service is currently unavailable. Please try again later.`);
          } else {
            setConsoleOutput(`❌ Error: ${evalJson?.message || "Unknown error"}`);
          }
          return;
        }
        if (evalData?.run_problem_cases && Array.isArray(evalData.results) && evalData.results.length > 0) {
          if (evalData.compilation_error) {
            setConsoleStatus("ce");
            setRunResult({ verdict: "Compile Error", isError: true, errorText: evalData.compilation_error || "Syntax error." });
            setConsoleOutput("");
            return;
          }
          const cases = evalData.results.map((r, idx) => {
            const isHid = Boolean(r.is_hidden || r.isHidden);
            return {
              input: isHid ? "" : (r.input ?? ""),
              output: isHid ? (r.passed ? "Accepted" : "Failed") : (r.actual_output ?? r.stderr ?? r.error ?? "(no output)"),
              expected: isHid ? null : (r.expected_output ?? null),
              passed: Boolean(r.passed),
              reason: r.failure_reason || r.error || (r.passed ? null : (evalData.timed_out ? "Time Limit Exceeded" : "Output did not match expected output")),
              isHidden: isHid,
              caseNumber: r.test_case_number || idx + 1,
            };
          });
          const passedCount = evalData.passed_test_cases ?? cases.filter((c) => c.passed).length;
          const totalCount = evalData.total_test_cases ?? cases.length;
          const allPassed = passedCount === totalCount;
          const firstFailIdx = cases.findIndex((c) => !c.passed);

          setActiveCaseIdx(firstFailIdx >= 0 ? firstFailIdx : 0);
          setConsoleStatus(allPassed ? "success" : "error");
          setRunResult({
            verdict: allPassed
              ? `Accepted (${passedCount}/${totalCount} Test Cases Passed)`
              : `Wrong Answer (${passedCount}/${totalCount} Test Cases Passed)`,
            isError: false,
            matched: allPassed,
            cases,
          });
          setConsoleOutput("");
          return;
        }
      }

      if (!useCustomInput && publicTcs.length > 0) {
        const responses = await Promise.all(publicTcs.map((tc) => runSingleCode(tc.input ?? "", true)));
        const firstBad = responses.find((r) => !r.res.ok);
        if (firstBad) {
          setConsoleStatus("error");
          if (firstBad.data?.message?.includes("Docker") || firstBad.data?.message?.includes("unavailable")) {
            setConsoleOutput(`⚠️ Compiler service is currently unavailable. Please try again later.`);
          } else {
            setConsoleOutput(`❌ Error: ${firstBad.data?.message || "Unknown error"}`);
          }
          return;
        }
        const results = responses.map((r) => r.data?.data || r.data);
        const ceRes = results.find((r) => r.compilationError);
        if (ceRes) {
          setConsoleStatus("ce");
          setRunResult({ verdict: "Compile Error", isError: true, errorText: ceRes.stderr || "Syntax error." });
          setConsoleOutput("");
          return;
        }
        const tleRes = results.find((r) => r.timedOut);
        if (tleRes) {
          setConsoleStatus("tle");
          setRunResult({ verdict: "Time Limit Exceeded", isError: true, errorText: "Your code took too long to execute." });
          setConsoleOutput("");
          return;
        }
        const rtRes = results.find((r) => r.exitCode !== 0);
        if (rtRes) {
          setConsoleStatus("error");
          setRunResult({
            verdict: "Runtime Error",
            isError: true,
            errorText: [rtRes.stderr, rtRes.stdout].filter(Boolean).join("\n\n") || `Process exited with code ${rtRes.exitCode}`,
          });
          setConsoleOutput("");
          return;
        }

        const cleanRawOut = (val) =>
          String(val ?? "")
            .replace(/[\u200B-\u200D\uFEFF]/g, "")
            .replace(/\u00A0/g, " ")
            .replace(/\r\n/g, "\n")
            .replace(/\r/g, "\n")
            .replace(/^\n+|\s+$/g, "");

        const matchesClientExpected = (actRaw, expRaw, mode = "flexible") => {
          const a = cleanRawOut(actRaw);
          const e = cleanRawOut(expRaw);
          if (!e.trim()) return a.trim() === e.trim();
          if (a === e) return true;
          if (mode === "exact") return false;
          if (e.includes("\n")) {
            const trimEdges = (arr) => {
              let s = 0;
              while (s < arr.length && arr[s].trim() === "") s++;
              let end = arr.length - 1;
              while (end >= s && arr[end].trim() === "") end--;
              return arr.slice(s, end + 1).map((l) => l.replace(/[ \t]+$/g, ""));
            };
            const aLines = trimEdges(a.split("\n"));
            const eLines = trimEdges(e.split("\n"));
            if (aLines.length !== eLines.length) return false;
            return eLines.every((el, i) => aLines[i] === el || (i === 0 && el === el.trimStart() && aLines[i].trimStart() === el));
          }
          return a.replace(/\s+/g, "") === e.replace(/\s+/g, "");
        };

        const tcMatchMode = (taskData?.output_matching || taskData?.outputMatching) === "exact" ? "exact" : "flexible";
        const cases = publicTcs.map((tc, i) => {
          const rawStdout = results[i].stdout;
          const out = cleanRawOut(rawStdout) || "(no output)";
          const expRaw = tc?.expected_output ?? tc?.expectedOutput ?? tc?.output ?? null;
          const exp = expRaw != null ? cleanRawOut(expRaw) : null;
          const passed = exp !== null ? matchesClientExpected(rawStdout, expRaw, tcMatchMode) : true;
          return {
            input: tc.input ?? "",
            output: out,
            expected: exp,
            passed,
          };
        });
        const passedCount = cases.filter((c) => c.passed).length;
        const allPassed = passedCount === cases.length;
        const firstFailIdx = cases.findIndex((c) => !c.passed);

        setActiveCaseIdx(firstFailIdx >= 0 ? firstFailIdx : 0);
        setConsoleStatus(allPassed ? "success" : "error");
        setRunResult({
          verdict: allPassed
            ? `Accepted (${passedCount}/${cases.length} Test Cases Passed)`
            : `Wrong Answer (${passedCount}/${cases.length} Test Cases Passed)`,
          isError: false,
          matched: allPassed,
          cases,
        });
        setConsoleOutput("");
        return;
      }

      const [{ res, data }, sampleCheck] = await Promise.all([
        runSingleCode(stdin, false),
        isCustomDifferent && !taskData?.hasReferenceSolution
          ? runSingleCode(sampleTc.input, true)
          : Promise.resolve(null),
      ]);

      if (!res.ok) {
        setConsoleStatus("error");
        if (data?.message?.includes("Docker") || data?.message?.includes("unavailable")) {
          setConsoleOutput(`⚠️ Compiler service is currently unavailable. Please try again later.`);
        } else {
          setConsoleOutput(`❌ Error: ${data.message || "Unknown error"}`);
        }
        return;
      }

      const result = data.data || data;

      if (result.compilationError) {
        setConsoleStatus("ce");
        setRunResult({
          verdict: "Compile Error",
          isError: true,
          errorText: result.stderr || "Syntax error.",
        });
        setConsoleOutput("");
      } else if (result.timedOut) {
        setConsoleStatus("tle");
        setRunResult({
          verdict: "Time Limit Exceeded",
          isError: true,
          errorText: "Your code took too long to execute.",
        });
        setConsoleOutput("");
      } else if (result.exitCode !== 0) {
        setConsoleStatus("error");
        setRunResult({
          verdict: "Runtime Error",
          isError: true,
          errorText: [result.stderr, result.stdout].filter(Boolean).join("\n\n") || `Process exited with code ${result.exitCode}`,
        });
        setConsoleOutput("");
      } else {
        const cleanRawOut = (val) =>
          String(val ?? "")
            .replace(/[\u200B-\u200D\uFEFF]/g, "")
            .replace(/\u00A0/g, " ")
            .replace(/\r\n/g, "\n")
            .replace(/\r/g, "\n")
            .replace(/^\n+|\s+$/g, "");
        const matchesClientExpected = (actRaw, expRaw, mode = "flexible") => {
          const a = cleanRawOut(actRaw);
          const e = cleanRawOut(expRaw);
          if (!e.trim()) return a.trim() === e.trim();
          if (a === e) return true;
          if (mode === "exact") return false;
          if (e.includes("\n")) {
            const trimEdges = (arr) => {
              let s = 0;
              while (s < arr.length && arr[s].trim() === "") s++;
              let end = arr.length - 1;
              while (end >= s && arr[end].trim() === "") end--;
              return arr.slice(s, end + 1).map((l) => l.replace(/[ \t]+$/g, ""));
            };
            const aLines = trimEdges(a.split("\n"));
            const eLines = trimEdges(e.split("\n"));
            if (aLines.length !== eLines.length) return false;
            return eLines.every((el, i) => aLines[i] === el || (i === 0 && el === el.trimStart() && aLines[i].trimStart() === el));
          }
          return a.replace(/\s+/g, "") === e.replace(/\s+/g, "");
        };
        const matchMode = (taskData?.output_matching || taskData?.outputMatching) === "exact" ? "exact" : "flexible";
        const rawOut = cleanRawOut(result.stdout);
        const outputText = rawOut.trim() ? rawOut : "(no output)";
        const dynamicExpected =
          result.hasReferenceSolution && result.expectedOutput != null
            ? cleanRawOut(result.expectedOutput)
            : null;
        const rawCaseExpected = sampleTc?.expected_output ?? sampleTc?.expectedOutput ?? null;
        const expectedText =
          dynamicExpected !== null
            ? dynamicExpected
            : (rawCaseExpected != null ? cleanRawOut(rawCaseExpected) : null);

        if (dynamicExpected !== null) {
          const matched = matchesClientExpected(rawOut, dynamicExpected, matchMode);
          if (!matched) {
            setConsoleStatus("error");
            setRunResult({
              verdict: "Wrong Answer",
              isError: true,
              errorText: `Expected Output: ${dynamicExpected}\nYour Output: ${outputText}`,
            });
          } else {
            setConsoleStatus("success");
            setRunResult({
              verdict: "Accepted",
              isError: false,
              input: stdin,
              output: outputText,
              expected: dynamicExpected,
              matched: true,
            });
          }
        } else if (isCustomDifferent && sampleCheck?.res?.ok) {
          const sampleResData = sampleCheck.data?.data || sampleCheck.data;
          const sampleOut = cleanRawOut(sampleResData?.stdout) || "(no output)";
          const sampleMatched = expectedText !== null ? matchesClientExpected(sampleOut, expectedText, matchMode) : null;
          const customMatched = expectedText !== null ? matchesClientExpected(rawOut, expectedText, matchMode) : null;

          if (sampleMatched === false || customMatched === false) {
            setConsoleStatus("error");
            setRunResult({
              verdict: "Wrong Answer",
              isError: true,
              errorText:
                customMatched === false && expectedText !== null
                  ? `Expected Output: ${expectedText}\nYour Output: ${outputText}`
                  : "0 / 1 sample test case passed — Your output did not match the expected result. Check your logic and try again.",
            });
          } else {
            setConsoleStatus("success");
            setRunResult({
              verdict: "Accepted",
              isError: false,
              input: stdin,
              output: outputText,
              expected: expectedText,
              matched: customMatched,
            });
          }
        } else {
          const matched = expectedText !== null ? matchesClientExpected(rawOut, expectedText, matchMode) : null;

          if (matched === false) {
            setConsoleStatus("error");
            setRunResult({
              verdict: "Wrong Answer",
              isError: true,
              errorText: "0 / 1 sample test case passed — Your output did not match the expected result. Check your logic and try again.",
            });
          } else {
            setConsoleStatus("success");
            setRunResult({
              verdict: matched === true ? "Accepted" : "Executed",
              isError: false,
              input: stdin,
              output: outputText,
              expected: expectedText,
              matched,
            });
          }
        }
        setConsoleOutput("");
      }
    } catch (err) {
      setConsoleStatus("error");
      setConsoleOutput(`❌ Network error: ${err.message}`);
    } finally {
      setIsRunning(false);
    }
  };

  const handleSubmit = async (opts = {}) => {
    const isAuto = opts?.isAutoSubmit === true;

    if (isSubmitting || (isRunning && !isAuto)) return;
    if (hasSubmitted && !isAuto && !isRetakeActive) {
      setConsoleStatus("error");
      setConsoleOutput(
        isBatch
          ? "🔒 You have already submitted this batch task. The compiler is locked and reattempts are not allowed."
          : "🔒 Maximum submission limit reached (3 attempts allowed per problem)."
      );
      return;
    }
    if (!isAuto && !isModuleActive("codingCompiler")) {
      setConsoleStatus("error");
      setConsoleOutput(`⚠️ Compiler service disabled:\n${getModuleConfig("codingCompiler")?.message || "Code Execution and Submission is currently undergoing maintenance."}`);
      return;
    }
    let currentCode = (typeof code === "string" ? code : String(code ?? "")).trim();
    if (!currentCode) {
      if (isAuto) {
        currentCode = STARTER_TEMPLATES[selectedLang] || "// Auto-submitted due to tab switch";
      } else {
        setConsoleOutput("⚠️  Write some code before submitting.");
        setConsoleStatus("error");
        return;
      }
    }
    if (!taskData?.id) {
      setConsoleOutput("⚠️  No problem ID found. Cannot submit.");
      setConsoleStatus("error");
      return;
    }

    // Mentor Preview Mode: run read-only validation against all test cases
    // without creating any student submission record in the database.
    if (isMentorView) {
      setIsSubmitting(true);
      setConsoleStatus("running");
      setConsoleOutput("Running task test cases in Mentor Preview mode (no submission saved)...");
      setConsoleTab("output");
      try {
        const res = await fetch(`${API_BASE}/code/validate`, {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            execution_mode: taskData?.execution_mode || "standard",
            output_matching: taskData?.output_matching || taskData?.outputMatching || "flexible",
            language: selectedLang,
            code: currentCode,
            function_signature: taskData?.function_signature,
            testCases: Array.isArray(taskData?.testCases) ? taskData.testCases : [],
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.success) {
          setConsoleStatus("error");
          setConsoleOutput(`❌ Test run failed: ${data?.message || "Unable to evaluate code."}`);
        } else {
          const payload = data.data || {};
          const results = Array.isArray(payload.results) ? payload.results : [];
          const passedCount = payload.passedCount ?? results.filter((r) => r.passed).length;
          const total = payload.total ?? results.length;
          const lines = [
            payload.allPassed
              ? `✅ All ${passedCount}/${total} test cases passed! (Mentor Preview — not recorded)`
              : `❌ ${passedCount}/${total} test cases passed (Mentor Preview — not recorded)`,
            "",
          ];
          results.forEach((r, idx) => {
            lines.push(`Test Case #${idx + 1}: ${r.passed ? "PASSED" : "FAILED"}`);
            if (!r.passed) {
              if (r.error) lines.push(`  Error: ${r.error}`);
              if (r.expectedOutput !== undefined) lines.push(`  Expected: ${String(r.expectedOutput)}`);
              if (r.actualOutput !== undefined) lines.push(`  Actual: ${String(r.actualOutput)}`);
            }
          });
          setConsoleStatus(payload.allPassed ? "success" : "error");
          setConsoleOutput(lines.join("\n"));
        }
      } catch (err) {
        setConsoleStatus("error");
        setConsoleOutput(`❌ Network error while testing code: ${err?.message || err}`);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!isAuto && !opts?.confirmed) {
      setSubmitConfirmOpen(true);
      return;
    }

    if (isBatch && (submissions.length >= 1 || taskData?.alreadySubmitted) && !isRetakeActive) {
      setHasSubmitted(true);
      setConsoleOutput("🔒 You have already submitted this batch task. The compiler is locked and reattempts are not allowed.");
      setConsoleStatus("error");
      return;
    }
    if (isLeetCodeMode && !hasValidLcSignature) {
      setConsoleTab("lc_result");
      setConsoleStatus("error");
      setLcResult({
        verdict: "Configuration Error",
        formattedError: "This problem has no function signature configured. Ask your trainer to set it up.",
      });
      return;
    }
    setIsSubmitting(true);
    setRunResult(null);
    setInteractiveError(null);
    setConsoleStatus("running");
    if (isAuto) {
      setConsoleOutput("⚠️ Proctoring rule violation detected! Solution automatically submitted as per exam guidelines. Evaluating test cases in sandbox...");
    } else {
      setConsoleOutput("Evaluating all test cases in sandbox...");
    }
    setMobileView("code");

    try {
      const timeSpentSeconds = Math.max(1, Math.round((Date.now() - (taskStartTimeRef.current || Date.now())) / 1000));
      const res = await fetch(`${API_BASE}/code/submit`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          language: selectedLang,
          code: currentCode,
          problem_id: taskData.id,
          task_id: taskId,
          source: isBatch ? 'batch_task' : 'practice_problem',
          function_name: taskData?.function_name || taskData?.functionName || null,
          time_spent_seconds: timeSpentSeconds,
          auto_submitted: isAuto,
          violation_reason: isAuto ? (opts?.reason || terminationReason || null) : null,
          violation_description: isAuto ? (opts?.description || null) : null,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setConsoleStatus("error");
        const msg = String(data?.message || "");
        const isMaxLimit = msg.toLowerCase().includes("maximum submission limit") || Boolean(data?.attemptsUsed >= 3);
        const isBatchLocked = isBatch && (msg.toLowerCase().includes("already") || Boolean(data?.isBatchLocked));
        let displayTitle = "Submission Failed";
        let displayMsg = msg || "Unknown error";
        if (isMaxLimit || isBatchLocked) {
          setHasSubmitted(true);
          displayTitle = "Submission Locked";
          displayMsg = msg || "Maximum submission limit reached.";
          setConsoleOutput(`🔒 ${displayMsg}`);
        } else if (msg.includes("Docker") || msg.includes("unavailable")) {
          displayTitle = "Compiler Unavailable";
          displayMsg = "Compiler service is currently unavailable. Please try again later.";
          setConsoleOutput(`⚠️ ${displayMsg}`);
        } else if (msg.toLowerCase().includes("scanner class is not allowed")) {
          setConsoleStatus("ce");
          displayTitle = "Compile Error";
          displayMsg = msg;
          setRunResult({ verdict: "Compile Error", isError: true, errorText: msg });
          setConsoleOutput("");
        } else {
          setConsoleOutput(`❌ Submission failed: ${displayMsg}`);
        }
        if (isInteractiveMode) {
          setInteractiveRunning(false);
          setInteractiveVerdict(null);
          setInteractiveLog("");
          setInteractiveError({ title: displayTitle, message: displayMsg });
        }
        return;
      }

      const result = data.data || data;
      const passed = result.passed_tests ?? 0;
      const total = result.total_tests ?? 0;
      const status = result.status || "";

      // Build summary header
      let header = "";
      if (result.compilation_error) {
        setConsoleStatus("ce");
        header = `🔴 Compilation Error\n`;
      } else if (result.timed_out) {
        setConsoleStatus("tle");
        header = `⏱️  Time Limit Exceeded\n`;
      } else if (passed === total && total > 0) {
        if (result.is_overdue) {
          setConsoleStatus("warning");
          header = `⚠️ ${passed} / ${total} test cases passed  —  ACCEPTED (Overdue: 0 pts awarded)\n`;
        } else {
          setConsoleStatus("success");
          header = `✅ ${passed} / ${total} test cases passed  —  ACCEPTED\n`;
        }
      } else if (passed > 0) {
        setConsoleStatus("warning");
        header = `⚠️ ${passed} / ${total} test cases passed  —  PARTIALLY ACCEPTED\n`;
      } else {
        setConsoleStatus("error");
        header = `❌ ${passed} / ${total} test cases passed  —  WRONG ANSWER\n`;
      }

      const scoreVal = result.marks_obtained ?? result.marks ?? result.score ?? 0;
      const totalMarksVal = result.total_marks ?? taskData?.points ?? 100;
      const scoreLine = `Marks: ${scoreVal} / ${totalMarksVal} pts  (${result.percentage ?? 0}%)\n`;
      const timeLine = result.execution_time_ms != null ? `Execution Time: ${result.execution_time_ms}ms\n` : "";

      // Per-test-case breakdown
      const tcLines = (result.test_results || []).map((tc) => {
        const isHidden = tc.is_hidden === true || tc.is_hidden === 1 || String(tc.is_hidden).toLowerCase() === 'true' || tc.isHidden === true || String(tc.isHidden) === 'true';
        const icon = tc.passed ? "✅" : tc.timed_out ? "⏱️" : tc.not_evaluated ? "⏭️" : "❌";
        let line = `  ${icon} Test ${tc.test_case_number}${isHidden ? " [Hidden]" : ""}${
          tc.passed ? " PASS" : tc.not_evaluated ? " Not evaluated" : tc.timed_out ? " TLE" : " FAIL"
        }`;
        if (!isHidden && !tc.passed && !tc.not_evaluated && tc.actual_output !== undefined) {
          line += `\n     Expected: ${String(tc.expected_output ?? "").trim() || "(empty)"}\n     Got:      ${String(tc.actual_output ?? "").trim() || "(empty)"}`;
          if (tc.stderr && tc.stderr.trim()) line += `\n     Stderr:   ${tc.stderr.trim().slice(0, 200)}`;
        }
        return line;
      });

      if (isLeetCodeMode) {
        setConsoleTab("lc_result");
        const passedCnt = result.passed_count ?? result.passed_tests ?? 0;
        const totalCnt = result.total_count ?? result.total_tests ?? 0;
        const verdictLabel = result.verdict || (result.status === "accepted" ? "Accepted" : "Wrong Answer");
        setLcResult({
          isSubmit: true,
          verdict: verdictLabel,
          allPassed: verdictLabel === "Accepted",
          passedCount: passedCnt,
          totalCount: totalCnt,
          runtimeMs: result.runtime_ms ?? result.execution_time_ms ?? 0,
          memoryKb: result.memory_kb ?? null,
          formattedError: result.formattedError || null,
          failedCase: result.failedCase || null,
          results: result.failedCase && !result.failedCase.isSecret
            ? [{
                passed: false,
                input: result.failedCase.input,
                actualOutput: result.failedCase.actualOutput,
                expectedOutput: result.failedCase.expectedOutput,
              }]
            : [],
        });
        setConsoleStatus(verdictLabel === "Accepted" ? "success" : result.compilation_error ? "ce" : result.timed_out ? "tle" : "error");
        loadSubmissions();
      } else if (isInteractiveMode) {
        setInteractiveRunning(false);
        if (result.is_interactive_graded) {
          setInteractiveLog("");
          if (result.compilation_error) {
            setInteractiveVerdict(null);
            setInteractiveError({ title: "Compile Error", message: result.formattedError || "Compilation failed. Fix syntax errors and try again." });
          } else {
            setInteractiveError(null);
            const summaryLine = `${passed} / ${total} test cases passed — Marks: ${scoreVal} / ${totalMarksVal} pts${result.is_overdue ? " (Overdue: 0 pts)" : ""}`;
            if (passed === total && total > 0) {
              setInteractiveVerdict({
                verdict: result.is_overdue ? "Accepted (Overdue — 0 pts)" : "Accepted",
                summary: summaryLine,
              });
            } else {
              const firstFail = (result.test_results || []).find((tc) => !tc.passed && !tc.not_evaluated);
              const isHiddenFail = Boolean(firstFail?.is_hidden);
              setInteractiveVerdict({
                verdict: result.timed_out ? "Time Limit Exceeded" : (firstFail?.reason || "Wrong Answer"),
                summary: summaryLine,
                hiddenFailed: isHiddenFail,
                failedCase: !isHiddenFail && firstFail ? {
                  input: firstFail.input ?? "",
                  actualOutput: firstFail.actual_output ?? "",
                  expectedOutput: firstFail.expected_output ?? "",
                  stderr: firstFail.stderr ?? "",
                } : null,
              });
            }
          }
        } else if (result.compilation_error) {
          setInteractiveError({ title: "Compile Error", message: result.formattedError || "Compilation failed. Fix syntax errors and try again." });
        } else if (result.timed_out) {
          setInteractiveError({ title: "Time Limit Exceeded", message: "Your code took too long to execute." });
        } else if (passed === total && total > 0) {
          setInteractiveVerdict({ verdict: "Accepted", expectedOutput: null, errorDetail: null });
        } else {
          setInteractiveVerdict({
            verdict: "Wrong Answer",
            expectedOutput: null,
            errorDetail: "Your program exited with an error during submission.",
          });
        }
      } else {
        setConsoleTab("output");
        const statusLower = String(result.status || "").toLowerCase();
        const firstErrCase = (result.test_results || []).find((tc) => !tc.passed && !tc.is_hidden && tc.stderr && tc.stderr.trim());
        if (result.compilation_error || statusLower === "compilation_error") {
          setRunResult({
            verdict: "Compile Error",
            isError: true,
            errorText: result.formattedError || result.compile_error || result.stderr || firstErrCase?.stderr || "Compilation failed. Please check your syntax.",
          });
          setConsoleOutput("");
        } else if (result.timed_out || statusLower === "time_limit_exceeded") {
          setRunResult({
            verdict: "Time Limit Exceeded",
            isError: true,
            errorText: result.formattedError || "Your code exceeded the execution time limit.",
          });
          setConsoleOutput("");
        } else if (statusLower === "runtime_error") {
          setRunResult({
            verdict: "Runtime Error",
            isError: true,
            errorText: result.formattedError || firstErrCase?.stderr || result.stderr || "Your program exited with a runtime error.",
          });
          setConsoleOutput("");
        } else {
          setConsoleOutput(
            [header, scoreLine, timeLine, "\nTest Cases:", ...tcLines].filter(Boolean).join("\n")
          );
        }
      }

      // Lock task: Batch tasks strictly lock after 1 submission; practice problems allow unlimited attempts
      if (isBatch) {
        setHasSubmitted(true);
        setTaskData(prev => prev ? { ...prev, retakeAvailable: false } : prev);
        clearStoredProctorStrikes();
        proctorViolationsRef.current = 0;
      } else {
        setHasSubmitted(false);
        // Reset Practice Arena strikes after each successful manual submission, before the next attempt
        clearStoredProctorStrikes();
        proctorViolationsRef.current = 0;
      }
      // Immediately inject current submission result so the submissions tab is populated without delay
      if (isBatch && result) {
        const resStatus = String(result.status || 'submitted').toLowerCase();
        const immediateVerdict = (resStatus === 'accepted' || resStatus === 'passed')
          ? 'Accepted'
          : resStatus === 'compilation_error'
          ? 'Compile Error'
          : resStatus === 'time_limit_exceeded'
          ? 'Time Limit Exceeded'
          : resStatus === 'runtime_error'
          ? 'Runtime Error'
          : 'Wrong Answer';
        const currentBatchSub = {
          id: result.submission?.id || Date.now(),
          status: resStatus,
          verdict: immediateVerdict,
          marks: result.marks ?? result.score ?? 0,
          score: result.marks ?? result.score ?? 0,
          percentage: result.percentage ?? 0,
          passed_test_cases: result.passed_tests ?? 0,
          total_test_cases: result.total_tests ?? (taskData?.testCases?.length || 1),
          language: selectedLang || taskData?.language || 'Java',
          submitted_at: new Date().toISOString(),
          attempt_number: result.attempts_used || 1,
          is_retake: Boolean(isRetakeActive),
          feedback: `${result.status === 'accepted' ? 'Passed' : 'Failed'}: Passed ${result.passed_tests ?? 0}/${result.total_tests ?? 1} test cases (${result.percentage ?? 0}%) - Score: ${result.score ?? 0}/${taskData?.points || 100} pts`,
        };
        setSubmissions([currentBatchSub]);
      }

      setActiveTab("submissions");
      loadSubmissions();

      // Dispatch global events to update dashboard & practice problems progress bars
      window.dispatchEvent(new CustomEvent("codeSubmitted", { detail: result }));
      window.dispatchEvent(new Event("codeSubmitted"));
      window.dispatchEvent(new Event(EVENTS.CODING_UPDATED));
      window.dispatchEvent(new Event("portal_coding_updated"));
    } catch (err) {
      setConsoleStatus("error");
      const msg = err?.message || "Network error during submission.";
      setConsoleOutput(`❌ Network error: ${msg}`);
      if (isInteractiveMode) {
        setInteractiveRunning(false);
        setInteractiveVerdict(null);
        setInteractiveLog("");
        setInteractiveError({ title: "Network Error", message: msg });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const loadSubmissions = async () => {
    setSubmissionsLoading(true);
    try {
      if (isBatch) {
        // Batch Tasks store submissions in task_submissions via the batch tasks detail endpoint
        const targetTaskId = taskData?.id || String(taskId || '').replace(/[^0-9]/g, '') || taskId;
        let batchSubmissions = [];

        try {
          const res = await fetch(`${API_BASE}/batches/tasks/detail/${targetTaskId}`, { headers: getAuthHeaders() });
          const data = await res.json();
          if (res.ok && data?.success && data?.data) {
            const t = data.data;
            const subs = Array.isArray(t.submissions) ? t.submissions : (t.submission ? [t.submission] : []);
            batchSubmissions = subs.map((sub, idx) => {
              const rawScore = sub.score ?? sub.marks_obtained ?? 0;
              const maxPts = taskData?.points || 100;
              return {
                id: sub.id,
                status: (sub.status || '').toLowerCase(),
                verdict: sub.verdict || null,
                marks: rawScore,
                score: rawScore,
                percentage: sub.percentage ?? (maxPts > 0 ? Math.round((rawScore / maxPts) * 100) : (sub.status === 'Passed' ? 100 : 0)),
                passed_test_cases: sub.status === 'Passed' ? (taskData?.testCases?.length || 1) : 0,
                total_test_cases: taskData?.testCases?.length || 1,
                language: taskData?.language || 'Java',
                submitted_at: sub.submitted_at,
                attempt_number: sub.attempt_number || (idx + 1),
                is_retake: Boolean(sub.is_retake),
                feedback: sub.feedback,
                instructor_feedback: sub.instructor_feedback || null,
                instructor_feedback_by: sub.instructor_feedback_by || sub.feedback_by || null,
                instructor_feedback_at: sub.instructor_feedback_at || sub.feedback_at || null,
              };
            });
          }
        } catch (err) {
          console.warn("[loadSubmissions] Failed fetching batch task submissions:", err);
        }

        // Fallback to taskData?.submissions if detail fetch returned empty
        if (batchSubmissions.length === 0 && Array.isArray(taskData?.submissions) && taskData.submissions.length > 0) {
          batchSubmissions = taskData.submissions.map((sub, idx) => {
            const rawScore = sub.score ?? sub.marks_obtained ?? 0;
            const maxPts = taskData.points || 100;
            return {
              id: sub.id,
              status: (sub.status || '').toLowerCase(),
              verdict: sub.verdict || null,
              marks: rawScore,
              score: rawScore,
              percentage: sub.percentage ?? (maxPts > 0 ? Math.round((rawScore / maxPts) * 100) : (sub.status === 'Passed' ? 100 : 0)),
              passed_test_cases: sub.status === 'Passed' ? (taskData.testCases?.length || 1) : 0,
              total_test_cases: taskData.testCases?.length || 1,
              language: taskData.language || 'Java',
              submitted_at: sub.submitted_at,
              attempt_number: sub.attempt_number || (idx + 1),
              is_retake: Boolean(sub.is_retake),
              feedback: sub.feedback,
            };
          });
        }

        setSubmissions(batchSubmissions);
        const isRetake = Boolean(taskData?.retakeAvailable || isRetakeActive);
        if (isRetake) {
          setHasSubmitted(false);
        } else if (batchSubmissions.length > 0 || taskData?.alreadySubmitted) {
          setHasSubmitted(true);
        }
      } else {
        // Practice Problems store submissions in coding_submissions
        const res = await fetch(`${API_BASE}/code/submissions/my`, { headers: getAuthHeaders() });
        const data = await res.json();
        if (res.ok && data?.data?.submissions) {
          const problemId = String(taskData?.id || "");
          const matched = data.data.submissions.filter((s) => String(s.problem_id) === problemId);
          setSubmissions(matched);
          setHasSubmitted(false);
        }
      }
    } catch { /* ignore */ } finally {
      setSubmissionsLoading(false);
    }
  };

  useEffect(() => {
    if (taskData?.id) loadSubmissions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskData?.id, activeTab]);

  
  const submitRef = useRef(null);
  useEffect(() => {
    submitRef.current = handleSubmit;
  });

  useEffect(() => {
    if (!isLeetCodeMode) return;
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key === "'") {
        e.preventDefault();
        handleRun();
      } else if (e.key === "Enter") {
        e.preventDefault();
        submitRef.current?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLeetCodeMode, lcAllCases, selectedLang, code, hasValidLcSignature]);

  const testCasesList = taskData?.testCases || taskData?.test_cases || [];

  return (
    <div className="student-page-inner student-page-inner--coding">
      <div className={`coding-platform-container ${isFullscreen ? 'is-fullscreen' : ''}`}>
        {notFound && (
          <div className="cp-not-found" style={{ padding: "40px 24px", textAlign: "center" }}>
            <h2 style={{ marginBottom: "10px", fontSize: "18px" }}>Problem not found</h2>
            <p style={{ color: "#64748b", marginBottom: "16px" }}>
              This task or problem is not available. It may have been deleted.
            </p>
            <Link to={isMentorView ? "/mentor/batches" : (isBatchCoursework ? (batchSlug ? `/student/batches/${batchSlug}` : (taskData?.batch_id ? `/student/batches/batch-${taskData.batch_id}` : "/student/batches")) : "/student/practice")} className="cp-back-btn">
              {isMentorView ? "← Back to Batches" : (isBatchCoursework ? "← Back to My Batches" : "← Back to Practice")}
            </Link>
          </div>
        )}
        {!notFound && (
        <>
        {/* IDE Header */}
        <div className="cp-header">
          <div className="cp-header-left">
            <button 
              type="button" 
              onClick={() => {
                if (isProctoredSession && !hasSubmitted) {
                  setProctorConfirmModal({
                    title: isBatchCoursework ? "Leave Proctored Coursework?" : "Leave Proctored Practice?",
                    message: isBatchCoursework
                      ? "Leaving this page will exit the proctored coursework environment. Are you sure you want to return to My Batches?"
                      : "Leaving this page will exit the proctored practice arena. Are you sure you want to return to Practice?",
                    isDanger: true,
                    onConfirm: () => {
                      setProctorConfirmModal(null);
                      proctorArmedRef.current = false;
                      clearStoredProctorStrikes();
                      proctorViolationsRef.current = 0;
                      if (document.fullscreenElement) {
                        document.exitFullscreen?.().catch(() => {});
                      }
                      if (isBatchCoursework) {
                        navigate(batchSlug ? `/student/batches/${batchSlug}` : (taskData?.batch_id ? `/student/batches/batch-${taskData.batch_id}` : '/student/batches'));
                      } else if (window.history.length > 2) {
                        navigate(-1);
                      } else {
                        navigate('/student/practice');
                      }
                    }
                  });
                  return;
                }
                proctorArmedRef.current = false;
                clearStoredProctorStrikes();
                proctorViolationsRef.current = 0;
                if (document.fullscreenElement) {
                  document.exitFullscreen?.().catch(() => {});
                }
                if (isMentorView) {
                  navigate('/mentor/batches');
                } else if (isBatchCoursework) {
                  navigate(batchSlug ? `/student/batches/${batchSlug}` : (taskData?.batch_id ? `/student/batches/batch-${taskData.batch_id}` : '/student/batches'));
                } else {
                  const backPlanId = taskData?.studyPlanId ?? taskData?.study_plan_id;
                  if (backPlanId) {
                    navigate(`/student/practice/plan/${backPlanId}`);
                  } else {
                    navigate('/student/practice', { state: { viewMode: 'problems' } });
                  }
                }
              }} 
              className="cp-back-btn"
              title={isMentorView ? "Back to Batches" : (isBatchCoursework ? "Back to Coursework" : "Back to Problems")}
            >
              <ArrowLeft size={15} />
              <span>{isMentorView ? "Batches" : (isBatchCoursework ? "Coursework" : "Problems")}</span>
            </button>

            <div className="cp-header-divider" />

            <div className="cp-task-title-group">
              <h1 className="cp-task-title">
                {taskData?.title || (taskId ? `Task ${taskId.toUpperCase()}` : "Coding Problem")}
              </h1>
            </div>

            {(!isBatchCoursework || batchTasksList.length > 1) && (
              <div className="cp-header-nav-group">
                <button 
                  type="button"
                  className="cp-nav-btn" 
                  onClick={handlePrevNavigation}
                  disabled={!canNavigatePrev}
                  title={canNavigatePrev ? "Previous Task" : "No Previous Task"}
                  style={!canNavigatePrev ? { opacity: 0.4, cursor: "not-allowed" } : {}}
                >
                  <ChevronLeft size={14} />
                </button>
                <button 
                  type="button"
                  className="cp-nav-btn" 
                  onClick={handleNextNavigation}
                  disabled={!canNavigateNext}
                  title={canNavigateNext ? "Next Task" : "No Next Task"}
                  style={!canNavigateNext ? { opacity: 0.4, cursor: "not-allowed" } : {}}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
          
          <div className="cp-header-right">
            <StudentCpSelect
              value={selectedLang}
              options={
                isLanguageLocked
                  ? ALL_LANGUAGE_OPTIONS.filter((o) => o.value === assignedLangKey).map((o) => ({
                      ...o,
                      label: `${o.label} (Assigned)`,
                    }))
                  : ALL_LANGUAGE_OPTIONS
              }
              onChange={handleLanguageChange}
              disabled={isLanguageLocked}
              disabledTooltip={`Language is strictly locked to ${taskData?.language || 'assigned language'} for this task.`}
            />
            
            <button
              type="button"
              className={`cp-run-btn ${!isModuleActive("codingCompiler") || isCompilerLocked ? 'cp-btn--off' : ''}`}
              onClick={handleRun}
              disabled={!isModuleActive("codingCompiler") || isRunning || isSubmitting || isCompilerLocked}
              title={
                (hasSubmitted && !isRetakeActive)
                  ? (isBatch 
                      ? "This batch task has been submitted. Compiler execution is locked." 
                      : "Maximum submission limit reached (3/3 attempts used).")
                  : (!isModuleActive("codingCompiler") ? "Code execution is currently disabled by administrator" : "Run Code")
              }
              style={(!isModuleActive("codingCompiler") || isCompilerLocked) ? { opacity: 0.55, cursor: "not-allowed" } : {}}
            >
              {(hasSubmitted && !isRetakeActive) ? (
                <span>Run (Locked)</span>
              ) : isRunning ? (
                <span>Running...</span>
              ) : (
                <><Play size={13} fill="currentColor" /> <span>{isModuleActive("codingCompiler") ? "Run" : "Run (Off)"}</span></>
              )}
            </button>
            
            <button
              type="button"
              className={`cp-submit-btn ${!isModuleActive("codingCompiler") || isCompilerLocked ? 'cp-btn--off' : ''}`}
              onClick={() => handleSubmit()}
              disabled={!isModuleActive("codingCompiler") || isSubmitting || isRunning || isCompilerLocked}
              title={
                isRetakeActive
                  ? "Submit Code (Retake Attempt - 1 attempt remaining)"
                  : isCompilerLocked
                  ? "This batch task has already been submitted. Reattempts are strictly disabled."
                  : (!isModuleActive("codingCompiler") 
                      ? "Code submission is currently disabled by administrator" 
                      : isTaskExpired
                      ? "Overdue: You can submit this task, but 0 points will be awarded."
                      : (isBatch 
                          ? "Submit Batch Task (Single Attempt Allowed)" 
                          : "Submit Code"))
              }
              style={(!isModuleActive("codingCompiler") || isCompilerLocked) ? { opacity: 0.55, cursor: "not-allowed" } : {}}
            >
              {isMentorView ? (
                isSubmitting ? (
                  <span>Testing...</span>
                ) : (
                  <><CheckCircle2 size={14} /> <span>Test Solution</span></>
                )
              ) : isRetakeActive ? (
                <><CheckCircle2 size={14} /> <span>Submit</span></>
              ) : isCompilerLocked ? (
                <><CheckCircle2 size={14} /> <span>Submitted (Locked)</span></>
              ) : isSubmitting ? (
                <span>Evaluating...</span>
              ) : isTaskExpired ? (
                <><CheckCircle2 size={14} /> <span>Submit Overdue (0 pts)</span></>
              ) : (
                <><CheckCircle2 size={14} /> <span>{isModuleActive("codingCompiler") ? (isBatch ? "Submit Task" : "Submit") : "Submit (Off)"}</span></>
              )}
            </button>

            {isMentorView ? (
              <div
                className="cp-proctor-live-badge"
                style={{ background: "#eef2ff", borderColor: "#c7d2fe", color: "#4338ca" }}
                title="Mentor preview mode: proctoring is disabled, copy-paste is enabled, and running tests will not record a student submission."
              >
                <span>Mentor Preview (Unlocked)</span>
              </div>
            ) : isProctoredSession ? (
              <div className="cp-proctor-live-badge" title="This task is actively proctored. Exiting full-screen or switching tabs will immediately end your task.">
                <span className="cp-proctor-live-pulse" />
                <span>{isBatchCoursework ? "Proctored Task (Anti-Cheat Active)" : "Proctored Practice (Anti-Cheat Active)"}</span>
              </div>
            ) : (allowCopyPaste || disableProctoring) && !isLocalhost ? (
              <div
                className="cp-proctor-live-badge"
                style={{ background: "#ecfdf5", borderColor: "#6ee7b7", color: "#047857" }}
                title="An administrator has granted special task permissions for your account."
              >
                <span>
                  {disableProctoring && allowCopyPaste
                    ? "Admin Exception: Proctoring Off & Copy-Paste On"
                    : disableProctoring
                    ? "Admin Exception: Proctoring Off"
                    : "Admin Exception: Copy-Paste Allowed"}
                </span>
              </div>
            ) : null}

            <div className="cp-header-divider" />

            <button
              type="button"
              className="cp-fs-toggle-btn"
              onClick={handleToggleFullscreenClick}
              title={isFullscreen ? (isProctoredSession && !hasSubmitted ? "Locked Full-Screen (Exiting Ends Task)" : "Exit Full Screen") : "Full Screen"}
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>

            {user?.name && (
              <div className="cp-user-menu-wrap" ref={userMenuRef}>
                <button
                  type="button"
                  className={`cp-user-profile-btn ${userMenuOpen ? "active" : ""}`}
                  onClick={() => setUserMenuOpen((v) => !v)}
                  title={`${user.name} • Student Account (${user.email || "TrainX"})`}
                  aria-expanded={userMenuOpen}
                >
                  <div className="cp-user-avatar">
                    {getInitials(user.name)}
                  </div>
                  <div className="cp-user-meta">
                    <span className="cp-user-name">{user.name}</span>
                    <span className="cp-user-role">STUDENT</span>
                  </div>
                  <ChevronDown size={14} className={`cp-user-chevron ${userMenuOpen ? "rotated" : ""}`} />
                </button>

                {userMenuOpen && (
                  <div className="cp-user-dropdown-popover">
                    <div className="cp-user-popover-header">
                      <div className="cp-popover-avatar">
                        {getInitials(user.name)}
                      </div>
                      <div className="cp-popover-user-info">
                        <div className="cp-popover-name">{user.name}</div>
                        <div className="cp-popover-email">{user.email || "student@trainx.internal"}</div>
                        <span className="cp-popover-role-pill">
                          <CheckCircle2 size={11} /> Verified Student
                        </span>
                      </div>
                    </div>

                    <div className="cp-popover-divider" />

                    <div className="cp-popover-actions">
                      <button
                        type="button"
                        className="cp-popover-action-item"
                        onClick={() => {
                          setUserMenuOpen(false);
                          const profileRoute = isMentorView ? "/mentor/profile" : "/student/profile";
                          if (isProctoredSession && !hasSubmitted) {
                            if (window.confirm("You are currently inside a proctored session. Navigating away may mark your attempt as finished. Are you sure you want to view profile?")) {
                              navigate(profileRoute);
                            }
                          } else {
                            navigate(profileRoute);
                          }
                        }}
                      >
                        <User size={15} />
                        <span>{isMentorView ? "View Mentor Profile" : "View Student Profile"}</span>
                      </button>

                      <div className="cp-popover-divider" />

                      <button
                        type="button"
                        className="cp-popover-action-item cp-popover-action-item--danger"
                        onClick={() => {
                          setUserMenuOpen(false);
                          if (isProctoredSession && !hasSubmitted) {
                            if (!window.confirm("You have an active proctored task. Signing out will terminate the session. Proceed to sign out?")) {
                              return;
                            }
                          }
                          sessionStorage.clear();
                          localStorage.removeItem("token");
                          localStorage.removeItem("user");
                          navigate("/login");
                        }}
                      >
                        <LogOut size={15} />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile Segmented View Switcher */}
        <div className="cp-mobile-tab-bar">
          <button
            type="button"
            className={`cp-mobile-tab ${mobileView === 'problem' ? 'active' : ''}`}
            onClick={() => setMobileView('problem')}
          >
            <FileText size={15} /> Problem Statement
          </button>
          <button
            type="button"
            className={`cp-mobile-tab ${mobileView === 'code' ? 'active' : ''}`}
            onClick={() => setMobileView('code')}
          >
            <Code2 size={15} /> Code & Console
          </button>
        </div>

        {/* Split Workspace */}
        <div className="cp-workspace">
          {/* Left Pane: Description */}
          <div className={`cp-problem-pane ${mobileView === 'problem' ? 'cp-pane-mobile-active' : 'cp-pane-mobile-hidden'}`}>
            <div className="cp-pane-tabs">
              <div 
                className={`cp-pane-tab ${activeTab === 'description' ? 'active' : ''}`}
                onClick={() => setActiveTab('description')}
              >
                <FileText size={15} /> Description
              </div>
              <div 
                className={`cp-pane-tab ${activeTab === 'submissions' ? 'active' : ''}`}
                onClick={() => setActiveTab('submissions')}
              >
                <Check size={15} /> Submissions
              </div>
            </div>

            <div className="cp-problem-content">
              {loading ? (
                <div style={{ padding: "30px", color: "#64748b", textAlign: "center" }}>
                  Loading problem statement...
                </div>
              ) : activeTab === 'description' ? (
                <>
                  <div className="cp-problem-header">
                    <h2 className="cp-problem-main-title">
                      {taskData?.title || "Problem Description"}
                    </h2>
                    <div className="cp-problem-meta-row">
                      {(() => {
                        const diffStr = String(taskData?.difficulty || taskData?.level || "Easy").toUpperCase();
                        const cls = diffStr.includes("HARD") ? "cp-badge-hard" : diffStr.includes("MED") ? "cp-badge-med" : "cp-badge-easy";
                        const label = diffStr.includes("HARD") ? "Hard" : diffStr.includes("MED") ? "Medium" : "Easy";
                        return <span className={`cp-task-badge ${cls}`}>{label}</span>;
                      })()}
                      <span className="cp-meta-pill">Score: {taskData?.points || 100} pts</span>
                      {taskData?.topic && <span className="cp-meta-pill">{taskData.topic}</span>}
                    </div>
                  </div>

                  <div className="cp-problem-desc">
                    {isLeetCodeMode ? (
                      <div
                        style={{ lineHeight: 1.65 }}
                        dangerouslySetInnerHTML={{
                          __html: renderInlineMarkdown(
                            taskData?.description || taskData?.desc || "Write a clean and optimized solution to solve this problem statement."
                          ).replace(/\n/g, "<br/>"),
                        }}
                      />
                    ) : (
                      <p style={{ whiteSpace: "pre-wrap" }}>
                        {taskData?.description || taskData?.desc || "Write a clean and optimized solution to solve this problem statement."}
                      </p>
                    )}
                  </div>
                  
                  <div className="cp-examples-container">
                    <h4 className="cp-examples-title">{isLeetCodeMode ? "Examples" : "Sample Test Cases"}</h4>
                    {(() => {
                      const parsedExamples = Array.isArray(parseJsonSafe(taskData?.examples_list, null))
                        ? parseJsonSafe(taskData?.examples_list, [])
                        : [];
                      const publicTestCases = Array.isArray(testCasesList)
                        ? testCasesList.filter(tc => tc && !(tc.is_hidden === true || tc.is_hidden === 1 || String(tc.is_hidden).toLowerCase() === 'true' || tc.isHidden === true || String(tc.isHidden) === 'true'))
                        : [];
                      const fallbackSample = (taskData?.sample_input || taskData?.sample_output)
                        ? [{ input: taskData?.sample_input || "", output: taskData?.sample_output || "" }]
                        : [];

                      if (isLeetCodeMode && parsedExamples.length > 0) {
                        return parsedExamples.map((ex, idx) => (
                          <div key={idx} className="cp-example-card">
                            <div className="cp-example-header">Example {idx + 1}</div>
                            <div className="cp-example-body">
                              {ex.input && (
                                <div className="cp-example-row">
                                  <span className="cp-example-key">Input:</span>
                                  <span className="cp-example-code">{ex.input}</span>
                                </div>
                              )}
                              {ex.output && (
                                <div className="cp-example-row">
                                  <span className="cp-example-key">Output:</span>
                                  <span className="cp-example-code">{ex.output}</span>
                                </div>
                              )}
                              {ex.explanation && (
                                <div className="cp-example-row">
                                  <span className="cp-example-key">Explanation:</span>
                                  <span dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(ex.explanation) }} />
                                </div>
                              )}
                            </div>
                          </div>
                        ));
                      }

                      if (publicTestCases.length > 0) {
                        return publicTestCases.map((tc, idx) => (
                          <div key={idx} className="cp-example-card">
                            <div className="cp-example-header">Example {idx + 1}</div>
                            <div className="cp-example-body">
                              {tc.input && (
                                <div className="cp-example-row">
                                  <span className="cp-example-key">Input:</span>
                                  <span className="cp-example-code">{tc.input}</span>
                                </div>
                              )}
                              {(tc.expected_output || tc.expectedOutput || tc.output) && (
                                <div className="cp-example-row">
                                  <span className="cp-example-key">Output:</span>
                                  <span className="cp-example-code">{tc.expected_output || tc.expectedOutput || tc.output}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        ));
                      }

                      const exampleList = parsedExamples.length > 0 ? parsedExamples : fallbackSample;
                      if (exampleList.length > 0) {
                        return exampleList.map((ex, idx) => (
                          <div key={idx} className="cp-example-card">
                            <div className="cp-example-header">Sample {idx + 1}</div>
                            <div className="cp-example-body">
                              {ex.input && (
                                <div className="cp-example-row">
                                  <span className="cp-example-key">Input:</span>
                                  <span className="cp-example-code">{ex.input}</span>
                                </div>
                              )}
                              {ex.output && (
                                <div className="cp-example-row">
                                  <span className="cp-example-key">Output:</span>
                                  <span className="cp-example-code">{ex.output}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        ));
                      }

                      return (
                        <p className="cp-no-examples">
                          No sample test cases specified for this task.
                        </p>
                      );
                    })()}
                  </div>

                  {isLeetCodeMode && (() => {
                    const cList = parseJsonSafe(taskData?.constraints_list, []);
                    const hList = parseJsonSafe(taskData?.hints, []);
                    return (
                      <>
                        {Array.isArray(cList) && cList.length > 0 && (
                          <div className="cp-examples-container">
                            <h4 className="cp-examples-title">Constraints</h4>
                            <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "13px", color: "#334155", display: "flex", flexDirection: "column", gap: "6px" }}>
                              {cList.map((c, i) => (
                                <li key={i} dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(c) }} />
                              ))}
                            </ul>
                          </div>
                        )}
                        {Array.isArray(hList) && hList.length > 0 && (
                          <div className="cp-examples-container">
                            <h4 className="cp-examples-title">Hints</h4>
                            <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px", color: "#475569" }}>
                              {hList.map((h, i) => (
                                <div key={i} className="cp-example-card" style={{ padding: "8px 12px" }}>
                                  <strong>Hint {i + 1}: </strong>
                                  <span dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(h) }} />
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {taskData?.deadline && (
                    <div className="cp-deadline-notice" style={isTaskExpired ? { background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b' } : {}}>
                      <span className="cp-deadline-label">{isTaskExpired ? 'Deadline (Overdue):' : 'Submission Deadline:'}</span>
                      <span className="cp-deadline-val">{taskData.deadline} {isTaskExpired && '(0 pts for late submission)'}</span>
                    </div>
                  )}
                </>
              ) : (
                /* ─── Submissions Tab ──────────────────────────────── */
                submissionsLoading ? (
                  <div style={{ padding: "30px", textAlign: "center", color: "#64748b" }}>Loading submissions...</div>
                ) : submissions.length === 0 ? (
                  <div className="cp-no-submissions">
                    <CheckCircle2 size={32} className="cp-no-submissions-icon" />
                    <p>No previous submissions for this problem.</p>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "4px 0" }}>
                    {submissions.map((s, i) => {
                      const rawVerdict = s.verdict ? String(s.verdict).trim() : null;
                      const isAccepted = rawVerdict
                        ? rawVerdict === "Accepted"
                        : (s.status === "accepted" || s.status === "passed");
                      const isPartial = !rawVerdict && (s.status === "partial" || (!isAccepted && (s.passed_test_cases ?? 0) > 0));
                      const isCompileErr = rawVerdict ? /compil/i.test(rawVerdict) : s.status === "compilation_error";
                      const isTle = rawVerdict ? /time limit/i.test(rawVerdict) : s.status === "time_limit_exceeded";
                      const statusColor = isAccepted ? "#16a34a" : isPartial ? "#d97706" : isCompileErr ? "#9333ea" : isTle ? "#d97706" : "#dc2626";
                      const statusBg = isAccepted ? "#dcfce7" : isPartial ? "#fef3c7" : isCompileErr ? "#f3e8ff" : isTle ? "#fef3c7" : "#fee2e2";
                      const statusLabel = rawVerdict
                        ? rawVerdict
                        : (isAccepted ? "Accepted" : isPartial ? "Partially Accepted" : isCompileErr ? "Compilation Error" : isTle ? "Time Limit Exceeded" : "Wrong Answer");
                      const marksVal = s.marks_obtained ?? s.marks ?? s.score ?? 0;
                      const attemptNum = submissions.length - i;
                      const hasLegacyInstructorFeedback = Boolean(
                        s.feedback &&
                        (s.feedback_by || !/^(Accepted|Wrong Answer|Partial|Compil(?:e|ation) Error|Runtime Error|Time Limit Exceeded)\b.*Passed\s+\d+\/\d+\s+test\s+cases/i.test(String(s.feedback).trim()))
                      );
                      const reviewFeedbackText = s.instructor_feedback || (hasLegacyInstructorFeedback && !(isInteractiveMode && !s.feedback_by && /test case/i.test(String(s.feedback || ''))) ? s.feedback : "");
                      const reviewFeedbackBy = s.instructor_feedback_by || s.feedback_by || "Instructor / Mentor";
                      const reviewFeedbackAt = s.instructor_feedback_at || s.feedback_at || null;
                      const subKey = s.id || i;
                      const passedCount = Number(s.passed_test_cases ?? 0);
                      const totalCount = Number(s.total_test_cases ?? 0);
                      const execDetails = typeof s.execution_details === "string"
                        ? parseJsonSafe(s.execution_details, null)
                        : (s.execution_details || null);
                      const tcResults = Array.isArray(execDetails?.results)
                        ? execDetails.results
                        : (Array.isArray(s.results) ? s.results : []);
                      const failedCaseReasons = tcResults
                        .filter((tc) => !tc?.passed)
                        .map((tc, idx) => {
                          const label = (tc?.is_hidden || tc?.isHidden) ? `Hidden #${tc?.test_case_number || idx + 1}` : `Case #${tc?.test_case_number || idx + 1}`;
                          const rsn = tc?.failure_reason || tc?.error || (execDetails?.timed_out ? "Time Limit Exceeded" : null);
                          return rsn ? `${label}: ${rsn}` : null;
                        })
                        .filter(Boolean);
                      const rawReason = s.error_message || s.compilation_error || execDetails?.compilation_error || s.feedback || "";
                      const failureReason = totalCount === 0
                        ? (rawReason || "0 test cases ran — No evaluation test cases configured for this problem.")
                        : isCompileErr
                        ? (rawReason || "Compilation Error — Code failed to compile, so test cases could not run.")
                        : isTle
                        ? (rawReason || "Time Limit Exceeded — Execution timed out before finishing all test cases.")
                        : !isAccepted
                        ? (failedCaseReasons.length > 0
                            ? failedCaseReasons.join(" • ")
                            : (rawReason || (execDetails?.timed_out
                                ? "Time Limit Exceeded on a test case."
                                : `${Math.max(1, totalCount - passedCount)} of ${totalCount} test case(s) failed (output mismatch or runtime error).`)))
                        : "";
                      return (
                        <div
                          key={subKey}
                          style={{ border: `1px solid ${isAccepted ? '#bbf7d0' : isPartial ? '#fde68a' : '#e2e8f0'}`, borderRadius: "12px", padding: "14px 16px", background: isAccepted ? "#f0fdf4" : "#ffffff", boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)" }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <span style={{ fontWeight: 700, color: statusColor, background: statusBg, padding: "3px 10px", borderRadius: "999px", fontSize: "11.5px", letterSpacing: "0.02em" }}>
                                {statusLabel}
                              </span>
                              <span
                                style={{
                                  fontSize: "11.5px",
                                  fontWeight: 600,
                                  padding: "3px 9px",
                                  borderRadius: "999px",
                                  background: "#f1f5f9",
                                  color: "#475569",
                                }}
                              >
                                Attempt #{s.attempt_number || attemptNum}
                              </span>
                            </div>
                            <span style={{ fontSize: "12px", fontWeight: 600, color: "#475569" }}>
                              {s.language} &bull; {passedCount}/{totalCount} test cases passed ({totalCount} ran)
                              {s.runtime_ms != null && <> &bull; {s.runtime_ms} ms</>}
                              {s.memory_kb != null && <> &bull; {(s.memory_kb / 1024).toFixed(1)} MB</>}
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", fontSize: "12px", color: "#475569" }}>
                            <span>
                              Score: <strong style={{ color: "#0f172a" }}>{marksVal}</strong> / {taskData?.points || 100} pts ({s.percentage ?? Math.round((marksVal / (taskData?.points || 100)) * 100)}%)
                            </span>
                            {s.submitted_at && (
                              <span style={{ color: "#94a3b8", fontSize: "11.5px" }}>
                                {formatLocalDateTime(s.submitted_at, "")}
                              </span>
                            )}
                          </div>
                          {tcResults.length > 0 && (
                            <div style={{ marginTop: "10px", display: "flex", flexWrap: "wrap", gap: "6px" }}>
                              {tcResults.map((tc, tcIdx) => {
                                const tcPassed = Boolean(tc?.passed);
                                const tcNum = tc?.test_case_number || tcIdx + 1;
                                const isHiddenTc = Boolean(tc?.is_hidden || tc?.isHidden);
                                return (
                                  <span
                                    key={tc?.test_case_id || tcIdx}
                                    title={tc?.error || (tcPassed ? "Passed" : "Failed")}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: "5px",
                                      padding: "4px 10px",
                                      borderRadius: "8px",
                                      fontSize: "11.5px",
                                      fontWeight: 700,
                                      background: tcPassed ? "#dcfce7" : "#fee2e2",
                                      color: tcPassed ? "#15803d" : "#b91c1c",
                                      border: `1px solid ${tcPassed ? "#bbf7d0" : "#fecaca"}`,
                                    }}
                                  >
                                    {tcPassed ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                                    <span>{isHiddenTc ? `Hidden #${tcNum}` : `Case #${tcNum}`}</span>
                                    <span style={{ fontWeight: 600, opacity: 0.9 }}>
                                      {tcPassed ? "Passed" : "Failed"}
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {failureReason && (
                            <div
                              style={{
                                marginTop: "10px",
                                padding: "8px 12px",
                                background: isPartial ? "#fffbeb" : "#fef2f2",
                                borderLeft: `3px solid ${isPartial ? "#d97706" : "#dc2626"}`,
                                borderRadius: "6px",
                                fontSize: "12px",
                                color: isPartial ? "#92400e" : "#991b1b",
                                whiteSpace: "pre-wrap",
                              }}
                            >
                              <strong>Reason: </strong>{failureReason}
                            </div>
                          )}
                          {reviewFeedbackText && (
                            <div style={{ marginTop: "10px", padding: "8px 12px", background: "#f8fafc", borderLeft: "3px solid #6366f1", borderRadius: "6px" }}>
                              <div style={{ fontSize: "11px", fontWeight: 700, color: "#4f46e5", marginBottom: "3px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                <span>{`Feedback (${reviewFeedbackBy})`}</span>
                                {reviewFeedbackAt && <span style={{ fontWeight: 400, color: "#94a3b8" }}>{formatLocalDate(reviewFeedbackAt, "")}</span>}
                              </div>
                              <div style={{ fontSize: "12px", color: "#334155", whiteSpace: "pre-wrap" }}>
                                {reviewFeedbackText}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </div>
          </div>

          {/* Right Pane: Code Editor & Console */}
          <div className={`cp-editor-pane ${mobileView === 'code' ? 'cp-pane-mobile-active' : 'cp-pane-mobile-hidden'}`}>
            {isTaskExpired ? (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '9px 16px',
                background: '#fef2f2',
                borderBottom: '1px solid #fecaca',
                color: '#991b1b',
                fontSize: '13px',
                fontWeight: 600,
              }}>
                <Lock size={15} color="#dc2626" />
                <span>
                  ⚠️ Overdue ({taskData?.deadline || 'Past Due'}) — You can still submit this task, but 0 points will be awarded.
                </span>
              </div>
            ) : isCompilerLocked ? (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '9px 16px',
                background: '#fef2f2',
                borderBottom: '1px solid #fecaca',
                color: '#991b1b',
                fontSize: '13px',
                fontWeight: 600,
              }}>
                <Lock size={15} color="#dc2626" />
                <span>
                  Batch Task Submitted — The compiler is locked. You cannot edit code or submit again.
                </span>
              </div>
            ) : null}
            <div className="cp-editor-area cp-editor-area--monaco">
              <MonacoCodeEditor
                key={`${taskId || 'default'}-${isCompilerLocked ? 'locked' : 'open'}`}
                value={typeof code === "string" ? code : String(code ?? "")}
                onChange={(val) => {
                  if (isCompilerLocked) return;
                  const strVal = typeof val === "string" ? val : (val?.target?.value ?? "");
                  setCode(strVal);
                }}
                language={selectedLang}
                height="100%"
                readOnly={isCompilerLocked}
                preventCopyPaste={!isLocalhost && !allowCopyPaste && !isMentorView}
                options={{
                  fontSize: 13,
                  padding: { top: 12, bottom: 12 },
                  readOnly: isCompilerLocked,
                  contextmenu: isLocalhost || allowCopyPaste || isMentorView,
                  formatOnPaste: false,
                }}
              />
            </div>
            
            <div className="cp-console">
              <div className="cp-console-header">
                <div className="cp-console-title" style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                  {isLeetCodeMode ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Terminal size={14} />
                      <span
                        onClick={() => setConsoleTab("lc_testcase")}
                        style={{ cursor: "pointer", color: consoleTab !== "lc_result" ? "#0f172a" : "#64748b", borderBottom: consoleTab !== "lc_result" ? "2px solid #0f172a" : "2px solid transparent", paddingBottom: "2px" }}
                      >
                        Testcase
                      </span>
                      <span style={{ color: '#cbd5e1', margin: '0 4px' }}>|</span>
                      <span
                        onClick={() => setConsoleTab("lc_result")}
                        style={{ cursor: "pointer", color: consoleTab === "lc_result" ? "#0f172a" : "#64748b", borderBottom: consoleTab === "lc_result" ? "2px solid #0f172a" : "2px solid transparent", paddingBottom: "2px" }}
                      >
                        Test Result
                      </span>
                    </div>
                  ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Terminal size={14} />
                    <span 
                      onClick={() => setConsoleTab("output")} 
                      style={{ cursor: "pointer", color: (isInteractiveMode || consoleTab === "output") ? "#0f172a" : "#64748b", borderBottom: (isInteractiveMode || consoleTab === "output") ? "2px solid #0f172a" : "2px solid transparent", paddingBottom: "2px" }}
                    >
                      Output
                    </span>
                    {!isInteractiveMode && (
                      <>
                        <span style={{ color: '#cbd5e1', margin: '0 4px' }}>|</span>
                        <span 
                          onClick={() => setConsoleTab("input")} 
                          style={{ cursor: "pointer", color: consoleTab === "input" ? "#0f172a" : "#64748b", borderBottom: consoleTab === "input" ? "2px solid #0f172a" : "2px solid transparent", paddingBottom: "2px" }}
                        >
                          Custom Input
                        </span>
                      </>
                    )}
                  </div>
                  )}
                  {consoleStatus === "running" && <span style={{ fontSize: 11, color: "#6366f1", fontWeight: 700 }}>● Running...</span>}
                  {consoleStatus === "success" && <span style={{ fontSize: 11, color: "#16a34a", fontWeight: 700 }}>● Success</span>}
                  {consoleStatus === "error" && <span style={{ fontSize: 11, color: "#dc2626", fontWeight: 700 }}>● Failed</span>}
                  {consoleStatus === "ce" && <span style={{ fontSize: 11, color: "#9333ea", fontWeight: 700 }}>● Compilation Error</span>}
                  {consoleStatus === "tle" && <span style={{ fontSize: 11, color: "#d97706", fontWeight: 700 }}>● Time Limit Exceeded</span>}
                </div>
                <div className="cp-console-actions" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  {isLeetCodeMode && hasValidLcSignature && (
                    <RotateCcw
                      size={14}
                      style={{ cursor: "pointer" }}
                      title="Reset code to starter template"
                      onClick={() => {
                        if (!window.confirm("Reset code to the starter template?")) return;
                        const starterObj = parseJsonSafe(taskData?.starter_code, null);
                        const tpl = (starterObj && starterObj[selectedLang]) || "";
                        setCode(tpl);
                        try { localStorage.setItem(getLcDraftKey(selectedLang), tpl); } catch { /* ignore */ }
                      }}
                    />
                  )}
                  <Layout
                    size={14}
                    style={{ cursor: "pointer" }}
                    onClick={() => {
                      setConsoleOutput("");
                      setConsoleStatus("");
                      setRunResult(null);
                      setLcResult(null);
                      setInteractiveLog("");
                      setInteractiveInput("");
                      setInteractiveVerdict(null);
                      setInteractiveWaitingOutput(false);
                      setInteractiveError(null);
                      interactiveStderrRef.current = "";
                      setInteractiveStatus("");
                      if (interactiveRunning && interactiveSocketRef.current) {
                        interactiveSocketRef.current.emit("code:interactive:stop");
                        setInteractiveRunning(false);
                      }
                    }}
                    title="Clear console"
                  />
                </div>
              </div>
              <div className={`cp-console-output ${!isInteractiveMode && consoleTab === "output" && !consoleOutput && !runResult ? 'empty' : ''}`}
                style={{
                  borderTop: consoleStatus === "success" ? "1.5px solid #16a34a" :
                             consoleStatus === "error" || consoleStatus === "ce" ? "1.5px solid #ef4444" :
                             consoleStatus === "tle" ? "1.5px solid #f59e0b" : undefined,
                  display: 'flex', flexDirection: 'column'
                }}
              >
                {isLeetCodeMode ? (
                  !hasValidLcSignature ? (
                    <div style={{ padding: "12px", borderRadius: "8px", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: "13px", fontWeight: 600 }}>
                      This problem has no function signature configured. Ask your trainer to set it up.
                    </div>
                  ) : consoleTab !== "lc_result" ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px", width: "100%" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        {lcAllCases.map((tc, idx) => (
                          <button
                            key={tc.id}
                            type="button"
                            onClick={() => setLcActiveCaseIdx(idx)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "6px",
                              padding: "4px 10px",
                              borderRadius: "6px",
                              border: lcActiveCaseIdx === idx ? "1.5px solid #4f46e5" : "1px solid #cbd5e1",
                              background: lcActiveCaseIdx === idx ? "#eef2ff" : "#ffffff",
                              color: lcActiveCaseIdx === idx ? "#312e81" : "#334155",
                              fontSize: "12px",
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            <span>Case {idx + 1}</span>
                            {tc.isCustom && (
                              <X
                                size={12}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const cIdx = idx - lcBaseCases.length;
                                  if (cIdx >= 0) {
                                    setLcCustomCases((prev) => prev.filter((_, i) => i !== cIdx));
                                    setLcActiveCaseIdx((prev) => Math.max(0, prev >= idx ? prev - 1 : prev));
                                  }
                                }}
                              />
                            )}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const tpl = lcAllCases[lcActiveCaseIdx] || lcAllCases[0];
                            setLcCustomCases((prev) => [
                              ...prev,
                              { id: `custom-${Date.now()}`, params: { ...(tpl?.params || {}) }, expectedOutput: null, isCustom: true },
                            ]);
                            setLcActiveCaseIdx(lcAllCases.length);
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: "26px",
                            height: "26px",
                            borderRadius: "6px",
                            border: "1px dashed #94a3b8",
                            background: "#ffffff",
                            color: "#475569",
                            cursor: "pointer",
                          }}
                          title="Add custom test case"
                        >
                          <Plus size={14} />
                        </button>
                      </div>

                      {lcAllCases[lcActiveCaseIdx] ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                          {lcSignature.params.map((p) => (
                            <div key={p.name} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                              <label style={{ fontSize: "12px", fontWeight: 600, color: "#64748b", fontFamily: "Consolas, monospace" }}>
                                {p.name} =
                              </label>
                              <textarea
                                rows={1}
                                value={lcAllCases[lcActiveCaseIdx].params?.[p.name] ?? ""}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const baseLen = lcBaseCases.length;
                                  if (lcActiveCaseIdx < baseLen) {
                                    setLcBaseCases((prev) =>
                                      prev.map((c, i) => (i === lcActiveCaseIdx ? { ...c, params: { ...c.params, [p.name]: val } } : c))
                                    );
                                  } else {
                                    const cIdx = lcActiveCaseIdx - baseLen;
                                    setLcCustomCases((prev) =>
                                      prev.map((c, i) => (i === cIdx ? { ...c, params: { ...c.params, [p.name]: val } } : c))
                                    );
                                  }
                                }}
                                style={{
                                  width: "100%",
                                  padding: "7px 10px",
                                  borderRadius: "6px",
                                  border: "1px solid #cbd5e1",
                                  background: "#ffffff",
                                  color: "#0f172a",
                                  fontFamily: "Consolas, monospace",
                                  fontSize: "13px",
                                  resize: "vertical",
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ color: "#64748b", fontSize: "13px" }}>
                          Click + to add a test case.
                        </div>
                      )}
                    </div>
                  ) : isRunning || isSubmitting ? (
                    <div style={{ color: "#64748b", fontSize: "13px" }}>Running test cases...</div>
                  ) : !lcResult ? (
                    <div style={{ color: "#64748b", fontSize: "13px" }}>Run or Submit your code to see test results.</div>
                  ) : lcResult.formattedError ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px", width: "100%" }}>
                      <div style={{ fontSize: "16px", fontWeight: 700, color: lcResult.verdict?.includes("Time") || lcResult.verdict?.includes("Memory") ? "#d97706" : "#dc2626" }}>
                        {lcResult.verdict || "Compile Error"}
                      </div>
                      <pre style={{ margin: 0, padding: "10px 12px", borderRadius: "8px", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontFamily: "Consolas, monospace", fontSize: "12.5px", lineHeight: 1.5, whiteSpace: "pre-wrap", overflowX: "auto" }}>
                        {lcResult.formattedError}
                      </pre>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%" }}>
                      <div style={{ display: "flex", alignItems: "baseline", gap: "12px", flexWrap: "wrap" }}>
                        <span style={{ fontSize: "16px", fontWeight: 700, color: lcResult.allPassed || lcResult.verdict === "Accepted" ? "#16a34a" : "#dc2626" }}>
                          {lcResult.verdict || (lcResult.allPassed ? "Accepted" : "Wrong Answer")}
                        </span>
                        {lcResult.runtimeMs != null && (
                          <span style={{ fontSize: "12.5px", color: "#64748b" }}>Runtime: {lcResult.runtimeMs} ms</span>
                        )}
                        {lcResult.memoryKb != null && (
                          <span style={{ fontSize: "12.5px", color: "#64748b" }}>Memory: {(lcResult.memoryKb / 1024).toFixed(2)} MB</span>
                        )}
                        {lcResult.isSubmit && lcResult.totalCount != null && (
                          <span style={{ fontSize: "12.5px", color: "#475569", fontWeight: 600 }}>
                            {lcResult.passedCount ?? 0} / {lcResult.totalCount} testcases passed
                          </span>
                        )}
                      </div>

                      {lcResult.failedCase?.isSecret && (
                        <div style={{ padding: "8px 12px", borderRadius: "6px", background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: "12.5px", color: "#64748b" }}>
                          Hidden test case details are masked by the instructor.
                        </div>
                      )}

                      {Array.isArray(lcResult.results) && lcResult.results.length > 0 && (
                        <>
                          {!lcResult.isSubmit && (
                            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                              {lcResult.results.map((rc, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => setLcActiveResultIdx(idx)}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "5px",
                                    padding: "4px 10px",
                                    borderRadius: "6px",
                                    border: lcActiveResultIdx === idx ? "1.5px solid #4f46e5" : "1px solid #cbd5e1",
                                    background: lcActiveResultIdx === idx ? "#eef2ff" : "#ffffff",
                                    color: rc.passed ? "#16a34a" : "#dc2626",
                                    fontSize: "12px",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  <span>{rc.passed ? "✓" : "✗"}</span>
                                  <span>Case {idx + 1}</span>
                                </button>
                              ))}
                            </div>
                          )}

                          {(() => {
                            const activeRc = lcResult.results[lcResult.isSubmit ? 0 : lcActiveResultIdx] || lcResult.results[0];
                            if (!activeRc) return null;
                            const parsedIn = parseCaseInputsToParams(activeRc.input, lcSignature.params);
                            return (
                              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                                <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Input</div>
                                {lcSignature.params.map((p) => (
                                  <div key={p.name} style={{ padding: "6px 10px", borderRadius: "6px", background: "#f8fafc", border: "1px solid #e2e8f0", fontFamily: "Consolas, monospace", fontSize: "12.5px" }}>
                                    <span style={{ color: "#64748b" }}>{p.name} = </span>
                                    <span style={{ color: "#0f172a", fontWeight: 600 }}>{parsedIn[p.name] ?? ""}</span>
                                  </div>
                                ))}

                                {activeRc.stdout && (
                                  <>
                                    <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Stdout</div>
                                    <pre style={{ margin: 0, padding: "6px 10px", borderRadius: "6px", background: "#f8fafc", border: "1px solid #e2e8f0", fontFamily: "Consolas, monospace", fontSize: "12.5px", color: "#0f172a" }}>
                                      {activeRc.stdout}
                                    </pre>
                                  </>
                                )}

                                <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Output</div>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 10px", borderRadius: "6px", background: "#f8fafc", border: "1px solid #e2e8f0", fontFamily: "Consolas, monospace", fontSize: "12.5px", color: activeRc.passed ? "#0f172a" : "#dc2626" }}>
                                  <span>{activeRc.actualOutput ?? ""}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(String(activeRc.actualOutput ?? ""));
                                      setLcCopiedKey("out");
                                      setTimeout(() => setLcCopiedKey(null), 1200);
                                    }}
                                    style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b", padding: "2px" }}
                                    title="Copy Output"
                                  >
                                    {lcCopiedKey === "out" ? <Check size={13} color="#16a34a" /> : <Copy size={13} />}
                                  </button>
                                </div>

                                {activeRc.expectedOutput !== null && activeRc.expectedOutput !== undefined && activeRc.expectedOutput !== "" && (
                                  <>
                                    <div style={{ fontSize: "11.5px", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Expected</div>
                                    <div style={{ padding: "6px 10px", borderRadius: "6px", background: "#f8fafc", border: "1px solid #e2e8f0", fontFamily: "Consolas, monospace", fontSize: "12.5px", color: "#16a34a", fontWeight: 600 }}>
                                      {activeRc.expectedOutput}
                                    </div>
                                  </>
                                )}
                              </div>
                            );
                          })()}
                        </>
                      )}
                    </div>
                  )
                ) : !isInteractiveMode && consoleTab === "output" ? (
                  runResult ? (
                    runResult.isError ? (
                      <div style={{ width: '100%' }}>
                        <pre style={{
                          margin: 0,
                          fontFamily: "Consolas, 'Courier New', ui-monospace, SFMono-Regular, Menlo, Monaco, monospace",
                          fontSize: '13px',
                          lineHeight: 1.55,
                          color: '#dc2626',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}>
                          {`ERROR!\n${runResult.errorText}`}
                        </pre>
                        <pre style={{
                          margin: '14px 0 0 0',
                          fontFamily: "Consolas, 'Courier New', ui-monospace, SFMono-Regular, Menlo, Monaco, monospace",
                          fontSize: '13px',
                          lineHeight: 1.55,
                          color: '#94a3b8',
                        }}>
                          === Code Exited With Errors ===
                        </pre>
                      </div>
                    ) : (
                    <div style={{
                      width: '100%',
                      border: `1px solid ${runResult.matched === false ? '#fecaca' : runResult.matched === true ? '#bbf7d0' : '#cbd5e1'}`,
                      borderRadius: '8px',
                      overflow: 'hidden',
                      background: '#ffffff',
                    }}>
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        background: runResult.matched === false ? '#fef2f2' : runResult.matched === true ? '#f0fdf4' : '#f8fafc',
                        borderBottom: `1px solid ${runResult.matched === false ? '#fecaca' : runResult.matched === true ? '#bbf7d0' : '#e2e8f0'}`,
                      }}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '13px',
                          fontWeight: 700,
                          color: runResult.matched === false ? '#dc2626' : runResult.matched === true ? '#059669' : '#334155',
                        }}>
                          <span>{runResult.verdict}</span>
                        </span>
                      </div>

                      {Array.isArray(runResult.cases) && runResult.cases.length > 0 && (
                        <div style={{ display: 'flex', gap: '8px', padding: '8px 12px', borderBottom: '1px solid #f1f5f9', flexWrap: 'wrap', background: '#fafafa' }}>
                          {runResult.cases.map((c, idx) => {
                            const isActive = idx === activeCaseIdx;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setActiveCaseIdx(idx)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '4px 10px',
                                  borderRadius: '6px',
                                  fontSize: '12px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  border: isActive ? '1px solid #cbd5e1' : '1px solid transparent',
                                  background: isActive ? '#ffffff' : 'transparent',
                                  color: c.passed ? '#059669' : '#dc2626',
                                  boxShadow: isActive ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
                                }}
                              >
                                <span>{c.passed ? '✓' : '✗'}</span>
                                <span>{c.isHidden ? `Hidden #${c.caseNumber || idx + 1}` : `Case ${c.caseNumber || idx + 1}`}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {(() => {
                        const activeCase = Array.isArray(runResult.cases) && runResult.cases.length > 0
                          ? (runResult.cases[activeCaseIdx] || runResult.cases[0])
                          : runResult;
                        const activeMatched = Array.isArray(runResult.cases) && runResult.cases.length > 0
                          ? activeCase.passed
                          : runResult.matched;
                        return (
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        {activeCase.isHidden ? (
                          <div className="cp-io-row">
                            <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: activeMatched ? '#15803d' : '#b91c1c', paddingTop: '2px' }}>
                              Hidden Case
                            </span>
                            <div style={{ fontSize: '12.5px', fontWeight: 600, color: activeMatched ? '#059669' : '#dc2626' }}>
                              {activeMatched
                                ? 'Accepted — Hidden test case passed.'
                                : `Failed — ${activeCase.reason || 'Output did not match expected output.'}`}
                            </div>
                          </div>
                        ) : (
                        <>
                        {activeMatched === false && activeCase.reason && (
                          <div className="cp-io-row cp-io-row--border" style={{ background: '#fef2f2' }}>
                            <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#b91c1c', paddingTop: '2px' }}>
                              Reason
                            </span>
                            <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#dc2626' }}>
                              {activeCase.reason}
                            </div>
                          </div>
                        )}
                        {activeCase.input ? (
                          <div className="cp-io-row cp-io-row--border">
                            <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b', paddingTop: '2px' }}>
                              Input
                            </span>
                            <pre style={{ margin: 0, fontFamily: "'Fira Code', monospace", fontSize: '12.5px', lineHeight: 1.4, color: '#0f172a', whiteSpace: 'pre-wrap', wordBreak: 'break-word', minWidth: 0 }}>
                              {activeCase.input}
                            </pre>
                          </div>
                        ) : null}

                        <div className={`cp-io-row ${(activeCase.expected !== null || runResult.sampleOutput) ? 'cp-io-row--border' : ''}`}>
                          <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: activeMatched === false && !runResult.sampleOutput ? '#b91c1c' : activeMatched === true ? '#15803d' : '#64748b', paddingTop: '2px' }}>
                            Your Output
                          </span>
                          <pre style={{ margin: 0, fontFamily: "'Fira Code', monospace", fontSize: '12.5px', lineHeight: 1.4, fontWeight: 600, color: activeMatched === false && !runResult.sampleOutput ? '#dc2626' : activeMatched === true ? '#059669' : '#0f172a', whiteSpace: 'pre-wrap', wordBreak: 'break-word', minWidth: 0 }}>
                            {activeCase.output}
                          </pre>
                        </div>

                        {runResult.sampleOutput && (
                          <div className={`cp-io-row ${activeCase.expected !== null ? 'cp-io-row--border' : ''}`}>
                            <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: activeMatched === false ? '#b91c1c' : '#15803d', paddingTop: '2px' }}>
                              Sample Output
                            </span>
                            <pre style={{ margin: 0, fontFamily: "'Fira Code', monospace", fontSize: '12.5px', lineHeight: 1.4, fontWeight: 600, color: activeMatched === false ? '#dc2626' : '#059669', whiteSpace: 'pre-wrap', wordBreak: 'break-word', minWidth: 0 }}>
                              {runResult.sampleOutput}
                            </pre>
                          </div>
                        )}

                        {activeCase.expected !== null && (
                          <div className="cp-io-row">
                            <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b', paddingTop: '2px' }}>
                              Expected Output
                            </span>
                            <pre style={{ margin: 0, fontFamily: "'Fira Code', monospace", fontSize: '12.5px', lineHeight: 1.4, fontWeight: 600, color: '#0f172a', whiteSpace: 'pre-wrap', wordBreak: 'break-word', minWidth: 0 }}>
                              {activeCase.expected}
                            </pre>
                          </div>
                        )}
                        </>
                        )}
                      </div>
                        );
                      })()}
                    </div>
                    )
                  ) : consoleOutput ? (
                    <pre className="cp-pre-output">{consoleOutput}</pre>
                  ) : (
                    <span style={{ margin: 'auto' }}>Run your code to see output here.</span>
                  )
                ) : (isInteractiveMode || consoleTab === "interactive") ? (
                  <div
                    className="cp-interactive-terminal"
                    onClick={() => {
                      if (interactiveRunning) interactiveInputRef.current?.focus();
                    }}
                    style={{
                      width: '100%',
                      flex: 1,
                      overflowY: 'auto',
                      fontFamily: "Consolas, 'Courier New', ui-monospace, SFMono-Regular, Menlo, Monaco, monospace",
                      fontSize: '13px',
                      lineHeight: 1.55,
                      color: '#0f172a',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      cursor: interactiveRunning ? 'text' : 'default',
                    }}
                  >
                    {interactiveLog || interactiveRunning ? (
                      <>
                        {interactiveLog ? (
                          <span>{interactiveLog}</span>
                        ) : (!interactiveStarted && interactiveRunning ? (
                          <span style={{ color: '#94a3b8' }}>Compiling...</span>
                        ) : null)}
                        {interactiveRunning && interactiveStarted && !interactiveWaitingOutput && (
                          <input
                            ref={interactiveInputRef}
                            type="text"
                            value={interactiveInput}
                            onChange={(e) => setInteractiveInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSendInteractiveInput();
                              }
                            }}
                            autoFocus
                            placeholder="type input & press Enter"
                            aria-label="Interactive terminal input"
                            style={{
                              display: 'inline',
                              border: 'none',
                              outline: 'none',
                              background: 'transparent',
                              fontFamily: 'inherit',
                              fontSize: 'inherit',
                              lineHeight: 'inherit',
                              color: '#0f172a',
                              fontWeight: 600,
                              padding: '0 2px',
                              margin: 0,
                              width: `${Math.max(26, interactiveInput.length + 2)}ch`,
                              maxWidth: '100%',
                            }}
                          />
                        )}
                      </>
                    ) : (interactiveError || interactiveVerdict?.verdict || runResult) ? null : (
                      <span style={{ color: '#94a3b8' }}>Click Run to execute interactively.</span>
                    )}
                    {interactiveError && (
                      <div style={{ marginTop: interactiveLog ? '10px' : 0 }}>
                        <pre style={{
                          margin: 0,
                          fontFamily: "Consolas, 'Courier New', ui-monospace, SFMono-Regular, Menlo, Monaco, monospace",
                          fontSize: '13px',
                          lineHeight: 1.55,
                          color: '#dc2626',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}>
                          {`ERROR!\n${interactiveError.message}`}
                        </pre>
                        <pre style={{
                          margin: '14px 0 0 0',
                          fontFamily: "Consolas, 'Courier New', ui-monospace, SFMono-Regular, Menlo, Monaco, monospace",
                          fontSize: '13px',
                          lineHeight: 1.55,
                          color: '#94a3b8',
                        }}>
                          === Code Exited With Errors ===
                        </pre>
                      </div>
                    )}
                    {!interactiveRunning && interactiveStatus === 'done' && !interactiveError && !interactiveVerdict?.verdict && interactiveLog && (
                      <pre style={{
                        margin: '14px 0 0 0',
                        fontFamily: "Consolas, 'Courier New', ui-monospace, SFMono-Regular, Menlo, Monaco, monospace",
                        fontSize: '13px',
                        lineHeight: 1.55,
                        color: '#16a34a',
                        fontWeight: 600,
                      }}>
                        {`=== Code Executed Successfully${interactiveVerdict?.summary ? ` • ${interactiveVerdict.summary}` : ''} ===`}
                      </pre>
                    )}
                    {interactiveVerdict?.verdict && (
                      <div
                        style={{
                          marginTop: '14px',
                          padding: '10px 14px',
                          borderRadius: '8px',
                          border: `1px solid ${interactiveVerdict.verdict === 'Accepted' ? '#bbf7d0' : '#fecaca'}`,
                          background: interactiveVerdict.verdict === 'Accepted' ? '#f0fdf4' : '#fef2f2',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '10px',
                        }}
                      >
                        {interactiveVerdict.verdict === 'Accepted' ? (
                          <CheckCircle2 size={16} style={{ color: '#16a34a', flexShrink: 0, marginTop: '2px' }} />
                        ) : (
                          <AlertCircle size={16} style={{ color: '#dc2626', flexShrink: 0, marginTop: '2px' }} />
                        )}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', width: '100%' }}>
                          <span style={{ fontWeight: 700, fontSize: '13px', color: interactiveVerdict.verdict === 'Accepted' ? '#15803d' : '#dc2626', whiteSpace: 'pre-wrap' }}>
                            {interactiveVerdict.sampleMatchMessage || interactiveVerdict.verdict}
                            {interactiveVerdict.summary && (
                              <span style={{ fontWeight: 600, color: '#475569', marginLeft: '8px', fontSize: '12px' }}>
                                ({interactiveVerdict.summary})
                              </span>
                            )}
                          </span>
                          {Array.isArray(interactiveVerdict.caseResults) && interactiveVerdict.caseResults.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                              {interactiveVerdict.caseResults.map((tc, idx) => {
                                const tcPassed = Boolean(tc?.passed);
                                const tcNum = tc?.test_case_number || idx + 1;
                                const isHid = Boolean(tc?.is_hidden || tc?.isHidden);
                                return (
                                  <span
                                    key={idx}
                                    title={tc?.reason || (tcPassed ? 'Accepted' : 'Failed')}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      padding: '3px 9px',
                                      borderRadius: '6px',
                                      fontSize: '11.5px',
                                      fontWeight: 700,
                                      background: tcPassed ? '#dcfce7' : '#fee2e2',
                                      color: tcPassed ? '#15803d' : '#b91c1c',
                                      border: `1px solid ${tcPassed ? '#bbf7d0' : '#fecaca'}`,
                                    }}
                                  >
                                    {tcPassed ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                                    <span>{isHid ? `Hidden #${tcNum}` : `Case #${tcNum}`}</span>
                                    <span style={{ fontWeight: 600 }}>{tcPassed ? 'Accepted' : 'Failed'}</span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {Array.isArray(interactiveVerdict.caseResults) && interactiveVerdict.caseResults.some((tc) => !tc?.passed && tc?.reason) && (
                            <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '12px', color: '#991b1b' }}>
                              {interactiveVerdict.caseResults
                                .filter((tc) => !tc?.passed && tc?.reason)
                                .map((tc, idx) => (
                                  <div key={idx}>
                                    <strong>{tc.is_hidden ? `Hidden #${tc.test_case_number}` : `Case #${tc.test_case_number}`}:</strong> {tc.reason}
                                  </div>
                                ))}
                            </div>
                          )}
                          {interactiveVerdict.hiddenFailed && (
                            <span style={{ fontSize: '12.5px', color: '#991b1b', fontWeight: 600 }}>
                              Hidden test case failed
                            </span>
                          )}
                          {interactiveVerdict.failedCase && (
                            <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontFamily: 'Consolas, monospace', background: '#ffffff', padding: '8px 10px', borderRadius: '6px', border: '1px solid #fecaca' }}>
                              <div><strong style={{ color: '#64748b' }}>Input:</strong> <span style={{ color: '#0f172a', whiteSpace: 'pre-wrap' }}>{interactiveVerdict.failedCase.input || '(empty)'}</span></div>
                              <div><strong style={{ color: '#64748b' }}>Your Output:</strong> <span style={{ color: '#dc2626', whiteSpace: 'pre-wrap' }}>{interactiveVerdict.failedCase.actualOutput || interactiveVerdict.failedCase.stderr || '(empty)'}</span></div>
                              <div><strong style={{ color: '#64748b' }}>Expected:</strong> <span style={{ color: '#16a34a', whiteSpace: 'pre-wrap' }}>{interactiveVerdict.failedCase.expectedOutput || '(empty)'}</span></div>
                            </div>
                          )}
                          {interactiveVerdict.verdict !== 'Accepted' && !interactiveVerdict.failedCase && !interactiveVerdict.hiddenFailed && !interactiveVerdict.sampleMatchMessage && (
                            <span style={{ fontSize: '12.5px', color: '#991b1b', lineHeight: 1.45 }}>
                              {interactiveVerdict.errorDetail || (interactiveVerdict.expectedOutput != null ? `Expected Output: ${interactiveVerdict.expectedOutput}` : 'Output did not match expected result. Check your logic and try again.')}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                    <div ref={interactiveLogEndRef} />
                  </div>
                ) : (
                  <div className="cp-custom-input-box">
                    <label className="cp-custom-input-label">
                      <input 
                        type="checkbox" 
                        checked={useCustomInput} 
                        onChange={(e) => setUseCustomInput(e.target.checked)} 
                      />
                      Test against custom input
                    </label>
                    <textarea 
                      value={customInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomInput(val);
                        setUseCustomInput(val.length > 0);
                      }}
                      placeholder="Type your custom input here..."
                      style={{ 
                        flex: 1, padding: '12px', borderRadius: '6px', border: '1px solid #cbd5e1', 
                        fontFamily: "'Fira Code', monospace", fontSize: '13px', resize: 'none',
                        background: '#ffffff', color: '#0f172a', outline: 'none'
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        </>
        )}

        {/* ── Anti-Cheat Clipboard Alert Toast ── */}
        {clipboardWarning && (
          <div className="cp-clipboard-toast">
            <span>{clipboardWarning}</span>
          </div>
        )}

        {/* ── Pre-Task System Check Gate (all tasks & practice problems) ── */}
        {!notFound && !systemCheckPassed && !(hasSubmitted && !isRetakeActive) && !proctorTerminated && (
          <PreTaskSystemCheckModal
            taskTitle={taskData?.title || (taskId ? `Task ${String(taskId).toUpperCase()}` : "Coding Task")}
            isBatchCoursework={isBatchCoursework}
            isProctoredSession={isProctoredSession}
            onPass={() => setSystemCheckPassed(true)}
            onCancel={() => {
              if (document.fullscreenElement) {
                document.exitFullscreen?.().catch(() => {});
              }
              if (isBatchCoursework) {
                navigate(batchSlug ? `/student/batches/${batchSlug}` : (taskData?.batch_id ? `/student/batches/batch-${taskData.batch_id}` : "/student/batches"));
              } else {
                const backPlanId = taskData?.studyPlanId ?? taskData?.study_plan_id;
                if (backPlanId) {
                  navigate(`/student/practice/plan/${backPlanId}`);
                } else if (window.history.length > 2) {
                  navigate(-1);
                } else {
                  navigate("/student/practice");
                }
              }
            }}
          />
        )}

        {/* ── Proctored Full-Screen Gate Overlay ── */}
        {systemCheckPassed && isProctoredSession && !hasSubmitted && (!isProctorActive || !isFullscreen) && !proctorTerminated && (
          <div className="proctor-fullscreen-gate-overlay">
            <div className="proctor-gate-card">
              <div className="proctor-gate-badge">
                <Lock size={14} /> {isBatchCoursework ? "PROCTORED COURSEWORK ASSESSMENT" : "PROCTORED PRACTICE ASSESSMENT"}
              </div>
              <h2 className="proctor-gate-title">Full-Screen Mode Required</h2>
              <p className="proctor-gate-subtitle">
                This {isBatchCoursework ? "batch task" : "practice problem"} is monitored under examination mode. Once started, strict proctoring is enforced:
              </p>
              <div className="proctor-gate-rules">
                <div className="proctor-rule-item">
                  <span className="proctor-rule-icon">🖥️</span>
                  <div>
                    <strong>Full-Screen is Mandatory:</strong> Exiting full-screen will trigger warnings; on the 3rd exit your code is automatically submitted and the session ends.
                  </div>
                </div>
                <div className="proctor-rule-item">
                  <span className="proctor-rule-icon">🚫</span>
                  <div>
                    <strong>Tab Switching Disabled:</strong> Switching tabs, leaving the window, or minimizing will trigger warnings and count toward automatic submission.
                  </div>
                </div>
                <div className="proctor-rule-item">
                  <span className="proctor-rule-icon">📋</span>
                  <div>
                    <strong>Copy / Paste Blocked:</strong> Copying, cutting, or pasting code into the compiler is strictly disabled. You must type your solution manually.
                  </div>
                </div>
                <div className="proctor-rule-item">
                  <span className="proctor-rule-icon">🔒</span>
                  <div>
                    <strong>Submission Attempt:</strong> Once submitted or ended due to violations, further changes are locked.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleEnterFullscreenAndStart}
                className="proctor-gate-btn"
              >
                <Maximize2 size={18} />
                <span>{isBatchCoursework ? "Enter Full-Screen & Start Task" : "Enter Full-Screen & Start Practice"}</span>
              </button>
            </div>
          </div>
        )}

        {/* ── Proctored Violation / Termination Modal ── */}
        {proctorTerminated && (
          <div className="proctor-termination-modal-overlay">
            <div className="proctor-termination-card">
              <div className="proctor-termination-icon-wrap">
                <ShieldAlert size={36} color="#dc2626" />
              </div>
              <h3 className="proctor-term-title">Session Ended — Proctoring Policy Violation</h3>
              <p className="proctor-term-desc">
                {terminationReason === "exit_fullscreen"
                  ? "You exited full-screen mode during this proctored task. As per examination guidelines, your task has been ended and your current solution was automatically submitted."
                  : "Tab switching or leaving the examination window was detected. As per examination guidelines, your task has been ended and your current solution was automatically submitted."}
              </p>
              <div className="proctor-term-status-box">
                <div className="proctor-term-status-header">
                  <Lock size={15} className="proctor-term-status-icon" />
                  <span>Compiler Locked & Auto-Submitted</span>
                </div>
                <p className="proctor-term-status-sub">
                  Your code has been submitted to the Docker evaluation sandbox. Your results and marks will be recorded on your batch dashboard.
                </p>
              </div>
              <div className="proctor-term-btn-row">
                <button
                  type="button"
                  onClick={() => {
                    if (document.fullscreenElement) {
                      document.exitFullscreen?.().catch(() => {});
                    }
                    navigate(isBatchCoursework ? (batchSlug ? `/student/batches/${batchSlug}` : (taskData?.batch_id ? `/student/batches/batch-${taskData.batch_id}` : '/student/batches')) : '/student/practice');
                  }}
                  className="proctor-term-btn-exit"
                >
                  <ArrowLeft size={16} />
                  <span>{isBatchCoursework ? "Back to My Batches" : "Back to Practice"}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Custom In-App Proctor Confirmation Dialog ── */}
        {proctorConfirmModal && (
          <div className="proctor-termination-modal-overlay" style={{ zIndex: 1000001 }}>
            <div className="proctor-termination-card" style={{ borderColor: proctorConfirmModal.isDanger ? "#fecaca" : "#fed7aa" }}>
              <div className="proctor-termination-icon-wrap" style={{ background: proctorConfirmModal.isDanger ? "#fee2e2" : "#ffedd5", borderColor: proctorConfirmModal.isDanger ? "#fca5a5" : "#fdba74" }}>
                <AlertCircle size={36} color={proctorConfirmModal.isDanger ? "#dc2626" : "#ea580c"} />
              </div>
              <h3 className="proctor-term-title" style={{ color: proctorConfirmModal.isDanger ? "#991b1b" : "#9a3412" }}>
                {proctorConfirmModal.title}
              </h3>
              <p className="proctor-term-desc">
                {proctorConfirmModal.message}
              </p>
              <div className="proctor-term-btn-row">
                <button
                  type="button"
                  onClick={() => setProctorConfirmModal(null)}
                  className="proctor-term-btn-review"
                >
                  Stay in Assessment
                </button>
                <button
                  type="button"
                  onClick={proctorConfirmModal.onConfirm}
                  className="proctor-term-btn-exit"
                  style={{ background: proctorConfirmModal.isDanger ? "linear-gradient(135deg, #dc2626 0%, #b91c1c 100%)" : "linear-gradient(135deg, #ea580c 0%, #c2410c 100%)" }}
                >
                  Confirm Exit
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Submit Task Confirmation Dialog ── */}
        {submitConfirmOpen && (
          <div
            className="proctor-termination-modal-overlay"
            style={{
              zIndex: 1000001,
              background: "rgba(15, 23, 42, 0.58)",
              backdropFilter: "blur(4px)",
            }}
          >
            <div
              className="proctor-termination-card"
              style={{
                borderColor: "#e2e8f0",
                boxShadow: "0 20px 50px rgba(15, 23, 42, 0.28)",
              }}
            >
              <div
                className="proctor-termination-icon-wrap"
                style={{
                  background: "#eef2ff",
                  borderColor: "#c7d2fe",
                  boxShadow: "none",
                }}
              >
                <CheckCircle2 size={34} color="#4f46e5" />
              </div>
              <h3 className="proctor-term-title" style={{ color: "#1e1b4b" }}>
                {isBatch ? "Confirm Task Submission" : "Confirm Code Submission"}
              </h3>
              <p className="proctor-term-desc">
                {isBatch
                  ? "Are you sure you want to submit this task now? Once submitted, your code will be locked and you won't be able to edit it."
                  : "Are you sure you want to submit your code now? Your solution will be evaluated against all test cases."}
              </p>
              <div className="proctor-term-btn-row">
                <button
                  type="button"
                  onClick={() => setSubmitConfirmOpen(false)}
                  className="proctor-term-btn-review"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitConfirmOpen(false);
                    handleSubmit({ confirmed: true });
                  }}
                  className="proctor-term-btn-exit"
                  style={{ background: "linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)" }}
                >
                  {isBatch ? "Yes, Submit Task" : "Yes, Submit"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
