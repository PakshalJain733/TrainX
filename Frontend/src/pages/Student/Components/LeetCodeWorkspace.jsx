import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Play,
  CloudUpload,
  Tag,
  Lightbulb,
  ThumbsUp,
  ThumbsDown,
  MessageSquare,
  Star,
  Share2,
  HelpCircle,
  Code2,
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Braces,
  CheckSquare,
  Terminal,
  Plus,
  X,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  BookOpen,
  History,
  FlaskConical,
} from "lucide-react";
import MonacoCodeEditor from "../../../components/ui/MonacoCodeEditor";
import "../Styles/LeetCodeWorkspace.css";

const LANG_OPTIONS = [
  { id: "java", label: "Java" },
  { id: "python", label: "Python3" },
  { id: "cpp", label: "C++" },
  { id: "c", label: "C" },
  { id: "javascript", label: "JavaScript" },
];

const DEFAULT_FALLBACK_STARTER = {
  java: `class Solution {\n    public int[] solve(int[] nums, int target) {\n        \n        return new int[]{};\n    }\n}`,
  python: `class Solution:\n    def solve(self, nums, target):\n        pass`,
  cpp: `class Solution {\npublic:\n    vector<int> solve(vector<int>& nums, int target) {\n        \n        return {};\n    }\n};`,
  c: `int* solve(int* nums, int numsSize, int target, int* returnSize) {\n    *returnSize = 0;\n    return NULL;\n}`,
  javascript: `/**\n * @param {number[]} nums\n * @param {number} target\n * @return {number[]}\n */\nvar solve = function(nums, target) {\n    \n};`,
};

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInlineMarkdown(text) {
  let html = escapeHtml(text);
  // Inline code `...`
  html = html.replace(/`([^`]+)`/g, '<code class="lc-code-chip">$1</code>');
  // Bold **...**
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  // Italic *...*
  html = html.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
  // Superscript 10^4 or 10^-9
  html = html.replace(/\^(-?\d+)/g, "<sup>$1</sup>");
  return html;
}

function parseJsonSafe(val, fallback) {
  if (val == null) return fallback;
  if (typeof val !== "string") return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function formatParamValue(val) {
  if (val === undefined || val === null) return "";
  if (typeof val === "string") return val;
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function parseCaseInputsToParams(rawInput, params) {
  // Raw input can be JSON object {"nums":[2,7],"target":9}, JSON array [[2,7],9], or newline-separated
  const parsed = parseJsonSafe(rawInput, null);
  const result = {};
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    params.forEach((p) => {
      result[p.name] = parsed[p.name] !== undefined ? formatParamValue(parsed[p.name]) : "";
    });
    return result;
  }
  if (Array.isArray(parsed)) {
    params.forEach((p, idx) => {
      result[p.name] = parsed[idx] !== undefined ? formatParamValue(parsed[idx]) : "";
    });
    return result;
  }
  const lines = String(rawInput ?? "").split(/\r?\n/);
  params.forEach((p, idx) => {
    result[p.name] = lines[idx] !== undefined ? lines[idx] : "";
  });
  return result;
}

export default function LeetCodeWorkspace({
  taskData,
  backTo = "/student/practice",
  language,
  onLanguageChange,
  code,
  onCodeChange,
  saveStatus = "Saved",
  onResetCode,
  onRun,
  onSubmit,
  isRunning = false,
  isSubmitting = false,
  runResult = null,
  submitResult = null,
  submissions = [],
  loadingSubmissions = false,
  onRefreshSubmissions,
  studentInitials = "ST",
  preventCopyPaste = false,
}) {
  // Layout split sizes (persisted)
  const [leftPct, setLeftPct] = useState(() => {
    const saved = Number(localStorage.getItem("lc_left_pct"));
    return Number.isFinite(saved) && saved >= 20 && saved <= 75 ? saved : 46;
  });
  const [codePct, setCodePct] = useState(() => {
    const saved = Number(localStorage.getItem("lc_code_pct"));
    return Number.isFinite(saved) && saved >= 20 && saved <= 85 ? saved : 58;
  });
  const [consoleCollapsed, setConsoleCollapsed] = useState(false);
  const [fullscreenPanel, setFullscreenPanel] = useState(null); // 'left' | 'code' | 'console' | null

  // Left card tabs & expandable pills
  const [leftTab, setLeftTab] = useState("description"); // description | editorial | solutions | submissions
  const [showTopics, setShowTopics] = useState(false);
  const [showHints, setShowHints] = useState(false);
  const [liked, setLiked] = useState(false);
  const [disliked, setDisliked] = useState(false);
  const [starred, setStarred] = useState(false);
  const [selectedSubmission, setSelectedSubmission] = useState(null);

  // Code card state
  const [autoComplete, setAutoComplete] = useState(true);
  const [cursorPos, setCursorPos] = useState({ lineNumber: 1, column: 1 });
  const editorRef = useRef(null);

  // Console state
  const [consoleTab, setConsoleTab] = useState("testcase"); // testcase | result
  const [activeCaseIdx, setActiveCaseIdx] = useState(0);
  const [activeResultCaseIdx, setActiveResultCaseIdx] = useState(0);
  const [copiedKey, setCopiedKey] = useState(null);
  const [customCases, setCustomCases] = useState([]);

  // Workspace drag refs
  const workspaceRef = useRef(null);
  const rightColRef = useRef(null);
  const [draggingV, setDraggingV] = useState(false);
  const [draggingH, setDraggingH] = useState(false);

  // Parse problem metadata
  const signature = useMemo(() => {
    const sig = parseJsonSafe(taskData?.function_signature, null);
    if (sig && Array.isArray(sig.params)) return sig;
    return {
      functionName: "solve",
      returnType: "int[]",
      params: [
        { name: "nums", type: "int[]" },
        { name: "target", type: "int" },
      ],
    };
  }, [taskData?.function_signature]);

  const starterMap = useMemo(() => {
    const s = parseJsonSafe(taskData?.starter_code, null);
    return s && typeof s === "object" ? { ...DEFAULT_FALLBACK_STARTER, ...s } : DEFAULT_FALLBACK_STARTER;
  }, [taskData?.starter_code]);

  const tags = useMemo(() => {
    const rawTags = taskData?.tags;
    const t = parseJsonSafe(rawTags, null);
    if (Array.isArray(t)) return t;
    if (typeof rawTags === "string" && rawTags.trim()) {
      return rawTags.split(",").map((s) => s.trim()).filter(Boolean);
    }
    return [];
  }, [taskData]);

  const hints = useMemo(() => {
    const h = parseJsonSafe(taskData?.hints, null);
    return Array.isArray(h) ? h : [];
  }, [taskData?.hints]);

  const examples = useMemo(() => {
    const ex = parseJsonSafe(taskData?.examples_list || taskData?.examples, null);
    if (Array.isArray(ex) && ex.length > 0) return ex;
    return [];
  }, [taskData?.examples_list, taskData?.examples]);

  const constraints = useMemo(() => {
    const rawC = taskData?.constraints_list || taskData?.constraints;
    const c = parseJsonSafe(rawC, null);
    if (Array.isArray(c)) return c;
    if (typeof taskData?.constraints === "string" && taskData.constraints.trim()) {
      return taskData.constraints.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    }
    return [];
  }, [taskData]);

  // Visible test cases from problem + custom user cases
  const baseCases = useMemo(() => {
    const raw = Array.isArray(taskData?.sampleTestCases)
      ? taskData.sampleTestCases
      : Array.isArray(taskData?.testCases)
      ? taskData.testCases.filter((tc) => !tc.is_hidden)
      : [];
    if (raw.length === 0) {
      // Fallback placeholder case when problem has no visible cases yet
      const defaultObj = {};
      signature.params.forEach((p, idx) => {
        defaultObj[p.name] = idx === 0 ? "[2,7,11,15]" : "9";
      });
      return [{ id: "default-1", params: defaultObj, expected: "[0,1]", isCustom: false }];
    }
    return raw.map((tc, i) => ({
      id: tc.id || `base-${i}`,
      params: parseCaseInputsToParams(tc.input, signature.params),
      expected: tc.expected_output ?? tc.expectedOutput ?? "",
      isCustom: false,
    }));
  }, [taskData, signature.params]);

  const [editableBaseCases, setEditableBaseCases] = useState([]);
  useEffect(() => {
    setEditableBaseCases(baseCases);
    setCustomCases([]);
    setActiveCaseIdx(0);
  }, [baseCases]);

  const allTestCases = useMemo(
    () => [...editableBaseCases, ...customCases],
    [editableBaseCases, customCases]
  );

  // Auto-open Test Result on Run
  useEffect(() => {
    if (isRunning || runResult) {
      setConsoleTab("result");
      setConsoleCollapsed(false);
      setActiveResultCaseIdx(0);
    }
  }, [isRunning, runResult]);

  // Auto-open Submissions detail on Submit
  useEffect(() => {
    if (submitResult) {
      setLeftTab("submissions");
      setSelectedSubmission(submitResult);
    }
  }, [submitResult]);

  // Vertical splitter drag
  useEffect(() => {
    if (!draggingV) return;
    const onMove = (e) => {
      if (!workspaceRef.current) return;
      const rect = workspaceRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(75, Math.max(22, Math.round(pct * 10) / 10));
      setLeftPct(clamped);
    };
    const onUp = () => {
      setDraggingV(false);
      localStorage.setItem("lc_left_pct", String(leftPct));
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [draggingV, leftPct]);

  // Horizontal splitter drag
  useEffect(() => {
    if (!draggingH) return;
    const onMove = (e) => {
      if (!rightColRef.current) return;
      const rect = rightColRef.current.getBoundingClientRect();
      const pct = ((e.clientY - rect.top) / rect.height) * 100;
      const clamped = Math.min(84, Math.max(22, Math.round(pct * 10) / 10));
      setCodePct(clamped);
      if (consoleCollapsed) setConsoleCollapsed(false);
    };
    const onUp = () => {
      setDraggingH(false);
      localStorage.setItem("lc_code_pct", String(codePct));
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [draggingH, codePct, consoleCollapsed]);

  const buildPayloadCases = useCallback(() => {
    return allTestCases.map((tc) => {
      const obj = {};
      signature.params.forEach((p) => {
        const raw = tc.params?.[p.name] ?? "";
        const parsed = parseJsonSafe(raw, raw);
        obj[p.name] = parsed;
      });
      return {
        input: JSON.stringify(obj),
        params: obj,
        expectedOutput: tc.isCustom ? null : tc.expected,
        isCustom: tc.isCustom,
      };
    });
  }, [allTestCases, signature.params]);

  const handleRunClick = useCallback(() => {
    if (isRunning || isSubmitting) return;
    setConsoleCollapsed(false);
    setConsoleTab("result");
    onRun?.(buildPayloadCases());
  }, [isRunning, isSubmitting, onRun, buildPayloadCases]);

  const handleSubmitClick = useCallback(() => {
    if (isRunning || isSubmitting) return;
    onSubmit?.();
  }, [isRunning, isSubmitting, onSubmit]);

  // Global keyboard shortcuts: Ctrl/Cmd+' (Run), Ctrl/Cmd+Enter (Submit)
  useEffect(() => {
    const onKeyDown = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key === "'") {
        e.preventDefault();
        handleRunClick();
      } else if (e.key === "Enter") {
        e.preventDefault();
        handleSubmitClick();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRunClick, handleSubmitClick]);

  const handleParamChange = (caseIdx, paramName, value) => {
    const baseLen = editableBaseCases.length;
    if (caseIdx < baseLen) {
      setEditableBaseCases((prev) =>
        prev.map((c, i) => (i === caseIdx ? { ...c, params: { ...c.params, [paramName]: value } } : c))
      );
    } else {
      const cIdx = caseIdx - baseLen;
      setCustomCases((prev) =>
        prev.map((c, i) => (i === cIdx ? { ...c, params: { ...c.params, [paramName]: value } } : c))
      );
    }
  };

  const handleAddCustomCase = () => {
    const template = allTestCases[activeCaseIdx] || allTestCases[0];
    const clonedParams = { ...(template?.params || {}) };
    setCustomCases((prev) => [
      ...prev,
      { id: `custom-${Date.now()}`, params: clonedParams, expected: null, isCustom: true },
    ]);
    setActiveCaseIdx(allTestCases.length);
  };

  const handleRemoveCustomCase = (e, idx) => {
    e.stopPropagation();
    const customIdx = idx - editableBaseCases.length;
    if (customIdx < 0) return;
    setCustomCases((prev) => prev.filter((_, i) => i !== customIdx));
    setActiveCaseIdx((prev) => Math.max(0, prev >= idx ? prev - 1 : prev));
  };

  const handleFormatCode = () => {
    editorRef.current?.getAction?.("editor.action.formatDocument")?.run();
  };

  const handleReset = () => {
    if (window.confirm("Reset code to the default starter template for this language?")) {
      const tpl = starterMap[language] || DEFAULT_FALLBACK_STARTER[language] || "";
      onResetCode ? onResetCode(tpl) : onCodeChange?.(tpl);
    }
  };

  const handleCopy = (key, text) => {
    navigator.clipboard?.writeText(String(text ?? ""));
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const difficultyRaw = (taskData?.difficulty || "Easy").trim();
  const difficultyCls =
    difficultyRaw.toLowerCase() === "hard"
      ? "lc-pill--hard"
      : difficultyRaw.toLowerCase() === "medium"
      ? "lc-pill--medium"
      : "lc-pill--easy";

  const activeCase = allTestCases[activeCaseIdx] || allTestCases[0];
  const resultCases = runResult?.results || runResult?.testCaseResults || [];
  const activeResCase = resultCases[activeResultCaseIdx] || resultCases[0];

  const renderErrorBox = (errObj) => {
    if (!errObj) return null;
    const title = errObj.verdict || errObj.status || "Compile Error";
    const isTle = title.toLowerCase().includes("time") || title.toLowerCase().includes("memory");
    return (
      <div>
        <div className={`lc-verdict-title ${isTle ? "tle" : "error"}`}>{title}</div>
        <pre className="lc-error-box">
          {errObj.formattedError || errObj.error || errObj.stderr || "Execution failed."}
        </pre>
      </div>
    );
  };

  return (
    <div className="lc-shell">
      {/* Top Bar */}
      <header className="lc-topbar">
        <div className="lc-topbar-left">
          <Link to={backTo} className="lc-back-btn" title="Back to Problems">
            <ArrowLeft size={14} />
            <span>Problems</span>
          </Link>
          <span className="lc-problem-crumb">
            {taskData?.problem_number ? `${taskData.problem_number}. ` : ""}
            {taskData?.title || "Coding Problem"}
          </span>
        </div>

        <div className="lc-topbar-center">
          <div className="lc-action-group">
            <button
              type="button"
              className="lc-run-btn"
              onClick={handleRunClick}
              disabled={isRunning || isSubmitting}
              title="Run visible test cases (Ctrl + ')"
            >
              {isRunning ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
              <span>Run</span>
            </button>
            <button
              type="button"
              className="lc-submit-btn"
              onClick={handleSubmitClick}
              disabled={isRunning || isSubmitting}
              title="Submit solution (Ctrl + Enter)"
            >
              {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <CloudUpload size={15} />}
              <span>Submit</span>
            </button>
          </div>
        </div>

        <div className="lc-topbar-right">
          <div className="lc-avatar" title="Student">
            {studentInitials}
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="lc-workspace" ref={workspaceRef}>
        {/* LEFT CARD: Description / Editorial / Solutions / Submissions */}
        {(fullscreenPanel === null || fullscreenPanel === "left") && (
          <section
            className="lc-card"
            style={{ width: fullscreenPanel === "left" ? "100%" : `${leftPct}%` }}
          >
            <div className="lc-card-tabs">
              <div className="lc-tabs-left">
                <button
                  type="button"
                  className={`lc-tab-btn ${leftTab === "description" ? "active" : ""}`}
                  onClick={() => setLeftTab("description")}
                >
                  <FileText size={14} color="#0a84ff" />
                  <span>Description</span>
                </button>
                <span className="lc-tab-sep" />
                <button
                  type="button"
                  className={`lc-tab-btn ${leftTab === "editorial" ? "active" : ""}`}
                  onClick={() => setLeftTab("editorial")}
                >
                  <BookOpen size={14} color="#ffb800" />
                  <span>Editorial</span>
                </button>
                <span className="lc-tab-sep" />
                <button
                  type="button"
                  className={`lc-tab-btn ${leftTab === "solutions" ? "active" : ""}`}
                  onClick={() => setLeftTab("solutions")}
                >
                  <FlaskConical size={14} color="#00b8a3" />
                  <span>Solutions</span>
                </button>
                <span className="lc-tab-sep" />
                <button
                  type="button"
                  className={`lc-tab-btn ${leftTab === "submissions" ? "active" : ""}`}
                  onClick={() => {
                    setLeftTab("submissions");
                    onRefreshSubmissions?.();
                  }}
                >
                  <History size={14} color="#2cbb5d" />
                  <span>Submissions</span>
                </button>
              </div>
              <div className="lc-header-actions">
                <button
                  type="button"
                  className="lc-icon-btn"
                  onClick={() => setFullscreenPanel(fullscreenPanel === "left" ? null : "left")}
                  title={fullscreenPanel === "left" ? "Exit fullscreen" : "Fullscreen"}
                >
                  {fullscreenPanel === "left" ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
              </div>
            </div>

            {leftTab === "description" && (
              <>
                <div className="lc-desc-scroll lc-scroll">
                  <h1 className="lc-title">
                    {taskData?.problem_number ? `${taskData.problem_number}. ` : ""}
                    {taskData?.title || "Problem"}
                  </h1>

                  <div className="lc-pills-row">
                    <span className={`lc-pill ${difficultyCls}`}>{difficultyRaw}</span>
                    {tags.length > 0 && (
                      <button
                        type="button"
                        className="lc-pill"
                        onClick={() => setShowTopics((v) => !v)}
                      >
                        <Tag size={12} />
                        <span>Topics</span>
                      </button>
                    )}
                    {hints.length > 0 && (
                      <button
                        type="button"
                        className="lc-pill"
                        onClick={() => setShowHints((v) => !v)}
                      >
                        <Lightbulb size={12} />
                        <span>Hint</span>
                      </button>
                    )}
                  </div>

                  {showTopics && tags.length > 0 && (
                    <div className="lc-expand-box">
                      {tags.map((t, i) => (
                        <span key={i} className="lc-topic-chip">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}

                  {showHints && hints.length > 0 && (
                    <div className="lc-expand-box" style={{ flexDirection: "column" }}>
                      {hints.map((h, i) => (
                        <div key={i} style={{ fontSize: 13, color: "#eff1f6bf", lineHeight: 1.55 }}>
                          <strong>Hint {i + 1}: </strong>
                          <span dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(h) }} />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="lc-statement">
                    {String(taskData?.description || "")
                      .split(/\n{2,}/)
                      .map((para, i) => (
                        <p
                          key={i}
                          dangerouslySetInnerHTML={{
                            __html: renderInlineMarkdown(para).replace(/\n/g, "<br/>"),
                          }}
                        />
                      ))}
                  </div>

                  {examples.map((ex, idx) => (
                    <div key={idx} className="lc-example-block">
                      <div className="lc-example-title">Example {idx + 1}:</div>
                      <div className="lc-example-lines">
                        <div>
                          <strong>Input:</strong>{" "}
                          <code className="lc-code-chip">{ex.input}</code>
                        </div>
                        <div>
                          <strong>Output:</strong>{" "}
                          <code className="lc-code-chip">{ex.output}</code>
                        </div>
                        {ex.explanation && (
                          <div>
                            <strong>Explanation:</strong>{" "}
                            <span
                              dangerouslySetInnerHTML={{
                                __html: renderInlineMarkdown(ex.explanation),
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {constraints.length > 0 && (
                    <div>
                      <div className="lc-constraints-title">Constraints:</div>
                      <ul style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>
                        {constraints.map((c, i) => (
                          <li key={i} style={{ fontSize: 13.5, color: "#eff1f6" }}>
                            <span dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(c) }} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Sticky bottom action bar */}
                <div className="lc-desc-footer">
                  <div className="lc-vote-pill">
                    <button
                      type="button"
                      className="lc-icon-btn"
                      onClick={() => {
                        setLiked((v) => !v);
                        if (disliked) setDisliked(false);
                      }}
                      style={{ color: liked ? "#2cbb5d" : undefined, gap: 4, width: "auto", padding: "0 6px" }}
                    >
                      <ThumbsUp size={13} />
                      <span style={{ fontSize: 12 }}>{liked ? 1 : 0}</span>
                    </button>
                    <button
                      type="button"
                      className="lc-icon-btn"
                      onClick={() => {
                        setDisliked((v) => !v);
                        if (liked) setLiked(false);
                      }}
                      style={{ color: disliked ? "#ef4743" : undefined }}
                    >
                      <ThumbsDown size={13} />
                    </button>
                  </div>

                  <div className="lc-footer-actions">
                    <button type="button" className="lc-icon-btn" title="Discussion">
                      <MessageSquare size={14} />
                    </button>
                    <button
                      type="button"
                      className="lc-icon-btn"
                      onClick={() => setStarred((v) => !v)}
                      style={{ color: starred ? "#ffb800" : undefined }}
                      title="Bookmark"
                    >
                      <Star size={14} />
                    </button>
                    <button
                      type="button"
                      className="lc-icon-btn"
                      onClick={() => handleCopy("share", window.location.href)}
                      title="Copy problem link"
                    >
                      {copiedKey === "share" ? <Check size={14} color="#2cbb5d" /> : <Share2 size={14} />}
                    </button>
                    <button
                      type="button"
                      className="lc-icon-btn"
                      title="Shortcuts: Ctrl+' to Run, Ctrl+Enter to Submit"
                    >
                      <HelpCircle size={14} />
                    </button>
                  </div>
                </div>
              </>
            )}

            {leftTab === "editorial" && (
              <div className="lc-desc-scroll lc-scroll">
                {taskData?.editorial ? (
                  <div
                    className="lc-statement"
                    dangerouslySetInnerHTML={{
                      __html: renderInlineMarkdown(taskData.editorial).replace(/\n/g, "<br/>"),
                    }}
                  />
                ) : (
                  <p style={{ color: "#eff1f680", fontSize: 13 }}>
                    No editorial has been published for this problem yet.
                  </p>
                )}
              </div>
            )}

            {leftTab === "solutions" && (
              <div className="lc-desc-scroll lc-scroll">
                <p style={{ color: "#eff1f680", fontSize: 13 }}>
                  Submit an Accepted solution to compare approaches and runtime metrics.
                </p>
              </div>
            )}

            {leftTab === "submissions" && (
              <div className="lc-desc-scroll lc-scroll">
                {selectedSubmission ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <button
                      type="button"
                      className="lc-back-btn"
                      style={{ alignSelf: "flex-start" }}
                      onClick={() => setSelectedSubmission(null)}
                    >
                      <ArrowLeft size={13} />
                      <span>All Submissions</span>
                    </button>

                    <div className="lc-verdict-row">
                      <span
                        className={`lc-verdict-title ${
                          selectedSubmission.status === "Accepted"
                            ? "accepted"
                            : selectedSubmission.status?.includes("Time") ||
                              selectedSubmission.status?.includes("Memory")
                            ? "tle"
                            : "error"
                        }`}
                      >
                        {selectedSubmission.status || "Result"}
                      </span>
                      {selectedSubmission.passed_count != null &&
                        selectedSubmission.total_count != null && (
                          <span className="lc-verdict-runtime">
                            {selectedSubmission.passed_count} / {selectedSubmission.total_count} testcases passed
                          </span>
                        )}
                    </div>

                    {(selectedSubmission.runtime_ms != null || selectedSubmission.memory_kb != null) && (
                      <div style={{ display: "flex", gap: 12 }}>
                        {selectedSubmission.runtime_ms != null && (
                          <div className="lc-result-box" style={{ flex: 1 }}>
                            <div className="lc-result-box-label">Runtime</div>
                            <div className="lc-result-box-val">{selectedSubmission.runtime_ms} ms</div>
                          </div>
                        )}
                        {selectedSubmission.memory_kb != null && (
                          <div className="lc-result-box" style={{ flex: 1 }}>
                            <div className="lc-result-box-label">Memory</div>
                            <div className="lc-result-box-val">
                              {(selectedSubmission.memory_kb / 1024).toFixed(2)} MB
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {selectedSubmission.formattedError && renderErrorBox(selectedSubmission)}

                    {selectedSubmission.failedCase && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {selectedSubmission.failedCase.isSecret ? (
                          <div className="lc-result-box">
                            <div className="lc-result-box-val" style={{ color: "#eff1f699" }}>
                              Hidden test case details are masked by the instructor.
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="lc-section-label">Input</div>
                            <div className="lc-result-box">
                              <div className="lc-result-box-val">{selectedSubmission.failedCase.input}</div>
                            </div>
                            <div className="lc-section-label">Output</div>
                            <div className="lc-result-box">
                              <div className="lc-result-box-val" style={{ color: "#ef4743" }}>
                                {selectedSubmission.failedCase.actualOutput}
                              </div>
                            </div>
                            <div className="lc-section-label">Expected</div>
                            <div className="lc-result-box">
                              <div className="lc-result-box-val" style={{ color: "#2cbb5d" }}>
                                {selectedSubmission.failedCase.expectedOutput}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {selectedSubmission.code && (
                      <div>
                        <div className="lc-section-label" style={{ marginBottom: 6 }}>
                          Submitted Code ({selectedSubmission.language})
                        </div>
                        <pre className="lc-sub-code-pre">{selectedSubmission.code}</pre>
                      </div>
                    )}
                  </div>
                ) : loadingSubmissions ? (
                  <div style={{ color: "#eff1f680", fontSize: 13 }}>Loading submissions...</div>
                ) : submissions.length === 0 ? (
                  <div style={{ color: "#eff1f680", fontSize: 13 }}>No submissions yet.</div>
                ) : (
                  <table className="lc-sub-table">
                    <thead>
                      <tr>
                        <th>Status</th>
                        <th>Language</th>
                        <th>Runtime</th>
                        <th>Memory</th>
                        <th>Submitted</th>
                      </tr>
                    </thead>
                    <tbody>
                      {submissions.map((sub, i) => {
                        const isAcc = sub.status === "Accepted";
                        return (
                          <tr
                            key={sub.id || i}
                            className="lc-sub-row"
                            onClick={() => setSelectedSubmission(sub)}
                          >
                            <td style={{ color: isAcc ? "#2cbb5d" : "#ef4743", fontWeight: 600 }}>
                              {sub.status}
                            </td>
                            <td>{sub.language}</td>
                            <td>{sub.runtime_ms != null ? `${sub.runtime_ms} ms` : "—"}</td>
                            <td>
                              {sub.memory_kb != null
                                ? `${(sub.memory_kb / 1024).toFixed(1)} MB`
                                : "—"}
                            </td>
                            <td style={{ color: "#eff1f680" }}>
                              {sub.created_at
                                ? new Date(sub.created_at).toLocaleString()
                                : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </section>
        )}

        {fullscreenPanel === null && (
          <div
            className={`lc-resizer-v ${draggingV ? "active" : ""}`}
            onMouseDown={() => setDraggingV(true)}
          >
            <div className="lc-resizer-v-pill" />
          </div>
        )}

        {/* RIGHT COLUMN: Code Card + Console Card */}
        {(fullscreenPanel === null || fullscreenPanel === "code" || fullscreenPanel === "console") && (
          <div className="lc-right-col" ref={rightColRef}>
            {/* CODE CARD */}
            {(fullscreenPanel === null || fullscreenPanel === "code") && (
              <section
                className="lc-card"
                style={{
                  height:
                    fullscreenPanel === "code"
                      ? "100%"
                      : consoleCollapsed
                      ? "calc(100% - 50px)"
                      : `${codePct}%`,
                }}
              >
                <div className="lc-card-tabs">
                  <div className="lc-tabs-left">
                    <span className="lc-tab-btn active" style={{ cursor: "default" }}>
                      <Code2 size={15} color="#2cbb5d" />
                      <span>Code</span>
                    </span>
                  </div>
                  <div className="lc-header-actions">
                    <button
                      type="button"
                      className="lc-icon-btn"
                      onClick={() =>
                        setFullscreenPanel(fullscreenPanel === "code" ? null : "code")
                      }
                      title={fullscreenPanel === "code" ? "Exit fullscreen" : "Fullscreen"}
                    >
                      {fullscreenPanel === "code" ? (
                        <Minimize2 size={14} />
                      ) : (
                        <Maximize2 size={14} />
                      )}
                    </button>
                  </div>
                </div>

                <div className="lc-code-toolbar">
                  <div className="lc-toolbar-left">
                    <select
                      className="lc-lang-select"
                      value={language}
                      onChange={(e) => onLanguageChange?.(e.target.value)}
                    >
                      {LANG_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      className={`lc-auto-toggle ${autoComplete ? "active" : ""}`}
                      onClick={() => setAutoComplete((v) => !v)}
                      title="Toggle auto-complete and bracket closing"
                    >
                      <span className="lc-auto-dot" />
                      <span>Auto</span>
                    </button>
                  </div>

                  <div className="lc-header-actions">
                    <button
                      type="button"
                      className="lc-icon-btn"
                      onClick={handleFormatCode}
                      title="Format Code"
                    >
                      <Braces size={14} />
                    </button>
                    <button
                      type="button"
                      className="lc-icon-btn"
                      onClick={handleReset}
                      title="Reset to default code definition"
                    >
                      <RotateCcw size={14} />
                    </button>
                  </div>
                </div>

                <div className="lc-editor-wrap">
                  <MonacoCodeEditor
                    value={code}
                    onChange={onCodeChange}
                    language={language === "cpp" || language === "c" ? "cpp" : language}
                    theme="vs-dark"
                    height="100%"
                    preventCopyPaste={preventCopyPaste}
                    options={{
                      fontSize: 14,
                      minimap: { enabled: false },
                      lineNumbers: "on",
                      guides: { indentation: true },
                      bracketPairColorization: { enabled: true },
                      autoClosingBrackets: autoComplete ? "always" : "never",
                      quickSuggestions: autoComplete,
                      scrollBeyondLastLine: false,
                      padding: { top: 10 },
                    }}
                    onMount={(editor) => {
                      editorRef.current = editor;
                      editor.onDidChangeCursorPosition((ev) => {
                        setCursorPos({
                          lineNumber: ev.position.lineNumber,
                          column: ev.position.column,
                        });
                      });
                    }}
                  />
                </div>

                <div className="lc-code-footer">
                  <span>{saveStatus}</span>
                  <span>
                    Ln {cursorPos.lineNumber}, Col {cursorPos.column}
                  </span>
                </div>
              </section>
            )}

            {fullscreenPanel === null && !consoleCollapsed && (
              <div
                className={`lc-resizer-h ${draggingH ? "active" : ""}`}
                onMouseDown={() => setDraggingH(true)}
              >
                <div className="lc-resizer-h-pill" />
              </div>
            )}

            {/* CONSOLE CARD */}
            {(fullscreenPanel === null || fullscreenPanel === "console") && (
              <section
                className="lc-card"
                style={{
                  flex: consoleCollapsed ? "0 0 42px" : 1,
                  marginTop: consoleCollapsed ? 8 : 0,
                }}
              >
                <div className="lc-card-tabs">
                  <div className="lc-tabs-left">
                    <button
                      type="button"
                      className={`lc-tab-btn ${consoleTab === "testcase" ? "active" : ""}`}
                      onClick={() => {
                        setConsoleTab("testcase");
                        setConsoleCollapsed(false);
                      }}
                    >
                      <CheckSquare size={14} color="#2cbb5d" />
                      <span>Testcase</span>
                    </button>
                    <span className="lc-tab-sep" />
                    <button
                      type="button"
                      className={`lc-tab-btn ${consoleTab === "result" ? "active" : ""}`}
                      onClick={() => {
                        setConsoleTab("result");
                        setConsoleCollapsed(false);
                      }}
                    >
                      <Terminal size={14} color="#2cbb5d" />
                      <span>Test Result</span>
                    </button>
                  </div>
                  <div className="lc-header-actions">
                    <button
                      type="button"
                      className="lc-icon-btn"
                      onClick={() =>
                        setFullscreenPanel(fullscreenPanel === "console" ? null : "console")
                      }
                      title={fullscreenPanel === "console" ? "Exit fullscreen" : "Fullscreen"}
                    >
                      {fullscreenPanel === "console" ? (
                        <Minimize2 size={14} />
                      ) : (
                        <Maximize2 size={14} />
                      )}
                    </button>
                    <button
                      type="button"
                      className="lc-icon-btn"
                      onClick={() => setConsoleCollapsed((v) => !v)}
                      title={consoleCollapsed ? "Expand console" : "Collapse console"}
                    >
                      {consoleCollapsed ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                  </div>
                </div>

                {!consoleCollapsed && (
                  <>
                    <div className="lc-console-body lc-scroll">
                      {consoleTab === "testcase" ? (
                        <>
                          <div className="lc-case-pills">
                            {allTestCases.map((tc, idx) => (
                              <button
                                key={tc.id}
                                type="button"
                                className={`lc-case-pill ${activeCaseIdx === idx ? "active" : ""}`}
                                onClick={() => setActiveCaseIdx(idx)}
                              >
                                <span>Case {idx + 1}</span>
                                {tc.isCustom && (
                                  <X
                                    size={12}
                                    onClick={(e) => handleRemoveCustomCase(e, idx)}
                                    style={{ opacity: 0.7 }}
                                  />
                                )}
                              </button>
                            ))}
                            <button
                              type="button"
                              className="lc-case-add-btn"
                              onClick={handleAddCustomCase}
                              title="Add custom test case"
                            >
                              <Plus size={14} />
                            </button>
                          </div>

                          {activeCase &&
                            signature.params.map((p) => (
                              <div key={p.name} className="lc-param-group">
                                <label className="lc-param-label">{p.name} =</label>
                                <textarea
                                  rows={1}
                                  className="lc-param-input"
                                  value={activeCase.params?.[p.name] ?? ""}
                                  onChange={(e) => {
                                    e.target.style.height = "auto";
                                    e.target.style.height = `${e.target.scrollHeight}px`;
                                    handleParamChange(activeCaseIdx, p.name, e.target.value);
                                  }}
                                />
                              </div>
                            ))}
                        </>
                      ) : isRunning ? (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            color: "#eff1f699",
                            padding: "16px 4px",
                            fontSize: 14,
                          }}
                        >
                          <Loader2 size={16} className="animate-spin" />
                          <span>Running test cases...</span>
                        </div>
                      ) : !runResult ? (
                        <div style={{ color: "#eff1f666", fontSize: 13, padding: "12px 4px" }}>
                          You must run your code first.
                        </div>
                      ) : runResult.formattedError ||
                        runResult.compileError ||
                        (runResult.verdict &&
                          ["Compile Error", "Runtime Error", "Time Limit Exceeded", "Memory Limit Exceeded"].includes(
                            runResult.verdict
                          )) ? (
                        renderErrorBox(runResult)
                      ) : (
                        <>
                          <div className="lc-verdict-row">
                            <span
                              className={`lc-verdict-title ${
                                runResult.allPassed || runResult.verdict === "Accepted"
                                  ? "accepted"
                                  : "error"
                              }`}
                            >
                              {runResult.verdict ||
                                (runResult.allPassed ? "Accepted" : "Wrong Answer")}
                            </span>
                            {runResult.runtimeMs != null && (
                              <span className="lc-verdict-runtime">
                                Runtime: {runResult.runtimeMs} ms
                              </span>
                            )}
                          </div>

                          {resultCases.length > 0 && (
                            <div className="lc-case-pills">
                              {resultCases.map((rc, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  className={`lc-case-pill ${
                                    activeResultCaseIdx === idx ? "active" : ""
                                  }`}
                                  onClick={() => setActiveResultCaseIdx(idx)}
                                >
                                  {rc.passed ? (
                                    <CheckCircle2 size={13} color="#2cbb5d" />
                                  ) : (
                                    <XCircle size={13} color="#ef4743" />
                                  )}
                                  <span>Case {idx + 1}</span>
                                </button>
                              ))}
                            </div>
                          )}

                          {activeResCase && (
                            <>
                              <div className="lc-section-label">Input</div>
                              {signature.params.map((p) => {
                                const parsedIn = parseCaseInputsToParams(
                                  activeResCase.input,
                                  signature.params
                                );
                                return (
                                  <div key={p.name} className="lc-result-box">
                                    <div className="lc-result-box-label">{p.name} =</div>
                                    <div className="lc-result-box-val">
                                      {parsedIn[p.name] ?? ""}
                                    </div>
                                  </div>
                                );
                              })}

                              {activeResCase.stdout && (
                                <>
                                  <div className="lc-section-label">Stdout</div>
                                  <div className="lc-result-box">
                                    <div className="lc-result-box-val">{activeResCase.stdout}</div>
                                  </div>
                                </>
                              )}

                              <div className="lc-section-label">Output</div>
                              <div className="lc-result-box">
                                <div className="lc-result-box-val">
                                  {activeResCase.actualOutput ?? ""}
                                </div>
                                <button
                                  type="button"
                                  className="lc-copy-btn"
                                  onClick={() =>
                                    handleCopy("out", activeResCase.actualOutput ?? "")
                                  }
                                  title="Copy Output"
                                >
                                  {copiedKey === "out" ? (
                                    <Check size={14} color="#2cbb5d" />
                                  ) : (
                                    <Copy size={14} />
                                  )}
                                </button>
                              </div>

                              {activeResCase.expectedOutput !== null &&
                                activeResCase.expectedOutput !== undefined &&
                                activeResCase.expectedOutput !== "" && (
                                  <>
                                    <div className="lc-section-label">Expected</div>
                                    <div className="lc-result-box">
                                      <div className="lc-result-box-val">
                                        {activeResCase.expectedOutput}
                                      </div>
                                    </div>
                                  </>
                                )}
                            </>
                          )}
                        </>
                      )}
                    </div>

                    <div className="lc-console-footer">
                      <span>&lt;/&gt; Source</span>
                      <HelpCircle size={13} />
                    </div>
                  </>
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
