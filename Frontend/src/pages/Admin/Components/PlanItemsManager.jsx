import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import * as XLSX from "xlsx";
import {
  Plus,
  Search,
  Edit,
  Trash2,
  X,
  CheckCircle2,
  HelpCircle,
  BookOpen,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Upload,
  Download,
} from "lucide-react";
import { apiFetch } from "../../../utils/api";
import { Badge } from "../../../components/ui/Badge";
import CustomSelect from "../../../components/ui/CustomSelect";

const INTERVIEW_PRESET_CATEGORIES = [
  "Java",
  "OOPS",
  "DBMS",
  "SQL",
  "Operating Systems",
  "Computer Networks",
  "React",
  "JavaScript",
  "HR Questions",
  "Technical Questions",
];

const GENERAL_PRESET_CATEGORIES = [
  "Quantitative Aptitude",
  "Logical Reasoning",
  "Verbal Ability",
  "Core Concepts",
  "Revision Notes",
];

const DEFAULT_MCQ_OPTIONS = ["", "", "", ""];

/**
 * PlanItemsManager manages non-coding Practice Hub plans:
 * - interview: Interview Questions (Title, Description, Category, Difficulty, Answer, Explanation)
 * - mcq: MCQ Questions (Question, Configurable Options, Correct Answer, Explanation, Difficulty, Category)
 * - general: General Practice (Title, Prompt, Category, Difficulty, Answer, Explanation)
 */
