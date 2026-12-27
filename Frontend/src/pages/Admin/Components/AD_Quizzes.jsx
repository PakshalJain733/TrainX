import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2, GraduationCap, Sparkles, ListPlus, CheckCircle2, X, Eye, HelpCircle, BookOpen, RefreshCw, ChevronDown, Check, ShieldCheck, ShieldX, AlertTriangle, Send, UploadCloud, FileSpreadsheet, FileText, Copy, Download, FileCheck, Pencil, BarChart2, Users, Search, Clock, ArrowLeft, Radio, MoreVertical } from "lucide-react";
import * as XLSX from "xlsx";
import { Card, CardContent } from "../../../components/ui/Card";
import { Badge } from "../../../components/ui/Badge";
import { getSharedQuizzes, deleteSharedItem, EVENTS } from "../../../utils/sharedStore";
import LiveQuizHostModal from "../../../components/quiz/LiveQuizHostModal";
import "../Styles/AD_Quizzes.css";

import CustomSelect from "../../../components/ui/CustomSelect";

/* ── Dropdown for Admin Quizzes ── */
function AdminQuizSelect(props) {
  return <CustomSelect {...props} />;
}

import { getApiBaseUrl, getAuthToken } from "../../../utils/api.js";
import { formatLocalDateTime } from "../../../utils/dateTime";

const API_BASE = getApiBaseUrl();

