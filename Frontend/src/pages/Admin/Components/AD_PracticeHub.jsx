import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import * as XLSX from "xlsx";
import { Check, Code, Plus, Edit, Trash2, ListChecks, Send, Eye, CheckCircle2, XCircle, Clock, Award, Search, Filter, X, FileCode, FileCode2, Layers, ChevronRight, TrendingUp, Terminal, Sparkles, ChevronDown, AlertCircle, AlertTriangle, Cpu, Zap, CheckCheck, RefreshCw, User, MessageSquare, History, RotateCcw, Briefcase, Target, Database, BookOpen, ArrowLeft, Upload, Download } from "lucide-react";
import PlanItemsManager from "./PlanItemsManager";
import { Card, CardContent } from "../../../components/ui/Card";
import { Badge } from "../../../components/ui/Badge";
import { apiFetch } from "../../../utils/api";
import { toLocalDateISO, formatLocalDate } from "../../../utils/dateTime";
import { getSharedCodingTasks, addSharedCodingTask, EVENTS } from "../../../utils/sharedStore";
import CustomSelect from "../../../components/ui/CustomSelect";
import LeetCodeProblemConfig from "../../../components/ui/LeetCodeProblemConfig";
import TestCasesActionBar from "../../../components/ui/TestCasesActionBar";
import { generateExpectedOutputForInput } from "../../../utils/testCaseActions";
import "../Styles/AD_PracticeHub.css";

/* ── Dropdown for Admin PracticeProblems (Uses CustomSelect) ── */
function AdminPpSelect(props) {
  return <CustomSelect {...props} />;
}

const getStudentInitials = (name) => {
  if (!name) return "ST";
  const parts = name.trim().split(" ");
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
};

const AVATAR_GRADIENTS = [
  "linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)",
  "linear-gradient(135deg, #0284c7 0%, #2563eb 100%)",
  "linear-gradient(135deg, #059669 0%, #10b981 100%)",
  "linear-gradient(135deg, #d97706 0%, #f59e0b 100%)",
  "linear-gradient(135deg, #e11d48 0%, #f43f5e 100%)",
  "linear-gradient(135deg, #7c3aed 0%, #db2777 100%)",
];

const getAvatarBg = (id, idx) => {
  const num = Number(id) || idx || 0;
  return AVATAR_GRADIENTS[num % AVATAR_GRADIENTS.length];
};

