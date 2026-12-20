import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { Check, Search, BookOpen, FileText, Video, Sparkles, Plus, Trash2, X, Link as LinkIcon, UploadCloud, ExternalLink, Download, Eye, ChevronDown, BookOpenCheck, RefreshCw } from "lucide-react";
import { Badge } from "../../../components/ui/Badge";
import { apiFetch, getApiBaseUrl, getAuthToken } from "../../../utils/api";
import { EVENTS, addSharedLearningContent, getSharedLearningContent } from "../../../utils/sharedStore";
import "../Styles/AD_LearningContent.css";

/* ── Inline dropdown for Admin LearningContent (CSS: AdminLearningContent.css .admin-lc-select-*) ── */
function AdminLcSelect({ value, options = [], onChange, placeholder = 'Select...', icon: Icon, direction }) {
  const [isOpen, setIsOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const ref = useRef(null);
  const safeOptions = Array.isArray(options) ? options : [];
  const selected = safeOptions.find(o => String(o.value) === String(value));

  useEffect(() => {
    const h = e => { if (ref.current && !ref.current.contains(e.target)) setIsOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const handleToggle = () => {
    if (!isOpen && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      if (direction === 'up') {
        setDropUp(true);
      } else if (direction === 'down') {
        setDropUp(false);
      } else {
        const container = ref.current.closest(".modal-body, .modal-dialog, .modal-content, dialog, form");
        let effectiveSpaceBelow = spaceBelow;
        if (container) {
          const cRect = container.getBoundingClientRect();
          effectiveSpaceBelow = Math.min(window.innerHeight, cRect.bottom) - rect.bottom;
        }
        setDropUp(effectiveSpaceBelow < 140 && rect.top > 140);
      }
    }
    setIsOpen(v => !v);
  };

  return (
    <div className={`admin-lc-select-wrap${isOpen ? ' admin-lc-select-wrap--open' : ''}`} ref={ref}>
      <button type="button" onClick={handleToggle} className={`admin-lc-select-trigger${isOpen ? ' admin-lc-select-trigger--open' : ''}`}>
        {Icon && <Icon className="admin-lc-select-icon" />}
        <span className="admin-lc-select-text">{selected ? selected.label : <span style={{color:'#94a3b8'}}>{placeholder}</span>}</span>
        <ChevronDown className={`admin-lc-select-arrow${isOpen ? ' admin-lc-select-arrow--rotate' : ''}`} />
      </button>
      {isOpen && (
        <div className={`admin-lc-select-dropdown${dropUp ? ' admin-lc-select-dropdown--up' : ''}`}>
          {safeOptions.map(opt => {
            const isSel = String(opt.value) === String(value);
            return (
              <div key={opt.value} onClick={() => { onChange(opt.value); setIsOpen(false); }} className={`admin-lc-select-option${isSel ? ' admin-lc-select-option--selected' : ''}`}>
                <span className="admin-lc-select-option-label">{opt.label}</span>
                {isSel && <Check className="admin-lc-select-check" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminLearningContent() {
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("All resources");
  const [showForm, setShowForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newType, setNewType] = useState("Document");
  const [newBatch, setNewBatch] = useState("All Batches");
  const [selectedFile, setSelectedFile] = useState(null);
  const [resourceLink, setResourceLink] = useState("");
  const [viewingDocument, setViewingDocument] = useState(null);
  const [blobDocUrl, setBlobDocUrl] = useState(null);
  const [blobLoading, setBlobLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!viewingDocument?.url) {
      setBlobDocUrl(null);
      setBlobLoading(false);
      return;
    }

    const url = viewingDocument.url;
    const isOfficeDoc = /\.(doc|docx|ppt|pptx|xls|xlsx)($|\?)/i.test(url);
    const isTextDoc = /\.txt($|\?)/i.test(url);
    const isPdfDoc = /\.pdf($|\?)/i.test(url);
    const isInlineBlobCandidate = !isOfficeDoc && (isPdfDoc || isTextDoc || String(viewingDocument.type || "").toLowerCase() === "document");

    if (isInlineBlobCandidate && url.startsWith("http")) {
      setBlobLoading(true);
      fetch(url)
        .then((res) => {
          if (!res.ok) throw new Error("HTTP error " + res.status);
          return res.blob();
        })
        .then((blob) => {
          if (!active) return;
          if (!isPdfDoc && !isTextDoc && blob.type && !blob.type.includes("pdf") && !blob.type.startsWith("text/") && !blob.type.startsWith("image/")) {
            setBlobDocUrl(null);
            setBlobLoading(false);
            return;
          }
          const mimeType = isPdfDoc
            ? "application/pdf"
            : isTextDoc
            ? "text/plain"
            : blob.type || "application/pdf";
          const newBlobUrl = URL.createObjectURL(new Blob([blob], { type: mimeType }));
          setBlobDocUrl(newBlobUrl);
          setBlobLoading(false);
        })
        .catch((err) => {
          if (!active) return;
          console.warn("[AD_LearningContent] Direct blob fetch failed, falling back to embedded viewer:", err.message);
          setBlobDocUrl(null);
          setBlobLoading(false);
        });
    } else {
      setBlobDocUrl(null);
      setBlobLoading(false);
    }

    return () => {
      active = false;
      if (blobDocUrl) {
        URL.revokeObjectURL(blobDocUrl);
      }
    };
  }, [viewingDocument?.url]);

  const isLocalOfficeDoc = useMemo(() => {
    if (!viewingDocument?.url) return false;
    const url = viewingDocument.url;
    const isOffice = /\.(doc|docx|ppt|pptx|xls|xlsx)($|\?)/i.test(url);
    return isOffice && (!url.startsWith("http") || url.includes("localhost") || url.includes("127.0.0.1"));
  }, [viewingDocument]);

  const effectiveDocSrc = useMemo(() => {
    if (!viewingDocument) return "";
    if (blobDocUrl) return blobDocUrl;

    const url = viewingDocument.url;
    if (
      url.startsWith("http") &&
      !url.includes("localhost") &&
      !url.includes("127.0.0.1") &&
      url.match(/\.(pdf|doc|docx|ppt|pptx|xls|xlsx)($|\?)/i)
    ) {
      return `https://docs.google.com/viewer?url=${encodeURIComponent(url)}&embedded=true`;
    }
    return url;
  }, [viewingDocument, blobDocUrl]);

  const [batchesList, setBatchesList] = useState([]);

  const loadResources = async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/mentor/materials");
      let fetched = [];
      if (res && res.data && Array.isArray(res.data)) {
        fetched = res.data.map(item => ({
          id: item.id,
          title: item.title,
          description: item.description,
          category: item.batch || "All Batches",
          subject: item.subject || "General",
          type: item.type || "Document",
          file_url: item.file_url,
          link: item.link,
          file_name: item.file_url && item.file_url !== "#" ? item.file_url.split('/').pop() : null,
          duration: item.type === "Link" ? "Web Link" : "Document",
          status: "Published",
        }));
      }

      const shared = await getSharedLearningContent([]);
      const existingIds = new Set(fetched.map(f => f.id));
      const sharedMapped = shared
        .filter(s => !existingIds.has(s.id))
        .map(s => ({
          id: s.id,
          title: s.title,
          description: s.description || "",
          category: s.batch_name || s.data?.batch || "All Batches",
          subject: s.data?.subject || "General",
          type: s.data?.type || "Document",
          file_url: s.data?.url || null,
          link: s.data?.url || null,
          file_name: null,
          duration: s.data?.type === "Link" ? "Web Link" : "Document",
          status: "Published",
        }));

      setResources([...fetched, ...sharedMapped]);
    } catch (err) {
      console.error("Failed to load study materials:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchBatches = () => {
    apiFetch("/batches")
      .then((res) => {
        if (res && res.data && Array.isArray(res.data)) {
          setBatchesList(res.data);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadResources();
    fetchBatches();

    const handleLearningUpdate = () => loadResources();
    const handleBatchUpdate = () => fetchBatches();

    window.addEventListener(EVENTS.LEARNING_UPDATED, handleLearningUpdate);
    window.addEventListener(EVENTS.BATCH_UPDATED, handleBatchUpdate);
    return () => {
      window.removeEventListener(EVENTS.LEARNING_UPDATED, handleLearningUpdate);
      window.removeEventListener(EVENTS.BATCH_UPDATED, handleBatchUpdate);
    };
  }, []);

  const categories = useMemo(() => {
    const names = batchesList.map((b) => b.name).filter(Boolean);
    return ["All resources", ...names, "All Batches"];
  }, [batchesList]);

  const handleAdd = async (e) => {
    e.preventDefault();
    const fileUrl = selectedFile ? `/uploads/${selectedFile.name.replace(/[^a-zA-Z0-9.-]/g, '_')}` : null;
    const iconMap = { Video: Video, Document: FileText, Link: ExternalLink, "AI Notes": Sparkles };
    
    const tempEntry = {
      id: Date.now(),
      title: newTitle,
      description: newDescription,
      category: newBatch,
      subject: "General",
      type: newType,
      file_url: fileUrl,
      link: resourceLink,
      file_name: selectedFile ? selectedFile.name : null,
      duration: selectedFile ? `${(selectedFile.size / 1024).toFixed(0)} KB` : (resourceLink ? "Web Link" : "—"),
      status: "Published",
      icon: iconMap[newType] || FileText,
    };

    // Optimistically show new card
    setResources(prev => [tempEntry, ...prev]);

    try {
      const token = getAuthToken() || "";


      let res;

      if (selectedFile) {
        // Send multipart form-data for AWS S3 / disk upload
        const formData = new FormData();
        formData.append("title", newTitle);
        formData.append("description", newDescription || "");
        formData.append("subject", "General");
        formData.append("batch", newBatch);
        formData.append("type", newType);
        formData.append("link", resourceLink || "");
        formData.append("file", selectedFile);

        const response = await fetch(`${getApiBaseUrl()}/mentor/materials`, {
          method: "POST",
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: formData,
        });
        res = await response.json();
      } else {
        res = await apiFetch("/mentor/materials", {
          method: "POST",
          body: JSON.stringify({
            title: newTitle,
            description: newDescription,
            subject: "General",
            batch: newBatch,
            type: newType,
            fileUrl: fileUrl,
            link: resourceLink,
          }),
        });
      }

      if (res && res.success) {
        await loadResources();
        window.dispatchEvent(new CustomEvent(EVENTS.LEARNING_UPDATED));
      } else {
        await addSharedLearningContent({
          title: newTitle,
          description: newDescription,
          batch: newBatch,
          type: newType,
          url: resourceLink || fileUrl || '#',
        });
        window.dispatchEvent(new CustomEvent(EVENTS.LEARNING_UPDATED));
      }
    } catch (err) {
      console.warn("Backend save warning:", err);
    }

    setNewTitle("");
    setNewDescription("");
    setSelectedFile(null);
    setResourceLink("");
    setShowForm(false);
  };

  const handleDelete = async (id) => {
    setResources(prev => prev.filter(r => r.id !== id));
    try {
      await apiFetch(`/mentor/materials/${id}`, { method: "DELETE" });
    } catch (err) {
      console.warn("Backend delete warning:", err);
    }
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

  const getEmbedVideoUrl = (url) => {
    if (!url) return null;
    if (url.includes("youtube.com/watch?v=")) {
      const videoId = url.split("v=")[1]?.split("&")[0];
      return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
    }
    if (url.includes("youtu.be/")) {
      const videoId = url.split("youtu.be/")[1]?.split("?")[0];
      return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
    }
    if (url.includes("vimeo.com/")) {
      const videoId = url.split("vimeo.com/")[1]?.split("?")[0];
      return `https://player.vimeo.com/video/${videoId}?autoplay=1`;
    }
    return url;
  };

  const handleOpenLink = (item) => {
    let targetUrl = resolveUrl(item.link || item.file_url);
    if (!targetUrl) {
      alert("No valid web link found for this item.");
      return;
    }
    if (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://")) {
      targetUrl = `https://${targetUrl}`;
    }
    window.open(targetUrl, "_blank", "noopener,noreferrer");
  };

  const handleOpenVideo = (item) => {
    const videoUrl = resolveUrl(item.link || item.file_url);
    if (!videoUrl) {
      alert("No video source found for this item.");
      return;
    }
    setViewingDocument({
      type: "video",
      title: item.title,
      url: videoUrl,
      originalItem: item,
    });
  };

  const handleViewDocument = (item) => {
    const docUrl = resolveUrl(item.file_url || item.link);
    if (!docUrl) {
      alert("No viewable document file attached to this resource.");
      return;
    }
    setViewingDocument({
      type: "document",
      title: item.title,
      url: docUrl,
      originalItem: item,
    });
  };

  const handleDownloadDocument = (item) => {
    let targetUrl = resolveUrl(item.file_url || item.link);
    if (!targetUrl) {
      alert("No downloadable document file attached to this resource.");
      return;
    }

    const a = document.createElement("a");
    a.href = targetUrl;
    const filename = (item.title || "document").replace(/[^a-zA-Z0-9_\-]/g, "_");
    a.setAttribute("download", filename);
    a.target = "_blank";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const filteredResources = useMemo(() => {
    return resources.filter((item) => {
      const matchesSearch =
        item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.category.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesFilter =
        selectedFilter === "All resources" || item.category === selectedFilter;
      return matchesSearch && matchesFilter;
    });
  }, [resources, searchQuery, selectedFilter]);

  const allTopics = useMemo(() => {
    return Array.from(new Set(resources.map(r => r.subject).filter(Boolean)));
  }, [resources]);

  return (
    <div className="learning-content-page">
      <div className="ui-section-header-AD">
        <div className="ui-section-main-AD">
          <div>
            <h2 className="ui-section-title">
              <BookOpenCheck size={22} className="ui-section-title-icon" />
              <span>Manage Learning Content</span>
            </h2>
            <p className="ui-section-desc">
              Upload and organize videos, documents, and learning resources.
            </p>
          </div>
          <div className="ui-section-action">
            <button onClick={() => setShowForm(!showForm)} className="add-content-btn">
              {showForm ? <X size={16} /> : <Plus size={16} />} {showForm ? "Cancel" : "Add Content"}
            </button>
          </div>
        </div>
      </div>

      {/* Add Content Modal / Flash Screen */}
      {showForm && createPortal(
        <div 
          className="sa-modal-overlay" 
          style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', animation: 'fadeIn 0.2s ease-out' }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowForm(false); }}
        >
          <div 
            className="sa-modal-dialog" 
            style={{ background: '#ffffff', width: '100%', maxWidth: '540px', borderRadius: '16px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: 'calc(100dvh - 32px)' }}
          >
            <div className="sa-modal-header" style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', background: '#ffffff' }}>
              <div className="sa-modal-header-left" style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div className="sa-modal-icon-wrap" style={{ background: '#e0e7ff', color: '#4f46e5', width: '40px', height: '40px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <BookOpen size={20} />
                </div>
                <div>
                  <h2 className="sa-modal-title" style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', margin: '0 0 4px 0' }}>Upload Learning Content</h2>
                  <p className="sa-modal-subtitle" style={{ fontSize: '13px', color: '#64748b', margin: 0, lineHeight: 1.4 }}>Publish videos, documents, web links, or study notes for student batches.</p>
                </div>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setShowForm(false)} title="Close Modal" aria-label="Close Modal">
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleAdd} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div className="sa-modal-body" style={{ overflowY: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="form-group-admin" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>Content Title *</label>
                  <input
                    className="form-input-admin"
                    value={newTitle}
                    onChange={e => setNewTitle(e.target.value)}
                    placeholder="e.g. Node.js Event Loop & Async Architecture"
                    required
                    autoFocus
                  />
                </div>

                <div className="form-group-admin" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>Description (Optional)</label>
                  <textarea
                    className="form-input-admin form-textarea-admin"
                    rows={3}
                    value={newDescription}
                    onChange={e => setNewDescription(e.target.value)}
                    placeholder="Enter brief details or instructions for students..."
                  />
                </div>

                <div className="form-row-2 form-grid-2 mobile-pair-2">
                  <div className="form-group-admin" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>Resource Type</label>
                    <AdminLcSelect
                      value={newType}
                      onChange={setNewType}
                      options={[
                        { value: "Document", label: "Document" },
                        { value: "Video", label: "Video" },
                        { value: "Link", label: "Link" },
                        { value: "AI Notes", label: "AI Notes" }
                      ]}
                    />
                  </div>
                  <div className="form-group-admin" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>Target Batch / Batch</label>
                    <AdminLcSelect
                      value={newBatch}
                      onChange={setNewBatch}
                      options={[
                        { value: "All Batches", label: "All Batches" },
                        ...batchesList.map((b) => ({
                          value: b.name || b.title,
                          label: `${b.name || b.title} (${b.code || b.join_code || b.id})`
                        }))
                      ]}
                    />
                  </div>
                </div>

                {/* Side-by-Side Upload Document & Resource Link inputs */}
                <div className="form-row-2 form-grid-2" style={{ alignItems: 'start' }}>
                  <div className="form-group-admin" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '13px', fontWeight: 600, color: '#334155', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span>Upload Document / File {newType !== "Link" ? "*" : ""}</span>
                      <span style={{ fontSize: '11px', fontWeight: 500, color: '#64748b' }}>(PDF, PPT)</span>
                    </label>
                    <input
                      type="file"
                      accept=".pdf,.ppt,.pptx"
                      className="form-input-admin form-file-input"
                      onChange={e => {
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
                      required={newType !== "Link" && !resourceLink}
                    />
                    {selectedFile && (
                      <span className="form-hint" style={{ color: "#059669", fontWeight: "600", marginTop: "4px", display: "block" }}>
                        ✓ Selected File: {selectedFile.name}
                      </span>
                    )}
                  </div>

                  <div className="form-group-admin" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '13px', fontWeight: 600, color: '#334155', whiteSpace: 'nowrap' }}>
                      Resource Link / URL {newType === "Link" ? "*" : ""}
                    </label>
                    <input
                      type="url"
                      className="form-input-admin"
                      value={resourceLink}
                      onChange={e => setResourceLink(e.target.value)}
                      placeholder="e.g. https://drive.google.com/..."
                      required={newType === "Link"}
                    />
                  </div>
                </div>
              </div>

              <div className="sa-modal-footer" style={{ padding: '16px 24px', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end', gap: '12px', background: '#ffffff' }}>
                <button type="button" className="sa-modal-btn-cancel" onClick={() => setShowForm(false)} style={{ padding: '10px 20px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#ffffff', color: '#0f172a', fontSize: '14px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s ease' }}>
                  Cancel
                </button>
                <button type="submit" className="sa-modal-btn-submit" style={{ padding: '10px 20px', borderRadius: '8px', border: 'none', background: '#3b82f6', color: '#ffffff', fontSize: '14px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s ease' }}>
                  Publish Resource
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Search Bar */}
      <div className="learning-search-card">
        <div className="learning-search-bar">
          <Search size={18} className="learning-search-icon" />
          <input
            type="text"
            className="learning-search-input"
            placeholder="Search content by title or batch..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => setSearchQuery("")}
              title="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Resource Cards Grid or Centered Empty State */}
      {loading ? (
        <div className="learning-empty-card-AD">
          <RefreshCw size={34} style={{ animation: "spin 1s linear infinite", color: "#4f46e5", marginBottom: "14px" }} />
          <h3 className="learning-empty-title">Loading learning content...</h3>
          <p className="learning-empty-desc">Fetching published study guides, lecture notes, and curriculum documentation.</p>
        </div>
      ) : filteredResources.length === 0 ? (
        <div className="learning-empty-card-AD">
          <div className="learning-empty-icon-wrap">
            <BookOpen size={36} color="#4f46e5" />
          </div>
          <h3 className="learning-empty-title">
            {searchQuery ? "No Matching Learning Resources" : "No Learning Resources Uploaded Yet"}
          </h3>
          <p className="learning-empty-desc">
            {searchQuery
              ? `No resources match "${searchQuery}". Try searching with different keywords or clear your query.`
              : "No learning materials or documentation have been published yet. Click \"Upload Learning Content\" above to add lecture notes, guides, or video resources."}
          </p>
          {searchQuery && (
            <button
              type="button"
              className="learning-empty-clear-btn"
              onClick={() => setSearchQuery("")}
            >
              Clear Search
            </button>
          )}
        </div>
      ) : (
        <div className="learning-resources-grid">
          {filteredResources.map((item) => {
            const iconMap = { Video: Video, Document: FileText, Link: ExternalLink, "AI Notes": Sparkles };
            const IconComponent = iconMap[item.type] || FileText;
            const fileName = item.file_name || (item.file_url && item.file_url !== "#" ? item.file_url.split('/').pop() : null);

            const typeLower = (item.type || "").toLowerCase();
            const fileUrl = item.file_url || "";
            const linkUrl = item.link || "";

            const isLink = typeLower.includes("link") || (!fileUrl && linkUrl && !linkUrl.includes("youtube") && !linkUrl.includes("youtu.be") && !linkUrl.includes("vimeo"));
            const isVideo = typeLower.includes("video") || fileUrl.match(/\.(mp4|webm|mov|mkv)$/i) || linkUrl.includes("youtube.com") || linkUrl.includes("youtu.be") || linkUrl.includes("vimeo.com");
            const isDocument = !isLink && !isVideo;

            return (
              <div key={item.id} className="learning-resource-card">
                <div className="learning-card-header-row">
                  <div className="learning-card-title-group">
                    <div className="learning-type-icon-wrap">
                      <IconComponent size={22} />
                    </div>
                    <div className="learning-title-meta-col">
                      <h3 className="learning-card-title">{item.title}</h3>
                      <div className="learning-card-sub-pills">
                        <span className="learning-batch-badge">{item.category}</span>
                        <span className="learning-type-chip">{item.type}</span>
                      </div>
                    </div>
                  </div>
                  <button className="admin-lc-delete-btn" onClick={() => handleDelete(item.id)} title="Delete content">
                    <Trash2 size={15} />
                  </button>
                </div>

                <div className="learning-card-body-box">
                  {item.description && (
                    <p className="learning-card-description-text" style={{ fontSize: "13px", color: "#475569", margin: "0 0 8px 0", lineHeight: "1.4" }}>
                      {item.description}
                    </p>
                  )}
                  <div className="learning-file-info-row">
                    <FileText size={14} className="learning-file-info-icon" />
                    <span className="learning-file-name-text">
                      {fileName ? fileName : (item.link ? item.link : "Study Document Resource")}
                    </span>
                  </div>
                </div>

                <div className="learning-card-footer">
                  {isLink && (
                    <button
                      type="button"
                      className="resource-action-btn resource-btn-link"
                      onClick={() => handleOpenLink(item)}
                    >
                      <ExternalLink size={14} /> Open Link
                    </button>
                  )}

                  {isVideo && (
                    <button
                      type="button"
                      className="resource-action-btn resource-btn-video"
                      onClick={() => handleOpenVideo(item)}
                    >
                      <Video size={14} /> Watch Video
                    </button>
                  )}

                  {isDocument && (
                    <div className="resource-doc-btn-group">
                      <button
                        type="button"
                        className="resource-action-btn resource-btn-view"
                        onClick={() => handleViewDocument(item)}
                      >
                        <Eye size={14} /> View Document
                      </button>
                      <button
                        type="button"
                        className="resource-action-btn resource-btn-download"
                        onClick={() => handleDownloadDocument(item)}
                        title="Download document file"
                      >
                        <Download size={14} />
                      </button>
                    </div>
                  )}

                  <Badge variant="success" className="learning-status-pill">
                    {item.status}
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>
      )}


      {/* Dynamic File & Video Viewer Modal */}
      {viewingDocument && createPortal(
        <div className="lc-viewer-overlay" onClick={(e) => { if (e.target === e.currentTarget) setViewingDocument(null); }}>
          <div className="lc-viewer-modal">
            <div className="lc-viewer-header">
              <div className="lc-viewer-title-group">
                {viewingDocument.type === "video" ? (
                  <div className="lc-viewer-icon-wrap lc-icon--video"><Video size={20} /></div>
                ) : (
                  <div className="lc-viewer-icon-wrap lc-icon--doc"><FileText size={20} /></div>
                )}
                <div>
                  <h3 className="lc-viewer-title">{viewingDocument.title}</h3>
                  <span className="lc-viewer-subtitle">
                    {viewingDocument.type === "video" ? "Interactive Video Player" : "Document & File Viewer"}
                  </span>
                </div>
              </div>

              <div className="lc-viewer-actions">
                <button
                  className="lc-viewer-action-btn"
                  onClick={() => {
                    const target =
                      viewingDocument.type === "video"
                        ? viewingDocument.url
                        : blobDocUrl
                        ? blobDocUrl
                        : effectiveDocSrc.includes("docs.google.com/viewer")
                        ? `https://docs.google.com/viewer?url=${encodeURIComponent(viewingDocument.url)}`
                        : viewingDocument.url;
                    window.open(target, "_blank", "noopener,noreferrer");
                  }}
                >
                  <ExternalLink size={15} /> Open in New Tab
                </button>
                {viewingDocument.type === "document" && (
                  <button
                    className="lc-viewer-action-btn lc-viewer-btn-primary"
                    onClick={() => handleDownloadDocument(viewingDocument.originalItem)}
                  >
                    <Download size={15} /> Download
                  </button>
                )}
                <button className="lc-viewer-close-btn" onClick={() => setViewingDocument(null)}>
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="lc-viewer-body">
              {viewingDocument.type === "video" ? (
                getEmbedVideoUrl(viewingDocument.url) !== viewingDocument.url ? (
                  <iframe
                    src={getEmbedVideoUrl(viewingDocument.url)}
                    title={viewingDocument.title}
                    className="lc-viewer-iframe"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : viewingDocument.url.match(/\.(mp4|webm|ogg|mov)$/i) ? (
                  <video controls autoPlay src={viewingDocument.url} className="lc-viewer-video" />
                ) : (
                  <iframe
                    src={viewingDocument.url}
                    title={viewingDocument.title}
                    className="lc-viewer-iframe"
                    allowFullScreen
                  />
                )
              ) : (
                viewingDocument.url.match(/\.(png|jpg|jpeg|webp|gif|svg)$/i) ? (
                  <div className="lc-viewer-image-wrap">
                    <img src={viewingDocument.url} alt={viewingDocument.title} className="lc-viewer-img" />
                  </div>
                ) : viewingDocument.url.match(/\.(mp4|webm|ogg)$/i) ? (
                  <video controls autoPlay src={viewingDocument.url} className="lc-viewer-video" />
                ) : blobLoading ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#64748b', fontSize: '14px', gap: '8px' }}>
                    <RefreshCw size={18} className="animate-spin" /> Loading document...
                  </div>
                ) : isLocalOfficeDoc ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#475569', textAlign: 'center', padding: '24px', gap: '12px' }}>
                    <FileText size={40} style={{ color: '#2563eb' }} />
                    <div style={{ fontWeight: 700, fontSize: '15px', color: '#0f172a' }}>{viewingDocument.title}</div>
                    <div style={{ fontSize: '13px', color: '#64748b', maxWidth: '420px' }}>
                      Inline browser preview is unavailable for Office files on localhost. Use the Download button above to open the file.
                    </div>
                  </div>
                ) : (
                  <iframe
                    src={effectiveDocSrc}
                    title={viewingDocument.title}
                    className="lc-viewer-iframe"
                  />
                )
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