function getAuthHeaders() {
  let token = getAuthToken();
  if (!token) {
    try {
      const uSession = JSON.parse(
        sessionStorage.getItem("user") || localStorage.getItem("user") || "{}"
      );
      token = uSession.token || uSession.authToken || uSession.auth_token || uSession.accessToken || uSession.jwt || "";
    } catch (e) {}
  }

  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function normalizeQuestion(item, idx) {
  if (!item) return { id: idx + 1, text: `Question ${idx + 1}`, options: { a: "", b: "", c: "", d: "" }, correct: "a" };
  const text = item.question_text || item.text || `Question ${idx + 1}`;
  const opts = item.options ? item.options : {
    a: item.option_a || "",
    b: item.option_b || "",
    c: item.option_c || "N/A",
    d: item.option_d || "N/A",
  };
  const correct = (item.correct_option || item.correct || "a").toString().toLowerCase().trim();

  return {
    id: item.id || idx + 1,
    text,
    options: opts,
    correct,
  };
}

// Map backend assessment → UI quiz shape
function mapAssessment(a) {
  const rawQs = Array.isArray(a.questions) ? a.questions : [];
  const normalizedQs = rawQs.map(normalizeQuestion);

  // Dynamic quiz type detection
  let type = "Manual";
  const cat = (a.category || "").toLowerCase();
  const desc = (a.description || "").toLowerCase();
  if (cat.includes("ai") || desc.includes("ai generated")) {
    type = "AI Generated";
  } else if (cat.includes("bulk") || desc.includes("bulk upload") || desc.includes("excel")) {
    type = "Bulk Upload";
  }

  const subCount = a.submission_count !== undefined 
    ? Number(a.submission_count) 
    : a.submissions !== undefined 
    ? Number(a.submissions) 
    : 0;

  return {
    id: a.id,
    title: a.title,
    batch: a.batch_name || "All Batches",
    duration_minutes: a.duration_minutes || 15,
    duration: `${a.duration_minutes || 15} mins`,
    questionsCount: a.total_questions || normalizedQs.length || 0,
    type,
    category: a.category || type,
    quiz_mode: String(a.quiz_mode || "").toLowerCase() === "gamified" ? "gamified" : "normal",
    isCompleted: Boolean(a.live_completed || a.is_completed || subCount > 0),
    status: (a.live_completed || a.is_completed || subCount > 0) ? "Completed" : (a.status === "published" ? "Active" : a.status === "draft" ? "Draft" : (a.status || "Active")),
    submissions: subCount,
    questionsList: normalizedQs,
    description: a.description || "",
  };
}



export default function AdminQuizzes() {
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [mode, setMode] = useState("ai"); // 'ai' or 'manual'
  const [quizExperience, setQuizExperience] = useState("normal"); // 'normal' | 'gamified'

  // Quiz Form Fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [batch, setBatch] = useState("All Batches");
  const [numQuestions, setNumQuestions] = useState("10");
  const [timeLimit, setTimeLimit] = useState("15");

  // AI Loading state
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingPhase, setGeneratingPhase] = useState(""); // 'generating' | 'verifying' | ''

  // AI Verification Preview state
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [verifiedQuestions, setVerifiedQuestions] = useState([]);
  const [isPublishing, setIsPublishing] = useState(false);
  const [editingQIdx, setEditingQIdx] = useState(null);
  const [editingQData, setEditingQData] = useState(null);
  const [verifyFilter, setVerifyFilter] = useState("all"); // 'all' | 'approved' | 'rejected' | 'edited'

  // Manual Questions State
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualQuestions, setManualQuestions] = useState([]);
  const [qText, setQText] = useState("");
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [correctOpt, setCorrectOpt] = useState("a");

  // Excel Bulk Upload State
  const [parsedBulkQuestions, setParsedBulkQuestions] = useState([]);
  const [bulkFileName, setBulkFileName] = useState("");
  const [showBulkPreview, setShowBulkPreview] = useState(false);
  const fileInputRef = useRef(null);

  // Generate & Download Sample Excel (.xlsx) Template
  const downloadExcelTemplate = () => {
    const templateData = [
      {
        "Question": "",
        "Option A": "",
        "Option B": "",
        "Option C": "",
        "Option D": "",
        "Correct Option": ""
      }
    ];

    const worksheet = XLSX.utils.json_to_sheet(templateData);
    worksheet['!cols'] = [
      { wch: 45 },
      { wch: 25 },
      { wch: 25 },
      { wch: 25 },
      { wch: 25 },
      { wch: 15 }
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Quiz Questions");
    XLSX.writeFile(workbook, "Quiz_Questions_Template.xlsx");
  };

  // Parse Uploaded Excel (.xlsx, .xls, .csv) File
  const handleExcelFileUpload = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target.result);
        const workbook = XLSX.read(data, { type: "array" });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const jsonRows = XLSX.utils.sheet_to_json(worksheet, { defval: "" });

        if (!jsonRows || jsonRows.length === 0) {
          alert("The uploaded file appears to be empty.");
          return;
        }

        const parsedQuestions = jsonRows.map((row, idx) => {
          const qText = row["Question"] || row["question"] || row["Question Text"] || row["Q"] || Object.values(row)[0] || "";
          const optA = row["Option A"] || row["option_a"] || row["OptionA"] || row["A"] || Object.values(row)[1] || "";
          const optB = row["Option B"] || row["option_b"] || row["OptionB"] || row["B"] || Object.values(row)[2] || "";
          const optC = row["Option C"] || row["option_c"] || row["OptionC"] || row["C"] || Object.values(row)[3] || "N/A";
          const optD = row["Option D"] || row["option_d"] || row["OptionD"] || row["D"] || Object.values(row)[4] || "N/A";
          let rawAns = (row["Correct Option"] || row["correct_option"] || row["Correct"] || row["Answer"] || Object.values(row)[5] || "A").toString().toLowerCase().trim();

          let correct = "a";
          if (["a", "1", "option a", "option_a"].includes(rawAns)) correct = "a";
          else if (["b", "2", "option b", "option_b"].includes(rawAns)) correct = "b";
          else if (["c", "3", "option c", "option_c"].includes(rawAns)) correct = "c";
          else if (["d", "4", "option d", "option_d"].includes(rawAns)) correct = "d";
          else if (optA && rawAns === optA.toLowerCase()) correct = "a";
          else if (optB && rawAns === optB.toLowerCase()) correct = "b";
          else if (optC && rawAns === optC.toLowerCase()) correct = "c";
          else if (optD && rawAns === optD.toLowerCase()) correct = "d";

          return {
            id: Date.now() + idx,
            text: String(qText).trim(),
            options: { a: String(optA).trim(), b: String(optB).trim(), c: String(optC).trim(), d: String(optD).trim() },
            correct
          };
        }).filter(q => q.text && q.options.a && q.options.b);

        if (parsedQuestions.length === 0) {
          alert("Could not parse valid questions. Please ensure row 1 has column headers: Question, Option A, Option B, Option C, Option D, Correct Option.");
          return;
        }

        setParsedBulkQuestions(parsedQuestions);
        setBulkFileName(file.name);
        setShowBulkPreview(true);
      } catch (err) {
        alert("Error reading Excel file: " + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  // View Quiz Questions Modal
  const [activeQuizQuestions, setActiveQuizQuestions] = useState(null);

  // View Submissions / Results Modal State
  const [viewSubmissionsQuiz, setViewSubmissionsQuiz] = useState(null);
  const [hostLiveQuiz, setHostLiveQuiz] = useState(null);
  const [actionMenu, setActionMenu] = useState(null);

  useEffect(() => {
    if (!actionMenu) return;
    const closeMenu = (e) => {
      if (e.target.closest?.("[data-ad-quiz-action-menu]")) return;
      setActionMenu(null);
    };
    const closeOnScroll = () => setActionMenu(null);
    document.addEventListener("mousedown", closeMenu);
    window.addEventListener("scroll", closeOnScroll, true);
    return () => {
      document.removeEventListener("mousedown", closeMenu);
      window.removeEventListener("scroll", closeOnScroll, true);
    };
  }, [actionMenu]);
  const [submissionsList, setSubmissionsList] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [submissionSearch, setSubmissionSearch] = useState("");
  const [submissionFilterStatus, setSubmissionFilterStatus] = useState("all");

  const handleOpenSubmissions = async (quiz) => {
    setViewSubmissionsQuiz(quiz);
    setLoadingSubmissions(true);
    setSubmissionsList([]);
    setSubmissionSearch("");
    setSubmissionFilterStatus("all");

    try {
      const res = await fetch(`${API_BASE}/assessments/${quiz.id}/results`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      let list = [];
      if (data.success && data.data?.results) {
        list = data.data.results;
      } else if (data.success && Array.isArray(data.data)) {
        list = data.data;
      } else {
        list = [];
      }
      setSubmissionsList(list);

      // Reconcile and synchronize the count between modal and quiz card in real-time
      const validSubmissions = list.filter(
        s => s.status !== 'in_progress' && (s.submitted_at || s.completed_at)
      );
      const accurateCount = validSubmissions.length;
      setQuizzes(prev => prev.map(item => String(item.id) === String(quiz.id) ? { ...item, submissions: accurateCount } : item));
      setViewSubmissionsQuiz(prev => prev ? { ...prev, submissions: accurateCount } : prev);
    } catch (err) {
      console.error("Failed to load submissions:", err);
      setSubmissionsList([]);
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const handleViewQuestions = async (q) => {
    if (q.questionsList && q.questionsList.length > 0) {
      setActiveQuizQuestions(q);
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/assessments/${q.id}`, { headers: getAuthHeaders() });
      const data = await res.json();
      if (data.success && data.data) {
        const mapped = mapAssessment(data.data);
        setQuizzes(prev => prev.map(item => item.id === q.id ? mapped : item));
        setActiveQuizQuestions(mapped);
        return;
      }
    } catch (err) {
      console.error("Failed to fetch assessment questions:", err);
    }

    setActiveQuizQuestions(q);
  };

  const [availableBatches, setAvailableBatches] = useState([]);

  // ── Fetch quizzes & batches from DB on mount ──
  const fetchBatches = async () => {
    try {
      const res = await fetch(`${API_BASE}/batches`, { headers: getAuthHeaders() });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setAvailableBatches(data.data);
      } else {
        setAvailableBatches([]);
      }
    } catch (err) {
      console.warn("Failed to fetch batches from DB:", err);
      setAvailableBatches([]);
    }
  };

  const fetchQuizzes = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/assessments`, { headers: getAuthHeaders() });
      const data = await res.json();
      let list = [];
      if (data.success && Array.isArray(data.data)) {
        list = data.data.map(mapAssessment);
      }
      const existingIds = new Set(list.map(q => String(q.id)));

      const shared = await getSharedQuizzes([]);
      const sharedItems = shared
        .filter(s => !existingIds.has(String(s.id)))
        .map(s => ({
          id: s.id,
          title: s.title,
          batch: s.batch_name || s.data?.batch || "All Batches",
          questionsCount: s.data?.questionsCount || (s.data?.questions ? s.data.questions.length : 10),
          type: "Manual",
          status: s.status || "Active",
          submissions: 0,
          questionsList: s.data?.questions || [],
          description: s.description || ""
        }));

      // Preserve all quizzes distinctly by their unique ID - duplicate quiz names are never dropped!
      const seenIds = new Set();
      const uniqueQuizzes = [];
      for (const q of [...list, ...sharedItems]) {
        const idKey = String(q.id);
        if (!seenIds.has(idKey)) {
          seenIds.add(idKey);
          uniqueQuizzes.push(q);
        }
      }

      setQuizzes(uniqueQuizzes);
    } catch (err) {
      console.error("Failed to load quizzes:", err);
      const shared = await getSharedQuizzes([]);
      if (shared.length > 0) {
        const seenIds = new Set();
        const fallbackList = [];
        for (const s of shared) {
          const idKey = String(s.id);
          if (!seenIds.has(idKey)) {
            seenIds.add(idKey);
            fallbackList.push({
              id: s.id,
              title: s.title,
              batch: s.batch_name || s.data?.batch || "All Batches",
              questionsCount: s.data?.questionsCount || 10,
              type: "Manual",
              status: "Active",
              submissions: 0,
              questionsList: s.data?.questions || [],
              description: s.description || ""
            });
          }
        }
        setQuizzes(fallbackList);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQuizzes();
    fetchBatches();
    const handleUpdate = () => fetchQuizzes();
    const handleBatchUpdate = () => fetchBatches();
    window.addEventListener(EVENTS.QUIZ_UPDATED, handleUpdate);
    window.addEventListener(EVENTS.BATCH_UPDATED, handleBatchUpdate);
    return () => {
      window.removeEventListener(EVENTS.QUIZ_UPDATED, handleUpdate);
      window.removeEventListener(EVENTS.BATCH_UPDATED, handleBatchUpdate);
    };
  }, []);


  // ── Save quiz + questions to DB ──────────────────────────────────
  const saveQuizToDB = async (questionsList, quizType) => {
    const selectedBatchObj = availableBatches.find(b => b.name === batch);
    const batchId = selectedBatchObj ? selectedBatchObj.id : null;

    // 1. Create the assessment in backend MySQL database with questions included
    const assessRes = await fetch(`${API_BASE}/assessments`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({
        title: title.trim(),
        batch_id: batchId,
        batch_name: batch,
        category: quizType === "AI Generated" ? "AI Generated" : (quizType === "Bulk Upload" ? "Bulk Upload" : "Technical Quiz"),
        quiz_mode: quizExperience,
        description: description && description.trim() ? description.trim() : `${quizType} quiz for ${batch}`,
        status: "published",
        is_published: true,
        total_marks: questionsList.length,
        duration_minutes: parseInt(timeLimit, 10) || Math.max(10, questionsList.length * 2),
        questions: questionsList,
      }),
    });
    const assessData = await assessRes.json();
    if (!assessData.success) throw new Error(assessData.message || "Failed to create quiz");
    const assessmentId = assessData.data?.id || assessData.data?.insertId;
    if (!assessmentId) throw new Error("No assessment ID returned");

    // 2. Add each question if not already stored
    if (!assessData.data?.questions || assessData.data.questions.length === 0) {
      for (const q of questionsList) {
        await fetch(`${API_BASE}/assessments/${assessmentId}/questions`, {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            question_text: q.text || q.question_text,
            option_a: q.options?.a || q.option_a,
            option_b: q.options?.b || q.option_b,
            option_c: q.options?.c !== "N/A" ? (q.options?.c || q.option_c) : null,
            option_d: q.options?.d !== "N/A" ? (q.options?.d || q.option_d) : null,
            correct_option: q.correct || q.correct_option || 'a',
            marks: 1,
          }),
        });
      }
    }

    return assessmentId;
  };

  // Handle adding a single question to manual queue
  const handleAddQuestionToManual = (e) => {
    e.preventDefault();
    if (!qText.trim() || !optA.trim() || !optB.trim()) {
      alert("Please provide the question text and at least Options A and B.");
      return;
    }
    const newQ = {
      id: Date.now(),
      text: qText,
      options: { a: optA, b: optB, c: optC || "N/A", d: optD || "N/A" },
      correct: correctOpt
    };
    setManualQuestions([...manualQuestions, newQ]);
    setQText(""); setOptA(""); setOptB(""); setOptC(""); setOptD(""); setCorrectOpt("a");
  };

  const handleRemoveManualQuestion = (id) => {
    setManualQuestions(manualQuestions.filter(q => q.id !== id));
  };

  // Live Google Gemini AI Question Generator via Backend API
  const fetchLiveAIQuestions = async (quizTitle, count, quizDescription = "") => {
    const res = await fetch(`${API_BASE}/assessments/generate-ai-questions`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({
        title: quizTitle,
        count: parseInt(count, 10) || 10,
        description: quizDescription || "",
      }),
    });
    const data = await res.json();
    if (!data.success || !Array.isArray(data.data) || data.data.length === 0) {
      throw new Error(data.message || "Failed to generate AI questions with Google Gemini");
    }
    return data.data;
  };

  // Run auto-verification on generated questions
  const verifyQuestionsWithAI = async (questions, topic, quizDescription = "") => {
    try {
      const res = await fetch(`${API_BASE}/assessments/verify-ai-questions`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ questions, topic, description: quizDescription || "" }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) return data.data;
    } catch (err) {
      console.warn("Verification request failed, using fallback:", err);
    }
    // Fallback: mark all as medium confidence
    return questions.map(q => ({
      ...q,
      verified: true,
      confidence: "medium",
      verificationNote: "Could not verify — please review manually.",
    }));
  };

  // Manually change correct answer by clicking an option directly
  const handleSetCorrectAnswer = (idx, newCorrectKey) => {
    setVerifiedQuestions(prev => prev.map((q, i) => {
      if (i !== idx) return q;
      return {
        ...q,
        correct: newCorrectKey,
        correctOptionVerified: newCorrectKey,
        manuallyEdited: true,
        verified: true, // Mark verified since admin manually selected the correct answer
        confidence: 'high',
        verificationNote: `Manually set correct answer to Option ${newCorrectKey.toUpperCase()}`,
      };
    }));
  };

  // Start full inline editing of a question
  const handleStartEditQ = (idx, q) => {
    setEditingQIdx(idx);
    setEditingQData({
      text: q.text || q.question_text || '',
      options: {
        a: q.options?.a || '',
        b: q.options?.b || '',
        c: q.options?.c || '',
        d: q.options?.d || '',
      },
      correct: (q.correctOptionVerified || q.correct || 'a').toLowerCase(),
    });
  };

  // Cancel inline editing
  const handleCancelEditQ = () => {
    setEditingQIdx(null);
    setEditingQData(null);
  };

  // Save inline edited question
  const handleSaveEditedQ = (idx) => {
    if (!editingQData) return;
    if (!editingQData.text.trim()) {
      alert("Question text cannot be empty.");
      return;
    }
    if (!editingQData.options.a.trim() || !editingQData.options.b.trim()) {
      alert("Options A and B are required.");
      return;
    }

    setVerifiedQuestions(prev => prev.map((q, i) => {
      if (i !== idx) return q;
      return {
        ...q,
        text: editingQData.text.trim(),
        question_text: editingQData.text.trim(),
        options: {
          a: editingQData.options.a.trim(),
          b: editingQData.options.b.trim(),
          c: editingQData.options.c.trim() || 'N/A',
          d: editingQData.options.d.trim() || 'N/A',
        },
        correct: editingQData.correct,
        correctOptionVerified: editingQData.correct,
        manuallyEdited: true,
        verified: true,
        confidence: 'high',
        verificationNote: "Manually edited and verified by Admin",
      };
    }));

    setEditingQIdx(null);
    setEditingQData(null);
  };

  // Remove a question from verification preview
  const handleRemoveVerifiedQ = (idx) => {
    setVerifiedQuestions(prev => prev.filter((_, i) => i !== idx));
    if (editingQIdx === idx) {
      setEditingQIdx(null);
      setEditingQData(null);
    }
  };

  // Publish only the approved questions from verification preview
  const handlePublishVerifiedQuiz = async () => {
    if (isPublishing) return;
    const toPublish = verifiedQuestions
      .filter(q => q.verified !== false || q._forceInclude)
      .map(q => ({
        ...q,
        correct: (q.correctOptionVerified || q.correct || 'a').toLowerCase(),
      }));
    if (toPublish.length === 0) {
      alert("No questions to publish. Please keep at least one approved question.");
      return;
    }
    setIsPublishing(true);
    try {
      await saveQuizToDB(toPublish, "AI Generated");
      await fetchQuizzes();
      setShowVerifyModal(false);
      resetForm();
    } catch (err) {
      alert("Error publishing quiz: " + err.message);
    } finally {
      setIsPublishing(false);
    }
  };

  // Toggle force-include a rejected question from the verify preview
  const handleToggleForceInclude = (idx) => {
    setVerifiedQuestions(prev => prev.map((q, i) =>
      i === idx ? { ...q, _forceInclude: !q._forceInclude } : q
    ));
  };

  // Submit Quiz Creation → API
  const handleCreateQuizSubmit = async (e) => {
    if (e) e.preventDefault();
    if (isGenerating) return;
    if (!title.trim()) { alert("Please enter a Quiz Title."); return; }

    if (mode === "ai") {
      setIsGenerating(true);
      setGeneratingPhase("generating");
      try {
        const aiQs = await fetchLiveAIQuestions(title, numQuestions, description);
        const alreadyVerified = Array.isArray(aiQs) && aiQs.length > 0 && aiQs[0].verified !== undefined;
        let verified = aiQs;
        if (!alreadyVerified) {
          setGeneratingPhase("verifying");
          verified = await verifyQuestionsWithAI(aiQs, title, description);
        }
        setVerifiedQuestions(verified);
        setShowVerifyModal(true);
        setShowForm(false);
      } catch (err) {
        alert("Error generating quiz: " + err.message);
      } finally {
        setIsGenerating(false);
        setGeneratingPhase("");
      }

    } else if (mode === "bulk") {
      if (parsedBulkQuestions.length === 0) {
        alert("No valid questions parsed. Please upload a valid Excel (.xlsx, .xls, .csv) file.");
        return;
      }
      setIsGenerating(true);
      try {
        await saveQuizToDB(parsedBulkQuestions, "Bulk Upload");
        await fetchQuizzes();
        resetForm();
      } catch (err) {
        alert("Error creating quiz from bulk upload: " + err.message);
      } finally {
        setIsGenerating(false);
      }
    } else {
      if (manualQuestions.length === 0) { alert("Please add at least 1 question before saving the quiz."); return; }
      setIsGenerating(true);
      try {
        await saveQuizToDB(manualQuestions, "Manual");
        await fetchQuizzes();
        resetForm();
      } catch (err) {
        alert("Error creating quiz: " + err.message);
      } finally {
        setIsGenerating(false);
      }
    }
  };

  const resetForm = () => {
    setTitle(""); setDescription(""); setBatch("All Batches"); setNumQuestions("10");
    setManualQuestions([]); setShowForm(false); setShowManualModal(false);
    setShowVerifyModal(false); setVerifiedQuestions([]);
    setParsedBulkQuestions([]); setShowBulkPreview(false); setBulkFileName("");
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this quiz? This cannot be undone.")) return;
    try {
      await fetch(`${API_BASE}/assessments/${id}`, { method: "DELETE", headers: getAuthHeaders() }).catch(() => {});
      await deleteSharedItem(id).catch(() => {});
      setQuizzes(prev => prev.filter(q => q.id !== id));
      window.dispatchEvent(new Event(EVENTS.QUIZ_UPDATED));
    } catch (err) {
      alert("Failed to delete quiz: " + err.message);
    }
  };

  const statusVariant = (s) => s === "Active" ? "success" : s === "Completed" ? "default" : "outline";



  return (
    <div className="admin-quizzes-container">
      <div className="ui-section-header-AD">
        <div className="ui-section-main-Quiz-AD">
          <div>
            <h2 className="ui-section-title">
              <GraduationCap size={22} className="ui-section-title-icon" />
              <span>Manage Quizzes</span>
            </h2>
            <p className="ui-section-desc">
              Create and track quiz assessments across batches using AI, manual entry, or bulk upload.
            </p>
          </div>
          <div className="ui-section-action">
            <button
              type="button"
              onClick={() => setShowForm(!showForm)}
              className={`add-quiz-btn ${showForm ? "add-quiz-btn--cancel" : ""}`}
            >
              {showForm ? <X size={16} /> : <Plus size={16} strokeWidth={2.4} />}
              <span>{showForm ? "Cancel" : "Create Quiz"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* CREATE QUIZ MODAL / FLASH SCREEN OVERLAY */}
      {showForm && createPortal(
        <div className="quiz-modal-backdrop" onClick={() => setShowForm(false)}>
          <div className="quiz-modal-content modal-flash-in" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '820px' }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--indigo">
                  <HelpCircle size={20} />
                </div>
                <div>
                  <h2 className="modal-title">Create New Quiz Assessment</h2>
                  <p className="modal-subtitle">Generate questions automatically using AI, build custom sets manually, or bulk import questions.</p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setShowForm(false)} title="Close Modal">
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '24px', overflowY: 'auto' }}>
              {/* Creation Option Tabs */}
              <div className="quiz-mode-selector">
                <button
                  type="button"
                  className={`mode-tab ${mode === "ai" ? "active" : ""}`}
                  onClick={() => setMode("ai")}
                >
                  <Sparkles size={18} className="mode-icon ai-sparkle-icon" />
                  <div className="mode-text">
                    <span className="mode-title">Generate Questions (AI)</span>
                    <span className="mode-sub">AI automatically generates questions & options</span>
                  </div>
                </button>

                <button
                  type="button"
                  className={`mode-tab ${mode === "manual" ? "active" : ""}`}
                  onClick={() => setMode("manual")}
                >
                  <ListPlus size={18} className="mode-icon" />
                  <div className="mode-text">
                    <span className="mode-title">Add Questions (Manual)</span>
                    <span className="mode-sub">Enter custom questions & choices manually</span>
                  </div>
                </button>

                <button
                  type="button"
                  className={`mode-tab ${mode === "bulk" ? "active" : ""}`}
                  onClick={() => setMode("bulk")}
                >
                  <FileSpreadsheet size={18} className="mode-icon bulk-upload-icon" />
                  <div className="mode-text">
                    <span className="mode-title">Excel Bulk Upload</span>
                    <span className="mode-sub">Upload .xlsx layout file to create quiz</span>
                  </div>
                </button>
              </div>

              {/* Quiz Delivery Mode: Normal vs Gamified */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "18px" }}>
                <button
                  type="button"
                  onClick={() => setQuizExperience("normal")}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "12px",
                    padding: "14px 16px",
                    borderRadius: "12px",
                    textAlign: "left",
                    cursor: "pointer",
                    border: quizExperience === "normal" ? "2px solid #2563eb" : "1px solid #e2e8f0",
                    background: quizExperience === "normal" ? "#eff6ff" : "#ffffff",
                    transition: "all 0.15s ease",
                  }}
                >
                  <FileCheck size={18} style={{ color: quizExperience === "normal" ? "#2563eb" : "#64748b", marginTop: "2px", flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: "13.5px", fontWeight: 700, color: quizExperience === "normal" ? "#1e40af" : "#0f172a" }}>
                      Normal Quiz
                    </div>
                    <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                      Standard proctored assessment with timer & auto-grading
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setQuizExperience("gamified")}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "12px",
                    padding: "14px 16px",
                    borderRadius: "12px",
                    textAlign: "left",
                    cursor: "pointer",
                    border: quizExperience === "gamified" ? "2px solid #7c3aed" : "1px solid #e2e8f0",
                    background: quizExperience === "gamified" ? "#f5f3ff" : "#ffffff",
                    transition: "all 0.15s ease",
                  }}
                >
                  <Radio size={18} style={{ color: quizExperience === "gamified" ? "#7c3aed" : "#64748b", marginTop: "2px", flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: "13.5px", fontWeight: 700, color: quizExperience === "gamified" ? "#5b21b6" : "#0f172a" }}>
                      Gamified (Live Arena)
                    </div>
                    <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                      Live multiplayer game with join code, power-ups & leaderboard
                    </div>
                  </div>
                </button>
              </div>

              <form onSubmit={handleCreateQuizSubmit} className="quiz-add-form">
                <div className="form-row">
                  <div className="form-group" style={{ flex: 1.5 }}>
                    <label>Quiz Title</label>
                    <input
                      value={title}
                      onChange={e => setTitle(e.target.value)}
                      placeholder="e.g. Python OOP Assessment & Data Structures"
                      required
                      autoFocus
                    />
                  </div>

                  <div className="form-group" style={{ flex: 1 }}>
                    <label>Target Batch</label>
                    <AdminQuizSelect
                      value={batch}
                      onChange={setBatch}
                      options={[
                        { value: "All Batches", label: "All Batches" },
                        ...availableBatches.map((b) => ({
                          value: b.name,
                          label: `${b.name} ${b.join_code ? `(${b.join_code})` : ""}`
                        }))
                      ]}
                    />
                  </div>
                </div>

                <div className="form-row">
                  {mode === "ai" ? (
                    <div className="form-group">
                      <label>Number of Questions to Generate</label>
                      <input
                        type="number"
                        min="1"
                        max="30"
                        value={numQuestions}
                        onChange={e => setNumQuestions(e.target.value)}
                        placeholder="e.g. 10"
                        required
                      />
                    </div>
                  ) : mode === "bulk" ? (
                    <div className="form-group">
                      <label>Excel File Status</label>
                      <div className="manual-status-box">
                        <span className={`q-count-badge ${parsedBulkQuestions.length > 0 ? "badge-success" : ""}`}>
                          {parsedBulkQuestions.length} Parsed Question{parsedBulkQuestions.length !== 1 ? "s" : ""}
                        </span>
                        {parsedBulkQuestions.length > 0 && (
                          <button
                            type="button"
                            className="open-modal-btn"
                            onClick={() => setShowBulkPreview(!showBulkPreview)}
                          >
                            <Eye size={15} /> {showBulkPreview ? "Hide Preview" : "Preview Questions"}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="form-group">
                      <label>Manual Questions Status</label>
                      <div className="manual-status-box">
                        <span className="q-count-badge">{manualQuestions.length} Questions</span>
                        <button
                          type="button"
                          className="open-modal-btn"
                          onClick={() => {
                            if (!title.trim()) {
                              alert("Please enter a Quiz Title first.");
                              return;
                            }
                            setShowManualModal(true);
                          }}
                        >
                          <ListPlus size={15} /> Add / Edit Questions
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="form-group">
                    <label>Time (Mins)</label>
                    <input
                      type="number"
                      min="1"
                      max="180"
                      value={timeLimit}
                      onChange={e => setTimeLimit(e.target.value)}
                      placeholder="e.g. 15"
                      required
                    />
                  </div>
                </div>

                {/* AI Generation Topics & Description Section */}
                {mode === "ai" && (
                  <div className="form-group" style={{ width: '100%' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
                      <label style={{ margin: 0, fontWeight: 600, fontSize: '13px', color: '#1e293b' }}>
                        Description & Target Topics <span style={{ color: '#4f46e5', fontWeight: 500, fontSize: '12px' }}>(AI generates questions specifically on these topics)</span>
                      </label>
                      <span style={{ fontSize: '11px', color: '#64748b', background: '#f1f5f9', padding: '2px 8px', borderRadius: '12px', fontWeight: 500 }}>
                        Recommended
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={description}
                      onChange={e => setDescription(e.target.value)}
                      placeholder="e.g. Focus on OOP Concepts: Class & Object, Polymorphism, Method Overriding vs Overloading, Abstract Classes, Interfaces, and Exception Handling."
                      style={{
                        width: '100%',
                        minHeight: '74px',
                        resize: 'vertical',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        border: '1.5px solid #cbd5e1',
                        fontSize: '13px',
                        fontFamily: 'inherit',
                        lineHeight: 1.5,
                        boxSizing: 'border-box'
                      }}
                    />
                    <p style={{ margin: '3px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                      Specify the syllabus modules, subtopics, or key concepts you want the AI to emphasize.
                    </p>
                  </div>
                )}
                {mode !== "ai" && (
                  <div className="form-group" style={{ width: '100%' }}>
                    <label style={{ marginBottom: '2px' }}>Quiz Description (Optional)</label>
                    <textarea
                      rows={2}
                      value={description}
                      onChange={e => setDescription(e.target.value)}
                      placeholder="e.g. Comprehensive technical assessment for evaluation."
                      style={{
                        width: '100%',
                        minHeight: '56px',
                        resize: 'vertical',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        border: '1.5px solid #cbd5e1',
                        fontSize: '13px',
                        fontFamily: 'inherit',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>
                )}

                {/* DEDICATED COMPACT EXCEL BULK UPLOAD SECTION */}
                {mode === "bulk" && (
                  <div className="compact-excel-container">
                    {/* 1. Compact Top Bar: Columns Guide & Template Download Button */}
                    <div className="excel-compact-topbar">
                      <div className="excel-topbar-left">
                        <FileSpreadsheet size={18} className="excel-green-icon" />
                        <span className="excel-topbar-title">Excel Columns:</span>
                        <div className="compact-col-pills">
                          <span className="col-pill req" title="Question text (Required)">Question</span>
                          <span className="col-pill req" title="Choice A (Required)">Option A</span>
                          <span className="col-pill req" title="Choice B (Required)">Option B</span>
                          <span className="col-pill opt" title="Choice C (Optional)">Option C</span>
                          <span className="col-pill opt" title="Choice D (Optional)">Option D</span>
                          <span className="col-pill req" title="Correct Key A/B/C/D (Required)">Correct Option</span>
                        </div>
                      </div>
                      <button type="button" className="excel-download-btn-sm" onClick={downloadExcelTemplate} title="Download standard template layout">
                        <Download size={14} /> Download Layout (.xlsx)
                      </button>
                    </div>

                    {/* 2. Compact Drag & Drop Upload Zone */}
                    <div className="excel-dropzone-compact" onClick={() => fileInputRef.current && fileInputRef.current.click()}>
                      {bulkFileName ? (
                        <div className="upload-success-compact">
                          <CheckCircle2 size={18} color="#10b981" />
                          <span className="filename-text">{bulkFileName}</span>
                          <span className="parsed-badge">✓ {parsedBulkQuestions.length} Questions Loaded</span>
                          <button type="button" className="browse-btn-sm">Change File</button>
                        </div>
                      ) : (
                        <div className="dropzone-content-compact">
                          <UploadCloud size={20} className="dropzone-icon-sm" />
                          <span>
                            Drag & drop Excel file (<strong>.xlsx</strong>, <strong>.xls</strong>) or <span className="browse-link">Upload</span>
                          </span>
                        </div>
                      )}
                      <input
                        ref={fileInputRef}
                        type="file"
                        required
                        accept=".xlsx,.xls"
                        onChange={handleExcelFileUpload}
                        style={{ display: "none" }}
                      />
                    </div>

                    {/* 3. Parsed Questions Preview Section */}
                    {parsedBulkQuestions.length > 0 && showBulkPreview && (
                      <div className="bulk-preview-list">
                        <div className="bulk-preview-header">
                          <span>Parsed Questions ({parsedBulkQuestions.length})</span>
                          <span className="bulk-preview-hint">Review parsed choices & correct answers before saving</span>
                        </div>
                        <div className="bulk-preview-items">
                          {parsedBulkQuestions.map((q, idx) => (
                            <div key={q.id || idx} className="bulk-preview-card">
                              <div className="bulk-preview-qtext">
                                <span className="q-num">Q{idx + 1}.</span> {q.text}
                              </div>
                              <div className="bulk-preview-options-grid">
                                <div className={`bulk-opt-item ${q.correct === "a" ? "is-correct" : ""}`}>
                                  <span className="opt-key">A:</span> {q.options.a}
                                  {q.correct === "a" && <CheckCircle2 size={13} className="correct-check" />}
                                </div>
                                <div className={`bulk-opt-item ${q.correct === "b" ? "is-correct" : ""}`}>
                                  <span className="opt-key">B:</span> {q.options.b}
                                  {q.correct === "b" && <CheckCircle2 size={13} className="correct-check" />}
                                </div>
                                <div className={`bulk-opt-item ${q.correct === "c" ? "is-correct" : ""}`}>
                                  <span className="opt-key">C:</span> {q.options.c}
                                  {q.correct === "c" && <CheckCircle2 size={13} className="correct-check" />}
                                </div>
                                <div className={`bulk-opt-item ${q.correct === "d" ? "is-correct" : ""}`}>
                                  <span className="opt-key">D:</span> {q.options.d}
                                  {q.correct === "d" && <CheckCircle2 size={13} className="correct-check" />}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="form-actions">
                  <button
                    type="button"
                    className="quiz-cancel-btn"
                    onClick={() => setShowForm(false)}
                    disabled={isGenerating}
                  >
                    Cancel
                  </button>
                  {mode === "ai" ? (
                    <button type="submit" className="quiz-submit-btn ai-btn" disabled={isGenerating}>
                      {isGenerating ? (
                        <>
                          <span className="spinner"></span>
                          {generatingPhase === "verifying" ? "Auto-verifying Questions..." : "Generating with AI..."}
                        </>
                      ) : (
                        <>
                          <ShieldCheck size={16} /> Generate & Auto-Verify with AI
                        </>
                      )}
                    </button>
                  ) : mode === "bulk" ? (
                    <button
                      type="submit"
                      className="quiz-submit-btn bulk-btn"
                      disabled={isGenerating || parsedBulkQuestions.length === 0}
                    >
                      <UploadCloud size={16} /> Save Quiz ({parsedBulkQuestions.length} Questions)
                    </button>
                  ) : (
                    <button type="submit" className="quiz-submit-btn manual-btn" disabled={isGenerating}>
                      <CheckCircle2 size={16} /> Save Quiz ({manualQuestions.length} Questions)
                    </button>
                  )}
                </div>
              </form>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* AI VERIFICATION PREVIEW MODAL */}
      {showVerifyModal && createPortal(
        <div className="quiz-modal-backdrop verify-modal-backdrop" style={{ zIndex: 10001 }}>
          <div className="quiz-modal-content modal-flash-in verify-preview-modal">
            {/* Header */}
            <div className="modal-header verify-modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap verify-header-icon">
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h2 className="modal-title">AI Verification Report</h2>
                  </div>
                  <p className="modal-subtitle">
                    Gemini verified {verifiedQuestions.length} questions for <strong>"{title.trim()}"</strong> — review, quick-swap answers, or publish directly.
                  </p>
                </div>
              </div>

              <div className="verify-header-right">
                <div className="verify-header-stats">
                  <span className="vstat vstat--pass">
                    <ShieldCheck size={13} />
                    {verifiedQuestions.filter(q => q.verified !== false || q._forceInclude).length} Approved
                  </span>
                  {verifiedQuestions.filter(q => q.verified === false && !q._forceInclude).length > 0 && (
                    <span className="vstat vstat--fail">
                      <ShieldX size={13} />
                      {verifiedQuestions.filter(q => q.verified === false && !q._forceInclude).length} Rejected
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="verify-close-btn"
                  onClick={() => { setShowVerifyModal(false); setShowForm(true); }}
                  title="Close report and back to editor"
                  aria-label="Close modal"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Verification Summary & Interactive Filter Bar */}
            <div className="verify-summary-bar">
              {(() => {
                const total = verifiedQuestions.length;
                const passed = verifiedQuestions.filter(q => q.verified !== false || q._forceInclude).length;
                const rejected = verifiedQuestions.filter(q => q.verified === false && !q._forceInclude).length;
                const edited = verifiedQuestions.filter(q => q.manuallyEdited).length;
                const highConf = verifiedQuestions.filter(q => q.confidence === 'high').length;
                const pct = total > 0 ? Math.round((passed / total) * 100) : 0;
                return (
                  <>
                    <div className="verify-progress-wrap">
                      <div className="verify-progress-bar">
                        <div className="verify-progress-fill" style={{ width: `${pct}%` }}></div>
                      </div>
                      <span className="verify-pct">{pct}% Quality Score</span>
                      <span className="vleg vleg--high">({highConf} High Confidence)</span>
                    </div>

                    <div className="verify-filter-tabs">
                      <button
                        type="button"
                        className={`verify-filter-tab ${verifyFilter === 'all' ? 'verify-filter-tab--active' : ''}`}
                        onClick={() => setVerifyFilter('all')}
                      >
                        All ({total})
                      </button>
                      <button
                        type="button"
                        className={`verify-filter-tab ${verifyFilter === 'approved' ? 'verify-filter-tab--active' : ''}`}
                        onClick={() => setVerifyFilter('approved')}
                      >
                        <ShieldCheck size={12} />
                        Approved ({passed})
                      </button>
                      {rejected > 0 && (
                        <button
                          type="button"
                          className={`verify-filter-tab verify-filter-tab--rejected ${verifyFilter === 'rejected' ? 'verify-filter-tab--active' : ''}`}
                          onClick={() => setVerifyFilter('rejected')}
                        >
                          <ShieldX size={12} />
                          Needs Review ({rejected})
                        </button>
                      )}
                      {edited > 0 && (
                        <button
                          type="button"
                          className={`verify-filter-tab ${verifyFilter === 'edited' ? 'verify-filter-tab--active' : ''}`}
                          onClick={() => setVerifyFilter('edited')}
                        >
                          <Pencil size={11} />
                          Edited ({edited})
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Instruction Banner */}
            <div className="verify-instruction-banner">
              <div className="verify-instruction-icon">
                <Sparkles size={14} />
              </div>
              <div className="verify-instruction-text">
                <strong>Quick Edit:</strong> Click any option box directly to switch the correct answer instantly, or click <strong>Edit Question</strong> to rewrite text and options.
              </div>
            </div>

            {/* Questions List */}
            <div className="verify-questions-scroll">
              {(() => {
                const filtered = verifiedQuestions
                  .map((q, idx) => ({ q, idx }))
                  .filter(({ q }) => {
                    if (verifyFilter === 'approved') return q.verified !== false || q._forceInclude;
                    if (verifyFilter === 'rejected') return q.verified === false && !q._forceInclude;
                    if (verifyFilter === 'edited') return !!q.manuallyEdited;
                    return true;
                  });

                if (filtered.length === 0) {
                  return (
                    <div className="verify-empty-filtered">
                      <HelpCircle size={32} style={{ color: "#94a3b8" }} />
                      <p>No questions matched the "{verifyFilter}" view.</p>
                      <button
                        type="button"
                        className="verify-empty-reset-btn"
                        onClick={() => setVerifyFilter("all")}
                      >
                        Show All Questions
                      </button>
                    </div>
                  );
                }

                return filtered.map(({ q, idx }) => {
                  const isPassed = q.verified !== false;
                  const isForced = q._forceInclude;
                  const conf = q.confidence || 'high';
                  const isEditing = editingQIdx === idx;

                  return (
                    <div
                      key={q.id || idx}
                      className={`verify-q-card ${isPassed ? 'verify-q--pass' : isForced ? 'verify-q--forced' : 'verify-q--fail'}`}
                    >
                      <div className="verify-q-header">
                        <span className="verify-q-num">Q{idx + 1}</span>
                        <p className="verify-q-text">{q.text || q.question_text}</p>
                        <div className="verify-q-badges">
                          {q.manuallyEdited && (
                            <span className="vbadge vbadge--manual" title="Manually edited/verified by Admin">
                              <Pencil size={11} /> Edited
                            </span>
                          )}
                          {isPassed ? (
                            <span className={`vbadge vbadge--${conf}`}>
                              {conf === 'high' ? <ShieldCheck size={11} /> : conf === 'medium' ? <AlertTriangle size={11} /> : <ShieldX size={11} />}
                              {conf === 'high' ? 'Verified' : conf === 'medium' ? 'Acceptable' : 'Low Quality'}
                            </span>
                          ) : (
                            <span className="vbadge vbadge--rejected">
                              <ShieldX size={11} /> Rejected
                            </span>
                          )}
                        </div>
                      </div>

                      {isEditing ? (
                        /* Inline Full Editor */
                        <div className="verify-inline-edit-box">
                          <label className="verify-edit-label">Question Text:</label>
                          <textarea
                            className="verify-edit-input"
                            value={editingQData?.text || ''}
                            onChange={(e) => setEditingQData({ ...editingQData, text: e.target.value })}
                            rows={3}
                            placeholder="Type question text..."
                          />

                          <label className="verify-edit-label" style={{ marginTop: '10px' }}>
                            Options &amp; Correct Answer (select radio for correct option):
                          </label>
                          <div className="verify-edit-options-grid">
                            {['a', 'b', 'c', 'd'].map((key) => (
                              <div key={key} className="verify-edit-opt-item">
                                <div className="verify-edit-opt-header">
                                  <label className="verify-edit-radio-label">
                                    <input
                                      type="radio"
                                      name={`edit-correct-${idx}`}
                                      checked={editingQData?.correct === key}
                                      onChange={() => setEditingQData({ ...editingQData, correct: key })}
                                    />
                                    <span>Option {key.toUpperCase()} {editingQData?.correct === key ? '(Correct)' : ''}</span>
                                  </label>
                                </div>
                                <input
                                  type="text"
                                  className="verify-edit-input"
                                  value={editingQData?.options?.[key] || ''}
                                  onChange={(e) => setEditingQData({
                                    ...editingQData,
                                    options: { ...editingQData.options, [key]: e.target.value }
                                  })}
                                  placeholder={`Option ${key.toUpperCase()}`}
                                />
                              </div>
                            ))}
                          </div>

                          <div className="verify-edit-actions-row">
                            <button
                              type="button"
                              className="verify-edit-save-btn"
                              onClick={() => handleSaveEditedQ(idx)}
                            >
                              <Check size={13} /> Save Changes
                            </button>
                            <button
                              type="button"
                              className="verify-edit-cancel-btn"
                              onClick={handleCancelEditQ}
                            >
                              <X size={13} /> Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          {/* Options preview with 1-click select */}
                          <div className="verify-q-options">
                            {Object.entries(q.options || {}).map(([key, val]) => {
                              const currentCorrect = ((q.correctOptionVerified || q.correct) || '').toLowerCase();
                              const isCorrect = currentCorrect === key.toLowerCase();
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  className={`verify-opt ${isCorrect ? 'verify-opt--correct' : ''}`}
                                  onClick={() => handleSetCorrectAnswer(idx, key.toLowerCase())}
                                  title={`Click to set Option ${key.toUpperCase()} as correct answer`}
                                >
                                  <span className={`verify-opt-letter ${isCorrect ? 'verify-opt-letter--correct' : ''}`}>
                                    {key.toUpperCase()}
                                  </span>
                                  <span className="verify-opt-text">{val}</span>
                                  {isCorrect && (
                                    <span className="verify-opt-correct-tag">
                                      <Check size={11} strokeWidth={3} /> Correct
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {/* AI Explanation / Verification note */}
                          {q.verificationNote && (
                            <div className={`verify-q-note ${isPassed ? 'verify-q-note--insight' : 'verify-q-note--alert'}`}>
                              {isPassed ? (
                                <Sparkles size={13} className="verify-q-note-icon verify-q-note-icon--sparkle" />
                              ) : (
                                <AlertTriangle size={13} className="verify-q-note-icon verify-q-note-icon--alert" />
                              )}
                              <div className="verify-q-note-body">
                                <strong>{isPassed ? "AI Explanation:" : "Quality Alert:"}</strong> {q.verificationNote}
                              </div>
                            </div>
                          )}

                          {/* Actions */}
                          <div className="verify-q-actions">
                            <button
                              type="button"
                              className="verify-edit-btn"
                              onClick={() => handleStartEditQ(idx, q)}
                              title="Edit question text and answers"
                            >
                              <Pencil size={13} /> Edit Question
                            </button>
                            {!isPassed && (
                              <button
                                type="button"
                                className={`verify-force-btn ${isForced ? 'verify-force-btn--active' : ''}`}
                                onClick={() => handleToggleForceInclude(idx)}
                                title={isForced ? "Remove from publish" : "Force include despite rejection"}
                              >
                                {isForced ? <CheckCircle2 size={13} /> : <Plus size={13} />}
                                {isForced ? 'Included (Override)' : 'Force Include'}
                              </button>
                            )}
                            <button
                              type="button"
                              className="verify-remove-btn"
                              onClick={() => handleRemoveVerifiedQ(idx)}
                              title="Remove this question"
                            >
                              <Trash2 size={13} /> Remove
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                });
              })()}
            </div>

            {/* Footer actions */}
            <div className="verify-modal-footer">
              <button
                type="button"
                className="verify-back-btn"
                onClick={() => { setShowVerifyModal(false); setShowForm(true); }}
                disabled={isPublishing}
              >
                <ArrowLeft size={14} /> Back to Editor
              </button>
              <div className="verify-footer-right">
                <span className="verify-publish-info">
                  Publishing <strong>{verifiedQuestions.filter(q => q.verified !== false || q._forceInclude).length}</strong> of <strong>{verifiedQuestions.length}</strong> questions
                </span>
                <button
                  type="button"
                  className="quiz-submit-btn ai-btn verify-publish-btn"
                  onClick={handlePublishVerifiedQuiz}
                  disabled={isPublishing || verifiedQuestions.filter(q => q.verified !== false || q._forceInclude).length === 0}
                >
                  {isPublishing ? (
                    <><span className="spinner"></span> Publishing...</>
                  ) : (
                    <><Send size={15} /> Publish Verified Quiz ({verifiedQuestions.filter(q => q.verified !== false || q._forceInclude).length})</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* FLASH SCREEN MODAL: Manual Add Questions */}
      {showManualModal && createPortal(
        <div className="quiz-modal-backdrop" style={{ zIndex: 10000 }}>
          <div className="quiz-modal-content modal-flash-in">
            <div className="modal-header">
              <div>
                <h3 className="modal-title">Question Builder Screen</h3>
                <p className="modal-subtitle">Quiz: <strong style={{ color: '#4f46e5' }}>{title || "Untitled Quiz"}</strong></p>
              </div>
              <button className="modal-close-btn" onClick={() => setShowManualModal(false)}>
                <X size={20} />
              </button>
            </div>

            <div className="modal-body-grid">
              {/* Question Entry Form */}
              <div className="question-entry-pane">
                <h4 className="pane-heading"><Plus size={16} /> Add New Question</h4>
                <form onSubmit={handleAddQuestionToManual} className="manual-q-form">
                  <div className="form-group">
                    <label>Question Text *</label>
                    <textarea
                      rows={3}
                      value={qText}
                      onChange={(e) => setQText(e.target.value)}
                      placeholder="e.g. What is the time complexity of binary search?"
                    />
                  </div>

                  <div className="form-group">
                    <label>Answer Options *</label>
                    <div className="options-grid">
                      <input
                        type="text"
                        placeholder="Option A"
                        value={optA}
                        onChange={(e) => setOptA(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="Option B"
                        value={optB}
                        onChange={(e) => setOptB(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="Option C"
                        value={optC}
                        onChange={(e) => setOptC(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="Option D"
                        value={optD}
                        onChange={(e) => setOptD(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Select Correct Option *</label>
                    <div className="correct-option-selector">
                      {["a", "b", "c", "d"].map((opt) => (
                        <label
                          key={opt}
                          className={`opt-choice-label ${correctOpt === opt ? "selected" : ""}`}
                        >
                          <input
                            type="radio"
                            name="correctOpt"
                            value={opt}
                            checked={correctOpt === opt}
                            onChange={() => setCorrectOpt(opt)}
                          />
                          Option {opt.toUpperCase()}
                        </label>
                      ))}
                    </div>
                  </div>

                  <button type="submit" className="add-question-btn">
                    <Plus size={16} /> Save & Add Question
                  </button>
                </form>
              </div>

              {/* Questions Preview List Pane */}
              <div className="question-list-pane">
                <h4 className="pane-heading"><BookOpen size={16} /> Questions List ({manualQuestions.length})</h4>

                {manualQuestions.length === 0 ? (
                  <div className="modal-empty-pane">
                    <HelpCircle size={32} />
                    <p>No questions added yet</p>
                    <span>Fill out the form on the left and click "Save & Add Question".</span>
                  </div>
                ) : (
                  <div className="modal-questions-scroll">
                    {manualQuestions.map((q, idx) => (
                      <div key={idx} className="manual-q-item">
                        <div className="manual-q-head">
                          <span className="q-number">Q{idx + 1}</span>
                          <h5 className="q-title-text">{q.text}</h5>
                          <button
                            type="button"
                            className="q-delete-icon"
                            onClick={() => handleRemoveManualQuestion(idx)}
                            title="Remove question"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <div className="manual-q-options-mini">
                          {Object.entries(q.options || {}).map(([k, val]) => (
                            <div key={k} className={`mini-opt ${q.correct === k ? "is-correct" : ""}`}>
                              <span className="opt-key">{k.toUpperCase()}:</span> {val}
                              {q.correct === k && <CheckCircle2 size={12} className="correct-check-icon" />}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="modal-footer">
              <span className="footer-info">Total Questions Added: <strong>{manualQuestions.length}</strong></span>
              <button
                type="button"
                className="modal-done-btn"
                onClick={() => setShowManualModal(false)}
              >
                Done / Return to Quiz Form
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* VIEW QUIZ QUESTIONS MODAL */}
      {activeQuizQuestions && createPortal(
        <div className="quiz-modal-backdrop" style={{ zIndex: 10000 }}>
          <div className="quiz-modal-content modal-flash-in view-quiz-modal">
            <div className="modal-header">
              <div>
                <h3 className="modal-title">{activeQuizQuestions.title}</h3>
                <p className="modal-subtitle">Batch: {activeQuizQuestions.batch} | Type: {activeQuizQuestions.type}</p>
              </div>
              <button className="modal-close-btn" onClick={() => setActiveQuizQuestions(null)}>
                <X size={20} />
              </button>
            </div>

            <div className="modal-body-scroll">
              {!activeQuizQuestions.questionsList || activeQuizQuestions.questionsList.length === 0 ? (
                <div className="quiz-empty-questions">
                  <HelpCircle size={36} className="quiz-empty-questions-icon" />
                  <p className="quiz-empty-questions-title">No questions available</p>
                  <p className="quiz-empty-questions-sub">There are currently no questions attached to this quiz assessment.</p>
                </div>
              ) : (
                <div className="questions-view-list">
                  {activeQuizQuestions.questionsList.map((q, i) => (
                    <div key={q.id || i} className="view-q-card">
                      <h5 className="view-q-title">Q{i + 1}. {q.text}</h5>
                      <div className="view-q-options">
                        {Object.entries(q.options || {}).map(([key, val]) => (
                          <div key={key} className={`view-opt-pill ${q.correct === key ? "correct" : ""}`}>
                            <span className="opt-letter">{key.toUpperCase()}</span>
                            <span className="opt-val">{val}</span>
                            {q.correct === key && <Badge variant="success" className="correct-badge">Correct</Badge>}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button className="modal-done-btn" onClick={() => setActiveQuizQuestions(null)}>
                Close Preview
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* VIEW QUIZ SUBMISSIONS & RESULTS MODAL */}
      {viewSubmissionsQuiz && createPortal(
        <div className="quiz-modal-backdrop" onClick={() => setViewSubmissionsQuiz(null)} style={{ zIndex: 10000 }}>
          <div className="quiz-modal-content modal-flash-in view-submissions-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '920px' }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--indigo">
                  <BarChart2 size={20} />
                </div>
                <div>
                  <h3 className="modal-title">{viewSubmissionsQuiz.title} — Student Submissions</h3>
                  <p className="modal-subtitle">
                    Batch: <strong>{viewSubmissionsQuiz.batch}</strong> • Assessment Type: <strong>{viewSubmissionsQuiz.type}</strong>
                  </p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setViewSubmissionsQuiz(null)}>
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '20px 24px', overflowY: 'auto', maxHeight: '72vh' }}>
              {/* KPI Summary Cards */}
              {(() => {
                const validSubmissions = submissionsList.filter(s => s.status !== 'in_progress' && (s.submitted_at || s.completed_at));
                const total = validSubmissions.length;
                const avg = total > 0 ? Math.round(validSubmissions.reduce((acc, s) => acc + (parseFloat(s.percentage || s.score || 0)), 0) / total) : 0;
                const passed = validSubmissions.filter(s => (parseFloat(s.percentage || 0) >= 50 || s.status === 'passed')).length;
                const failed = total - passed;
                return (
                  <div className="submissions-kpi-grid">
                    <div className="sub-kpi-card">
                      <span className="sub-kpi-val" style={{ color: '#2563eb' }}>{total}</span>
                      <span className="sub-kpi-lbl">Total Submissions</span>
                    </div>
                    <div className="sub-kpi-card">
                      <span className="sub-kpi-val" style={{ color: '#d97706' }}>{avg}%</span>
                      <span className="sub-kpi-lbl">Average Score</span>
                    </div>
                    <div className="sub-kpi-card">
                      <span className="sub-kpi-val" style={{ color: '#16a34a' }}>{passed}</span>
                      <span className="sub-kpi-lbl">Passed (≥50%)</span>
                    </div>
                    <div className="sub-kpi-card">
                      <span className="sub-kpi-val" style={{ color: '#dc2626' }}>{failed}</span>
                      <span className="sub-kpi-lbl">Needs Improvement</span>
                    </div>
                  </div>
                );
              })()}

              {/* Filter / Search Bar */}
              <div className="submissions-filter-bar">
                <div className="submissions-search-wrap">
                  <Search size={14} className="submissions-search-icon" />
                  <input
                    type="text"
                    className="submissions-search-input"
                    placeholder="Search by student name or email..."
                    value={submissionSearch}
                    onChange={e => setSubmissionSearch(e.target.value)}
                  />
                  {submissionSearch && (
                    <button className="sub-clear-search" onClick={() => setSubmissionSearch("")}>
                      <X size={12} />
                    </button>
                  )}
                </div>
                <div className="submissions-status-pills">
                  {['all', 'passed', 'failed'].map(st => (
                    <button
                      key={st}
                      type="button"
                      className={`sub-pill-btn ${submissionFilterStatus === st ? 'active' : ''}`}
                      onClick={() => setSubmissionFilterStatus(st)}
                    >
                      {st.charAt(0).toUpperCase() + st.slice(1)}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="sub-refresh-btn"
                    onClick={() => handleOpenSubmissions(viewSubmissionsQuiz)}
                    title="Refresh Submissions"
                  >
                    <RefreshCw size={13} className={loadingSubmissions ? 'spin' : ''} />
                  </button>
                </div>
              </div>

              {/* Submissions Table / Empty State */}
              {loadingSubmissions ? (
                <div className="submissions-loading">
                  <RefreshCw size={24} className="spin" style={{ color: '#3b82f6', marginBottom: 10 }} />
                  <p>Loading real-time submissions from database...</p>
                </div>
              ) : submissionsList.filter(s => s.status !== 'in_progress' && (s.submitted_at || s.completed_at)).length === 0 ? (
                <div className="submissions-empty-state">
                  <Users size={38} className="sub-empty-icon" />
                  <h4>No Submissions Yet</h4>
                  <p>
                    Students enrolled in <strong>"{viewSubmissionsQuiz.batch}"</strong> have not submitted attempts for this quiz yet.
                  </p>
                  <span className="sub-empty-hint">
                    As soon as students open and submit this assessment from their Student Portal, their scores, percentage, and completion timestamps will appear here in real-time.
                  </span>
                </div>
              ) : (
                <div className="submissions-table-wrap">
                  <table className="submissions-table">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Score</th>
                        <th>Percentage</th>
                        <th>Status</th>
                        <th>Submitted At</th>
                      </tr>
                    </thead>
                    <tbody>
                      {submissionsList
                        .filter(s => {
                          if (s.status === 'in_progress' || (!s.submitted_at && !s.completed_at)) return false;
                          const matchesSearch = !submissionSearch.trim() ||
                            (s.student_name || '').toLowerCase().includes(submissionSearch.toLowerCase()) ||
                            (s.student_email || '').toLowerCase().includes(submissionSearch.toLowerCase());
                          const isPass = (parseFloat(s.percentage || 0) >= 50 || s.status === 'passed');
                          const matchesFilter = submissionFilterStatus === 'all' ||
                            (submissionFilterStatus === 'passed' && isPass) ||
                            (submissionFilterStatus === 'failed' && !isPass);
                          return matchesSearch && matchesFilter;
                        })
                        .map((s, idx) => {
                          const pct = parseFloat(s.percentage || 0);
                          const isPass = pct >= 50 || s.status === 'passed';
                          const dateStr = s.submitted_at
                            ? formatLocalDateTime(s.submitted_at, "Just now")
                            : 'Just now';

                          return (
                            <tr key={s.id || idx}>
                              <td>
                                <div className="sub-student-name">{s.student_name || `Student #${s.user_id}`}</div>
                                <div className="sub-student-email">{s.student_email || 'student@domain.edu'}</div>
                              </td>
                              <td>
                                <span className="sub-score-text">
                                  <strong>{s.marks_obtained !== undefined ? s.marks_obtained : (s.score !== undefined ? s.score : '-')}</strong> / {s.total_marks || (viewSubmissionsQuiz.questionsCount * 10) || 100}
                                </span>
                              </td>
                              <td>
                                <div className="sub-pct-bar-wrap">
                                  <div className="sub-pct-bar">
                                    <div
                                      className={`sub-pct-fill ${isPass ? 'sub-pct-fill--pass' : 'sub-pct-fill--fail'}`}
                                      style={{ width: `${Math.min(pct, 100)}%` }}
                                    />
                                  </div>
                                  <span className="sub-pct-text">{pct}%</span>
                                </div>
                              </td>
                              <td>
                                <span className={`sub-status-badge ${isPass ? 'sub-status--pass' : 'sub-status--fail'}`}>
                                  {isPass ? 'Passed' : 'Failed'}
                                </span>
                              </td>
                              <td className="sub-date-cell">
                                <Clock size={12} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />
                                {dateStr}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="modal-done-btn"
                onClick={() => setViewSubmissionsQuiz(null)}
              >
                Close Submissions
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Quizzes List */}
      <div className="quizzes-grid">
        {quizzes.length === 0 ? (
          <div className="admin-empty-state-card">
            <div className="admin-empty-state-icon-wrap">
              <GraduationCap size={32} />
            </div>
            <p className="admin-empty-state-title">No quizzes created yet</p>
            <p className="admin-empty-state-sub">Click "Create Quiz" to add a new assessment for your batches using AI, manual entry, or bulk upload.</p>
            <button
              type="button"
              className="admin-empty-state-cta-btn"
              onClick={() => setShowForm(true)}
            >
              <Plus size={16} /> Create Quiz
            </button>
          </div>
        ) : (
          quizzes.map(q => (
            <Card key={q.id} className="quiz-card">
              <CardContent className="quiz-card-body">
                <div className="quiz-icon-wrap">
                  {q.type === "AI Generated" ? (
                    <Sparkles size={20} className="ai-icon-pulse" />
                  ) : q.type === "Bulk Upload" ? (
                    <FileSpreadsheet size={20} style={{ color: "#0284c7" }} />
                  ) : (
                    <GraduationCap size={20} />
                  )}
                </div>
                <div className="quiz-info">
                  <div className="quiz-title-row">
                    <span className="quiz-id-badge">ID #{q.id}</span>
                    <h4 className="quiz-name">{q.title}</h4>
                  </div>
                  <div className="quiz-meta">
                    <span className="quiz-batch-tag">{q.batch}</span>
                    <span className="quiz-questions">{q.questionsCount} Questions</span>
                    <span className={`quiz-type-tag ${
                      q.type === "AI Generated"
                        ? "type-ai"
                        : q.type === "Bulk Upload"
                        ? "type-bulk"
                        : "type-manual"
                    }`}>
                      {q.type === "AI Generated" ? "✨ AI Generated" : q.type === "Bulk Upload" ? "📊 Bulk Upload" : "📝 Manual"}
                    </span>
                    <button
                      type="button"
                      className="quiz-submissions-btn"
                      onClick={() => handleOpenSubmissions(q)}
                      title="Click to view student submissions"
                    >
                      <Users size={12} />
                      <strong>{q.submissions}</strong> {q.submissions === 1 ? 'submission' : 'submissions'}
                    </button>
                  </div>
                </div>
                <div className="quiz-right" data-ad-quiz-action-menu="true">
                  <Badge variant={q.quiz_mode === "gamified" ? "purple" : "neutral"}>
                    {q.quiz_mode === "gamified" ? "Gamified" : "Normal"}
                  </Badge>
                  <Badge variant={statusVariant(q.status)}>{q.status}</Badge>
                  <button
                    type="button"
                    aria-label="Quiz Actions"
                    title="Quiz Actions"
                    className="quiz-view-btn"
                    style={{ padding: "6px 8px" }}
                    onClick={(e) => {
                      if (actionMenu && String(actionMenu.quiz.id) === String(q.id)) {
                        setActionMenu(null);
                        return;
                      }
                      const rect = e.currentTarget.getBoundingClientRect();
                      setActionMenu({
                        quiz: q,
                        top: rect.bottom + 6,
                        right: Math.max(12, window.innerWidth - rect.right),
                      });
                    }}
                  >
                    <MoreVertical size={16} />
                  </button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
      {actionMenu && createPortal(
        <div
          data-ad-quiz-action-menu="true"
          style={{
            position: "fixed",
            top: actionMenu.top,
            right: actionMenu.right,
            zIndex: 99999,
            minWidth: "175px",
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "10px",
            boxShadow: "0 10px 25px rgba(15, 23, 42, 0.14)",
            padding: "6px",
            display: "flex",
            flexDirection: "column",
            gap: "2px",
          }}
        >
          {!actionMenu.quiz.isCompleted && (
            <button
              type="button"
              onClick={() => {
                const target = actionMenu.quiz;
                setActionMenu(null);
                setHostLiveQuiz(target);
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                width: "100%",
                padding: "8px 10px",
                border: "none",
                borderRadius: "7px",
                background: "transparent",
                color: "#4338ca",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
                textAlign: "left",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "#eef2ff")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              <Radio size={14} /> Host Live
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const target = actionMenu.quiz;
              setActionMenu(null);
              handleOpenSubmissions(target);
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              width: "100%",
              padding: "8px 10px",
              border: "none",
              borderRadius: "7px",
              background: "transparent",
              color: "#c2410c",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
              textAlign: "left",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "#fff7ed")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <BarChart2 size={14} /> Submissions
          </button>
          <button
            type="button"
            onClick={() => {
              const target = actionMenu.quiz;
              setActionMenu(null);
              handleViewQuestions(target);
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              width: "100%",
              padding: "8px 10px",
              border: "none",
              borderRadius: "7px",
              background: "transparent",
              color: "#334155",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
              textAlign: "left",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "#f8fafc")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <Eye size={14} /> Questions
          </button>
          <div style={{ height: "1px", background: "#f1f5f9", margin: "4px 0" }} />
          <button
            type="button"
            onClick={() => {
              const targetId = actionMenu.quiz.id;
              setActionMenu(null);
              handleDelete(targetId);
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              width: "100%",
              padding: "8px 10px",
              border: "none",
              borderRadius: "7px",
              background: "transparent",
              color: "#dc2626",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
              textAlign: "left",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "#fef2f2")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <Trash2 size={14} /> Delete
          </button>
        </div>,
        document.body
      )}
      {hostLiveQuiz && (
        <LiveQuizHostModal
          quiz={hostLiveQuiz}
          onClose={() => {
            setHostLiveQuiz(null);
            fetchQuizzes();
          }}
        />
      )}
    </div>
  );
}

