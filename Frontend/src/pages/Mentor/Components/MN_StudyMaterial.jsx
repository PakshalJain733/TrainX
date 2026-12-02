import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  BookOpenCheck,
  Plus,
  Download,
  CheckCircle2,
  X,
  Search,
  Filter,
  Trash2,
  Calendar,
  FileText,
  Video,
  ExternalLink,
  Users,
  DownloadCloud,
  Layers,
  RotateCcw
} from "lucide-react";
import { apiFetch, getApiBaseUrl } from "../../../utils/api";
import { batchAPI } from "../../../services/api";
import { EVENTS, addSharedLearningContent, getSharedLearningContent } from "../../../utils/sharedStore";
import CustomSelect from "../../../components/ui/CustomSelect";
import { formatLocalDate } from "../../../utils/dateTime";
import "../Styles/MN_StudyMaterial.css";

const defaultMaterials = [];

export default function StudyMaterial() {
  const [materials, setMaterials] = useState(defaultMaterials);
  const [batchesList, setBatchesList] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBatchFilter, setSelectedBatchFilter] = useState("all");
  const [selectedTypeFilter, setSelectedTypeFilter] = useState("all");

  // Form states
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("PDF Guide");
  const [batch, setBatch] = useState("All Batches");
  const [selectedFile, setSelectedFile] = useState(null);
  const [resourceLink, setResourceLink] = useState("");
  const [deadline, setDeadline] = useState("");

  const fetchBatches = async () => {
    try {
      const res = await apiFetch("/mentor/batches");
      const list = Array.isArray(res?.data?.batches) ? res.data.batches : (Array.isArray(res?.data) ? res.data : []);
      if (list.length > 0) {
        setBatchesList(list);
      } else {
        const data = await batchAPI.getBatches();
        if (Array.isArray(data) && data.length > 0) setBatchesList(data);
      }
    } catch {}
  };

  const fetchMaterials = async () => {
    try {
      const res = await apiFetch("/mentor/study-materials");
      const shared = await getSharedLearningContent([]);
      let dbMaterials = (res && res.data && Array.isArray(res.data)) ? res.data : [];

      const mappedShared = shared.map(s => ({
        id: s.id,
        title: s.title,
        description: s.description,
        batch: s.batch_name || s.data?.batch || "All Batches",
        category: s.data?.type || "Document",
        date: "Recently Added",
        file_url: s.data?.url !== '#' ? s.data?.url : null,
        link: s.data?.url !== '#' ? s.data?.url : null,
        downloads: 0,
      }));

      const existingIds = new Set(dbMaterials.map(m => String(m.id)));
      const combined = [...dbMaterials, ...mappedShared.filter(s => !existingIds.has(String(s.id)))];

      if (combined.length > 0) {
        setMaterials(combined);
      }
    } catch (err) {
      console.warn("[StudyMaterial] load error:", err);
    }
  };

  useEffect(() => {
    fetchMaterials();
    fetchBatches();
    const handleUpdate = () => fetchMaterials();
    window.addEventListener(EVENTS.LEARNING_UPDATED, handleUpdate);
    window.addEventListener(EVENTS.BATCH_UPDATED, fetchBatches);
    return () => {
      window.removeEventListener(EVENTS.LEARNING_UPDATED, handleUpdate);
      window.removeEventListener(EVENTS.BATCH_UPDATED, fetchBatches);
    };
  }, []);

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setIsSubmitting(true);

    const token = sessionStorage.getItem("token") || sessionStorage.getItem("authToken") || "";
    let uploadedUrl = resourceLink || "";

    try {
      if (selectedFile) {
        const formData = new FormData();
        formData.append("title", title);
        formData.append("description", description || "");
        formData.append("subject", category || "General");
        formData.append("batch", batch);
        formData.append("type", category);
        formData.append("link", resourceLink || "");
        formData.append("deadline", deadline || "");
        formData.append("file", selectedFile);

        const res = await fetch(`${getApiBaseUrl()}/mentor/materials`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        });
        const json = await res.json();
        if (json && json.data) {
          uploadedUrl = json.data.file_url || json.data.link || uploadedUrl;
        }
      } else {
        await apiFetch("/mentor/materials", {
          method: "POST",
          body: JSON.stringify({
            title,
            description,
            subject: category || "General",
            batch,
            type: category,
            link: resourceLink,
            deadline: deadline || "",
          }),
        });
      }

      await addSharedLearningContent({
        title,
        description,
        batch,
        type: category,
        deadline,
        url: uploadedUrl,
      });

      window.dispatchEvent(new CustomEvent(EVENTS.LEARNING_UPDATED));
      fetchMaterials();
    } catch (err) {
      console.warn("Upload fallback local:", err);
    }

    setIsSubmitting(false);
    setUploadSuccess(true);
    setTimeout(() => {
      setUploadSuccess(false);
      setIsModalOpen(false);
      setTitle("");
      setDescription("");
      setSelectedFile(null);
      setResourceLink("");
    }, 1200);
  };

  const resolveUrl = (rawUrl) => {
    if (!rawUrl || rawUrl === "#") return null;
    if (
      rawUrl.startsWith("http://") ||
      rawUrl.startsWith("https://") ||
      rawUrl.startsWith("blob:") ||
      rawUrl.startsWith("data:")
    ) {
      return rawUrl;
    }
    const normalizedPath = rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`;
    const apiBase = getApiBaseUrl();
    const origin = apiBase.startsWith("http") ? new URL(apiBase).origin : window.location.origin;
    const backendHost = (origin.includes(":5173") || origin.includes(":3000")) ? "http://localhost:5000" : origin;
    return `${backendHost}${normalizedPath}`;
  };

  const handleDeleteMaterial = async (id, title) => {
    if (!window.confirm(`Are you sure you want to remove "${title || "this resource"}"?`)) return;
    try {
      await apiFetch(`/mentor/materials/${id}`, { method: "DELETE" });
      window.dispatchEvent(new CustomEvent(EVENTS.LEARNING_UPDATED));
      fetchMaterials();
    } catch (err) {
      console.warn("Delete error:", err);
      setMaterials(prev => prev.filter(m => String(m.id) !== String(id)));
    }
  };

  const getResourceMeta = (m) => {
    const rawType = (m.type || m.category || "Document").toLowerCase();
    if (rawType.includes("pdf")) {
      return { icon: <FileText size={18} />, boxClass: "pdf", tagClass: "tag-pdf", label: "PDF Guide" };
    }
    if (rawType.includes("video") || rawType.includes("lecture") || rawType.includes("yt") || rawType.includes("youtube")) {
      return { icon: <Video size={18} />, boxClass: "video", tagClass: "tag-video", label: "Video Lecture" };
    }
    if (rawType.includes("link") || rawType.includes("url") || rawType.includes("web")) {
      return { icon: <ExternalLink size={18} />, boxClass: "link", tagClass: "tag-link", label: "Web Link" };
    }
    return { icon: <BookOpen size={18} />, boxClass: "doc", tagClass: "tag-doc", label: m.type || m.category || "Document" };
  };

  const formatDisplayDate = (m) => {
    if (m.created_at) {
      return formatLocalDate(m.created_at, m.date || "Today");
    }
    return m.date || "Today";
  };

  const uniqueBatches = useMemo(() => {
    const set = new Set();
    materials.forEach(m => {
      if (m.batch && m.batch !== "All Batches") set.add(m.batch);
    });
    batchesList.forEach(b => {
      const name = b.name || b.batch_name;
      if (name && name !== "All Batches") set.add(name);
    });
    return Array.from(set);
  }, [materials, batchesList]);

  const stats = useMemo(() => {
    const totalMaterials = materials.length;
    const totalDownloads = materials.reduce((acc, m) => acc + (Number(m.downloads) || 0), 0);
    const batchesCovered = uniqueBatches.length || (materials.some(m => m.batch === "All Batches") ? 1 : 0);
    return { totalMaterials, totalDownloads, batchesCovered };
  }, [materials, uniqueBatches]);

  const filteredMaterials = useMemo(() => {
    return materials.filter(m => {
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch = !q ||
        (m.title && m.title.toLowerCase().includes(q)) ||
        (m.description && m.description.toLowerCase().includes(q));

      const matchesBatch = selectedBatchFilter === "all" ||
        m.batch === selectedBatchFilter ||
        (selectedBatchFilter === "All Batches" && (!m.batch || m.batch === "All Batches"));

      const rawType = (m.type || m.category || "Document").toLowerCase();
      const matchesType = selectedTypeFilter === "all" || rawType.includes(selectedTypeFilter.toLowerCase());

      return matchesSearch && matchesBatch && matchesType;
    });
  }, [materials, searchQuery, selectedBatchFilter, selectedTypeFilter]);

  const hasActiveFilters = searchQuery.trim() !== "" || selectedBatchFilter !== "all" || selectedTypeFilter !== "all";

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedBatchFilter("all");
    setSelectedTypeFilter("all");
  };

  return (
    <div className="mentor-studymaterial-container">
      {/* Header */}
      <div className="mentor-page-header-sm">
        <div>
          <h2 className="mentor-page-title">
            <BookOpenCheck size={20} color="#4f46e5" />
            <span>Study Material & Resources</span>
          </h2>
          <p className="mentor-page-subtitle">Upload reference guides, cheat sheets, and curriculum materials for your students</p>
        </div>
        <button className="mentor-btn-primary" onClick={() => setIsModalOpen(true)}>
          <Plus size={16} />
          <span>Upload New Study Material</span>
        </button>
      </div>

      {/* Metric Summary Cards */}
      <div className="mentor-sm-stats-grid">
        <div className="mentor-sm-stat-card">
          <div className="mentor-sm-stat-icon-wrap mentor-sm-stat-icon-indigo">
            <BookOpen size={22} />
          </div>
          <div className="mentor-sm-stat-info">
            <span className="mentor-sm-stat-value">{stats.totalMaterials}</span>
            <span className="mentor-sm-stat-label">Total Resources</span>
          </div>
        </div>

        <div className="mentor-sm-stat-card">
          <div className="mentor-sm-stat-icon-wrap mentor-sm-stat-icon-emerald">
            <Layers size={22} />
          </div>
          <div className="mentor-sm-stat-info">
            <span className="mentor-sm-stat-value">{stats.batchesCovered}</span>
            <span className="mentor-sm-stat-label">Batches Covered</span>
          </div>
        </div>

        <div className="mentor-sm-stat-card">
          <div className="mentor-sm-stat-icon-wrap mentor-sm-stat-icon-violet">
            <DownloadCloud size={22} />
          </div>
          <div className="mentor-sm-stat-info">
            <span className="mentor-sm-stat-value">{stats.totalDownloads}</span>
            <span className="mentor-sm-stat-label">Total Downloads</span>
          </div>
        </div>
      </div>

      {/* Materials Table Card */}
      <div className="mentor-table-card">
        {/* Filter & Search Toolbar */}
        <div className="mentor-table-toolbar">
          <div className="mentor-toolbar-left">
            <div className="mentor-search-wrap">
              <Search size={16} className="mentor-search-icon" />
              <input
                type="text"
                placeholder="Search by title or description..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="mentor-search-input"
              />
            </div>

            <select
              value={selectedBatchFilter}
              onChange={(e) => setSelectedBatchFilter(e.target.value)}
              className="mentor-filter-select"
            >
              <option value="all">All Batches</option>
              {uniqueBatches.map(b => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>

            <select
              value={selectedTypeFilter}
              onChange={(e) => setSelectedTypeFilter(e.target.value)}
              className="mentor-filter-select"
            >
              <option value="all">All Resource Types</option>
              <option value="pdf">PDF Guide</option>
              <option value="doc">Document</option>
              <option value="video">Video Lecture</option>
              <option value="link">Web Link</option>
              <option value="cheat">Cheat Sheet</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mentor-btn-reset-filters"
                title="Reset filters"
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="mentor-toolbar-right">
            <span className="mentor-showing-count">
              Showing <strong>{filteredMaterials.length}</strong> of {materials.length} resources
            </span>
          </div>
        </div>

        <div className="mentor-table-responsive">
          <table className="mentor-table">
            <thead>
              <tr>
                <th>Resource Title</th>
                <th>Target Batch</th>
                <th>Type</th>
                <th>Uploaded Date</th>
                <th>Downloads</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredMaterials.length === 0 ? (
                <tr>
                  <td colSpan="6" className="mentor-empty-materials-cell">
                    <BookOpen size={36} className="mentor-empty-icon" />
                    <p className="mentor-empty-title">
                      {hasActiveFilters ? "No matching study materials found" : "No study materials uploaded yet."}
                    </p>
                    <p className="mentor-empty-subtitle">
                      {hasActiveFilters
                        ? "Try adjusting your search query or clear your active filters."
                        : "Click 'Upload New Study Material' above to publish resources for your students."}
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="mentor-btn-reset-filters"
                        style={{ marginTop: "12px", display: "inline-flex" }}
                      >
                        <RotateCcw size={13} />
                        <span>Clear All Filters</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredMaterials.map((m) => {
                  const targetUrl = resolveUrl(m.file_url || m.link) || m.file_url || m.link || "#";
                  const meta = getResourceMeta(m);
                  const isLinkOnly = targetUrl.startsWith("http") && !targetUrl.match(/\.(pdf|doc|docx|ppt|pptx|zip|rar)$/i);

                  return (
                    <tr key={m.id}>
                      <td className="mentor-material-title">
                        <div className="mentor-material-info-cell">
                          <div className={`mentor-material-icon-box ${meta.boxClass}`}>
                            {meta.icon}
                          </div>
                          <div className="mentor-material-text-wrap">
                            <span className="mentor-material-title-text">{m.title}</span>
                            {m.description ? (
                              <span className="mentor-material-desc-text" title={m.description}>
                                {m.description}
                              </span>
                            ) : (
                              <span style={{ fontSize: "11px", color: "#94a3b8" }}>No description provided</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="mentor-material-batch">
                        <span className={`mentor-batch-pill ${(!m.batch || m.batch === "All Batches") ? "all-batches" : ""}`}>
                          <Users size={12} />
                          <span>{m.batch || "All Batches"}</span>
                        </span>
                      </td>
                      <td>
                        <span className={`mentor-type-pill ${meta.tagClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="mentor-material-date">
                        <span className="mentor-date-text">
                          <Calendar size={13} color="#94a3b8" />
                          <span>{formatDisplayDate(m)}</span>
                        </span>
                      </td>
                      <td className="mentor-material-downloads">
                        <span className="mentor-downloads-chip">
                          <DownloadCloud size={13} color="#64748b" />
                          <span>{m.downloads || 0}</span>
                        </span>
                      </td>
                      <td className="mentor-actions-cell">
                        <div className="mentor-actions-row">
                          {targetUrl !== "#" ? (
                            <a
                              href={targetUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              download={!isLinkOnly}
                              className="mentor-btn-action-primary"
                            >
                              {isLinkOnly ? <ExternalLink size={13} /> : <Download size={13} />}
                              <span>{isLinkOnly ? "Open" : "Download"}</span>
                            </a>
                          ) : (
                            <span style={{ color: "#94a3b8", fontSize: "12px", padding: "6px 10px" }}>N/A</span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteMaterial(m.id, m.title)}
                            className="mentor-btn-delete-row"
                            title="Remove study material"
                          >
                            <Trash2 size={15} />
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

      {/* Modal Popup */}
      {isModalOpen && createPortal(
        <div className="mentor-modal-overlay">
          <div className="mentor-modal-container">
            {/* Modal Header */}
            <div className="mentor-modal-top">
              <div className="mentor-modal-title-wrap" style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1 }}>
                <div className="mentor-modal-icon-wrap" style={{ flexShrink: 0 }}>
                  <BookOpen size={20} color="#4f46e5" />
                </div>
                <div>
                  <h3 className="mentor-modal-heading" style={{ margin: '0 0 3px 0', fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>
                    Upload Learning Content
                  </h3>
                  <p className="mentor-modal-subtext" style={{ margin: 0, fontSize: '13px', color: '#64748b', lineHeight: 1.4 }}>
                    Publish videos, documents, web links, or study notes for student batches.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="mentor-modal-close-btn"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Content */}
            <div className="mentor-modal-body">
              {uploadSuccess ? (
                <div className="mentor-success-wrap">
                  <CheckCircle2 size={48} color="#10b981" className="mentor-success-icon" />
                  <h4 className="mentor-success-title">Content Added Successfully!</h4>
                  <p className="mentor-success-subtext">The resource is now available to selected student batches.</p>
                </div>
              ) : (
                <form onSubmit={handleUploadSubmit} className="mentor-form-flex">
                  {/* Content Title */}
                  <div>
                    <label className="mentor-form-label">
                      Content Title *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Node.js Event Loop & Async Architecture"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="mentor-input-text"
                    />
                  </div>

                  {/* Description (Optional) */}
                  <div>
                    <label className="mentor-form-label">
                      Description (Optional)
                    </label>
                    <textarea
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Enter brief details or instructions for students..."
                      className="mentor-textarea"
                    />
                  </div>

                  {/* Resource Type & Target Batch Row */}
                  <div className="mentor-grid-2">
                    <div>
                      <label className="mentor-form-label">
                        Resource Type
                      </label>
                      <CustomSelect
                        value={category}
                        options={[
                          { value: "PDF Guide", label: "PDF Guide" },
                          { value: "Document", label: "Document" },
                          { value: "Video Lecture", label: "Video Lecture" },
                          { value: "Web Link / URL", label: "Web Link / URL" },
                          { value: "Cheat Sheet", label: "Cheat Sheet" },
                        ]}
                        onChange={(val) => setCategory(val)}
                        placeholder="Select type..."
                      />
                    </div>

                    <div>
                      <label className="mentor-form-label">
                        Target Batch / Batch
                      </label>
                      <CustomSelect
                        value={batch}
                        options={[
                          { value: "All Batches", label: "All Batches" },
                          ...batchesList.map(b => ({ value: b.name, label: b.name })),
                          { value: "CSE 2026 Alpha Batch", label: "CSE 2026 Alpha Batch" },
                          { value: "Fullstack React & Node Track", label: "Fullstack React & Node Track" },
                          { value: "Data Science & AI/ML 2025", label: "Data Science & AI/ML 2025" },
                        ]}
                        onChange={(val) => setBatch(val)}
                        placeholder="Select batch..."
                      />
                    </div>
                  </div>

                  {/* Side-by-Side Upload Document & Resource Link Row */}
                  <div className="mentor-grid-2">
                    {/* Upload Document / File */}
                    <div>
                      <label className="mentor-form-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>Upload Document / File</span>
                        <span style={{ fontSize: '11px', fontWeight: 500, color: '#64748b' }}>(PDF, PPT)</span>
                      </label>
                      <div className="mentor-file-input-box">
                        <input
                          type="file"
                          accept=".pdf,.ppt,.pptx"
                          onChange={(e) => {
                            const file = e.target.files[0];
                            if (file) {
                              const ext = file.name.split('.').pop().toLowerCase();
                              if (!['pdf', 'ppt', 'pptx'].includes(ext)) {
                                alert("Only PDF and PPT/PPTX files are allowed!");
                                e.target.value = "";
                                setSelectedFile(null);
                                return;
                              }
                              setSelectedFile(file);
                            } else {
                              setSelectedFile(null);
                            }
                          }}
                          className="mentor-file-input"
                        />
                      </div>
                    </div>

                    {/* Resource Link / URL */}
                    <div>
                      <label className="mentor-form-label">
                        Resource Link / URL
                      </label>
                      <input
                        type="url"
                        value={resourceLink}
                        onChange={(e) => setResourceLink(e.target.value)}
                        placeholder="e.g. https://drive.google.com/... (Optional)"
                        className="mentor-input-text"
                      />
                    </div>
                  </div>

                  {/* Task Deadline / Due Date (Optional) */}
                  <div>
                    <label className="mentor-form-label">
                      Task Deadline / Due Date (Optional)
                    </label>
                    <input
                      type="date"
                      value={deadline}
                      onChange={(e) => setDeadline(e.target.value)}
                      className="mentor-input-text"
                    />
                  </div>

                  {/* Modal Footer Actions */}
                  <div className="mentor-modal-footer">
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="mentor-btn-cancel-modal"
                      disabled={isSubmitting}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="mentor-btn-submit-modal"
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? "Uploading..." : "Publish Resource"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