export default function PlanItemsManager({ plan, baseEndpoint = "/admin/practice-problems", onItemsChanged }) {
  const planType = plan?.planType || "interview";
  const isMcq = planType === "mcq";
  const isInterview = planType === "interview";

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [dbCategories, setDbCategories] = useState([]);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [difficultyFilter, setDifficultyFilter] = useState("All");

  const [showModal, setShowModal] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkRows, setBulkRows] = useState([]);
  const [bulkFileName, setBulkFileName] = useState("");
  const [importingBulk, setImportingBulk] = useState(false);

  const [customCategoryMode, setCustomCategoryMode] = useState(false);
  const [form, setForm] = useState({
    title: "",
    description: "",
    category: isInterview ? "Java" : isMcq ? "Technical MCQs" : "Core Concepts",
    difficulty: "Medium",
    answer: "",
    explanation: "",
    options: [...DEFAULT_MCQ_OPTIONS],
    correctOption: "0",
  });

  const presetCategories = isInterview
    ? INTERVIEW_PRESET_CATEGORIES
    : GENERAL_PRESET_CATEGORIES;

  const allCategories = Array.from(
    new Set([...presetCategories, ...dbCategories].filter(Boolean))
  );

  const showToast = (type, text) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback({ type: "", text: "" }), 3500);
  };

  const fetchItems = useCallback(async () => {
    if (!plan?.id) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "15",
        category: categoryFilter,
        difficulty: difficultyFilter,
        search: search.trim(),
      });
      const res = await apiFetch(`${baseEndpoint}/study-plans/${plan.id}/items?${params.toString()}`);
      const payload = res?.data || res || {};
      setItems(Array.isArray(payload.items) ? payload.items : []);
      setTotal(Number(payload.total || 0));
      setTotalPages(Number(payload.totalPages || 1));
      setDbCategories(Array.isArray(payload.categories) ? payload.categories : []);
    } catch (err) {
      showToast("error", err.message || "Failed to load plan questions.");
    } finally {
      setLoading(false);
    }
  }, [plan?.id, baseEndpoint, page, categoryFilter, difficultyFilter, search]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  useEffect(() => {
    setPage(1);
  }, [plan?.id, search, categoryFilter, difficultyFilter]);

  const openAddModal = () => {
    setEditingItemId(null);
    setCustomCategoryMode(false);
    setForm({
      title: "",
      description: "",
      category: allCategories[0] || "General",
      difficulty: "Medium",
      answer: "",
      explanation: "",
      options: [...DEFAULT_MCQ_OPTIONS],
      correctOption: "0",
    });
    setShowModal(true);
  };

  const openEditModal = (item) => {
    setEditingItemId(item.id);
    const cat = item.category || "General";
    setCustomCategoryMode(!allCategories.includes(cat));
    const opts = Array.isArray(item.options) && item.options.length > 0
      ? [...item.options]
      : [...DEFAULT_MCQ_OPTIONS];
    setForm({
      title: item.title || "",
      description: item.description || "",
      category: cat,
      difficulty: item.difficulty || "Medium",
      answer: item.answer || "",
      explanation: item.explanation || "",
      options: opts,
      correctOption: item.correctOption !== undefined && item.correctOption !== "" ? String(item.correctOption) : "0",
    });
    setShowModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      showToast("error", "Question title is required.");
      return;
    }
    if (isMcq) {
      const validOpts = form.options.map((o) => o.trim()).filter(Boolean);
      if (validOpts.length < 2) {
        showToast("error", "Please provide at least 2 MCQ options.");
        return;
      }
    }
    setSaving(true);
    try {
      const body = {
        title: form.title.trim(),
        description: form.description,
        category: form.category.trim() || "General",
        difficulty: form.difficulty,
        answer: isMcq ? (form.options[Number(form.correctOption)] || "") : form.answer,
        explanation: form.explanation,
        options: isMcq ? form.options.map((o) => o.trim()).filter(Boolean) : [],
        correctOption: isMcq ? String(form.correctOption) : "",
      };
      if (editingItemId) {
        await apiFetch(`${baseEndpoint}/study-plans/${plan.id}/items/${editingItemId}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
        showToast("success", "Question updated successfully.");
      } else {
        await apiFetch(`${baseEndpoint}/study-plans/${plan.id}/items`, {
          method: "POST",
          body: JSON.stringify(body),
        });
        showToast("success", "Question added successfully.");
      }
      setShowModal(false);
      await fetchItems();
      onItemsChanged?.();
    } catch (err) {
      showToast("error", err.message || "Failed to save question.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.title}"? This action cannot be undone.`)) return;
    try {
      await apiFetch(`${baseEndpoint}/study-plans/${plan.id}/items/${item.id}`, {
        method: "DELETE",
      });
      showToast("success", "Question deleted.");
      await fetchItems();
      onItemsChanged?.();
    } catch (err) {
      showToast("error", err.message || "Failed to delete question.");
    }
  };

  const handleDownloadTemplate = () => {
    const customCols = String(plan?.bulkTemplateColumns || "")
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);

    if (customCols.length > 0) {
      const sampleValues = {
        title: isMcq ? "Which data structure uses FIFO order?" : "What is Polymorphism in Java?",
        description: "Explain compile-time and runtime polymorphism.",
        category: isMcq ? "Data Structures" : "Java",
        difficulty: "Medium",
        answer: "Polymorphism allows one interface to be used for different data types.",
        explanation: "Queue follows First-In-First-Out (FIFO).",
        optiona: "Stack",
        optionb: "Queue",
        optionc: "Tree",
        optiond: "Graph",
        correctoption: "B",
      };
      const rowObj = {};
      customCols.forEach((col) => {
        const key = col.toLowerCase().replace(/\s+/g, "");
        rowObj[col] = sampleValues[key] !== undefined ? sampleValues[key] : "";
      });
      const ws = XLSX.utils.json_to_sheet([rowObj]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Questions");
      XLSX.writeFile(wb, `${(plan?.title || "practice").replace(/\s+/g, "_")}_template.xlsx`);
      return;
    }

    const sampleData = isMcq
      ? [
          {
            Title: "Which data structure uses FIFO order?",
            Category: "Data Structures",
            Difficulty: "Easy",
            OptionA: "Stack",
            OptionB: "Queue",
            OptionC: "Tree",
            OptionD: "Graph",
            CorrectOption: "B",
            Explanation: "Queue follows First-In-First-Out (FIFO).",
          },
        ]
      : [
          {
            Title: "What is Polymorphism in Java?",
            Description: "Explain compile-time and runtime polymorphism.",
            Category: "Java",
            Difficulty: "Medium",
            Answer: "Polymorphism allows one interface to be used for a general class of actions (method overloading & overriding).",
            Explanation: "Mention static vs dynamic binding in interviews.",
          },
        ];
    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Questions");
    XLSX.writeFile(wb, `${(plan?.title || "practice").replace(/\s+/g, "_")}_template.xlsx`);
  };

  const handleBulkFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
      const parsed = json
        .map((r) => {
          const norm = {};
          Object.keys(r).forEach((k) => {
            norm[k.trim().toLowerCase()] = r[k];
          });
          const title = String(norm.title || norm.question || norm["question title"] || "").trim();
          if (!title) return null;
          const diffRaw = String(norm.difficulty || "Medium").trim();
          const difficulty = ["Easy", "Medium", "Hard"].includes(diffRaw) ? diffRaw : "Medium";
          if (isMcq) {
            const options = [norm.optiona, norm.optionb, norm.optionc, norm.optiond, norm.optione]
              .map((o) => String(o || "").trim())
              .filter(Boolean);
            const rawCorr = String(norm.correctoption || norm.correct || "A").trim().toUpperCase();
            const letterIdx = ["A", "B", "C", "D", "E"].indexOf(rawCorr);
            const correctOption = letterIdx >= 0 ? String(letterIdx) : String(parseInt(rawCorr, 10) || 0);
            return {
              title,
              description: "",
              category: String(norm.category || "General").trim() || "General",
              difficulty,
              options,
              correctOption,
              answer: options[Number(correctOption)] || "",
              explanation: String(norm.explanation || "").trim(),
            };
          }
          return {
            title,
            description: String(norm.description || "").trim(),
            category: String(norm.category || "General").trim() || "General",
            difficulty,
            answer: String(norm.answer || norm["model answer"] || "").trim(),
            explanation: String(norm.explanation || "").trim(),
          };
        })
        .filter(Boolean);
      setBulkRows(parsed);
      if (parsed.length === 0) {
        showToast("error", "No valid rows found. Ensure a 'Title' or 'Question' column exists.");
      }
    } catch (err) {
      showToast("error", "Could not read file: " + (err.message || "Invalid format"));
      setBulkRows([]);
    }
  };

  const handleBulkImportSubmit = async () => {
    if (bulkRows.length === 0) return;
    setImportingBulk(true);
    try {
      const res = await apiFetch(`${baseEndpoint}/study-plans/${plan.id}/items/bulk`, {
        method: "POST",
        body: JSON.stringify({ items: bulkRows }),
      });
      const count = res?.data?.insertedCount ?? bulkRows.length;
      showToast("success", `Successfully imported ${count} questions.`);
      setShowBulkModal(false);
      setBulkRows([]);
      setBulkFileName("");
      await fetchItems();
      onItemsChanged?.();
    } catch (err) {
      showToast("error", err.message || "Bulk import failed.");
    } finally {
      setImportingBulk(false);
    }
  };

  const addLabel = isMcq ? "Add MCQ" : isInterview ? "Add New Question" : "Add Practice Item";
  const HeaderIcon = isMcq ? HelpCircle : isInterview ? Briefcase : BookOpen;

  return (
    <div className="pp-plan-items-wrap">
      {feedback.text && (
        <div className={`pp-feedback-banner ${feedback.type === "error" ? "error" : "success"}`}>
          {feedback.type === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Toolbar Card */}
      <div className="pp-items-toolbar-card">
        <div className="pp-items-toolbar-top">
          <div className="pp-items-count-label">
            {total} {isMcq ? "MCQ" : "Question"}{total === 1 ? "" : "s"} in {plan?.title}
          </div>
          <div className="pp-items-actions-row">
            {plan?.allowBulkUpload !== false && (
              <button
                type="button"
                className="pp-btn-secondary-add"
                onClick={() => {
                  setBulkRows([]);
                  setBulkFileName("");
                  setShowBulkModal(true);
                }}
              >
                <Upload size={15} /> Bulk Import (CSV/Excel)
              </button>
            )}
            <button type="button" className="admin-btn-add" onClick={openAddModal}>
              <Plus size={16} /> {addLabel}
            </button>
          </div>
        </div>

        <div className="pp-items-toolbar-filters">
          <div className="admin-users-search-wrap pp-items-search-wrap">
            <Search size={16} className="admin-users-search-icon" />
            <input
              type="text"
              className="admin-users-search-input"
              placeholder={`Search ${isMcq ? "MCQs" : "questions"} by title, category, or answer...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button type="button" className="search-clear-btn" onClick={() => setSearch("")}>
                <X size={14} />
              </button>
            )}
          </div>

          <div className="pp-bank-filters">
            <div className="pp-plan-select-wrap">
              <CustomSelect
                value={categoryFilter}
                onChange={(val) => setCategoryFilter(val)}
                options={[
                  { value: "All", label: "All Categories" },
                  ...allCategories.map((c) => ({ value: c, label: c })),
                ]}
              />
            </div>
            <div className="pp-diff-pills-group">
              {["All", "Easy", "Medium", "Hard"].map((diff) => (
                <button
                  key={diff}
                  type="button"
                  className={`admin-filter-pill ${difficultyFilter === diff ? "admin-filter-pill--active" : ""}`}
                  onClick={() => setDifficultyFilter(diff)}
                >
                  {diff}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Items Table */}
      <div className="admin-users-table-card">
        <table className="admin-users-table pp-table">
          <thead>
            <tr>
              <th style={{ width: "38%" }}>{isMcq ? "MCQ Question" : "Question"}</th>
              <th style={{ width: "18%" }}>Category</th>
              <th className="pp-table-th-center" style={{ width: "12%" }}>Difficulty</th>
              <th style={{ width: "22%" }}>{isMcq ? "Correct Option" : "Answer Preview"}</th>
              <th className="th-actions-right pp-table-th-right" style={{ width: "10%" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} style={{ textAlign: "center", padding: "32px", color: "#64748b" }}>
                  Loading questions...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: "40px 24px", textAlign: "center" }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", maxWidth: "420px", margin: "0 auto" }}>
                    <div style={{ width: "42px", height: "42px", borderRadius: "12px", background: "#f0fdfa", color: "#0d9488", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <HeaderIcon size={20} />
                    </div>
                    <div style={{ fontSize: "15px", fontWeight: 700, color: "#0f172a" }}>
                      No {isMcq ? "MCQs" : "questions"} in {plan?.title} yet
                    </div>
                    <div style={{ fontSize: "13px", color: "#64748b" }}>
                      Use <strong>+ {addLabel}</strong> or <strong>Bulk Import (CSV/Excel)</strong> above to add questions.
                    </div>
                  </div>
                </td>
              </tr>
            ) : (
              items.map((item, idx) => (
                <tr key={item.id}>
                  <td>
                    <div className="user-name-title" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <HeaderIcon size={15} color="#0d9488" style={{ flexShrink: 0 }} />
                      <span>{(page - 1) * 15 + idx + 1}. {item.title}</span>
                    </div>
                    {item.description && (
                      <div className="user-email-sub">
                        {item.description.length > 65 ? `${item.description.slice(0, 65)}...` : item.description}
                      </div>
                    )}
                  </td>
                  <td>
                    <span className="user-dept-student">{item.category}</span>
                  </td>
                  <td className="pp-table-td-center">
                    <Badge variant={item.difficulty === "Easy" ? "success" : item.difficulty === "Medium" ? "default" : "destructive"}>
                      {item.difficulty}
                    </Badge>
                  </td>
                  <td>
                    {isMcq ? (
                      <span className="pp-mcq-correct-chip">
                        {String.fromCharCode(65 + (Number(item.correctOption) || 0))}.{" "}
                        {item.options?.[Number(item.correctOption)] || item.answer || "—"}
                      </span>
                    ) : (
                      <span className="user-email-sub" style={{ display: "block" }}>
                        {item.answer ? (item.answer.length > 55 ? `${item.answer.slice(0, 55)}...` : item.answer) : "—"}
                      </span>
                    )}
                  </td>
                  <td className="pp-table-td-right">
                    <div className="action-btns-row action-btns-right">
                      <button type="button" className="btn-table-action" onClick={() => openEditModal(item)} title="Edit">
                        <Edit size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-table-action btn-table-action--delete"
                        onClick={() => handleDelete(item)}
                        title="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="pp-pagination-bar">
          <span className="pp-pagination-info">
            Showing page {page} of {totalPages} ({total} total)
          </span>
          <div className="pp-pagination-btns">
            <button
              type="button"
              className="pp-btn-secondary-add"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={14} /> Prev
            </button>
            <button
              type="button"
              className="pp-btn-secondary-add"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Add / Edit Question Modal */}
      {showModal &&
        createPortal(
          <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowModal(false); }}>
            <div className="modal-dialog" style={{ maxWidth: "660px" }}>
              <div className="modal-header">
                <div className="modal-header-left">
                  <div className="modal-header-icon-wrap modal-header-icon--indigo">
                    <HeaderIcon size={20} />
                  </div>
                  <div>
                    <h2 className="modal-title">{editingItemId ? "Edit Question" : addLabel}</h2>
                    <p className="modal-subtitle">
                      Plan: <strong>{plan?.title}</strong>
                    </p>
                  </div>
                </div>
                <button type="button" className="modal-close-btn" onClick={() => setShowModal(false)}>
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSave}>
                <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px", maxHeight: "72vh", overflowY: "auto" }}>
                  <div className="form-group-admin">
                    <label>{isMcq ? "Question Prompt *" : "Question Title *"}</label>
                    <input
                      required
                      type="text"
                      placeholder={
                        isMcq
                          ? "e.g. Which data structure uses FIFO order?"
                          : isInterview
                          ? "e.g. Explain Polymorphism in Java with an example"
                          : "e.g. Time & Work Core Formula Sheet"
                      }
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      className="form-input-admin"
                      autoFocus
                    />
                  </div>

                  {!isMcq && (
                    <div className="form-group-admin">
                      <label>Question Description / Context (Optional)</label>
                      <textarea
                        rows={2}
                        placeholder="Additional context or follow-up prompt..."
                        value={form.description}
                        onChange={(e) => setForm({ ...form, description: e.target.value })}
                        className="form-input-admin"
                      />
                    </div>
                  )}

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                    <div className="form-group-admin">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                        <label style={{ margin: 0 }}>Category</label>
                        <button
                          type="button"
                          className="pp-inline-link-btn"
                          onClick={() => setCustomCategoryMode((v) => !v)}
                        >
                          {customCategoryMode ? "Choose Preset" : "+ Custom Category"}
                        </button>
                      </div>
                      {customCategoryMode ? (
                        <input
                          type="text"
                          placeholder="Enter custom category..."
                          value={form.category}
                          onChange={(e) => setForm({ ...form, category: e.target.value })}
                          className="form-input-admin"
                        />
                      ) : (
                        <CustomSelect
                          value={form.category}
                          onChange={(val) => setForm({ ...form, category: val })}
                          options={allCategories.map((c) => ({ value: c, label: c }))}
                        />
                      )}
                    </div>

                    <div className="form-group-admin">
                      <label>Difficulty Level</label>
                      <CustomSelect
                        value={form.difficulty}
                        onChange={(val) => setForm({ ...form, difficulty: val })}
                        options={[
                          { value: "Easy", label: "Easy" },
                          { value: "Medium", label: "Medium" },
                          { value: "Hard", label: "Hard" },
                        ]}
                      />
                    </div>
                  </div>

                  {isMcq ? (
                    <div className="form-group-admin">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                        <label style={{ margin: 0 }}>Options (Select Correct Answer)</label>
                        <button
                          type="button"
                          className="pp-inline-link-btn"
                          onClick={() => setForm((f) => ({ ...f, options: [...f.options, ""] }))}
                        >
                          + Add Option
                        </button>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {form.options.map((opt, idx) => (
                          <div key={idx} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <input
                              type="radio"
                              name="mcqCorrectOption"
                              checked={String(form.correctOption) === String(idx)}
                              onChange={() => setForm({ ...form, correctOption: String(idx) })}
                              title="Mark as correct answer"
                            />
                            <span style={{ fontWeight: 700, fontSize: "13px", width: "22px" }}>
                              {String.fromCharCode(65 + idx)}.
                            </span>
                            <input
                              type="text"
                              className="form-input-admin"
                              placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                              value={opt}
                              onChange={(e) => {
                                const next = [...form.options];
                                next[idx] = e.target.value;
                                setForm({ ...form, options: next });
                              }}
                            />
                            {form.options.length > 2 && (
                              <button
                                type="button"
                                className="btn-table-action btn-table-action--delete"
                                onClick={() => {
                                  const next = form.options.filter((_, i) => i !== idx);
                                  const nextCorrect =
                                    Number(form.correctOption) >= next.length ? "0" : String(form.correctOption);
                                  setForm({ ...form, options: next, correctOption: nextCorrect });
                                }}
                                title="Remove option"
                              >
                                <X size={14} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="form-group-admin">
                      <label>{isInterview ? "Model Answer *" : "Answer / Key Takeaways"}</label>
                      <textarea
                        rows={4}
                        required={isInterview}
                        placeholder="Write the ideal answer or key points..."
                        value={form.answer}
                        onChange={(e) => setForm({ ...form, answer: e.target.value })}
                        className="form-input-admin"
                      />
                    </div>
                  )}

                  <div className="form-group-admin">
                    <label>Explanation (Optional)</label>
                    <textarea
                      rows={3}
                      placeholder="Optional explanation, reasoning, or follow-up notes..."
                      value={form.explanation}
                      onChange={(e) => setForm({ ...form, explanation: e.target.value })}
                      className="form-input-admin"
                    />
                  </div>
                </div>

                <div className="modal-footer">
                  <button type="button" className="btn-modal-cancel" onClick={() => setShowModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="admin-btn-add" disabled={saving}>
                    {saving ? "Saving..." : editingItemId ? "Save Changes" : addLabel}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Bulk Import Modal */}
      {showBulkModal &&
        createPortal(
          <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowBulkModal(false); }}>
            <div className="modal-dialog" style={{ maxWidth: "560px" }}>
              <div className="modal-header">
                <div className="modal-header-left">
                  <div className="modal-header-icon-wrap modal-header-icon--indigo">
                    <Upload size={20} />
                  </div>
                  <div>
                    <h2 className="modal-title">Bulk Import Questions</h2>
                    <p className="modal-subtitle">
                      Upload a CSV or Excel (.xlsx) file to import 100+ questions into <strong>{plan?.title}</strong>.
                    </p>
                  </div>
                </div>
                <button type="button" className="modal-close-btn" onClick={() => setShowBulkModal(false)}>
                  <X size={18} />
                </button>
              </div>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "10px" }}>
                  <div style={{ fontSize: "13px", color: "#334155" }}>
                    Need the exact column format? Download the sample template.
                  </div>
                  <button type="button" className="pp-btn-secondary-add" onClick={handleDownloadTemplate}>
                    <Download size={14} /> Template (.xlsx)
                  </button>
                </div>

                <div className="form-group-admin">
                  <label>Upload CSV or Excel File</label>
                  <label className={`pp-bulk-dropzone ${bulkRows.length > 0 ? "has-file" : ""}`}>
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={handleBulkFileChange}
                      style={{ display: "none" }}
                    />
                    <div className="pp-bulk-dropzone-icon">
                      {bulkRows.length > 0 ? <CheckCircle2 size={22} /> : <Upload size={22} />}
                    </div>
                    {bulkRows.length > 0 ? (
                      <>
                        <div className="pp-bulk-dropzone-title">{bulkFileName}</div>
                        <div className="pp-bulk-dropzone-sub">
                          <strong>{bulkRows.length}</strong> questions ready to import • Click to choose a different file
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="pp-bulk-dropzone-title">
                          Click to select a <span>.csv</span>, <span>.xlsx</span>, or <span>.xls</span> file
                        </div>
                        <div className="pp-bulk-dropzone-sub">
                          Columns: {plan?.bulkTemplateColumns || (isMcq ? "Title, Category, Difficulty, OptionA, OptionB, OptionC, OptionD, CorrectOption, Explanation" : "Title, Description, Category, Difficulty, Answer, Explanation")}
                        </div>
                      </>
                    )}
                  </label>
                </div>

                {bulkRows.length > 0 && (
                  <div className="pp-bulk-preview-box">
                    <div className="pp-bulk-preview-title">Preview (first {Math.min(3, bulkRows.length)} of {bulkRows.length})</div>
                    {bulkRows.slice(0, 3).map((r, i) => (
                      <div key={i} className="pp-bulk-preview-row">
                        <span className="pp-bulk-preview-num">{i + 1}.</span>
                        <span className="pp-bulk-preview-q">{r.title}</span>
                        <span className="pp-bulk-preview-meta">{r.category} • {r.difficulty}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-modal-cancel" onClick={() => setShowBulkModal(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="admin-btn-add"
                  disabled={bulkRows.length === 0 || importingBulk}
                  onClick={handleBulkImportSubmit}
                >
                  {importingBulk ? "Importing..." : `Import ${bulkRows.length || ""} Questions`}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
