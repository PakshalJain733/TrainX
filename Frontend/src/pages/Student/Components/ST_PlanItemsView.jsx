import { useState, useEffect, useMemo } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
  CheckCircle2,
  Bookmark,
  Eye,
  EyeOff,
  Briefcase,
  HelpCircle,
  BookOpen,
  Layers,
  List,
  RotateCw,
} from "lucide-react";
import { apiFetch } from "../../../utils/api";
import CustomSelect from "../../../components/ui/CustomSelect";

const PAGE_SIZE = 20;

export default function ST_PlanItemsView({ plan, onBack }) {
  const planType = plan?.planType || "interview";
  const isMcq = planType === "mcq";

  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [difficultyFilter, setDifficultyFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [studyMode, setStudyMode] = useState("list"); // "list" | "flashcard"
  const [flashIdx, setFlashIdx] = useState(0);
  const [page, setPage] = useState(1);

  const [revealedIds, setRevealedIds] = useState({});
  const [userDrafts, setUserDrafts] = useState({});
  const [selectedMcqOpts, setSelectedMcqOpts] = useState({});
  const [checkedMcqIds, setCheckedMcqIds] = useState({});
  const [generalInputs, setGeneralInputs] = useState({});
  const [generalChecked, setGeneralChecked] = useState({});

  useEffect(() => {
    const loadPlanItems = async () => {
      if (!plan?.id) return;
      setLoading(true);
      try {
        const res = await apiFetch(`/student/practice-problems/study-plans/${plan.id}/items`);
        const payload = res?.data || res || {};
        setItems(Array.isArray(payload.items) ? payload.items : []);
        setCategories(Array.isArray(payload.categories) ? payload.categories : []);
      } catch (err) {
        console.error("Failed to load student plan items:", err);
        setItems([]);
      } finally {
        setLoading(false);
      }
    };
    loadPlanItems();
  }, [plan?.id]);

  useEffect(() => {
    setPage(1);
    setFlashIdx(0);
  }, [search, categoryFilter, difficultyFilter, statusFilter]);

  const masteredCount = useMemo(
    () => items.filter((i) => i.progressStatus === "mastered").length,
    [items]
  );
  const reviseCount = useMemo(
    () => items.filter((i) => i.progressStatus === "revise").length,
    [items]
  );
  const remainingCount = Math.max(0, items.length - masteredCount);
  const masteryPct = items.length > 0 ? Math.round((masteredCount / items.length) * 100) : 0;

  const categoryCounts = useMemo(() => {
    const map = new Map();
    items.forEach((it) => {
      const c = it.category || "General";
      map.set(c, (map.get(c) || 0) + 1);
    });
    return Array.from(map.entries());
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesSearch =
        !q ||
        (item.title || "").toLowerCase().includes(q) ||
        (item.description || "").toLowerCase().includes(q) ||
        (item.category || "").toLowerCase().includes(q);
      const matchesCat = categoryFilter === "All" || item.category === categoryFilter;
      const matchesDiff = difficultyFilter === "All" || item.difficulty === difficultyFilter;
      const matchesStatus = statusFilter === "All" || item.progressStatus === statusFilter;
      return matchesSearch && matchesCat && matchesDiff && matchesStatus;
    });
  }, [items, search, categoryFilter, difficultyFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const pagedItems = filteredItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const safeFlashIdx = Math.min(flashIdx, Math.max(0, filteredItems.length - 1));
  const flashItem = filteredItems[safeFlashIdx] || null;

  const handleSetProgress = async (item, nextStatus) => {
    const finalStatus = item.progressStatus === nextStatus ? "unseen" : nextStatus;
    setItems((prev) =>
      prev.map((it) => (it.id === item.id ? { ...it, progressStatus: finalStatus } : it))
    );
    try {
      await apiFetch(`/student/practice-problems/study-plans/${plan.id}/items/${item.id}/progress`, {
        method: "POST",
        body: JSON.stringify({ status: finalStatus }),
      });
    } catch (err) {
      console.error("Failed to save progress:", err);
    }
  };

  const toggleReveal = (id) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  useEffect(() => {
    if (studyMode !== "flashcard" || !flashItem) return;
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      if (e.code === "Space") {
        e.preventDefault();
        toggleReveal(flashItem.id);
      } else if (e.key === "ArrowRight") {
        setFlashIdx((i) => Math.min(filteredItems.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        setFlashIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [studyMode, flashItem, filteredItems.length]);

  const HeaderIcon = isMcq ? HelpCircle : planType === "interview" ? Briefcase : BookOpen;

  const renderQuestionCard = (item, displayNumber, showDraftBox = false) => {
    const isRevealed = Boolean(revealedIds[item.id]);
    const selectedOpt = selectedMcqOpts[item.id];
    const isChecked = Boolean(checkedMcqIds[item.id]);
    const correctIdx = Number(item.correctOption || 0);

    return (
      <div
        key={item.id}
        className={`sp-study-card ${item.progressStatus === "mastered" ? "is-mastered" : item.progressStatus === "revise" ? "is-revise" : ""}`}
      >
        <div className="sp-study-card-top">
          <div className="sp-study-card-badges">
            <span className="sp-study-num">#{displayNumber}</span>
            <span className="topic-badge">{item.category}</span>
            <span className={`diff-badge diff-${(item.difficulty || "Medium").toLowerCase()}`}>
              {item.difficulty}
            </span>
          </div>
          <div className="sp-study-card-actions">
            <button
              type="button"
              className={`sp-study-status-btn ${item.progressStatus === "revise" ? "active-revise" : ""}`}
              onClick={() => handleSetProgress(item, "revise")}
              title="Bookmark for revision"
            >
              <Bookmark size={14} />
              <span>{item.progressStatus === "revise" ? "Bookmarked" : "Revise"}</span>
            </button>
            <button
              type="button"
              className={`sp-study-status-btn ${item.progressStatus === "mastered" ? "active-mastered" : ""}`}
              onClick={() => handleSetProgress(item, "mastered")}
              title="Mark as mastered"
            >
              <CheckCircle2 size={14} />
              <span>{item.progressStatus === "mastered" ? "Mastered" : "Mark Mastered"}</span>
            </button>
          </div>
        </div>

        <h3 className="sp-study-question-title">{item.title}</h3>
        {item.description && <p className="sp-study-question-desc">{item.description}</p>}

        {isMcq ? (
          <div className="sp-mcq-options-wrap">
            <div className="sp-mcq-options-grid">
              {(item.options || []).map((opt, optIdx) => {
                const isSelected = String(selectedOpt) === String(optIdx);
                const isCorrectOpt = optIdx === correctIdx;
                let stateClass = "";
                if (isChecked) {
                  if (isCorrectOpt) stateClass = "correct";
                  else if (isSelected) stateClass = "wrong";
                } else if (isSelected) {
                  stateClass = "selected";
                }
                return (
                  <button
                    key={optIdx}
                    type="button"
                    className={`sp-mcq-option-btn ${stateClass}`}
                    onClick={() => {
                      if (isChecked) return;
                      setSelectedMcqOpts((prev) => ({ ...prev, [item.id]: String(optIdx) }));
                    }}
                  >
                    <span className="sp-mcq-letter">{String.fromCharCode(65 + optIdx)}</span>
                    <span className="sp-mcq-opt-text">{opt}</span>
                    {isChecked && isCorrectOpt && (
                      <CheckCircle2 size={16} className="sp-mcq-state-icon" color="#10b981" />
                    )}
                    {isChecked && isSelected && !isCorrectOpt && (
                      <X size={16} className="sp-mcq-state-icon" color="#ef4444" />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="sp-mcq-actions-row">
              {!isChecked ? (
                <button
                  type="button"
                  className="sp-mcq-check-btn"
                  disabled={selectedOpt === undefined}
                  onClick={() => {
                    setCheckedMcqIds((prev) => ({ ...prev, [item.id]: true }));
                    if (Number(selectedOpt) === correctIdx && item.progressStatus !== "mastered") {
                      handleSetProgress(item, "mastered");
                    }
                  }}
                >
                  Check Answer
                </button>
              ) : (
                <>
                  <span
                    className={`sp-mcq-result-pill ${
                      Number(selectedOpt) === correctIdx ? "is-correct" : "is-wrong"
                    }`}
                  >
                    {Number(selectedOpt) === correctIdx ? "Correct Answer" : "Incorrect"}
                  </span>
                  <button
                    type="button"
                    className="sp-mcq-retry-btn"
                    onClick={() => {
                      setCheckedMcqIds((prev) => {
                        const next = { ...prev };
                        delete next[item.id];
                        return next;
                      });
                      setSelectedMcqOpts((prev) => {
                        const next = { ...prev };
                        delete next[item.id];
                        return next;
                      });
                    }}
                  >
                    Try Again
                  </button>
                </>
              )}
            </div>
            {isChecked && item.explanation && (
              <div className="sp-mcq-explanation-box">
                <strong>Explanation:</strong> {item.explanation}
              </div>
            )}
          </div>
        ) : planType === "general" ? (
          <div className="sp-general-solve-wrap">
            <div className="sp-general-input-row">
              <input
                type="text"
                className="sp-general-input"
                placeholder="Type your answer (e.g. 42, 36 km/hr)..."
                value={generalInputs[item.id] || ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setGeneralInputs((prev) => ({ ...prev, [item.id]: val }));
                  if (generalChecked[item.id]) {
                    setGeneralChecked((prev) => {
                      const next = { ...prev };
                      delete next[item.id];
                      return next;
                    });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (generalInputs[item.id] || "").trim()) {
                    const userNorm = String(generalInputs[item.id] || "").trim().toLowerCase().replace(/\s+/g, " ");
                    const ansNorm = String(item.answer || "").trim().toLowerCase().replace(/\s+/g, " ");
                    const isMatch = Boolean(ansNorm) && (userNorm === ansNorm || ansNorm.startsWith(`${userNorm} `));
                    setGeneralChecked((prev) => ({ ...prev, [item.id]: isMatch ? "correct" : "wrong" }));
                    if (isMatch && item.progressStatus !== "mastered") {
                      handleSetProgress(item, "mastered");
                    }
                  }
                }}
              />
              <button
                type="button"
                className="sp-mcq-check-btn"
                disabled={!(generalInputs[item.id] || "").trim()}
                onClick={() => {
                  const userNorm = String(generalInputs[item.id] || "").trim().toLowerCase().replace(/\s+/g, " ");
                  const ansNorm = String(item.answer || "").trim().toLowerCase().replace(/\s+/g, " ");
                  const isMatch = Boolean(ansNorm) && (userNorm === ansNorm || ansNorm.startsWith(`${userNorm} `));
                  setGeneralChecked((prev) => ({ ...prev, [item.id]: isMatch ? "correct" : "wrong" }));
                  if (isMatch && item.progressStatus !== "mastered") {
                    handleSetProgress(item, "mastered");
                  }
                }}
              >
                Check
              </button>
              {generalChecked[item.id] !== "correct" && (
                <button
                  type="button"
                  className={`sp-reveal-btn ${isRevealed ? "is-revealed" : ""}`}
                  onClick={() => toggleReveal(item.id)}
                >
                  {isRevealed ? <EyeOff size={15} /> : <Eye size={15} />}
                  <span>{isRevealed ? "Hide Solution" : "Show Solution"}</span>
                </button>
              )}
              {generalChecked[item.id] && (
                <span
                  className={`sp-mcq-result-pill ${
                    generalChecked[item.id] === "correct" ? "is-correct" : "is-wrong"
                  }`}
                >
                  {generalChecked[item.id] === "correct"
                    ? "Correct Answer!"
                    : "Not quite — try again"}
                </span>
              )}
            </div>

            {(isRevealed || generalChecked[item.id] === "correct") && (
              <div className="sp-answer-box">
                <div className="sp-answer-label">Solution</div>
                <div className="sp-answer-text">{item.answer || "No answer provided."}</div>
                {item.explanation && (
                  <div className="sp-explanation-text">
                    <strong>Step-by-step:</strong> {item.explanation}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="sp-flashcard-answer-wrap">
            {showDraftBox && (
              <textarea
                rows={3}
                className="sp-draft-textarea"
                placeholder="Type your key points here to test yourself before revealing the model answer..."
                value={userDrafts[item.id] || ""}
                onChange={(e) => setUserDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
              />
            )}
            <button
              type="button"
              className={`sp-reveal-btn ${isRevealed ? "is-revealed" : ""}`}
              onClick={() => toggleReveal(item.id)}
            >
              {isRevealed ? <EyeOff size={15} /> : <Eye size={15} />}
              <span>{isRevealed ? "Hide Answer" : "Show Answer"}</span>
            </button>

            {isRevealed && (
              <div className="sp-answer-box">
                <div className="sp-answer-label">{planType === "general" ? "Answer" : "Model Answer"}</div>
                <div className="sp-answer-text">{item.answer || "No answer provided."}</div>
                {item.explanation && (
                  <div className="sp-explanation-text">
                    <strong>Tip / Explanation:</strong> {item.explanation}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="sp-plan-top-header">
        <div className="sp-plan-top-left">
          <button
            type="button"
            className="sp-icon-back-btn"
            onClick={onBack}
            title="Back to Study Plans"
            aria-label="Back to Study Plans"
          >
            <ArrowLeft size={17} />
          </button>
          <div>
            <h2 className="student-header-title" style={{ margin: 0 }}>
              <HeaderIcon size={22} style={{ color: "#0d9488", flexShrink: 0, marginRight: "8px" }} />
              <span>{plan?.title}</span>
            </h2>
            <p className="student-header-desc" style={{ marginTop: "3px" }}>
              {plan?.instructions || plan?.subtitle || "Study questions, reveal model answers, and track what you have mastered."}
            </p>
          </div>
        </div>

        {!isMcq && (
          <div className="sp-mode-switcher">
            <button
              type="button"
              className={`sp-mode-btn ${studyMode === "list" ? "active" : ""}`}
              onClick={() => setStudyMode("list")}
            >
              <List size={14} /> List View
            </button>
            <button
              type="button"
              className={`sp-mode-btn ${studyMode === "flashcard" ? "active" : ""}`}
              onClick={() => setStudyMode("flashcard")}
            >
              <Layers size={14} /> Flashcard Mode
            </button>
          </div>
        )}
      </div>

      {/* Progress & Filter Toolbar */}
      <div className="practice-controls-card">
        <div className="sp-plan-progress-row">
          <div className="sp-plan-progress-stats">
            <span className="sp-progress-pill mastered">
              <CheckCircle2 size={14} /> <strong>{masteredCount}</strong> / {items.length} Mastered ({masteryPct}%)
            </span>
            <span className="sp-progress-pill revise">
              <Bookmark size={14} /> <strong>{reviseCount}</strong> Revise Later
            </span>
            <span className="sp-progress-pill remaining">
              <strong>{remainingCount}</strong> Remaining
            </span>
          </div>
          <div className="sp-plan-progress-bar-track">
            <div className="sp-plan-progress-bar-fill" style={{ width: `${masteryPct}%` }} />
          </div>
        </div>

        <div className="sp-items-filter-bar">
          <div className="search-input-wrapper" style={{ flex: "1 1 240px" }}>
            <Search size={18} className="search-icon" />
            <input
              type="text"
              placeholder="Search questions or categories..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="search-input"
            />
            {search && (
              <button type="button" className="search-clear-btn" onClick={() => setSearch("")}>
                <X size={14} />
              </button>
            )}
          </div>

          <div style={{ minWidth: "185px" }}>
            <CustomSelect
              value={categoryFilter}
              onChange={(val) => setCategoryFilter(val)}
              options={[
                { value: "All", label: `All Topics (${items.length})` },
                ...categoryCounts.map(([cat, cnt]) => ({
                  value: cat,
                  label: `${cat} (${cnt})`,
                })),
              ]}
            />
          </div>

          <div style={{ minWidth: "160px" }}>
            <CustomSelect
              value={difficultyFilter}
              onChange={(val) => setDifficultyFilter(val)}
              options={[
                { value: "All", label: "All Difficulties" },
                { value: "Easy", label: "Easy" },
                { value: "Medium", label: "Medium" },
                { value: "Hard", label: "Hard" },
              ]}
            />
          </div>

          <div style={{ minWidth: "170px" }}>
            <CustomSelect
              value={statusFilter}
              onChange={(val) => setStatusFilter(val)}
              options={[
                { value: "All", label: "All Questions" },
                { value: "unseen", label: "Not Reviewed" },
                { value: "revise", label: "Revise Later" },
                { value: "mastered", label: "Mastered" },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="sp-empty-study-box">Loading questions...</div>
      ) : filteredItems.length === 0 ? (
        <div className="sp-empty-study-box">No questions match your current filters.</div>
      ) : studyMode === "flashcard" && flashItem ? (
        <div className="sp-flashcard-deck">
          <div className="sp-flashcard-nav-top">
            <span className="sp-flashcard-counter">
              Card <strong>{safeFlashIdx + 1}</strong> of <strong>{filteredItems.length}</strong>
              <span className="sp-fc-shortcut-hint"> • Space to flip, ← / → to navigate</span>
            </span>
            <div className="sp-study-card-actions">
              <button
                type="button"
                className={`sp-study-status-btn ${flashItem.progressStatus === "revise" ? "active-revise" : ""}`}
                onClick={() => handleSetProgress(flashItem, "revise")}
              >
                <Bookmark size={14} />
                <span>{flashItem.progressStatus === "revise" ? "Bookmarked" : "Revise"}</span>
              </button>
              <button
                type="button"
                className={`sp-study-status-btn ${flashItem.progressStatus === "mastered" ? "active-mastered" : ""}`}
                onClick={() => handleSetProgress(flashItem, "mastered")}
              >
                <CheckCircle2 size={14} />
                <span>{flashItem.progressStatus === "mastered" ? "Mastered" : "Mark Mastered"}</span>
              </button>
            </div>
          </div>

          {/* 3D Flip Flashcard */}
          <div className="sp-fc-scene" onClick={() => toggleReveal(flashItem.id)}>
            <div className={`sp-fc-card ${revealedIds[flashItem.id] ? "is-flipped" : ""}`}>
              {/* FRONT */}
              <div className="sp-fc-face sp-fc-front">
                <div className="sp-fc-face-top">
                  <div className="sp-study-card-badges">
                    <span className="topic-badge">{flashItem.category}</span>
                    <span className={`diff-badge diff-${(flashItem.difficulty || "Medium").toLowerCase()}`}>
                      {flashItem.difficulty}
                    </span>
                  </div>
                  <span className="sp-fc-side-tag">Question</span>
                </div>

                <div className="sp-fc-front-center">
                  <h3 className="sp-fc-question-title">{flashItem.title}</h3>
                  {flashItem.description && (
                    <p className="sp-fc-question-desc">{flashItem.description}</p>
                  )}
                </div>

                <div className="sp-fc-front-bottom" onClick={(e) => e.stopPropagation()}>
                  <textarea
                    rows={2}
                    className="sp-draft-textarea"
                    style={{ marginBottom: 0 }}
                    placeholder="Optional: jot down your key points before flipping..."
                    value={userDrafts[flashItem.id] || ""}
                    onChange={(e) => setUserDrafts((prev) => ({ ...prev, [flashItem.id]: e.target.value }))}
                  />
                </div>

                <div className="sp-fc-flip-hint">
                  <RotateCw size={14} /> Click card to flip &amp; see Model Answer
                </div>
              </div>

              {/* BACK */}
              <div className="sp-fc-face sp-fc-back">
                <div className="sp-fc-face-top">
                  <div className="sp-study-card-badges">
                    <span className="topic-badge">{flashItem.category}</span>
                    <span className="sp-fc-side-tag sp-fc-side-tag--answer">Model Answer</span>
                  </div>
                  <span className="sp-study-num">#{safeFlashIdx + 1}</span>
                </div>

                <div className="sp-fc-back-body">
                  <div className="sp-fc-back-q-mini">{flashItem.title}</div>
                  <div className="sp-fc-answer-text">
                    {flashItem.answer || "No model answer provided."}
                  </div>
                  {flashItem.explanation && (
                    <div className="sp-fc-explanation-box">
                      <strong>Interview Tip:</strong> {flashItem.explanation}
                    </div>
                  )}
                </div>

                <div className="sp-fc-flip-hint">
                  <RotateCw size={14} /> Click card to flip back to Question
                </div>
              </div>
            </div>
          </div>

          <div className="sp-fc-controls-bar">
            <button
              type="button"
              className="sp-back-btn"
              disabled={safeFlashIdx <= 0}
              onClick={() => setFlashIdx((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft size={15} /> Previous
            </button>
            <button
              type="button"
              className="sp-fc-flip-primary-btn"
              onClick={() => toggleReveal(flashItem.id)}
            >
              <RotateCw size={15} />
              <span>{revealedIds[flashItem.id] ? "Show Question" : "Flip to Answer"}</span>
            </button>
            <button
              type="button"
              className="sp-back-btn"
              disabled={safeFlashIdx >= filteredItems.length - 1}
              onClick={() => setFlashIdx((i) => Math.min(filteredItems.length - 1, i + 1))}
            >
              Next <ChevronRight size={15} />
            </button>
          </div>
        </div>
      ) : (
        <div className="sp-study-cards-list">
          {pagedItems.map((item, idx) => renderQuestionCard(item, (page - 1) * PAGE_SIZE + idx + 1, false))}
        </div>
      )}

      {/* Pagination (List View) */}
      {studyMode === "list" && totalPages > 1 && (
        <div className="sp-study-pagination">
          <button
            type="button"
            className="sp-back-btn"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft size={15} /> Prev
          </button>
          <span style={{ fontSize: "13px", fontWeight: 600, color: "#475569" }}>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="sp-back-btn"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next <ChevronRight size={15} />
          </button>
        </div>
      )}
    </>
  );
}