const getLanguageBadgeInfo = (lang) => {
  const l = String(lang || "").toLowerCase();
  if (l.includes("java") && !l.includes("script")) {
    return { bg: "#ede9fe", color: "#6d28d9", border: "#ddd6fe", label: "JAVA" };
  }
  if (l.includes("python")) {
    return { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0", label: "PYTHON" };
  }
  if (l.includes("c++") || l.includes("cpp")) {
    return { bg: "#e0f2fe", color: "#0369a1", border: "#bae6fd", label: "C++" };
  }
  if (l.includes("script") || l.includes("js")) {
    return { bg: "#fef3c7", color: "#b45309", border: "#fde68a", label: "JAVASCRIPT" };
  }
  return { bg: "#f1f5f9", color: "#475569", border: "#e2e8f0", label: (lang || "CODE").toUpperCase() };
};

const getStatusBadgeInfo = (status) => {
  const s = String(status || "").toLowerCase();
  if (s === "accepted") {
    return {
      bg: "#ecfdf5",
      color: "#065f46",
      border: "#a7f3d0",
      icon: <CheckCircle2 size={13} />,
      label: "Accepted"
    };
  }
  if (s.includes("wrong")) {
    return {
      bg: "#fef2f2",
      color: "#991b1b",
      border: "#fecaca",
      icon: <XCircle size={13} />,
      label: "Wrong Answer"
    };
  }
  if (s.includes("time") || s.includes("tle")) {
    return {
      bg: "#faf5ff",
      color: "#6b21a8",
      border: "#e9d5ff",
      icon: <Clock size={13} />,
      label: "Time Limit Exceeded"
    };
  }
  return {
    bg: "#fff7ed",
    color: "#9a3412",
    border: "#ffedd5",
    icon: <AlertCircle size={13} />,
    label: status || "Runtime Error"
  };
};

const initialCodingProblems = [];
const mockAssignments = [];

export default function AdminPracticeProblems({ role = "admin" }) {
  const isMentor = role === "mentor";
  const baseEndpoint = isMentor ? "/mentor/practice-problems" : "/admin/practice-problems";
  const routeBase = isMentor ? "/mentor/coding-practice" : "/admin/practice";
  const navigate = useNavigate();
  const { planId: routePlanId } = useParams();

  const [activeTab, setActiveTab] = useState("bank");
  const [adminSelectedPlan, setAdminSelectedPlan] = useState(null); // null = Practice Plans Hub (Admin only), "ALL" = all coding problems, or plan object
  const [planFeedback, setPlanFeedback] = useState({ type: "", text: "" });
  const [topicFilter, setTopicFilter] = useState("All");
  const [planSearch, setPlanSearch] = useState("");
  const [planTypeFilter, setPlanTypeFilter] = useState("All");
  const [showCodingBulkModal, setShowCodingBulkModal] = useState(false);
  const [codingBulkRows, setCodingBulkRows] = useState([]);
  const [codingBulkFileName, setCodingBulkFileName] = useState("");
  const [importingCodingBulk, setImportingCodingBulk] = useState(false);

  // API + Local State
  const [problems, setProblems] = useState(initialCodingProblems);
  const [batches, setBatches] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [submissionSearch, setSubmissionSearch] = useState("");
  const [submissionStatusFilter, setSubmissionStatusFilter] = useState("All");
  const [viewingSubmission, setViewingSubmission] = useState(null);
  const [submissionFeedback, setSubmissionFeedback] = useState("");
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [feedbackSuccessMsg, setFeedbackSuccessMsg] = useState("");

  const handleOpenSubmission = (s) => {
    setViewingSubmission(s);
    setSubmissionFeedback(s.feedback || "");
    setFeedbackSuccessMsg("");
  };

  const handleSaveFeedback = async (submissionId) => {
    if (!submissionId) return;
    setSavingFeedback(true);
    setFeedbackSuccessMsg("");
    try {
      const res = await apiFetch(`${baseEndpoint}/submissions/${submissionId}/feedback`, {
        method: "PATCH",
        body: JSON.stringify({ feedback: submissionFeedback })
      });
      if (res && res.data) {
        setViewingSubmission(prev => ({
          ...prev,
          feedback: res.data.feedback,
          feedbackBy: res.data.feedbackBy,
          feedbackAt: res.data.feedbackAt
        }));
        setSubmissions(prev => prev.map(s => s.id === submissionId ? {
          ...s,
          feedback: res.data.feedback,
          feedbackBy: res.data.feedbackBy,
          feedbackAt: res.data.feedbackAt
        } : s));
        setFeedbackSuccessMsg("Feedback saved successfully!");
        setTimeout(() => setFeedbackSuccessMsg(""), 3500);
      }
    } catch (err) {
      alert("Failed to save feedback: " + (err.message || "Unknown error"));
    } finally {
      setSavingFeedback(false);
    }
  };

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingProblemId, setEditingProblemId] = useState(null);
  const [showTestCaseModal, setShowTestCaseModal] = useState(false);
  const [selectedProblem, setSelectedProblem] = useState(null);
  const [solutionModalProblem, setSolutionModalProblem] = useState(null);
  const [questionModalProblem, setQuestionModalProblem] = useState(null);
  const [copiedSolution, setCopiedSolution] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState("All");
  const [studyPlanFilter, setStudyPlanFilter] = useState("All");
  const [studyPlans, setStudyPlans] = useState([]);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const DEFAULT_BULK_COLUMNS = {
    coding: "Title, Topic, Difficulty, XP, Language, Description, SampleInput, SampleOutput",
    interview: "Title, Description, Category, Difficulty, Answer, Explanation",
    mcq: "Title, Category, Difficulty, OptionA, OptionB, OptionC, OptionD, CorrectOption, Explanation",
    general: "Title, Description, Category, Difficulty, Answer, Explanation",
  };

  const [planForm, setPlanForm] = useState({
    title: "",
    subtitle: "",
    planType: "coding",
    instructions: "",
    status: "active",
    allowBulkUpload: true,
    bulkTemplateColumns: DEFAULT_BULK_COLUMNS.coding,
    colorTheme: "blue",
    iconName: "Code2",
    isFeatured: true,
  });

  const emptyProbState = {
    title: "",
    batch: "All Batches",
    batchId: null,
    topic: "",
    difficulty: "Easy",
    language: "All",
    xp: "",
    companies: "",
    studyPlanId: "",
    timeLimit: "",
    memoryLimit: "",
    description: "",
    dueDate: "",
    dailyDate: "",
    srNo: "",
    sampleInput: "",
    sampleOutput: "",
    referenceLanguage: "Java",
    referenceSolution: "",
    executionMode: "testcase",
    testCases: [],
  };

  const [newProb, setNewProb] = useState(emptyProbState);

  const [formTestCase, setFormTestCase] = useState({ input: "", output: "", isHidden: false });
  const [newTestCase, setNewTestCase] = useState({ input: "", output: "", isHidden: false });

  // AI Problem Generator State
  const [showAiModal, setShowAiModal] = useState(false);
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [aiPromptTopic, setAiPromptTopic] = useState("");
  const [aiDifficulty, setAiDifficulty] = useState("Medium");
  const [aiLanguage, setAiLanguage] = useState("All");
  const [aiBatch, setAiBatch] = useState("All Batches");

  // Tab 2: Problem History States
  const [historySearch, setHistorySearch] = useState("");
  const [historyDifficultyFilter, setHistoryDifficultyFilter] = useState("All");

  const handleGenerateProblemAI = async (topicToUse, diffToUse, langToUse, batchToUse) => {
    const topic = (topicToUse || aiPromptTopic || "").trim() || "Arrays & Hashing";
    const difficulty = diffToUse || aiDifficulty || "Medium";
    const assignedLang = langToUse || aiLanguage || "All";
    const assignedBatch = batchToUse || aiBatch || "All Batches";
    const matchedBatchObj = batches.find(b => b.name === assignedBatch);
    setIsGeneratingAI(true);
    try {
      const res = await apiFetch(`${baseEndpoint}/generate-ai`, {
        method: "POST",
        body: JSON.stringify({ topic, difficulty }),
      });
      if (res && res.data) {
        const d = res.data;
        setNewProb({
          title: d.title || "",
          batch: assignedBatch,
          batchId: matchedBatchObj ? matchedBatchObj.id : null,
          topic: d.category || d.topic || topic,
          difficulty: d.difficulty || difficulty,
          language: assignedLang,
          xp: d.points || (difficulty === "Easy" ? 50 : difficulty === "Medium" ? 100 : 150),
          companies: d.tags || d.companies || "",
          studyPlanId: studyPlans[0]?.id ? String(studyPlans[0].id) : "",
          timeLimit: d.timeLimit || "1.0s",
          memoryLimit: d.memoryLimit || "256 MB",
          description: d.description || "",
          dueDate: "",
          sampleInput: d.sampleInput || "",
          sampleOutput: d.sampleOutput || "",
          testCases: Array.isArray(d.testCases) ? d.testCases : [],
        });
        setShowAiModal(false);
        setShowAddModal(true);
      }
    } catch (err) {
      console.error("AI Coding Problem Generation failed:", err);
      alert("Failed to generate AI coding problem: " + (err.message || "Unknown error"));
    } finally {
      setIsGeneratingAI(false);
    }
  };

  const handleAddTestCaseToForm = (e) => {
    e.preventDefault();
    if (!formTestCase.input.trim() && !formTestCase.output.trim()) return;
    setNewProb((prev) => ({
      ...prev,
      testCases: [
        ...prev.testCases,
        {
          id: `tc-${Date.now()}-${Math.random()}`,
          input: formTestCase.input,
          output: formTestCase.output,
          expectedOutput: formTestCase.output,
          expected_output: formTestCase.output,
          isHidden: Boolean(formTestCase.isHidden),
          is_hidden: Boolean(formTestCase.isHidden),
        },
      ],
    }));
    setFormTestCase({ input: "", output: "", isHidden: false });
  };

  const handleRemoveTestCaseFromForm = (idToRemove) => {
    setNewProb((prev) => ({
      ...prev,
      testCases: prev.testCases.filter((tc) => tc.id !== idToRemove),
    }));
  };

  const fetchApiProblems = async () => {
    try {
      const apiRes = await apiFetch(baseEndpoint);
      const rawList = (apiRes && Array.isArray(apiRes.data)) ? apiRes.data : (Array.isArray(apiRes) ? apiRes : []);
      const mapped = rawList.map((p) => {
        if (!p || typeof p !== "object") return null;
        const title = (p.title || "").trim();
        const normTopic = p.category || p.topic || "General DSA";
        const normDiff = p.difficulty || "Medium";
        const normXp = Number(p.points || p.xp || 50);

        let normCompanies = ["Core DSA"];
        const rawTags = p.tags || p.companies;
        if (Array.isArray(rawTags) && rawTags.length > 0) {
          normCompanies = rawTags.map(t => String(t).trim()).filter(Boolean);
        } else if (typeof rawTags === 'string' && rawTags.trim()) {
          normCompanies = rawTags.split(',').map(t => t.trim()).filter(Boolean);
        }

        const normTestCases = Array.isArray(p.testCases) ? p.testCases.map((tc, idx) => ({
          id: tc?.id || idx + 1,
          input: tc?.input || "",
          output: tc?.expected_output || tc?.output || "",
          expectedOutput: tc?.expected_output || tc?.output || "",
          isHidden: Boolean(tc?.is_hidden || tc?.isHidden)
        })) : [];

        let parsedExamples = [];
        const rawExamples = p.examples_list || p.examplesList || null;
        if (Array.isArray(rawExamples)) {
          parsedExamples = rawExamples;
        } else if (typeof rawExamples === "string" && rawExamples.trim()) {
          try {
            const arr = JSON.parse(rawExamples);
            if (Array.isArray(arr)) parsedExamples = arr;
          } catch {}
        }
        const firstEx = parsedExamples[0] || {};
        const sampleInput = p.sample_input || p.sampleInput || firstEx.input || "";
        const sampleOutput = p.sample_output || p.sampleOutput || firstEx.output || "";

        return {
          id: p.id,
          srNo: p.srNo ?? p.sr_no ?? null,
          title,
          batch: p.batch || p.batch_name || p.associated_batch_name || "All Batches",
          batchId: p.batch_id || null,
          topic: normTopic,
          difficulty: normDiff,
          language: p.language || "All",
          xp: normXp,
          companies: normCompanies,
          studyPlanId: p.study_plan_id ?? p.studyPlanId ?? null,
          studyPlanTitle: p.study_plan_title || p.studyPlanTitle || "Practice Problems",
          dueDate: p.dueDate || (p.due_date ? toLocalDateISO(p.due_date, "") : ""),
          timeLimit: p.timeLimit || "1.0s",
          memoryLimit: p.memoryLimit || "128 MB",
          description: p.description || "Solve the algorithmic coding challenge according to problem constraints.",
          sampleInput,
          sampleOutput,
          examples_list: parsedExamples.length > 0 ? parsedExamples : null,
          referenceSolution: p.reference_solution || p.referenceSolution || "",
          referenceLanguage: p.reference_language || p.referenceLanguage || (p.language && p.language !== "All" ? p.language : "Java"),
          executionMode: p.execution_mode || p.executionMode || "testcase",
          testCases: normTestCases,
          createdAt: p.created_at || p.createdAt || null,
        };
      }).filter(Boolean).filter(p => p.title);

      setProblems(mapped);
    } catch (err) {
      console.error("Failed to load practice problems from DB:", err);
      setProblems([]);
    }
  };

  const fetchBatches = async () => {
    try {
      const endpoint = isMentor ? "/mentor/batches" : "/batches";
      const res = await apiFetch(endpoint);
      const rawList = Array.isArray(res?.data?.batches)
        ? res.data.batches
        : (Array.isArray(res?.data)
            ? res.data
            : (Array.isArray(res?.batches)
                ? res.batches
                : (Array.isArray(res) ? res : [])));
      if (Array.isArray(rawList)) {
        setBatches(rawList);
        if (isMentor) {
          const firstBatch = rawList[0];
          const defaultBatchName = firstBatch ? firstBatch.name : "";
          const defaultBatchId = firstBatch ? (firstBatch.batchId || parseInt(String(firstBatch.id).replace(/^b-/i, ''), 10) || firstBatch.id) : null;
          setNewProb(prev => {
            if (!prev.batch || prev.batch === "All Batches") {
              return { ...prev, batch: defaultBatchName, batchId: defaultBatchId };
            }
            return prev;
          });
          setAiBatch(prev => (!prev || prev === "All Batches" ? defaultBatchName : prev));
        }
      }
    } catch (err) {
      console.error("Failed to load batches:", err);
      setBatches([]);
    }
  };

  const fetchSubmissions = async () => {
    setLoadingSubmissions(true);
    try {
      const res = await apiFetch(`${baseEndpoint}/submissions`);
      const list = (res && Array.isArray(res.data)) ? res.data : (Array.isArray(res) ? res : []);
      setSubmissions(list);
    } catch (err) {
      console.warn(`Failed to load ${baseEndpoint}/submissions, trying fallback:`, err);
      try {
        const alt = await apiFetch("/coding-submissions");
        const list = (alt && Array.isArray(alt.data)) ? alt.data : (Array.isArray(alt) ? alt : []);
        setSubmissions(list);
      } catch (e) {
        setSubmissions([]);
      }
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const fetchStudyPlans = async () => {
    try {
      const res = await apiFetch(`${baseEndpoint}/study-plans`);
      const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
      setStudyPlans(list);
    } catch (err) {
      console.warn("Failed to load study plans:", err);
      setStudyPlans([]);
    }
  };

  const showPlanToast = (type, text) => {
    setPlanFeedback({ type, text });
    setTimeout(() => setPlanFeedback({ type: "", text: "" }), 3500);
  };

  const PLAN_TYPE_META = {
    coding: { label: "Coding Problems", badgeClass: "coding", defaultIcon: "Code2" },
    interview: { label: "Interview Questions", badgeClass: "interview", defaultIcon: "Briefcase" },
    mcq: { label: "MCQ Questions", badgeClass: "mcq", defaultIcon: "Target" },
    general: { label: "General Practice", badgeClass: "general", defaultIcon: "Award" },
  };

  const handleDownloadCodingTemplate = () => {
    const customCols = String(
      (adminSelectedPlan && adminSelectedPlan !== "ALL" && adminSelectedPlan.bulkTemplateColumns) ||
      DEFAULT_BULK_COLUMNS.coding
    )
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);

    const sampleValues = {
      title: "Two Sum",
      topic: "Arrays & Hashing",
      difficulty: "Easy",
      xp: 50,
      language: "All",
      tags: "Amazon, Google",
      description: "Return indices of the two numbers such that they add up to target.",
      sampleinput: "4\n2 7 11 15\n9",
      sampleoutput: "0 1",
      executionmode: "testcase",
      testcase1input: "4\n2 7 11 15\n9",
      testcase1output: "0 1",
      testcase1hidden: "false",
      testcase2input: "3\n3 2 4\n6",
      testcase2output: "1 2",
      testcase2hidden: "true",
    };
    const rowObj = {};
    customCols.forEach((col) => {
      const key = col.toLowerCase().replace(/\s+/g, "");
      rowObj[col] = sampleValues[key] !== undefined ? sampleValues[key] : "";
    });
    const ws = XLSX.utils.json_to_sheet([rowObj]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "CodingProblems");
    XLSX.writeFile(wb, "coding_problems_template.xlsx");
  };

  const handleCodingBulkFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCodingBulkFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json(sheet, { defval: "" });
      const parsed = json
        .map((r) => {
          const norm = {};
          Object.keys(r).forEach((k) => {
            norm[k.trim().toLowerCase()] = r[k];
          });
          const title = String(norm.title || norm["problem title"] || "").trim();
          if (!title) return null;
          const diffRaw = String(norm.difficulty || "Medium").trim();
          const difficulty = ["Easy", "Medium", "Hard"].includes(diffRaw) ? diffRaw : "Medium";
          const rawMode = String(norm.executionmode || norm.execution_mode || norm.mode || "").trim().toLowerCase();
          const executionMode = rawMode.includes("interactive") ? "interactive" : "testcase";

          // Parse dedicated test case columns (e.g. TestCase1Input / TestCase1Output / TestCase1Hidden, TC1Input, etc.)
          const testCases = [];
          const compactMap = {};
          Object.keys(norm).forEach((k) => {
            compactMap[k.replace(/[^a-z0-9]/g, "")] = norm[k];
          });
          if (compactMap.testcases) {
            try {
              const arr = JSON.parse(String(compactMap.testcases));
              if (Array.isArray(arr)) {
                arr.forEach((tc) => {
                  const inp = String(tc?.input ?? "").trim();
                  const out = String(tc?.expectedOutput ?? tc?.expected_output ?? tc?.output ?? "").trim();
                  if (inp || out) {
                    testCases.push({ input: inp, expectedOutput: out, isHidden: Boolean(tc?.isHidden ?? tc?.is_hidden) });
                  }
                });
              }
            } catch (_) {}
          }
          for (let idx = 1; idx <= 20; idx += 1) {
            const inp = String(
              compactMap[`testcase${idx}input`] ??
              compactMap[`tc${idx}input`] ??
              compactMap[`test${idx}input`] ??
              ""
            ).trim();
            const out = String(
              compactMap[`testcase${idx}output`] ??
              compactMap[`testcase${idx}expectedoutput`] ??
              compactMap[`tc${idx}output`] ??
              compactMap[`test${idx}output`] ??
              ""
            ).trim();
            const hidRaw = String(
              compactMap[`testcase${idx}hidden`] ??
              compactMap[`testcase${idx}ishidden`] ??
              compactMap[`tc${idx}hidden`] ??
              compactMap[`test${idx}hidden`] ??
              ""
            ).trim().toLowerCase();
            if (inp || out) {
              testCases.push({
                input: inp,
                expectedOutput: out,
                isHidden: hidRaw === "true" || hidRaw === "1" || hidRaw === "yes" || hidRaw === "hidden",
              });
            }
          }

          const referenceSolution = String(
            compactMap.referencesolution ??
            compactMap.solution ??
            compactMap.solutioncode ??
            compactMap.code ??
            compactMap.answer ??
            ""
          ).trim();
          const referenceLanguage = String(
            compactMap.referencelanguage ??
            compactMap.solutionlanguage ??
            ""
          ).trim();

          return {
            title,
            topic: String(norm.topic || norm.category || "General DSA").trim() || "General DSA",
            difficulty,
            xp: Number(norm.xp || norm.points || 50) || 50,
            language: String(norm.language || "All").trim() || "All",
            tags: String(norm.tags || norm.companies || "").trim(),
            description: String(norm.description || "").trim(),
            sampleInput: String(norm.sampleinput || norm.sample_input || norm.input || "").trim(),
            sampleOutput: String(norm.sampleoutput || norm.sample_output || norm.output || "").trim(),
            executionMode,
            referenceSolution,
            referenceLanguage,
            testCases,
          };
        })
        .filter(Boolean);
      setCodingBulkRows(parsed);
      if (parsed.length === 0) {
        showPlanToast("error", "No valid rows found. Ensure a 'Title' column exists.");
      }
    } catch (err) {
      showPlanToast("error", "Failed to read file: " + (err.message || "Invalid file"));
      setCodingBulkRows([]);
    }
  };

  const handleCodingBulkImportSubmit = async () => {
    if (codingBulkRows.length === 0) return;
    setImportingCodingBulk(true);
    try {
      const defaultBatchName = isMentor && batches.length > 0 ? batches[0].name : (isMentor ? "" : "All Batches");
      const defaultBatchId = isMentor && batches.length > 0 ? (batches[0].batchId || parseInt(String(batches[0].id).replace(/^b-/i, ''), 10) || batches[0].id) : null;
      const targetPlanId =
        !isMentor && adminSelectedPlan && adminSelectedPlan !== "ALL"
          ? adminSelectedPlan.id
          : (studyPlans.find((sp) => (sp.planType || "coding") === "coding")?.id || null);

      const res = await apiFetch(`${baseEndpoint}/bulk`, {
        method: "POST",
        body: JSON.stringify({
          problems: codingBulkRows,
          studyPlanId: targetPlanId,
          batch: defaultBatchName,
          batch_id: defaultBatchId,
        }),
      });
      const count = res?.data?.insertedCount ?? codingBulkRows.length;
      showPlanToast("success", `Successfully imported ${count} coding problems.`);
      setShowCodingBulkModal(false);
      setCodingBulkRows([]);
      setCodingBulkFileName("");
      await fetchApiProblems();
      await fetchStudyPlans();
    } catch (err) {
      showPlanToast("error", err.message || "Bulk upload failed.");
    } finally {
      setImportingCodingBulk(false);
    }
  };

  const handleOpenAddPlan = () => {
    setEditingPlanId(null);
    setPlanForm({
      title: "",
      subtitle: "",
      planType: "coding",
      instructions: "",
      status: "active",
      allowBulkUpload: true,
      bulkTemplateColumns: DEFAULT_BULK_COLUMNS.coding,
      colorTheme: "blue",
      iconName: "Code2",
      isFeatured: true,
    });
    setShowPlanModal(true);
  };

  const handleOpenEditPlan = (plan) => {
    const pType = plan.planType || "coding";
    setEditingPlanId(plan.id);
    setPlanForm({
      title: plan.title || "",
      subtitle: plan.subtitle || "",
      planType: pType,
      instructions: plan.instructions || "",
      status: plan.status || "active",
      allowBulkUpload: plan.allowBulkUpload !== undefined ? Boolean(plan.allowBulkUpload) : true,
      bulkTemplateColumns: plan.bulkTemplateColumns || DEFAULT_BULK_COLUMNS[pType] || DEFAULT_BULK_COLUMNS.coding,
      colorTheme: plan.colorTheme || "blue",
      iconName: plan.iconName || "Code2",
      isFeatured: Boolean(plan.isFeatured),
    });
    setShowPlanModal(true);
  };

  const handleSaveStudyPlan = async (e) => {
    e.preventDefault();
    if (!planForm.title.trim()) {
      showPlanToast("error", "Plan Name is required.");
      return;
    }
    setSavingPlan(true);
    try {
      if (editingPlanId) {
        await apiFetch(`${baseEndpoint}/study-plans/${editingPlanId}`, {
          method: "PUT",
          body: JSON.stringify(planForm),
        });
        showPlanToast("success", `Plan "${planForm.title.trim()}" updated successfully.`);
      } else {
        await apiFetch(`${baseEndpoint}/study-plans`, {
          method: "POST",
          body: JSON.stringify({ ...planForm, sortOrder: studyPlans.length + 1 }),
        });
        showPlanToast("success", `Plan "${planForm.title.trim()}" created successfully.`);
      }
      setShowPlanModal(false);
      await fetchStudyPlans();
      await fetchApiProblems();
    } catch (err) {
      showPlanToast("error", err.message || "Failed to save practice plan.");
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeleteStudyPlan = async (plan) => {
    if (!window.confirm(`Delete practice plan "${plan.title}"? All questions inside this plan will also be removed or unlinked.`)) return;
    try {
      await apiFetch(`${baseEndpoint}/study-plans/${plan.id}`, { method: "DELETE" });
      showPlanToast("success", `Plan "${plan.title}" deleted.`);
      if (adminSelectedPlan && adminSelectedPlan !== "ALL" && String(adminSelectedPlan.id) === String(plan.id)) {
        setAdminSelectedPlan(null);
        navigate(routeBase);
      }
      await fetchStudyPlans();
      await fetchApiProblems();
    } catch (err) {
      showPlanToast("error", err.message || "Failed to delete practice plan.");
    }
  };

  useEffect(() => {
    fetchStudyPlans();
    fetchApiProblems();
    fetchBatches();
    fetchSubmissions();
  }, []);

  useEffect(() => {
    if (isMentor) return;
    if (routePlanId) {
      const matched = studyPlans.find((sp) => String(sp.id) === String(routePlanId));
      if (matched) {
        const isPlanSwitch = String(adminSelectedPlan?.id || "") !== String(matched.id);
        setAdminSelectedPlan(matched);
        setStudyPlanFilter(String(matched.id));
        if (isPlanSwitch) {
          setActiveTab("bank");
        }
      }
    } else if (adminSelectedPlan !== "ALL") {
      setAdminSelectedPlan(null);
      setStudyPlanFilter("All");
    }
  }, [routePlanId, studyPlans, isMentor]);

  useEffect(() => {
    if (activeTab === "submissions") {
      fetchSubmissions();
    }
  }, [activeTab]);

  const filteredSubmissions = submissions.filter((s) => {
    if (submissionStatusFilter !== "All") {
      if (s.status?.toLowerCase() !== submissionStatusFilter.toLowerCase()) {
        return false;
      }
    }
    if (submissionSearch.trim()) {
      const q = submissionSearch.toLowerCase();
      const matchName = (s.studentName || "").toLowerCase().includes(q);
      const matchRoll = (s.rollNo || "").toLowerCase().includes(q);
      const matchEmail = (s.studentEmail || "").toLowerCase().includes(q);
      const matchProb = (s.problemTitle || "").toLowerCase().includes(q);
      const matchLang = (s.language || "").toLowerCase().includes(q);
      if (!matchName && !matchRoll && !matchEmail && !matchProb && !matchLang) {
        return false;
      }
    }
    return true;
  });

  const filteredHistoryProblems = problems.filter((p) => {
    if (historyDifficultyFilter !== "All") {
      if ((p.difficulty || "").toLowerCase() !== historyDifficultyFilter.toLowerCase()) return false;
    }
    if (historySearch.trim()) {
      const q = historySearch.trim().toLowerCase();
      const cleanQ = q.replace(/^#/, "");
      const mSr = cleanQ !== "" && String(p.srNo ?? p.id ?? "").toLowerCase().includes(cleanQ);
      const mTitle = (p.title || "").toLowerCase().includes(q);
      const mTopic = (p.topic || "").toLowerCase().includes(q);
      const mBatch = (p.batch || "").toLowerCase().includes(q);
      if (!mSr && !mTitle && !mTopic && !mBatch) return false;
    }
    return true;
  });

  const handleOpenEditProblem = (p) => {
    setEditingProblemId(p.id);
    const assignedBatch = p.batch || "All Batches";
    const matchedBatch = batches.find(b => b.name === assignedBatch);
    const rawTestCases = Array.isArray(p.testCases) ? p.testCases : [];
    setNewProb({
      title: p.title || "",
      batch: assignedBatch,
      batchId: p.batchId || p.batch_id || (matchedBatch ? matchedBatch.id : null),
      topic: p.topic || "",
      difficulty: p.difficulty || "Easy",
      language: p.language || "All",
      xp: p.xp || 50,
      companies: Array.isArray(p.companies) ? p.companies.join(", ") : (p.companies || ""),
      studyPlanId: p.studyPlanId ? String(p.studyPlanId) : (studyPlans[0]?.id ? String(studyPlans[0].id) : ""),
      timeLimit: p.timeLimit || "1.0s",
      memoryLimit: p.memoryLimit || "128 MB",
      description: p.description || "",
      dueDate: p.dueDate || "",
      dailyDate: p.dailyDate || p.daily_date || "",
      srNo: p.srNo ?? p.sr_no ?? "",
      sampleInput: p.sampleInput || "",
      sampleOutput: p.sampleOutput || "",
      examples_list: p.examples_list || null,
      referenceLanguage: p.referenceLanguage || p.reference_language || (p.language && p.language !== "All" ? p.language : "Java"),
      referenceSolution: p.referenceSolution || p.reference_solution || "",
      executionMode: p.executionMode || p.execution_mode || "testcase",
      outputMatching: p.outputMatching || p.output_matching || "flexible",
      testCases: rawTestCases.map((tc, idx) => ({
        id: tc.id || `tc-${idx}-${Date.now()}`,
        input: tc.input || "",
        output: tc.output || tc.expectedOutput || tc.expected_output || "",
        expectedOutput: tc.expectedOutput || tc.output || tc.expected_output || "",
        expected_output: tc.expected_output || tc.output || tc.expectedOutput || "",
        isHidden: Boolean(tc.isHidden ?? tc.is_hidden),
        is_hidden: Boolean(tc.isHidden ?? tc.is_hidden),
        weightage: tc.weightage ? Number(tc.weightage) : 1,
      })),
    });
    setFormTestCase({ input: "", output: "", isHidden: false });
    setShowAddModal(true);
  };

  const handleCreateProblem = async (e) => {
    e.preventDefault();
    if (!newProb.title.trim()) return;

    if (isMentor && batches.length === 0) {
      alert("Cannot create problem: No batches assigned to you.");
      return;
    }
    if (newProb.executionMode === "leetcode" && !newProb.function_signature?.functionName?.trim()) {
      alert("Please configure a Function Name in LeetCode Function Signature before saving.");
      return;
    }

    const chosenBatchName = isMentor && batches.length > 0 && (!newProb.batch || newProb.batch === "All Batches")
      ? batches[0].name
      : (newProb.batch || (isMentor ? "" : "All Batches"));
    const matchedBatch = batches.find(b => b.name === chosenBatchName);
    const chosenBatchId = newProb.batchId || (matchedBatch ? (matchedBatch.batchId || parseInt(String(matchedBatch.id).replace(/^b-/i, ''), 10) || matchedBatch.id) : null);

    const sIn = String(newProb.sampleInput || "").trim();
    const sOut = String(newProb.sampleOutput || "").trim();
    const existingExamples = Array.isArray(newProb.examples_list) ? newProb.examples_list : [];
    const resolvedExamplesList = (sIn || sOut)
      ? [{ input: sIn, output: sOut }, ...existingExamples.slice(1)]
      : (existingExamples.length > 1 ? existingExamples.slice(1) : null);

    const payload = {
      title: newProb.title.trim(),
      batch: chosenBatchName,
      batch_id: chosenBatchId,
      batchName: chosenBatchName,
      topic: newProb.topic,
      category: newProb.topic,
      difficulty: newProb.difficulty,
      language: newProb.language === "All" ? "" : newProb.language,
      xp: Number(newProb.xp) || 50,
      points: Number(newProb.xp) || 50,
      companies: newProb.companies,
      tags: newProb.companies,
      timeLimit: newProb.timeLimit || "1.0s",
      memoryLimit: newProb.memoryLimit || "128 MB",
      description: newProb.description || "",
      dueDate: newProb.dueDate || "",
      dailyDate: newProb.dailyDate || "",
      srNo: newProb.srNo !== "" ? Number(newProb.srNo) : undefined,
      studyPlanId: newProb.studyPlanId ? Number(newProb.studyPlanId) : (studyPlans[0]?.id || null),
      sampleInput: sIn,
      sampleOutput: sOut,
      reference_solution: newProb.referenceSolution || "",
      reference_language: newProb.referenceLanguage || (newProb.language && newProb.language !== "All" ? newProb.language : "Java"),
      execution_mode: newProb.executionMode || "testcase",
      output_matching: newProb.outputMatching || "flexible",
      function_signature: newProb.function_signature || null,
      starter_code: newProb.starter_code || null,
      hints: newProb.hints || null,
      constraints_list: newProb.constraints_list || null,
      examples_list: resolvedExamplesList,
      editorial: newProb.editorial || null,
      any_order: Boolean(newProb.any_order),
      float_tolerance: Number(newProb.float_tolerance) || 1e-6,
      time_limit_ms: Number(newProb.time_limit_ms) || 2000,
      memory_limit_mb: Number(newProb.memory_limit_mb) || 256,
      testCases: (newProb.testCases || []).map(tc => ({
        input: tc.input || "",
        expected_output: tc.expectedOutput || tc.output || tc.expected_output || "",
        expectedOutput: tc.expectedOutput || tc.output || tc.expected_output || "",
        output: tc.output || tc.expectedOutput || tc.expected_output || "",
        isHidden: Boolean(tc.isHidden ?? tc.is_hidden),
        is_hidden: Boolean(tc.isHidden ?? tc.is_hidden),
        weightage: tc.weightage ? Number(tc.weightage) : 1,
      })),
    };

    try {
      if (editingProblemId) {
        await apiFetch(`${baseEndpoint}/${editingProblemId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(baseEndpoint, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      await fetchApiProblems();
    } catch (err) {
      console.error("Error saving practice problem in DB:", err);
    }

    setShowAddModal(false);
    setEditingProblemId(null);
    setNewProb(emptyProbState);
    setFormTestCase({ input: "", output: "", isHidden: false });
  };

  const handleDeleteProblem = async (id, title) => {
    if (!id) return;
    try {
      await apiFetch(`${baseEndpoint}/${id}`, { method: "DELETE" });
      showPlanToast("success", title ? `Deleted "${title}" permanently.` : "Problem deleted permanently.");
      await fetchApiProblems();
      await fetchStudyPlans();
    } catch (err) {
      console.error("Failed to delete problem from DB:", err);
      showPlanToast("error", err?.message || "Failed to delete problem.");
    }
  };

  const handleAddTestCase = (e) => {
    e.preventDefault();
    if (!newTestCase.input.trim() || !selectedProblem) return;

    const tc = {
      id: Date.now(),
      input: newTestCase.input.trim(),
      output: newTestCase.output.trim(),
      isHidden: !!newTestCase.isHidden,
    };

    const updatedTestCases = [...(selectedProblem.testCases || []), tc];

    const updatedProblems = problems.map((p) => {
      if (p.id === selectedProblem.id) {
        return { ...p, testCases: updatedTestCases };
      }
      return p;
    });

    setProblems(updatedProblems);
    setSelectedProblem({
      ...selectedProblem,
      testCases: updatedTestCases,
    });
    setNewTestCase({ input: "", output: "", isHidden: false });
  };

  const handleDeleteTestCaseInModal = (tcId) => {
    if (!selectedProblem) return;
    const updatedTestCases = (selectedProblem.testCases || []).filter((tc, idx) => (tc.id ?? idx) !== tcId);
    const updatedProblems = problems.map((p) => {
      if (p.id === selectedProblem.id) {
        return { ...p, testCases: updatedTestCases };
      }
      return p;
    });
    setProblems(updatedProblems);
    setSelectedProblem({
      ...selectedProblem,
      testCases: updatedTestCases,
    });
  };

  const availableTopics = Array.from(new Set(problems.map((p) => p.topic).filter(Boolean))).sort();

  const filteredProblems = problems.filter((p) => {
    const q = searchTerm.trim().toLowerCase();
    const cleanQ = q.replace(/^#/, "");
    const matchesSearch =
      !q ||
      (cleanQ !== "" && String(p.srNo ?? p.id ?? "").toLowerCase().includes(cleanQ)) ||
      p.title.toLowerCase().includes(q) ||
      p.topic.toLowerCase().includes(q);
    const matchesDiff = difficultyFilter === "All" || p.difficulty === difficultyFilter;
    const matchesTopic = topicFilter === "All" || p.topic === topicFilter;
    const matchesPlan =
      studyPlanFilter === "All" ||
      String(p.studyPlanId || "") === String(studyPlanFilter);
    return matchesSearch && matchesDiff && matchesTopic && matchesPlan;
  });

  const isViewingNonCodingPlan =
    !isMentor &&
    adminSelectedPlan &&
    adminSelectedPlan !== "ALL" &&
    adminSelectedPlan.planType &&
    adminSelectedPlan.planType !== "coding";

  return (
    <div className={`admin-page-inner admin-users-container ${isMentor ? "mentor-practice-wrapper" : ""}`}>
      {planFeedback.text && (
        <div className={`pp-feedback-banner ${planFeedback.type === "error" ? "error" : "success"}`}>
          {planFeedback.type === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          <span>{planFeedback.text}</span>
        </div>
      )}
      <div className={isMentor ? "ui-section-header-MN" : "ui-section-header-AD"}>
        <div className={isMentor ? "ui-section-main" : "ui-section-main-AD"}>
          {!isMentor && adminSelectedPlan ? (
            <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="pp-back-nav-btn"
                title="Back to Practice Plans"
                aria-label="Back to Practice Plans"
                onClick={() => {
                  setAdminSelectedPlan(null);
                  setStudyPlanFilter("All");
                  setTopicFilter("All");
                  navigate(routeBase);
                }}
              >
                <ArrowLeft size={17} />
              </button>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <h2 className="ui-section-title" style={{ margin: 0 }}>
                    <Terminal size={20} className="ui-section-title-icon" />
                    <span>{adminSelectedPlan === "ALL" ? "All Coding Problems" : adminSelectedPlan.title}</span>
                  </h2>
                  {adminSelectedPlan !== "ALL" && (
                    <>
                      <span className={`pp-plan-type-badge pp-type-${(PLAN_TYPE_META[adminSelectedPlan.planType || "coding"] || PLAN_TYPE_META.coding).badgeClass}`}>
                        {(PLAN_TYPE_META[adminSelectedPlan.planType || "coding"] || PLAN_TYPE_META.coding).label}
                      </span>
                      <span className={`pp-plan-status-badge ${(adminSelectedPlan.status || "active") === "active" ? "active" : "inactive"}`}>
                        {(adminSelectedPlan.status || "active") === "active" ? "Active" : "Inactive"}
                      </span>
                    </>
                  )}
                </div>
                <p className="ui-section-desc" style={{ marginTop: "3px" }}>
                  {adminSelectedPlan !== "ALL"
                    ? (adminSelectedPlan.instructions || adminSelectedPlan.subtitle || "Manage questions and problems inside this plan.")
                    : "Viewing all coding problems across plans."}
                </p>
              </div>
            </div>
          ) : (
            <div>
              <h2 className="ui-section-title">
                <Terminal size={22} className="ui-section-title-icon" />
                <span>{isMentor ? "Mentor Coding Practice Management" : "Practice Hub"}</span>
              </h2>
              <p className="ui-section-desc">
                {isMentor
                  ? "Build algorithmic question banks, configure test cases, and assign coding tasks to student batches."
                  : "Create independent practice plans for Coding Problems, Interview Questions, MCQs, and General Practice."}
              </p>
            </div>
          )}
          <div className="ui-section-action" style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            {!isMentor && adminSelectedPlan && adminSelectedPlan !== "ALL" && (
              <button type="button" className="pp-btn-secondary-add" onClick={() => handleOpenEditPlan(adminSelectedPlan)}>
                <Edit size={14} /> Edit Plan
              </button>
            )}
            {(isMentor || (adminSelectedPlan && !isViewingNonCodingPlan)) && (
              <>
                <button
                  type="button"
                  className="admin-btn-ai-generate"
                  onClick={() => {
                    setAiPromptTopic("");
                    setShowAiModal(true);
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    background: "linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)",
                    color: "#ffffff",
                    border: "none",
                    padding: "8px 16px",
                    borderRadius: "8px",
                    fontWeight: 600,
                    fontSize: "13px",
                    cursor: "pointer",
                    boxShadow: "0 4px 12px rgba(79, 70, 229, 0.25)",
                    transition: "all 0.2s ease"
                  }}
                >
                  <Sparkles size={16} /> Generate with AI
                </button>
                {(isMentor || adminSelectedPlan === "ALL" || adminSelectedPlan?.allowBulkUpload !== false) && (
                  <button
                    type="button"
                    className="pp-btn-secondary-add"
                    onClick={() => {
                      setCodingBulkRows([]);
                      setCodingBulkFileName("");
                      setShowCodingBulkModal(true);
                    }}
                  >
                    <Upload size={15} /> Bulk Upload
                  </button>
                )}
                <button
                  className="admin-btn-add"
                  onClick={() => {
                    setEditingProblemId(null);
                    const defaultBatchName = isMentor && batches.length > 0 ? batches[0].name : (isMentor ? "" : "All Batches");
                    const defaultBatchId = isMentor && batches.length > 0 ? (batches[0].batchId || parseInt(String(batches[0].id).replace(/^b-/i, ''), 10) || batches[0].id) : null;
                    setNewProb({
                      ...emptyProbState,
                      batch: defaultBatchName,
                      batchId: defaultBatchId,
                      studyPlanId:
                        !isMentor && adminSelectedPlan && adminSelectedPlan !== "ALL"
                          ? String(adminSelectedPlan.id)
                          : (studyPlans.find((sp) => (sp.planType || "coding") === "coding")?.id ? String(studyPlans.find((sp) => (sp.planType || "coding") === "coding").id) : ""),
                    });
                    setFormTestCase({ input: "", output: "", isHidden: false });
                    setShowAddModal(true);
                  }}
                >
                  <Plus size={16} /> Add Coding Problem
                </button>
              </>
            )}
            {!isMentor && !adminSelectedPlan && (
              <button
                type="button"
                className="admin-btn-add"
                onClick={handleOpenAddPlan}
              >
                <Plus size={16} /> Create New Plan
              </button>
            )}
          </div>
        </div>
      </div>


      {/* Workspace Tabs: Mentor always sees tabs; Admin sees tabs only inside a Coding plan */}
      {(isMentor || (adminSelectedPlan && !isViewingNonCodingPlan)) && (
        <div className="pp-tabs-wrapper">
          <button
            className={`pp-modern-tab ${activeTab === "bank" ? "active" : ""}`}
            onClick={() => setActiveTab("bank")}
          >
            <Code size={16} />
            <span>Problem Bank</span>
            <span className="pp-tab-counter">{isMentor ? problems.length : filteredProblems.length}</span>
          </button>
          {isMentor && (
            <button
              className={`pp-modern-tab ${activeTab === "plans" ? "active" : ""}`}
              onClick={() => setActiveTab("plans")}
            >
              <Layers size={16} />
              <span>Study Plans &amp; Tracks</span>
              <span className="pp-tab-counter">{studyPlans.length}</span>
            </button>
          )}
          <button
            className={`pp-modern-tab ${activeTab === "history" ? "active" : ""}`}
            onClick={() => setActiveTab("history")}
          >
            <History size={16} />
            <span>Problem History</span>
            <span className="pp-tab-counter">{problems.length}</span>
          </button>
          <button
            className={`pp-modern-tab ${activeTab === "submissions" ? "active" : ""}`}
            onClick={() => setActiveTab("submissions")}
          >
            <ListChecks size={16} />
            <span>Submissions &amp; Audits</span>
            <span className="pp-tab-counter">{submissions.length}</span>
          </button>
        </div>
      )}

      {/* ─── TAB 1: PRACTICE PLANS HUB (ADMIN) ──────────────────────────────── */}
      {!isMentor && !adminSelectedPlan && (() => {
        const activePlansCount = studyPlans.filter((sp) => (sp.status || "active") === "active").length;
        const totalQuestionsCount = studyPlans.reduce((acc, sp) => {
          const pType = sp.planType || "coding";
          const cnt = sp.totalItems !== undefined
            ? Number(sp.totalItems)
            : (pType === "coding" ? problems.filter((p) => String(p.studyPlanId || "") === String(sp.id)).length : 0);
          return acc + cnt;
        }, 0);
        const filteredPlans = studyPlans.filter((sp) => {
          const q = planSearch.trim().toLowerCase();
          const matchesQ =
            !q ||
            (sp.title || "").toLowerCase().includes(q) ||
            (sp.subtitle || "").toLowerCase().includes(q);
          const matchesType = planTypeFilter === "All" || (sp.planType || "coding") === planTypeFilter;
          return matchesQ && matchesType;
        });

        return (
        <div className="pp-plans-panel">
          {/* KPI Summary Strip */}
          <div className="pp-history-kpi-grid">
            <div className="pp-history-kpi-card">
              <div className="pp-history-kpi-icon pp-history-kpi-icon--indigo">
                <Layers size={20} />
              </div>
              <div className="pp-history-kpi-info">
                <span className="pp-history-kpi-val">{studyPlans.length}</span>
                <span className="pp-history-kpi-label">Total Practice Plans</span>
              </div>
            </div>
            <div className="pp-history-kpi-card">
              <div className="pp-history-kpi-icon pp-history-kpi-icon--emerald">
                <CheckCircle2 size={20} />
              </div>
              <div className="pp-history-kpi-info">
                <span className="pp-history-kpi-val">{activePlansCount}</span>
                <span className="pp-history-kpi-label">Active Plans</span>
              </div>
            </div>
            <div className="pp-history-kpi-card">
              <div className="pp-history-kpi-icon pp-history-kpi-icon--amber">
                <BookOpen size={20} />
              </div>
              <div className="pp-history-kpi-info">
                <span className="pp-history-kpi-val">{totalQuestionsCount}</span>
                <span className="pp-history-kpi-label">Total Problems &amp; Questions</span>
              </div>
            </div>
            <div className="pp-history-kpi-card">
              <div className="pp-history-kpi-icon pp-history-kpi-icon--purple">
                <ListChecks size={20} />
              </div>
              <div className="pp-history-kpi-info">
                <span className="pp-history-kpi-val">{submissions.length}</span>
                <span className="pp-history-kpi-label">Coding Submissions</span>
              </div>
            </div>
          </div>

          {/* Search & Plan Type Filter Bar */}
          <div className="admin-users-toolbar pp-bank-toolbar">
            <div className="admin-users-search-wrap" style={{ flex: "1 1 260px" }}>
              <Search size={16} className="admin-users-search-icon" />
              <input
                type="text"
                className="admin-users-search-input"
                placeholder="Search practice plans by name or description..."
                value={planSearch}
                onChange={(e) => setPlanSearch(e.target.value)}
              />
              {planSearch && (
                <button type="button" className="search-clear-btn" onClick={() => setPlanSearch("")}>
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="pp-diff-pills-group" style={{ flexWrap: "wrap" }}>
              {[
                { val: "All", label: "All Types" },
                { val: "coding", label: "Coding" },
                { val: "interview", label: "Interview" },
                { val: "mcq", label: "MCQ" },
                { val: "general", label: "General" },
              ].map((t) => (
                <button
                  key={t.val}
                  type="button"
                  className={`admin-filter-pill ${planTypeFilter === t.val ? "admin-filter-pill--active" : ""}`}
                  onClick={() => setPlanTypeFilter(t.val)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pp-plans-grid">
            {filteredPlans.map((plan) => {
              const pType = plan.planType || "coding";
              const typeMeta = PLAN_TYPE_META[pType] || PLAN_TYPE_META.coding;
              const planCount =
                plan.totalItems !== undefined
                  ? plan.totalItems
                  : (pType === "coding"
                      ? problems.filter((p) => String(p.studyPlanId || "") === String(plan.id)).length
                      : 0);
              const isActivePlan = (plan.status || "active") === "active";
              return (
                <div
                  key={plan.id}
                  className={`pp-plan-card pp-plan-card--clickable pp-plan-theme-${plan.colorTheme || "blue"}`}
                  onClick={() => {
                    setStudyPlanFilter(String(plan.id));
                    setAdminSelectedPlan(plan);
                    navigate(`${routeBase}/plan/${plan.id}`);
                  }}
                >
                  <div className="pp-plan-card-top">
                    <div className="pp-plan-badges">
                      <span className={`pp-plan-type-badge pp-type-${typeMeta.badgeClass}`}>
                        {typeMeta.label}
                      </span>
                      <span className={`pp-plan-status-badge ${isActivePlan ? "active" : "inactive"}`}>
                        {isActivePlan ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <div className="action-btns-row" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn-table-action"
                        onClick={() => handleOpenEditPlan(plan)}
                        title="Edit Plan"
                      >
                        <Edit size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-table-action btn-table-action--delete"
                        onClick={() => handleDeleteStudyPlan(plan)}
                        title="Delete Plan"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="pp-plan-card-body">
                    <h4 className="pp-plan-card-title">{plan.title}</h4>
                    <p className="pp-plan-card-sub">{plan.subtitle || "Independent practice plan"}</p>
                  </div>
                  <div className="pp-plan-card-meta">
                    <span>{planCount} {pType === "coding" ? "Problems" : "Questions"}</span>
                    <span>•</span>
                    <span>Created {plan.createdAt ? formatLocalDate(plan.createdAt, "Recently") : "Recently"}</span>
                  </div>
                  <div className="pp-plan-card-footer">
                    <span>Manage Plan</span>
                    <ChevronRight size={15} />
                  </div>
                </div>
              );
            })}

            {/* Quick Create Plan Card */}
            <button
              type="button"
              className="pp-plan-create-card"
              onClick={handleOpenAddPlan}
            >
              <div className="pp-plan-create-icon">
                <Plus size={22} />
              </div>
              <div className="pp-plan-create-title">Create New Plan</div>
              <div className="pp-plan-create-sub">
                Add Coding Problems, Interview Questions, MCQs, or General Practice
              </div>
            </button>
          </div>
        </div>
        );
      })()}

      {activeTab === "bank" && isViewingNonCodingPlan && (
        <PlanItemsManager
          plan={adminSelectedPlan}
          baseEndpoint={baseEndpoint}
          onItemsChanged={fetchStudyPlans}
        />
      )}

      {activeTab === "bank" && (isMentor || (adminSelectedPlan && !isViewingNonCodingPlan)) && (
        <>
          {/* Toolbar */}
          <div className="admin-users-toolbar pp-bank-toolbar">
            <div className="admin-users-search-wrap" style={{ flex: "1 1 280px" }}>
              <Search size={16} className="admin-users-search-icon" />
              <input
                type="text"
                className="admin-users-search-input"
                placeholder="Search by Sr. No., title, or topic..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearchTerm("")}
                  title="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="admin-users-filters pp-bank-filters">
              <div className="pp-plan-select-wrap">
                <AdminPpSelect
                  value={topicFilter}
                  onChange={(val) => setTopicFilter(val)}
                  options={[
                    { value: "All", label: "All Topics" },
                    ...availableTopics.map((t) => ({ value: t, label: t })),
                  ]}
                />
              </div>
              {(isMentor || adminSelectedPlan === "ALL") && (
                <div className="pp-plan-select-wrap">
                  <AdminPpSelect
                    value={studyPlanFilter}
                    onChange={(val) => setStudyPlanFilter(val)}
                    options={[
                      { value: "All", label: "All Study Plans" },
                      ...studyPlans.filter((sp) => (sp.planType || "coding") === "coding").map((sp) => ({
                        value: String(sp.id),
                        label: sp.title,
                      })),
                    ]}
                  />
                </div>
              )}
              <div className="pp-diff-pills-group">
                {["All", "Easy", "Medium", "Hard"].map((diff) => (
                  <button
                    key={diff}
                    className={`admin-filter-pill ${difficultyFilter === diff ? "admin-filter-pill--active" : ""}`}
                    onClick={() => setDifficultyFilter(diff)}
                  >
                    {diff}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="admin-users-table-card">
            <table className="admin-users-table pp-table">
              <thead>
                <tr>
                  <th style={{ width: "28%" }}>Problem Details</th>
                  <th style={{ width: "15%" }}>Study Plan</th>
                  <th style={{ width: "14%" }}>Topic</th>
                  <th className="pp-table-th-center" style={{ width: "11%" }}>Difficulty</th>
                  <th className="pp-table-th-center" style={{ width: "15%" }}>Due Date &amp; Time</th>
                  <th className="pp-table-th-center" style={{ width: "9%" }}>XP Points</th>
                  <th className="th-actions-right pp-table-th-right" style={{ width: "8%" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredProblems.map((p, idx) => (
                  <tr key={p.id}>
                    <td>
                      <div className="user-name-title" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <Terminal size={15} color="#4f46e5" style={{ flexShrink: 0 }} />
                        <span>{p.srNo ? `${p.srNo}. ` : `${idx + 1}. `}{p.title}</span>
                      </div>
                      <div className="user-email-sub">
                        {p.description ? (p.description.length > 48 ? p.description.slice(0, 48) + "..." : p.description) : "Practice Problem"}
                      </div>
                    </td>
                    <td>
                      <span className="pp-admin-plan-badge">{p.studyPlanTitle || "Practice Problems"}</span>
                    </td>
                    <td><span className="user-dept-student">{p.topic}</span></td>
                    <td className="pp-table-td-center">
                      <Badge variant={p.difficulty === "Easy" ? "success" : p.difficulty === "Medium" ? "default" : "destructive"}>
                        {p.difficulty}
                      </Badge>
                    </td>
                    <td className="pp-table-td-center">
                      <span className="pp-table-date" style={{ color: p.dueDate ? "#ef4444" : "#94a3b8", fontWeight: p.dueDate ? 600 : 400 }}>
                        {p.dueDate ? formatLocalDate(p.dueDate, "No Deadline") : "No Deadline"}
                      </span>
                    </td>
                    <td className="pp-table-td-center">
                      <span className="pp-table-xp">+{p.xp || 50} XP</span>
                    </td>
                    <td className="pp-table-td-right">
                      <div className="action-btns-row action-btns-right">
                        <button
                          className="btn-table-action"
                          onClick={() => {
                            setCopiedSolution(false);
                            setSolutionModalProblem(p);
                          }}
                          title="View Reference Solution"
                          style={{ color: p.referenceSolution?.trim() ? "#059669" : "#64748b" }}
                        >
                          <FileCode2 size={14} />
                        </button>
                        <button
                          className="btn-table-action"
                          onClick={() => handleOpenEditProblem(p)}
                          title="Edit Problem"
                        >
                          <Edit size={14} />
                        </button>
                        <button
                          className="btn-table-action btn-table-action--delete"
                          onClick={() => handleDeleteProblem(p.id, p.title)}
                          title="Delete problem"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ─── TAB: STUDY PLANS & TRACKS ────────────────────────────────────────── */}
      {activeTab === "plans" && (
        <div className="pp-plans-panel">
          <div className="pp-plans-header">
            <div>
              <h3 className="pp-plans-title">Study Plans &amp; Practice Tracks</h3>
              <p className="pp-plans-desc">
                Create custom sections like Practice Problems, Interview Questions, SQL 50, or Company Prep. Featured plans appear as large hero cards for students; non-featured plans appear in the Interview &amp; Tracks bar.
              </p>
            </div>
            <button type="button" className="admin-btn-add" onClick={handleOpenAddPlan}>
              <Plus size={16} /> Add Study Plan / Track
            </button>
          </div>

          <div className="pp-plans-grid">
            {studyPlans.map((plan) => {
              const planCount = problems.filter((p) => String(p.studyPlanId || "") === String(plan.id)).length;
              return (
                <div key={plan.id} className={`pp-plan-card pp-plan-theme-${plan.colorTheme || "blue"}`}>
                  <div className="pp-plan-card-top">
                    <div className="pp-plan-badges">
                      <span className={`pp-plan-placement-badge ${plan.isFeatured ? "featured" : "bar"}`}>
                        {plan.isFeatured ? "Featured Card" : "Track Bar"}
                      </span>
                      <span className="pp-plan-count-badge">{planCount} Problems</span>
                    </div>
                    <div className="action-btns-row">
                      <button
                        type="button"
                        className="btn-table-action"
                        onClick={() => handleOpenEditPlan(plan)}
                        title="Edit Study Plan"
                      >
                        <Edit size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-table-action btn-table-action--delete"
                        onClick={() => handleDeleteStudyPlan(plan)}
                        title="Delete Study Plan"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="pp-plan-card-body">
                    <h4 className="pp-plan-card-title">{plan.title}</h4>
                    <p className="pp-plan-card-sub">{plan.subtitle || "Custom practice & interview track"}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ─── TAB 2: PROBLEM HISTORY & RECENTLY ADDED PROBLEMS ─────────────────── */}
      {activeTab === "history" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          {/* Executive KPI Overview Cards */}
          <div className="pp-history-kpi-grid">
            <div className="pp-history-kpi-card">
              <div className="pp-history-kpi-icon pp-history-kpi-icon--indigo">
                <Code size={22} />
              </div>
              <div className="pp-history-kpi-info">
                <span className="pp-history-kpi-val">{problems.length}</span>
                <span className="pp-history-kpi-label">Total Problems Added</span>
                <span className="pp-history-kpi-sub">Across all batches</span>
              </div>
            </div>

            <div className="pp-history-kpi-card">
              <div className="pp-history-kpi-icon pp-history-kpi-icon--purple">
                <Layers size={22} />
              </div>
              <div className="pp-history-kpi-info">
                <span className="pp-history-kpi-val">
                  {problems.filter(p => p.batch && p.batch !== "All Batches").length}
                </span>
                <span className="pp-history-kpi-label">Batch-Specific Tasks</span>
                <span className="pp-history-kpi-sub">Assigned to batches</span>
              </div>
            </div>

            <div className="pp-history-kpi-card">
              <div className="pp-history-kpi-icon pp-history-kpi-icon--emerald">
                <Zap size={22} />
              </div>
              <div className="pp-history-kpi-info">
                <span className="pp-history-kpi-val">
                  {problems.filter(p => !p.batch || p.batch === "All Batches").length}
                </span>
                <span className="pp-history-kpi-label">Universal Problems</span>
                <span className="pp-history-kpi-sub">Open to all students</span>
              </div>
            </div>

            <div className="pp-history-kpi-card">
              <div className="pp-history-kpi-icon pp-history-kpi-icon--amber">
                <ListChecks size={22} />
              </div>
              <div className="pp-history-kpi-info">
                <span className="pp-history-kpi-val">{submissions.length}</span>
                <span className="pp-history-kpi-label">Total Submissions</span>
                <span className="pp-history-kpi-sub">Evaluated student runs</span>
              </div>
            </div>
          </div>

          {/* History Search & Filter Toolbar */}
          <div className="admin-users-toolbar" style={{ flexWrap: "wrap", gap: "12px" }}>
            <div className="admin-users-search-wrap" style={{ flex: 1, minWidth: "260px" }}>
              <Search size={16} className="admin-users-search-icon" />
              <input
                type="text"
                className="admin-users-search-input"
                placeholder="Search by Sr. No., title, topic, or batch..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
              />
              {historySearch && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setHistorySearch("")}
                  title="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="admin-users-filters">
              {["All", "Easy", "Medium", "Hard"].map((diff) => (
                <button
                  key={diff}
                  className={`admin-filter-pill ${historyDifficultyFilter === diff ? "admin-filter-pill--active" : ""}`}
                  onClick={() => setHistoryDifficultyFilter(diff)}
                >
                  {diff}
                </button>
              ))}
            </div>
          </div>

          {/* History Table */}
          {filteredHistoryProblems.length === 0 ? (
            <div className="admin-users-table-card" style={{ padding: "60px 20px", textAlign: "center" }}>
              <History size={40} style={{ color: "#94a3b8", marginBottom: "12px" }} />
              <p style={{ color: "#0f172a", fontWeight: 700, fontSize: "15px", margin: "0 0 6px 0" }}>
                {historySearch || historyDifficultyFilter !== "All"
                  ? "No problems match your history filters"
                  : "No problems added yet"}
              </p>
              <p style={{ color: "#64748b", fontSize: "13px", margin: 0 }}>
                {historySearch || historyDifficultyFilter !== "All" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setHistorySearch("");
                      setHistoryDifficultyFilter("All");
                    }}
                    style={{ background: "none", border: "none", color: "#4f46e5", fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}
                  >
                    Clear history filters
                  </button>
                ) : (
                  "Create a problem with 'Add Coding Problem' or 'Generate with AI' to start building your history."
                )}
              </p>
            </div>
          ) : (
            <div className="pp-history-grid">
              {filteredHistoryProblems.map((p) => {
                const diffLower = (p.difficulty || "medium").toLowerCase();
                const probSubmissions = submissions.filter(
                  (s) => s.problemId === p.id || s.problemTitle === p.title
                );
                const hasRefSolution = Boolean(p.referenceSolution && String(p.referenceSolution).trim());
                const hiddenCount = p.testCases.filter((t) => t.isHidden).length;
                const publicCount = p.testCases.length - hiddenCount;

                return (
                  <div key={p.id} className="pp-history-card">
                    <div className="pp-history-card-top">
                      <span className={`pp-history-diff-tag pp-history-diff-tag--${diffLower}`}>
                        {p.difficulty || "Medium"}
                      </span>
                      <span className="pp-history-pts-tag">
                        {p.xp || 50} pts
                      </span>
                    </div>

                    <h4 className="pp-history-card-title">
                      {p.srNo != null ? <span style={{ color: "#64748b", fontWeight: 700, marginRight: "6px" }}>#{p.srNo}</span> : null}
                      {p.title}
                    </h4>
                    <p className="pp-history-card-topic">{p.topic || "General DSA"}</p>

                    <div className="pp-history-meta-row">
                      <span className="pp-history-meta-pill">
                        <Code size={11} /> {p.language || "All"}
                      </span>
                      <span className="pp-history-meta-pill pp-history-meta-pill--mode">
                        <Terminal size={11} /> {p.executionMode === "interactive" ? "Interactive" : "Test Cases"}
                      </span>
                      <span className="pp-history-meta-pill">
                        <Layers size={11} /> {p.batch || "All Batches"}
                      </span>
                    </div>

                    <div className="pp-history-stats-box">
                      <span>
                        Test Cases: <strong>{p.testCases.length}</strong>
                        {p.testCases.length > 0 ? ` (${publicCount} pub, ${hiddenCount} hid)` : ""}
                      </span>
                      <span>
                        Submissions: <strong>{probSubmissions.length}</strong>
                        {probSubmissions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab("submissions");
                              setSubmissionSearch(p.title);
                            }}
                            style={{
                              background: "none",
                              border: "none",
                              color: "#4f46e5",
                              fontSize: "11.5px",
                              fontWeight: 700,
                              cursor: "pointer",
                              textDecoration: "underline",
                              marginLeft: "5px",
                              padding: 0,
                            }}
                          >
                            View
                          </button>
                        )}
                      </span>
                    </div>

                    <div className="pp-history-card-footer">
                      <div className="pp-hc-row">
                        <button
                          type="button"
                          className="pp-hc-btn"
                          onClick={() => setQuestionModalProblem(p)}
                        >
                          <BookOpen size={13} />
                          <span>View Question</span>
                        </button>
                        <button
                          type="button"
                          className={`pp-hc-btn ${hasRefSolution ? "pp-hc-btn--solution" : "pp-hc-btn--solution-empty"}`}
                          onClick={() => {
                            setCopiedSolution(false);
                            setSolutionModalProblem(p);
                          }}
                          title={hasRefSolution ? "View reference solution" : "No reference solution added yet"}
                        >
                          <FileCode2 size={13} />
                          <span>View Solution</span>
                        </button>
                      </div>
                      <div className="pp-hc-row pp-hc-row--bottom">
                        <button
                          type="button"
                          className="pp-hc-btn pp-hc-btn--edit"
                          onClick={() => handleOpenEditProblem(p)}
                        >
                          <Edit size={13} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          className="pp-hc-btn"
                          onClick={() => {
                            setSelectedProblem(p);
                            setShowTestCaseModal(true);
                          }}
                          title="Manage Test Cases"
                        >
                          <ListChecks size={13} />
                          <span>Tests ({p.testCases.length})</span>
                        </button>
                        <button
                          type="button"
                          className="pp-hc-btn pp-hc-btn--danger"
                          onClick={() => handleDeleteProblem(p.id)}
                          title="Delete Problem"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 3: SUBMISSIONS & AUDITS ─────────────────────────────────────── */}
      {activeTab === "submissions" && (() => {
        const totalSubmissionsCount = submissions.length;
        const acceptedCount = submissions.filter(s => String(s.status || "").toLowerCase() === "accepted").length;
        const wrongCount = submissions.filter(s => String(s.status || "").toLowerCase().includes("wrong")).length;
        const otherErrorCount = submissions.filter(s => {
          const st = String(s.status || "").toLowerCase();
          return st.includes("time") || st.includes("tle") || st.includes("runtime") || st.includes("error") || st.includes("compil");
        }).length;
        const acceptedRate = totalSubmissionsCount > 0 ? Math.round((acceptedCount / totalSubmissionsCount) * 100) : 0;

        const validTimes = submissions.map(s => {
          const m = String(s.executionTime || "").match(/[\d.]+/);
          return m ? parseFloat(m[0]) : null;
        }).filter(t => t !== null && !isNaN(t));
        const avgTime = validTimes.length > 0 ? (validTimes.reduce((a, b) => a + b, 0) / validTimes.length).toFixed(2) + "s" : "0.00s";

        return (
          <div className="admin-submissions-wrap page-fade-in">
            {/* Executive KPI Metric Banner */}
            <div className="pp-kpi-grid">
              <div className="pp-kpi-card">
                <div className="pp-kpi-icon-wrap pp-kpi-icon--indigo">
                  <FileCode2 size={22} />
                </div>
                <div className="pp-kpi-info">
                  <div className="pp-kpi-value">{totalSubmissionsCount}</div>
                  <div className="pp-kpi-label">Total Submissions</div>
                </div>
              </div>

              <div className="pp-kpi-card">
                <div className="pp-kpi-icon-wrap pp-kpi-icon--emerald">
                  <CheckCircle2 size={22} />
                </div>
                <div className="pp-kpi-info">
                  <div className="pp-kpi-value" style={{ color: "#059669" }}>{acceptedRate}%</div>
                  <div className="pp-kpi-label">Accepted Rate ({acceptedCount})</div>
                </div>
              </div>

              <div className="pp-kpi-card">
                <div className="pp-kpi-icon-wrap pp-kpi-icon--rose">
                  <XCircle size={22} />
                </div>
                <div className="pp-kpi-info">
                  <div className="pp-kpi-value" style={{ color: "#e11d48" }}>{wrongCount}</div>
                  <div className="pp-kpi-label">Wrong Answer</div>
                </div>
              </div>

              <div className="pp-kpi-card">
                <div className="pp-kpi-icon-wrap pp-kpi-icon--violet">
                  <Clock size={22} />
                </div>
                <div className="pp-kpi-info">
                  <div className="pp-kpi-value" style={{ color: "#7c3aed" }}>{avgTime}</div>
                  <div className="pp-kpi-label">Avg Execution Time</div>
                </div>
              </div>
            </div>

            {/* Submissions Filter Toolbar */}
            <div className="pp-submissions-toolbar">
              <div className="pp-search-box">
                <Search size={16} style={{ color: "#6366f1", flexShrink: 0 }} />
                <input
                  type="text"
                  className="pp-search-input"
                  placeholder="Search by student name, roll number, problem..."
                  value={submissionSearch}
                  onChange={(e) => setSubmissionSearch(e.target.value)}
                />
                {submissionSearch && (
                  <button
                    type="button"
                    onClick={() => setSubmissionSearch("")}
                    className="admin-search-clear-btn"
                    title="Clear Search"
                    style={{ background: "transparent", border: "none", cursor: "pointer", display: "flex", alignItems: "center", color: "#94a3b8" }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Status Filter Pills Row */}
              <div className="pp-filter-pills-row">
                {[
                  { id: "All", label: "All Statuses", count: totalSubmissionsCount },
                  { id: "Accepted", label: "Accepted", count: acceptedCount },
                  { id: "Wrong Answer", label: "Wrong Answer", count: wrongCount },
                  { id: "Time Limit Exceeded", label: "TLE", count: otherErrorCount },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`pp-filter-pill-btn ${submissionStatusFilter === st.id ? "active" : ""}`}
                    onClick={() => setSubmissionStatusFilter(st.id)}
                  >
                    <span>{st.label}</span>
                    <span className="pp-filter-count">{st.count}</span>
                  </button>
                ))}

                <button
                  type="button"
                  onClick={fetchSubmissions}
                  className="pp-refresh-btn"
                  title="Refresh Submissions"
                >
                  <RefreshCw size={14} className={loadingSubmissions ? "spin" : ""} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {/* Submissions Table Card */}
            <div className="pp-table-card">
              {loadingSubmissions ? (
                <div style={{ padding: "60px 20px", textAlign: "center", color: "#64748b" }}>
                  <RefreshCw size={26} className="spin" style={{ color: "#4f46e5", marginBottom: "12px" }} />
                  <p style={{ margin: 0, fontWeight: 600 }}>Loading coding submissions from database...</p>
                </div>
              ) : filteredSubmissions.length === 0 ? (
                <div style={{ padding: "60px 20px", textAlign: "center" }}>
                  <div style={{ width: "56px", height: "56px", borderRadius: "16px", background: "#f1f5f9", color: "#64748b", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: "14px" }}>
                    <ListChecks size={28} />
                  </div>
                  <h3 style={{ fontSize: "16px", fontWeight: 700, color: "#0f172a", margin: "0 0 6px" }}>No coding submissions found</h3>
                  <p style={{ fontSize: "13px", color: "#64748b", margin: 0, maxWidth: "440px", marginInline: "auto" }}>
                    {submissionSearch || submissionStatusFilter !== "All"
                      ? "No submissions matched your search criteria. Try clearing the search or status filter."
                      : "Student submissions will appear here dynamically as students solve and submit practice coding problems."}
                  </p>
                </div>
              ) : (
                <table className="pp-table">
                  <thead>
                    <tr>
                      <th style={{ width: "24%" }}>Student</th>
                      <th style={{ width: "20%" }}>Problem</th>
                      <th style={{ width: "11%" }}>Language</th>
                      <th style={{ width: "15%" }}>Test Cases / Score</th>
                      <th style={{ width: "11%" }}>Execution Time</th>
                      <th style={{ width: "12%" }}>Status</th>
                      <th style={{ width: "13%" }}>Time</th>
                      <th style={{ width: "12%", textAlign: "right" }}>Code Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSubmissions.map((s, idx) => {
                      const langInfo = getLanguageBadgeInfo(s.language);
                      const stInfo = getStatusBadgeInfo(s.status);
                      const passed = Number(s.passedTestCases) || 0;
                      const total = Number(s.totalTestCases) || Math.max(passed, 1);
                      const pct = total > 0 ? Math.round((passed / total) * 100) : 0;
                      const diffClass = String(s.problemDifficulty || "easy").toLowerCase();

                      return (
                        <tr key={s.id || idx}>
                          <td>
                            <div className="pp-student-cell">
                              <div className="pp-avatar" style={{ background: getAvatarBg(s.studentId || s.id, idx) }}>
                                {getStudentInitials(s.studentName)}
                              </div>
                              <div className="pp-student-info">
                                <div className="pp-student-name">{s.studentName || "Student"}</div>
                                <div className="pp-student-meta">
                                  <span>{s.rollNo || "No Roll"}</span>
                                  {s.department && <span className="pp-dept-pill">{s.department}</span>}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td>
                            <div className="pp-problem-title">{s.problemTitle}</div>
                            <div className="pp-problem-meta">
                              <span>Problem #{s.problemId}</span>
                              <span>•</span>
                              <span className={`pp-diff-pill pp-diff--${diffClass}`}>
                                {s.problemDifficulty || "Medium"}
                              </span>
                            </div>
                          </td>

                          <td>
                            <span
                              className="pp-tech-pill"
                              style={{
                                background: langInfo.bg,
                                color: langInfo.color,
                                border: `1px solid ${langInfo.border}`
                              }}
                            >
                              {langInfo.label}
                            </span>
                          </td>

                          <td>
                            <div className="pp-testcase-wrap">
                              <div className="pp-testcase-header">
                                <span className="pp-testcase-ratio">{passed}/{total} Passed</span>
                                <span className={`pp-xp-badge ${s.score > 0 ? "pp-xp-badge--active" : "pp-xp-badge--zero"}`}>
                                  {s.score > 0 ? `+${s.score} XP` : "0 XP"}
                                </span>
                              </div>
                              <div className="pp-meter-track">
                                <div
                                  className="pp-meter-fill"
                                  style={{
                                    width: `${Math.min(pct, 100)}%`,
                                    background: pct === 100 ? "#10b981" : pct > 0 ? "#f59e0b" : "#f43f5e"
                                  }}
                                />
                              </div>
                            </div>
                          </td>

                          <td>
                            <div className="pp-time-chip">
                              <Clock size={12} style={{ color: "#6366f1" }} />
                              <span>{s.executionTime || "0.00s"}</span>
                            </div>
                          </td>

                          <td>
                            <span
                              className="pp-status-chip"
                              style={{
                                background: stInfo.bg,
                                color: stInfo.color,
                                border: `1px solid ${stInfo.border}`
                              }}
                            >
                              {stInfo.icon}
                              <span>{stInfo.label}</span>
                            </span>
                          </td>

                          <td>
                            <span className="pp-date-text">{s.submittedAt || "Recent"}</span>
                            {s.feedback && (
                              <div className="pp-feedback-indicator">
                                <MessageSquare size={11} />
                                <span>Reviewed</span>
                              </div>
                            )}
                          </td>

                          <td style={{ textAlign: "right" }}>
                            <button
                              type="button"
                              onClick={() => handleOpenSubmission(s)}
                              className="pp-btn-review"
                              title="Inspect submitted code and review"
                            >
                              <FileCode size={14} />
                              <span>View Code</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        );
      })()}

      {/* ─── VIEW SUBMITTED CODE MODAL ─────────────────────────────────────── */}
      {viewingSubmission && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setViewingSubmission(null); }}>
          <div className="modal-dialog" style={{ maxWidth: "800px" }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--indigo">
                  <FileCode size={20} />
                </div>
                <div>
                  <h2 className="modal-title">{viewingSubmission.studentName} — {viewingSubmission.problemTitle}</h2>
                  <p className="modal-subtitle">
                    Submitted on {viewingSubmission.submittedAt} • Language: <strong style={{ textTransform: "uppercase" }}>{viewingSubmission.language}</strong>
                  </p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setViewingSubmission(null)} title="Close Modal">
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ padding: "20px" }}>
              <div style={{ display: "flex", gap: "12px", marginBottom: "16px", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", background: "#f8fafc", padding: "10px 14px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                  <span className={`status-badge ${viewingSubmission.status === "Accepted" ? "status-badge--active" : "role-badge--admin"}`}>
                    {viewingSubmission.status}
                  </span>
                  <span style={{ fontSize: "13px", fontWeight: 700, color: "#0f172a" }}>
                    Test Cases: {viewingSubmission.passedTestCases} / {viewingSubmission.totalTestCases} Passed
                  </span>
                </div>
                <div style={{ display: "flex", gap: "10px", alignItems: "center", fontSize: "12px", color: "#64748b" }}>
                  <span>Execution: <strong>{viewingSubmission.executionTime}</strong></span>
                  <span>•</span>
                  <span>Memory: <strong>{viewingSubmission.memory}</strong></span>
                  <span>•</span>
                  <span>Score: <strong style={{ color: "#10b981" }}>+{viewingSubmission.score} XP</strong></span>
                </div>
              </div>

              <div style={{ position: "relative", flexShrink: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#1e293b", color: "#94a3b8", padding: "8px 14px", borderTopLeftRadius: "8px", borderTopRightRadius: "8px", fontSize: "12px", fontWeight: 600 }}>
                  <span>Submitted Code ({viewingSubmission.language})</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(viewingSubmission.submittedCode || "");
                      alert("Code copied to clipboard!");
                    }}
                    style={{ background: "transparent", border: "1px solid #475569", color: "#cbd5e1", borderRadius: "4px", padding: "3px 10px", cursor: "pointer", fontSize: "11px" }}
                  >
                    Copy Code
                  </button>
                </div>
                <pre
                  className="submitted-code-viewer-pre"
                  style={{
                    margin: 0,
                    padding: "16px",
                    background: "#0f172a",
                    color: "#f8fafc",
                    fontFamily: "'Fira Code', 'Cascadia Code', monospace",
                    fontSize: "13px",
                    lineHeight: "1.6",
                    borderBottomLeftRadius: "8px",
                    borderBottomRightRadius: "8px",
                    overflow: "auto",
                    whiteSpace: "pre",
                    maxHeight: "340px"
                  }}
                >
                  <code>{viewingSubmission.submittedCode || "// No code available"}</code>
                </pre>
              </div>

              {/* Optional Mentor / Admin Code Review Feedback Section */}
              <div style={{
                marginTop: "16px",
                padding: "16px",
                borderRadius: "10px",
                background: "#f8fafc",
                border: "1px solid #e2e8f0"
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "6px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontSize: "13.5px", fontWeight: 700, color: "#1e293b" }}>
                      Instructor &amp; Mentor Code Review Feedback
                    </span>
                    <span style={{
                      fontSize: "11px",
                      fontWeight: 600,
                      color: "#64748b",
                      background: "#e2e8f0",
                      padding: "2px 8px",
                      borderRadius: "12px"
                    }}>
                      Optional
                    </span>
                  </div>
                  {viewingSubmission.feedbackBy && (
                    <span style={{ fontSize: "11.5px", color: "#6366f1", fontWeight: 600 }}>
                      Last reviewed by {viewingSubmission.feedbackBy} {viewingSubmission.feedbackAt ? `(${viewingSubmission.feedbackAt})` : ""}
                    </span>
                  )}
                </div>

                <p style={{ margin: "0 0 10px 0", fontSize: "12px", color: "#64748b" }}>
                  Provide optional comments, code quality feedback, edge-case guidance, or optimization tips for the student.
                </p>

                {feedbackSuccessMsg && (
                  <div style={{
                    marginBottom: "10px",
                    padding: "8px 12px",
                    borderRadius: "6px",
                    background: "#ecfdf5",
                    border: "1px solid #a7f3d0",
                    color: "#065f46",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    display: "flex",
                    alignItems: "center",
                    gap: "6px"
                  }}>
                    <CheckCircle2 size={16} />
                    <span>{feedbackSuccessMsg}</span>
                  </div>
                )}

                {/* Quick feedback chips */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "8px" }}>
                  {[
                    "Clean solution & optimal time complexity!",
                    "Check edge cases with empty or 1-element input.",
                    "Optimize space complexity: aim for O(1) auxiliary memory.",
                    "Watch out for potential integer overflow or index out of bounds.",
                    "Good attempt! Consider reviewing time limit constraints."
                  ].map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="pp-quick-chip"
                      onClick={() => setSubmissionFeedback(prev => prev ? `${prev.trim()} ${chip}` : chip)}
                      title="Click to insert into feedback"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>

                <textarea
                  value={submissionFeedback}
                  onChange={(e) => setSubmissionFeedback(e.target.value)}
                  placeholder="e.g. Clean solution! Consider edge cases with duplicate array values and optimizing space from O(N) to O(1) in-place..."
                  rows={3}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    fontSize: "13px",
                    fontFamily: "inherit",
                    color: "#1e293b",
                    resize: "vertical",
                    outline: "none"
                  }}
                />

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "12px", flexWrap: "wrap", gap: "8px" }}>
                  <span style={{ fontSize: "12px", color: "#64748b" }}>
                    {viewingSubmission.feedback ? "Feedback currently saved for this student" : "Feedback will be visible on the student's dashboard"}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSaveFeedback(viewingSubmission.id)}
                    disabled={savingFeedback}
                    className="admin-action-btn admin-action-btn--primary"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "8px 18px",
                      background: savingFeedback ? "#94a3b8" : "linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: "8px",
                      fontSize: "13px",
                      fontWeight: 600,
                      cursor: savingFeedback ? "not-allowed" : "pointer",
                      boxShadow: "0 2px 5px rgba(79, 70, 229, 0.25)",
                      transition: "all 0.15s ease"
                    }}
                    onMouseEnter={(e) => { if (!savingFeedback) e.currentTarget.style.transform = "translateY(-1px)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.transform = "none"; }}
                  >
                    {savingFeedback ? <RefreshCw size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Check size={14} />}
                    <span>{savingFeedback ? "Saving..." : (viewingSubmission.feedback ? "Update Feedback" : "Save Feedback (Optional)")}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="modal-footer" style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "16px 24px",
              borderTop: "1px solid #e2e8f0",
              background: "#f8fafc"
            }}>
              <div style={{ fontSize: "12.5px", color: "#64748b" }}>
                <span>Language: <strong style={{ color: "#334155" }}>{viewingSubmission.language}</strong> • Score: <strong style={{ color: "#10b981" }}>+{viewingSubmission.score} XP</strong></span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <button
                  type="button"
                  className="admin-action-btn admin-action-btn--secondary"
                  onClick={() => setViewingSubmission(null)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "8px 18px",
                    background: "#ffffff",
                    color: "#475569",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: "pointer",
                    boxShadow: "0 1px 2px rgba(0, 0, 0, 0.05)",
                    transition: "all 0.15s ease"
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "#f1f5f9";
                    e.currentTarget.style.borderColor = "#94a3b8";
                    e.currentTarget.style.color = "#0f172a";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "#ffffff";
                    e.currentTarget.style.borderColor = "#cbd5e1";
                    e.currentTarget.style.color = "#475569";
                  }}
                >
                  <X size={15} />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveFeedback(viewingSubmission.id)}
                  disabled={savingFeedback}
                  className="admin-action-btn admin-action-btn--primary"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "8px 20px",
                    background: savingFeedback ? "#94a3b8" : "linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: savingFeedback ? "not-allowed" : "pointer",
                    boxShadow: "0 2px 6px rgba(79, 70, 229, 0.25)",
                    transition: "all 0.15s ease"
                  }}
                  onMouseEnter={(e) => {
                    if (!savingFeedback) {
                      e.currentTarget.style.background = "linear-gradient(135deg, #4338ca 0%, #3730a3 100%)";
                      e.currentTarget.style.transform = "translateY(-1px)";
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!savingFeedback) {
                      e.currentTarget.style.background = "linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)";
                      e.currentTarget.style.transform = "none";
                    }
                  }}
                >
                  {savingFeedback ? <RefreshCw size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Check size={14} />}
                  <span>{savingFeedback ? "Saving..." : (viewingSubmission.feedback ? "Update Feedback" : "Save Feedback")}</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ─── ADD PROBLEM MODAL (WITH UNIFIED TEST CASES BUILDER) ──────────────── */}
      {showAddModal && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowAddModal(false); }}>
          <div className="modal-dialog" style={{ maxWidth: "780px" }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--indigo">
                  <Code size={20} />
                </div>
                <div>
                  <h2 className="modal-title">{editingProblemId ? "Edit Coding Problem" : "Create New Coding Problem"}</h2>
                  <p className="modal-subtitle">{editingProblemId ? "Update problem details, difficulty, constraints, and test cases." : "Add problem statement, sample test cases, and evaluation test cases in one place."}</p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setShowAddModal(false)} title="Close Modal">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateProblem}>
              <div className="modal-body add-prob-modal-body">

                {/* AI AUTO-FILL BANNER */}
                <div style={{
                  display: "flex",
                  gap: "10px",
                  alignItems: "center",
                  background: "linear-gradient(135deg, rgba(99, 102, 241, 0.08) 0%, rgba(168, 85, 247, 0.08) 100%)",
                  padding: "12px 16px",
                  borderRadius: "10px",
                  border: "1px dashed #818cf8",
                  marginBottom: "20px"
                }}>
                  <Sparkles size={18} color="#6366f1" style={{ flexShrink: 0 }} />
                  <div style={{ flex: 1, display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "12px", fontWeight: 700, color: "#4f46e5" }}>AI Quick-Fill:</span>
                    <input
                      type="text"
                      placeholder="e.g. Graph BFS Shortest Path, Sliding Window, DP..."
                      value={aiPromptTopic}
                      onChange={(e) => setAiPromptTopic(e.target.value)}
                      style={{
                        flex: 1,
                        minWidth: "180px",
                        padding: "6px 12px",
                        borderRadius: "6px",
                        border: "1px solid #cbd5e1",
                        fontSize: "13px",
                        background: "#fff"
                      }}
                      disabled={isGeneratingAI}
                    />
                    <button
                      type="button"
                      disabled={isGeneratingAI}
                      onClick={() => handleGenerateProblemAI(aiPromptTopic, newProb.difficulty)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        background: "linear-gradient(135deg, #6366f1 0%, #a855f7 100%)",
                        color: "#fff",
                        border: "none",
                        padding: "6px 14px",
                        borderRadius: "6px",
                        fontSize: "12px",
                        fontWeight: 700,
                        cursor: isGeneratingAI ? "not-allowed" : "pointer"
                      }}
                    >
                      <Sparkles size={13} /> {isGeneratingAI ? "Generating..." : "Generate & Fill"}
                    </button>
                  </div>
                </div>
                
                {/* SECTION 1: PROBLEM DETAILS */}
                <div className="add-prob-section">
                  <h4 className="add-prob-section-title">
                    <FileCode size={16} color="#6366f1" /> Problem Details & Metadata
                  </h4>
                  
                  <div className="form-group-admin add-prob-form-group">
                    <label>Problem Title *</label>
                    <input
                      required
                      type="text"
                      placeholder="e.g. Two Sum Target Index Pair"
                      value={newProb.title}
                      onChange={(e) => setNewProb({ ...newProb, title: e.target.value })}
                      className="form-input-admin"
                      autoFocus
                    />
                  </div>

                  <div className="add-prob-grid-3 form-grid-3 mobile-pair-2" style={{ gap: "12px", marginBottom: "12px" }}>
                    <div className="form-group-admin">
                      <label>Topic / Category</label>
                      <input
                        required
                        type="text"
                        placeholder="e.g. Arrays & Hashing"
                        value={newProb.topic}
                        onChange={(e) => setNewProb({ ...newProb, topic: e.target.value })}
                        className="form-input-admin"
                      />
                    </div>
                    <div className="form-group-admin">
                      <label>Difficulty</label>
                      <AdminPpSelect
                        value={newProb.difficulty}
                        onChange={(val) => setNewProb({ ...newProb, difficulty: val })}
                        options={[
                          { value: "Easy", label: "Easy" },
                          { value: "Medium", label: "Medium" },
                          { value: "Hard", label: "Hard" }
                        ]}
                      />
                    </div>
                    <div className="form-group-admin mobile-field-full">
                      <label>Target Batch *</label>
                      {isMentor && batches.length === 0 ? (
                        <div style={{ padding: "8px 12px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "8px", color: "#dc2626", fontSize: "13px", fontWeight: "500" }}>
                          No batches assigned to you.
                        </div>
                      ) : (
                        <AdminPpSelect
                          value={newProb.batch || (isMentor && batches.length > 0 ? batches[0].name : "All Batches")}
                          onChange={(val) => {
                            const bObj = batches.find(b => b.name === val);
                            const bId = bObj ? (bObj.batchId || parseInt(String(bObj.id).replace(/^b-/i, ''), 10) || bObj.id) : null;
                            setNewProb({ ...newProb, batch: val, batchId: bId });
                          }}
                          options={
                            isMentor
                              ? batches.map(b => ({ value: b.name, label: b.code ? `${b.name} (${b.code})` : b.name }))
                              : [
                                  { value: "All Batches", label: "All Batches (Universal)" },
                                  ...batches.map(b => ({ value: b.name, label: b.name }))
                                ]
                          }
                        />
                      )}
                      {isMentor && batches.length === 0 && (
                        <small style={{ color: "#ef4444", display: "block", marginTop: "4px" }}>
                          Please contact your administrator to assign a batch to your mentor profile.
                        </small>
                      )}
                    </div>
                  </div>

                  <div className="add-prob-grid-3 form-grid-3 mobile-pair-2" style={{ gap: "12px", marginBottom: "12px" }}>
                    <div className="form-group-admin mobile-field-full">
                      <label>Allowed Language</label>
                      <AdminPpSelect
                        value={newProb.language || "All"}
                        onChange={(val) => setNewProb({ ...newProb, language: val })}
                        options={[
                          { value: "All", label: "All Languages (Student's Choice)" },
                          { value: "Python", label: "Python (Python 3)" },
                          { value: "Java", label: "Java (Java 17)" },
                          { value: "C++", label: "C++ (C++ 20)" },
                          { value: "C", label: "C (C11)" },
                          { value: "JavaScript", label: "JavaScript (Node.js)" },
                          { value: "SQL", label: "SQL (SQLite3)" }
                        ]}
                      />
                    </div>
                    <div className="form-group-admin">
                      <label>Due Date & Time</label>
                      <input
                        type="datetime-local"
                        value={newProb.dueDate}
                        onChange={(e) => setNewProb({ ...newProb, dueDate: e.target.value })}
                        className="form-input-admin"
                      />
                    </div>
                    <div className="form-group-admin">
                      <label>Sr. No. (Optional)</label>
                      <input
                        type="number"
                        min="1"
                        placeholder="Auto"
                        value={newProb.srNo ?? ""}
                        onChange={(e) => setNewProb({ ...newProb, srNo: e.target.value })}
                        className="form-input-admin"
                      />
                    </div>
                    <div className="form-group-admin">
                      <label>XP Points</label>
                      <input
                        required
                        type="number"
                        placeholder="50"
                        value={newProb.xp}
                        onChange={(e) => setNewProb({ ...newProb, xp: e.target.value })}
                        className="form-input-admin"
                      />
                    </div>
                  </div>

                  <div className="add-prob-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "12px" }}>
                    <div className="form-group-admin" style={{ gridColumn: "1 / -1" }}>
                      <label>Study Plan / Track</label>
                      <AdminPpSelect
                        value={newProb.studyPlanId ? String(newProb.studyPlanId) : (studyPlans[0]?.id ? String(studyPlans[0].id) : "")}
                        onChange={(val) => setNewProb({ ...newProb, studyPlanId: val })}
                        options={
                          studyPlans.length > 0
                            ? studyPlans.map((sp) => ({ value: String(sp.id), label: sp.title }))
                            : [{ value: "", label: "Practice Problems" }]
                        }
                      />
                    </div>
                  </div>

                  <div className="form-group-admin">
                    <label>Problem Description</label>
                    <textarea
                      rows={3}
                      placeholder="Explain problem statement, constraints, and instructions..."
                      value={newProb.description}
                      onChange={(e) => setNewProb({ ...newProb, description: e.target.value })}
                      className="form-input-admin add-prob-textarea"
                    />
                  </div>

                  <div className="add-prob-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginTop: "12px" }}>
                    <div className="form-group-admin">
                      <label>Sample Input (Visible to Students)</label>
                      <textarea
                        rows={2}
                        placeholder="e.g. 1000"
                        value={newProb.sampleInput || ""}
                        onChange={(e) => setNewProb({ ...newProb, sampleInput: e.target.value })}
                        className="form-input-admin add-prob-code-textarea"
                      />
                    </div>
                    <div className="form-group-admin">
                      <label>Sample Output (Visible to Students)</label>
                      <textarea
                        rows={2}
                        placeholder="e.g. Balance: 1000.00"
                        value={newProb.sampleOutput || ""}
                        onChange={(e) => setNewProb({ ...newProb, sampleOutput: e.target.value })}
                        className="form-input-admin add-prob-code-textarea"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION 2: TEST CASES BUILDER */}
                <div className="tc-builder-box">
                  <div className="tc-builder-header">
                    <div>
                      <h4 className="tc-builder-title">
                        <ListChecks size={18} color="#4f46e5" /> Test Cases Builder
                      </h4>
                      <p className="tc-builder-subtitle">
                        Add public sample and hidden evaluation test cases. Evaluated during student code submissions.
                      </p>
                    </div>
                    <span className="tc-builder-count-badge">
                      {newProb.testCases.length} Configured
                    </span>
                  </div>

                  {/* Add Test Case Inputs */}
                  <div className="tc-builder-input-card">
                    <div className="tc-builder-input-grid">
                      <div>
                        <label className="tc-builder-input-label">Input Data</label>
                        <textarea
                          rows={2}
                          placeholder="e.g. 5 10 15"
                          value={formTestCase.input}
                          onChange={(e) => setFormTestCase({ ...formTestCase, input: e.target.value })}
                          className="form-input-admin add-prob-code-textarea"
                        />
                      </div>
                      <div>
                        <label className="tc-builder-input-label">Expected Output</label>
                        <textarea
                          rows={2}
                          placeholder="e.g. 30"
                          value={formTestCase.output}
                          onChange={(e) => setFormTestCase({ ...formTestCase, output: e.target.value })}
                          className="form-input-admin add-prob-code-textarea"
                        />
                      </div>
                    </div>

                    <div className="tc-builder-controls">
                      <div className="tc-builder-controls-left">
                        <label className="tc-builder-hidden-check">
                          <input
                            type="checkbox"
                            checked={formTestCase.isHidden}
                            onChange={(e) => setFormTestCase({ ...formTestCase, isHidden: e.target.checked })}
                            className="tc-builder-hidden-checkbox"
                          />
                          <span>Hidden Test Case</span>
                        </label>
                        <input
                          type="number"
                          min="1"
                          placeholder="Marks"
                          title="Marks / Weight for this test case (optional)"
                          value={formTestCase.weightage ?? ""}
                          onChange={(e) => setFormTestCase({ ...formTestCase, weightage: e.target.value ? Number(e.target.value) : "" })}
                          style={{ width: "76px", height: "34px", padding: "0 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "12px", boxSizing: "border-box" }}
                        />
                      </div>

                      <div className="tc-builder-controls-right">
                        <button
                          type="button"
                          className="tc-builder-gen-btn"
                          disabled={!newProb.referenceSolution?.trim()}
                          onClick={async () => {
                            try {
                              const out = await generateExpectedOutputForInput({
                                referenceSolution: newProb.referenceSolution,
                                referenceLanguage: (newProb.referenceLanguage || (newProb.language && newProb.language !== "All" ? newProb.language : "java")).toLowerCase(),
                                input: formTestCase.input || "",
                              });
                              setFormTestCase((p) => ({ ...p, output: out }));
                            } catch (err) {
                              alert(err.message || "Failed to generate expected output");
                            }
                          }}
                          title="Generate expected output using Reference Solution"
                          style={{
                            cursor: !newProb.referenceSolution?.trim() ? "not-allowed" : "pointer",
                            opacity: !newProb.referenceSolution?.trim() ? 0.5 : 1,
                          }}
                        >
                          Generate Expected Output
                        </button>

                        <button
                          type="button"
                          onClick={handleAddTestCaseToForm}
                          disabled={!formTestCase.input.trim() && !formTestCase.output.trim()}
                          className={`tc-builder-add-btn ${formTestCase.input.trim() || formTestCase.output.trim() ? "tc-builder-add-btn--active" : "tc-builder-add-btn--disabled"}`}
                        >
                          <Plus size={14} /> Add Test Case
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* List of Test Cases Added */}
                  {newProb.testCases.length > 0 ? (
                    <div className="tc-builder-list">
                      {newProb.testCases.map((tc, idx) => (
                        <div key={tc.id || idx} className="tc-builder-item">
                          <div className="tc-builder-item-info">
                            <span className={`tc-builder-type-badge ${tc.isHidden ? "tc-builder-type-badge--hidden" : "tc-builder-type-badge--public"}`}>
                              {tc.isHidden ? "Hidden" : "Public"} #{idx + 1}
                            </span>
                            <div className="tc-builder-item-data">
                              <strong>In:</strong> {tc.input || "—"} &nbsp;|&nbsp; <strong>Out:</strong> {tc.output || tc.expectedOutput || "—"}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveTestCaseFromForm(tc.id)}
                            className="tc-builder-remove-btn"
                            title="Remove Test Case"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="tc-builder-empty-msg">
                      No test cases added yet. Use the form above to add test cases before saving!
                    </p>
                  )}
                  <TestCasesActionBar
                    executionMode={newProb.executionMode || "testcase"}
                    outputMatching={newProb.outputMatching || "flexible"}
                    onOutputMatchingChange={(val) => setNewProb((p) => ({ ...p, outputMatching: val }))}
                    testCases={newProb.testCases || []}
                    totalTaskPoints={newProb.xp || 50}
                    referenceSolution={newProb.referenceSolution || ""}
                    referenceLanguage={(newProb.referenceLanguage || (newProb.language && newProb.language !== "All" ? newProb.language : "java")).toLowerCase()}
                    onUpdateTestCases={(next) => setNewProb((p) => ({ ...p, testCases: next }))}
                  />
                </div>

                {/* Student Console Mode (2 Toggles) */}
                <div className="form-group-admin" style={{ marginTop: "14px" }}>
                  <label className="form-label-admin" style={{ marginBottom: "8px", display: "block" }}>
                    Student Console Mode
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px" }}>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "10px",
                        padding: "10px 12px",
                        borderRadius: "8px",
                        border: (newProb.executionMode || "testcase") === "testcase" ? "1.5px solid #4f46e5" : "1px solid #e2e8f0",
                        background: (newProb.executionMode || "testcase") === "testcase" ? "#eef2ff" : "#ffffff",
                        cursor: "pointer",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#0f172a" }}>Test Cases & Custom Input</div>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>student writes a program, tests with Run, graded by test cases.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={(newProb.executionMode || "testcase") === "testcase"}
                        onChange={() => setNewProb((p) => ({ ...p, executionMode: "testcase" }))}
                        style={{ width: "16px", height: "16px", accentColor: "#4f46e5", cursor: "pointer" }}
                      />
                    </label>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "10px",
                        padding: "10px 12px",
                        borderRadius: "8px",
                        border: newProb.executionMode === "interactive" ? "1.5px solid #4f46e5" : "1px solid #e2e8f0",
                        background: newProb.executionMode === "interactive" ? "#eef2ff" : "#ffffff",
                        cursor: "pointer",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "12.5px", fontWeight: 700, color: "#0f172a" }}>Interactive Terminal</div>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>student types input live in the console. Graded by test cases if you add them; otherwise accepted if it runs without errors.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={newProb.executionMode === "interactive"}
                        onChange={() => setNewProb((p) => ({ ...p, executionMode: "interactive" }))}
                        style={{ width: "16px", height: "16px", accentColor: "#4f46e5", cursor: "pointer" }}
                      />
                    </label>
                  </div>
                </div>

                {/* Reference Solution (Optional) */}
                <div className="form-group-admin" style={{ marginTop: "14px" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "6px", flexWrap: "wrap" }}>
                    <label className="form-label-admin" style={{ margin: 0 }}>
                      Reference Solution (Optional — for dynamic Custom Input expected output)
                    </label>
                    <select
                      className="form-input-admin"
                      style={{ width: "auto", minWidth: "120px", padding: "4px 10px", fontSize: "12.5px" }}
                      value={newProb.referenceLanguage || "Java"}
                      onChange={(e) => setNewProb((p) => ({ ...p, referenceLanguage: e.target.value }))}
                    >
                      <option value="Java">Java</option>
                      <option value="Python">Python</option>
                      <option value="C++">C++</option>
                      <option value="C">C</option>
                      <option value="JavaScript">JavaScript</option>
                    </select>
                  </div>
                  <textarea
                    rows={4}
                    placeholder="Paste a working solution here so Custom Input automatically calculates Expected Output..."
                    value={newProb.referenceSolution || ""}
                    onChange={(e) => setNewProb((p) => ({ ...p, referenceSolution: e.target.value }))}
                    className="form-input-admin add-prob-code-textarea"
                    style={{ fontFamily: "'Fira Code', 'Consolas', monospace", fontSize: "12.5px" }}
                  />
                </div>

              </div>

              <div className="modal-footer add-prob-modal-footer">
                <button type="button" className="btn-modal-cancel" onClick={() => setShowAddModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-modal-submit">
                  {editingProblemId ? "Update Problem" : "Save Problem & Test Cases"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ─── DEDICATED AI PROBLEM GENERATOR MODAL ────────────────────────────── */}
      {showAiModal && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowAiModal(false); }}>
          <div className="modal-dialog" style={{ maxWidth: "560px" }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap" style={{ background: "linear-gradient(135deg, #6366f1 0%, #a855f7 100%)", color: "#fff" }}>
                  <Sparkles size={20} />
                </div>
                <div>
                  <h2 className="modal-title">AI Coding Problem Generator</h2>
                  <p className="modal-subtitle">Generate complete algorithmic problems with test cases using Groq & Gemini AI.</p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setShowAiModal(false)} title="Close Modal">
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ padding: "24px" }}>
              <div className="form-group-admin" style={{ marginBottom: "16px" }}>
                <label style={{ display: "block", marginBottom: "6px", fontWeight: 600, fontSize: "13px", color: "#334155" }}>
                  Algorithm / Topic *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Dynamic Programming (0/1 Knapsack), Trie, Linked List Cycle"
                  value={aiPromptTopic}
                  onChange={(e) => setAiPromptTopic(e.target.value)}
                  className="form-input-admin"
                  style={{ width: "100%", padding: "10px 14px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                  autoFocus
                />
              </div>

              <div className="form-grid-2 mobile-pair-2" style={{ gap: "14px", marginBottom: "16px" }}>
                <div className="form-group-admin">
                  <label style={{ display: "block", marginBottom: "6px", fontWeight: 600, fontSize: "13px", color: "#334155" }}>
                    Difficulty Level
                  </label>
                  <AdminPpSelect
                    value={aiDifficulty}
                    onChange={(val) => setAiDifficulty(val)}
                    options={[
                      { value: "Easy", label: "🟢 Easy (50 XP)" },
                      { value: "Medium", label: "🟡 Medium (100 XP)" },
                      { value: "Hard", label: "🔴 Hard (150 XP)" },
                    ]}
                  />
                </div>

                <div className="form-group-admin">
                  <label style={{ display: "block", marginBottom: "6px", fontWeight: 600, fontSize: "13px", color: "#334155" }}>
                    Allowed Language
                  </label>
                  <AdminPpSelect
                    value={aiLanguage}
                    onChange={(val) => setAiLanguage(val)}
                    options={[
                      { value: "All", label: "All Languages (Student's Choice)" },
                      { value: "Python", label: "Python (Python 3)" },
                      { value: "Java", label: "Java (Java 17)" },
                      { value: "C++", label: "C++ (C++ 20)" },
                      { value: "C", label: "C (C11)" },
                      { value: "JavaScript", label: "JavaScript (Node.js)" },
                      { value: "SQL", label: "SQL (SQLite3)" }
                    ]}
                  />
                </div>
              </div>

              <div className="form-group-admin" style={{ marginBottom: "16px" }}>
                <label style={{ display: "block", marginBottom: "6px", fontWeight: 600, fontSize: "13px", color: "#334155" }}>
                  Target Batch
                </label>
                {isMentor && batches.length === 0 ? (
                  <div style={{ padding: "8px 12px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "8px", color: "#dc2626", fontSize: "13px", fontWeight: "500" }}>
                    No batches assigned to you.
                  </div>
                ) : (
                  <AdminPpSelect
                    value={aiBatch || (isMentor && batches.length > 0 ? batches[0].name : "All Batches")}
                    onChange={(val) => setAiBatch(val)}
                    options={
                      isMentor
                        ? batches.map((b) => ({ value: b.name, label: b.code ? `${b.name} (${b.code})` : b.name }))
                        : [
                            { value: "All Batches", label: "All Batches (Universal)" },
                            ...batches.map((b) => ({ value: b.name, label: b.name }))
                          ]
                    }
                  />
                )}
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "12px 16px", fontSize: "12px", color: "#64748b" }}>
                💡 The AI will generate a complete problem specification, problem description, constraints, sample input/output, and 4 test cases (including hidden edge cases). You will be able to review and edit before saving to the database.
              </div>
            </div>

            <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: "10px", padding: "16px 24px", borderTop: "1px solid #f1f5f9" }}>
              <button
                type="button"
                className="btn-modal-cancel"
                onClick={() => setShowAiModal(false)}
                disabled={isGeneratingAI}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isGeneratingAI}
                onClick={() => handleGenerateProblemAI(aiPromptTopic, aiDifficulty, aiLanguage)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  background: "linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)",
                  color: "#ffffff",
                  border: "none",
                  padding: "10px 20px",
                  borderRadius: "8px",
                  fontWeight: 600,
                  fontSize: "13px",
                  cursor: isGeneratingAI ? "not-allowed" : "pointer"
                }}
              >
                <Sparkles size={16} />
                {isGeneratingAI ? "Generating Problem with AI..." : "Generate Problem"}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ─── TEST CASES MODAL ───────────────────────────────────────────────── */}
      {showTestCaseModal && selectedProblem && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowTestCaseModal(false); }}>
          <div className="modal-dialog" style={{ maxWidth: "680px" }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--blue">
                  <ListChecks size={20} />
                </div>
                <div>
                  <h2 className="modal-title">
                    <span>Edit Test Cases:</span>
                    <span style={{ color: "#2563eb" }}>{selectedProblem.title}</span>
                  </h2>
                  <p className="modal-subtitle">Configure public example test cases and hidden evaluation suites.</p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setShowTestCaseModal(false)} title="Close Modal">
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              {/* TOP: Add New Test Case Container */}
              <form onSubmit={handleAddTestCase} className="tc-add-container">
                <div className="tc-add-header">
                  <h4 className="tc-add-heading">
                    <Plus size={16} color="#2563eb" />
                    <span>Add New Test Case</span>
                  </h4>
                  <span className="tc-add-hint">Auto-evaluated against student code</span>
                </div>

                <div className="tc-grid-2">
                  <div className="form-group-admin">
                    <label>Input (Stdin / Arguments) *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. nums = [2,7,11,15], target = 9"
                      value={newTestCase.input}
                      onChange={(e) => setNewTestCase({ ...newTestCase, input: e.target.value })}
                      className="form-input-admin tc-code-input"
                    />
                  </div>
                  <div className="form-group-admin">
                    <label>Expected Output *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. [0,1]"
                      value={newTestCase.output}
                      onChange={(e) => setNewTestCase({ ...newTestCase, output: e.target.value })}
                      className="form-input-admin tc-code-input"
                    />
                  </div>
                </div>

                <div className="tc-form-footer">
                  <label className="tc-checkbox-wrap">
                    <input
                      type="checkbox"
                      checked={newTestCase.isHidden}
                      onChange={(e) => setNewTestCase({ ...newTestCase, isHidden: e.target.checked })}
                    />
                    <span>Mark as Hidden Test Case (Used for evaluation grade)</span>
                  </label>

                  <button type="submit" className="tc-add-btn">
                    <Plus size={15} />
                    <span>Add Test Case</span>
                  </button>
                </div>
              </form>

              {/* BOTTOM: Configured Test Cases List */}
              <div className="tc-list-section">
                <div className="tc-section-header">
                  <div className="tc-section-title-wrap">
                    <span className="tc-section-title">Configured Test Cases</span>
                    <span className="tc-count-badge">{(selectedProblem.testCases || []).length}</span>
                  </div>
                  {(selectedProblem.testCases || []).length > 0 && (
                    <span className="tc-section-subtext">Students see public cases; hidden cases are for grading</span>
                  )}
                </div>

                <div className="tc-list-wrap">
                  {(selectedProblem.testCases || []).length === 0 ? (
                    <div className="tc-empty-state">
                      <div className="tc-empty-icon">
                        <FileCode2 size={22} />
                      </div>
                      <div className="tc-empty-title">No test cases configured yet</div>
                      <p className="tc-empty-desc">
                        Use the form above to add your first public example or hidden evaluation case.
                      </p>
                    </div>
                  ) : (
                    (selectedProblem.testCases || []).map((tc, idx) => (
                      <div key={tc.id || idx} className="tc-card">
                        <div className="tc-card-header">
                          <div className="tc-card-title-group">
                            <span className="tc-card-num">Test Case #{idx + 1}</span>
                            <span className={tc.isHidden ? "tc-badge--hidden" : "tc-badge--public"}>
                              {tc.isHidden ? "Hidden Evaluation" : "Public Example"}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteTestCaseInModal(tc.id ?? idx)}
                            className="tc-card-delete-btn"
                            title="Remove Test Case"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <div className="tc-grid-2">
                          <div className="tc-code-preview">
                            <span className="tc-code-preview-lbl">Input (Stdin / Args)</span>
                            <pre className="tc-code-preview-code">{tc.input || "—"}</pre>
                          </div>
                          <div className="tc-code-preview">
                            <span className="tc-code-preview-lbl">Expected Output</span>
                            <pre className="tc-code-preview-code">{tc.output || tc.expectedOutput || "—"}</pre>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <span style={{ fontSize: "12px", color: "#64748b", fontWeight: 600 }}>
                {(selectedProblem.testCases || []).length} Test Cases configured
              </span>
              <button type="button" className="btn-modal-cancel" onClick={() => setShowTestCaseModal(false)}>
                Done
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* View Question Modal */}
      {questionModalProblem && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setQuestionModalProblem(null); }}>
          <div className="modal-dialog" style={{ maxWidth: "700px" }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--indigo">
                  <BookOpen size={20} />
                </div>
                <div>
                  <h2 className="modal-title">{questionModalProblem.title}</h2>
                  <p className="modal-subtitle">
                    {questionModalProblem.difficulty} • {questionModalProblem.xp || 50} pts • {questionModalProblem.language || "All"} • {questionModalProblem.executionMode === "interactive" ? "Interactive Terminal" : "Test Cases"}
                  </p>
                </div>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setQuestionModalProblem(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: "14px", maxHeight: "70vh", overflowY: "auto" }}>
              <div>
                <div style={{ fontSize: "12px", fontWeight: 700, color: "#475569", textTransform: "uppercase", marginBottom: "6px" }}>
                  Problem Description
                </div>
                <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: "13.5px", lineHeight: 1.6, color: "#1e293b", background: "#f8fafc", padding: "14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                  {questionModalProblem.description || "No description provided."}
                </pre>
              </div>
              {(questionModalProblem.sampleInput || questionModalProblem.sampleOutput) && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div>
                    <div style={{ fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "4px" }}>Sample Input</div>
                    <pre style={{ margin: 0, padding: "10px 12px", background: "#f1f5f9", borderRadius: "8px", fontSize: "12.5px", overflowX: "auto" }}>{questionModalProblem.sampleInput || "—"}</pre>
                  </div>
                  <div>
                    <div style={{ fontSize: "12px", fontWeight: 700, color: "#475569", marginBottom: "4px" }}>Sample Output</div>
                    <pre style={{ margin: 0, padding: "10px 12px", background: "#f1f5f9", borderRadius: "8px", fontSize: "12.5px", overflowX: "auto" }}>{questionModalProblem.sampleOutput || "—"}</pre>
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  className="pp-hc-btn pp-hc-btn--edit"
                  onClick={() => {
                    const prob = questionModalProblem;
                    setQuestionModalProblem(null);
                    handleOpenEditProblem(prob);
                  }}
                >
                  <Edit size={13} /> Edit Problem
                </button>
                <button
                  type="button"
                  className="pp-hc-btn pp-hc-btn--solution"
                  onClick={() => {
                    const prob = questionModalProblem;
                    setQuestionModalProblem(null);
                    setCopiedSolution(false);
                    setSolutionModalProblem(prob);
                  }}
                >
                  <FileCode2 size={13} /> View Solution
                </button>
              </div>
              <button type="button" className="btn-modal-cancel" onClick={() => setQuestionModalProblem(null)}>
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Reference Solution Viewer Modal */}
      {solutionModalProblem && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setSolutionModalProblem(null); }}>
          <div className="modal-dialog" style={{ maxWidth: "740px" }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--blue">
                  <FileCode2 size={20} />
                </div>
                <div>
                  <h2 className="modal-title">
                    <span>Reference Solution:</span>
                    <span style={{ color: "#2563eb" }}>{solutionModalProblem.title}</span>
                  </h2>
                  <p className="modal-subtitle">
                    Language: <strong>{solutionModalProblem.referenceLanguage || solutionModalProblem.language || "Java"}</strong>
                    {" • "}Mode: <strong>{solutionModalProblem.executionMode === "interactive" ? "Interactive Terminal" : "Test Cases"}</strong>
                  </p>
                </div>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setSolutionModalProblem(null)} title="Close">
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ padding: "20px 24px" }}>
              {solutionModalProblem.referenceSolution && solutionModalProblem.referenceSolution.trim() ? (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                    <span style={{ fontSize: "12px", fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                      Solution Code ({solutionModalProblem.referenceLanguage || solutionModalProblem.language || "Java"})
                    </span>
                    <button
                      type="button"
                      className="admin-action-btn admin-action-btn--secondary"
                      style={{ padding: "5px 11px", fontSize: "12px" }}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(solutionModalProblem.referenceSolution);
                          setCopiedSolution(true);
                          setTimeout(() => setCopiedSolution(false), 1800);
                        } catch {}
                      }}
                    >
                      {copiedSolution ? <><Check size={13} color="#16a34a" /> Copied</> : "Copy Code"}
                    </button>
                  </div>
                  <pre
                    style={{
                      margin: 0,
                      padding: "16px",
                      borderRadius: "10px",
                      background: "#0f172a",
                      color: "#e2e8f0",
                      fontFamily: "'Fira Code', 'Cascadia Code', Consolas, monospace",
                      fontSize: "13px",
                      lineHeight: 1.55,
                      overflowX: "auto",
                      maxHeight: "420px",
                      overflowY: "auto",
                      border: "1px solid #1e293b",
                    }}
                  >
                    <code>{solutionModalProblem.referenceSolution}</code>
                  </pre>
                </div>
              ) : (
                <div style={{ textAlign: "center", padding: "36px 20px", background: "#f8fafc", borderRadius: "12px", border: "1px dashed #cbd5e1" }}>
                  <FileCode2 size={28} color="#94a3b8" style={{ marginBottom: "8px" }} />
                  <div style={{ fontSize: "14px", fontWeight: 700, color: "#1e293b", marginBottom: "4px" }}>
                    No reference solution added yet
                  </div>
                  <p style={{ fontSize: "12.5px", color: "#64748b", margin: "0 0 14px" }}>
                    Add a reference solution in the problem editor so you can view or auto-generate test outputs from here.
                  </p>
                  <button
                    type="button"
                    className="admin-action-btn"
                    onClick={() => {
                      const prob = solutionModalProblem;
                      setSolutionModalProblem(null);
                      handleOpenEditProblem(prob);
                    }}
                    style={{ padding: "7px 14px", fontSize: "12.5px" }}
                  >
                    <Edit size={13} /> Add Solution in Editor
                  </button>
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <button
                type="button"
                className="admin-action-btn admin-action-btn--secondary"
                onClick={() => {
                  const prob = solutionModalProblem;
                  setSolutionModalProblem(null);
                  handleOpenEditProblem(prob);
                }}
                style={{ padding: "7px 14px", fontSize: "12.5px" }}
              >
                <Edit size={13} /> Edit Problem &amp; Solution
              </button>
              <button type="button" className="btn-modal-cancel" onClick={() => setSolutionModalProblem(null)}>
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Create / Edit Practice Plan Modal */}
      {showPlanModal && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowPlanModal(false); }}>
          <div className="modal-dialog" style={{ maxWidth: "560px" }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--indigo">
                  <Layers size={20} />
                </div>
                <div>
                  <h2 className="modal-title">{editingPlanId ? "Edit Practice Plan" : "Create New Practice Plan"}</h2>
                  <p className="modal-subtitle">Configure an independent practice plan for Coding, Interview, MCQ, or General Practice.</p>
                </div>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setShowPlanModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveStudyPlan}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <div className="form-group-admin">
                  <label>Plan Name *</label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. Practice Problems, Interview Questions, Aptitude Prep"
                    value={planForm.title}
                    onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })}
                    className="form-input-admin"
                    autoFocus
                  />
                </div>
                <div className="form-group-admin">
                  <label>Description</label>
                  <input
                    type="text"
                    placeholder="Short description of what students will practice in this plan"
                    value={planForm.subtitle}
                    onChange={(e) => setPlanForm({ ...planForm, subtitle: e.target.value })}
                    className="form-input-admin"
                  />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div className="form-group-admin">
                    <label>Plan Type</label>
                    <AdminPpSelect
                      value={planForm.planType}
                      onChange={(val) =>
                        setPlanForm((prev) => ({
                          ...prev,
                          planType: val,
                          bulkTemplateColumns:
                            !editingPlanId || prev.bulkTemplateColumns === DEFAULT_BULK_COLUMNS[prev.planType]
                              ? (DEFAULT_BULK_COLUMNS[val] || DEFAULT_BULK_COLUMNS.coding)
                              : prev.bulkTemplateColumns,
                        }))
                      }
                      options={[
                        { value: "coding", label: "Coding Problems" },
                        { value: "interview", label: "Interview Questions" },
                        { value: "mcq", label: "MCQ Questions" },
                        { value: "general", label: "General Practice" },
                      ]}
                    />
                  </div>
                  <div className="form-group-admin">
                    <label>Status</label>
                    <AdminPpSelect
                      value={planForm.status}
                      onChange={(val) => setPlanForm({ ...planForm, status: val })}
                      options={[
                        { value: "active", label: "Active" },
                        { value: "inactive", label: "Inactive" },
                      ]}
                    />
                  </div>
                </div>
                <div className="form-group-admin">
                  <label>Instructions (Optional)</label>
                  <textarea
                    rows={2}
                    placeholder="Optional guidelines or instructions for students..."
                    value={planForm.instructions}
                    onChange={(e) => setPlanForm({ ...planForm, instructions: e.target.value })}
                    className="form-input-admin"
                  />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div className="form-group-admin">
                    <label>Card Color Theme</label>
                    <AdminPpSelect
                      value={planForm.colorTheme}
                      onChange={(val) => setPlanForm({ ...planForm, colorTheme: val })}
                      options={[
                        { value: "blue", label: "Deep Blue" },
                        { value: "teal", label: "Teal (Interview)" },
                        { value: "purple", label: "Purple" },
                        { value: "indigo", label: "Indigo" },
                        { value: "emerald", label: "Emerald" },
                        { value: "amber", label: "Amber" },
                      ]}
                    />
                  </div>
                  <div className="form-group-admin">
                    <label>Card Icon</label>
                    <AdminPpSelect
                      value={planForm.iconName}
                      onChange={(val) => setPlanForm({ ...planForm, iconName: val })}
                      options={[
                        { value: "Code2", label: "Code" },
                        { value: "Briefcase", label: "Briefcase (Interview)" },
                        { value: "Target", label: "Target (MCQ)" },
                        { value: "Database", label: "Database" },
                        { value: "Layers", label: "Layers" },
                        { value: "Award", label: "Award" },
                      ]}
                    />
                  </div>
                </div>
                <label className="pp-plan-featured-check">
                  <input
                    type="checkbox"
                    checked={Boolean(planForm.isFeatured)}
                    onChange={(e) => setPlanForm({ ...planForm, isFeatured: e.target.checked })}
                  />
                  <span>Show in <strong>Featured</strong> section on Student Practice Hub</span>
                </label>

                <label className="pp-plan-featured-check">
                  <input
                    type="checkbox"
                    checked={Boolean(planForm.allowBulkUpload)}
                    onChange={(e) => setPlanForm({ ...planForm, allowBulkUpload: e.target.checked })}
                  />
                  <span>Enable <strong>Bulk Upload (CSV / Excel)</strong> for this plan</span>
                </label>

                {planForm.allowBulkUpload && (
                  <div className="form-group-admin">
                    <label>Bulk Template Column Names (comma-separated)</label>
                    <input
                      type="text"
                      placeholder={DEFAULT_BULK_COLUMNS[planForm.planType] || DEFAULT_BULK_COLUMNS.coding}
                      value={planForm.bulkTemplateColumns}
                      onChange={(e) => setPlanForm({ ...planForm, bulkTemplateColumns: e.target.value })}
                      className="form-input-admin"
                    />
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-modal-cancel" onClick={() => setShowPlanModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="admin-btn-add" disabled={savingPlan}>
                  {savingPlan ? "Saving..." : editingPlanId ? "Save Changes" : "Create Plan"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Bulk Upload Coding Problems Modal */}
      {showCodingBulkModal && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowCodingBulkModal(false); }}>
          <div className="modal-dialog pp-bulk-modal-dialog">
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--indigo">
                  <Upload size={20} />
                </div>
                <div>
                  <h2 className="modal-title">Bulk Upload Coding Problems</h2>
                  <p className="modal-subtitle">
                    Upload a CSV or Excel (.xlsx) file to import multiple coding problems at once.
                  </p>
                </div>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setShowCodingBulkModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px" }}>
                <div style={{ fontSize: "13px", color: "#334155" }}>
                  Need the exact column format? Download the sample template.
                </div>
                <button type="button" className="pp-btn-secondary-add" onClick={handleDownloadCodingTemplate}>
                  <Download size={14} /> Template (.xlsx)
                </button>
              </div>

              <div className="form-group-admin">
                <label>Upload CSV or Excel File</label>
                <label className={`pp-bulk-dropzone ${codingBulkRows.length > 0 ? "has-file" : ""}`}>
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    onChange={handleCodingBulkFileChange}
                    style={{ display: "none" }}
                  />
                  <div className="pp-bulk-dropzone-icon">
                    {codingBulkRows.length > 0 ? <CheckCircle2 size={22} /> : <Upload size={22} />}
                  </div>
                  {codingBulkRows.length > 0 ? (
                    <>
                      <div className="pp-bulk-dropzone-title">{codingBulkFileName}</div>
                      <div className="pp-bulk-dropzone-sub">
                        <strong>{codingBulkRows.length}</strong> coding problems ready • Click to change file
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="pp-bulk-dropzone-title">
                        Click to select a <span>.csv</span>, <span>.xlsx</span>, or <span>.xls</span> file
                      </div>
                      <div className="pp-bulk-dropzone-sub">
                        Download the template above or upload your filled spreadsheet
                      </div>
                    </>
                  )}
                </label>
              </div>

              {codingBulkRows.length > 0 && (
                <div className="pp-bulk-preview-box" style={{ padding: "12px 14px" }}>
                  <div className="pp-bulk-preview-title" style={{ marginBottom: "10px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>Preview of Uploaded Content ({codingBulkRows.length} {codingBulkRows.length === 1 ? "problem" : "problems"})</span>
                  </div>
                  <div style={{ maxHeight: "240px", overflowY: "auto", overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: "8px", background: "#ffffff" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px", textAlign: "left" }}>
                      <thead style={{ position: "sticky", top: 0, background: "#f8fafc", borderBottom: "1px solid #e2e8f0", color: "#475569", fontWeight: 700 }}>
                        <tr>
                          <th style={{ padding: "8px 10px", width: "36px" }}>#</th>
                          <th style={{ padding: "8px 10px" }}>Title</th>
                          <th style={{ padding: "8px 10px" }}>Topic</th>
                          <th style={{ padding: "8px 10px" }}>Difficulty</th>
                          <th style={{ padding: "8px 10px" }}>Mode</th>
                          <th style={{ padding: "8px 10px", textAlign: "center" }}>Cases</th>
                          <th style={{ padding: "8px 10px", textAlign: "right" }}>XP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {codingBulkRows.map((r, i) => (
                          <tr key={i} style={{ borderBottom: "1px solid #f1f5f9" }}>
                            <td style={{ padding: "7px 10px", color: "#64748b", fontWeight: 600 }}>{i + 1}</td>
                            <td style={{ padding: "7px 10px", color: "#0f172a", fontWeight: 600, maxWidth: "220px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.title}>{r.title}</td>
                            <td style={{ padding: "7px 10px", color: "#475569", whiteSpace: "nowrap" }}>{r.topic}</td>
                            <td style={{ padding: "7px 10px", whiteSpace: "nowrap" }}>
                              <span className={`diff-badge diff-${String(r.difficulty || "Medium").toLowerCase()}`}>{r.difficulty}</span>
                            </td>
                            <td style={{ padding: "7px 10px", color: "#334155", whiteSpace: "nowrap", textTransform: "capitalize" }}>{r.executionMode || "testcase"}</td>
                            <td style={{ padding: "7px 10px", color: "#475569", textAlign: "center", whiteSpace: "nowrap" }}>{Array.isArray(r.testCases) ? r.testCases.length : 0}</td>
                            <td style={{ padding: "7px 10px", color: "#0f172a", fontWeight: 600, textAlign: "right", whiteSpace: "nowrap" }}>{r.xp}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn-modal-cancel" onClick={() => setShowCodingBulkModal(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="admin-btn-add"
                disabled={codingBulkRows.length === 0 || importingCodingBulk}
                onClick={handleCodingBulkImportSubmit}
              >
                {importingCodingBulk ? "Importing..." : `Import ${codingBulkRows.length || ""} Problems`}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
