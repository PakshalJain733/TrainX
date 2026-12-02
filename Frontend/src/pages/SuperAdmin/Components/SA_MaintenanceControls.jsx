import React, { useState, useEffect } from "react";
import ReactDOM from "react-dom";
import { SlidersHorizontal, Power, CheckCircle2, AlertTriangle, Wrench, Sparkles, RefreshCw, Search, Edit3, Code, Users, CalendarCheck, Eye, Shield, X, MessageSquare, Lock, ArrowRight, Info, Building2, LayoutDashboard } from "lucide-react";
import { useSystemMaintenance } from "../../../context/SystemMaintenanceContext";
import CustomSelect from "../../../components/ui/CustomSelect";
import { collegeAPI } from "../../../services/api";
import "../Styles/SA_MaintenanceControls.css";

/* ── Interactive Modal Component for Editing Notice ─────────────────── */
function EditNoticeModal({ moduleData, onClose, onSave }) {
  const [message, setMessage] = useState(moduleData.message || "");

  const quickTemplates = [
    "Scheduled Database Maintenance in progress until 04:00 AM UTC.",
    "System API & Security Upgrades undergoing routine maintenance.",
    "AI Evaluation Model recalibration in progress. Returning shortly.",
    "Platform performance optimization & server updates active."
  ];

  if (!moduleData) return null;

  return ReactDOM.createPortal(
    <div className="mc-modal-overlay" onClick={onClose}>
      <div className="mc-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="mc-modal-header">
          <div className="mc-modal-title">
            <Edit3 size={18} className="mc-modal-title-icon" />
            <span>Customize Maintenance Message</span>
          </div>
          <button
            onClick={onClose}
            className="mc-modal-close-btn"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mc-modal-body">
          <div className="mc-modal-module-card">
            <div className="mc-modal-module-icon">
              <SlidersHorizontal size={18} />
            </div>
            <div>
              <div className="mc-modal-module-title">{moduleData.name}</div>
              <div className="mc-modal-module-sub">{moduleData.category} • Target Role: {moduleData.role}</div>
            </div>
          </div>

          <div>
            <label className="mc-modal-label">
              Notice Message Shown To Users:
            </label>
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Enter custom notice message..."
              className="mc-modal-textarea"
            />
          </div>

          <div>
            <label className="mc-modal-sublabel">Quick Notice Templates:</label>
            <div className="mc-template-chips">
              {quickTemplates.map((tmpl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setMessage(tmpl)}
                  className="mc-template-chip"
                >
                  + {tmpl.split(' ')[0]} {tmpl.split(' ')[1]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mc-modal-footer">
          <button
            type="button"
            onClick={onClose}
            className="mc-modal-cancel-btn"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(moduleData.key, message)}
            className="sa-btn-primary"
          >
            <span>Save Notice Message</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ── Interactive Modal Component for Live Screen Preview ─────────── */
function LivePreviewModal({ moduleData, onClose }) {
  if (!moduleData) return null;

  return ReactDOM.createPortal(
    <div className="mc-modal-overlay" onClick={onClose}>
      <div className="mc-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="mc-modal-header">
          <div className="mc-modal-title">
            <Eye size={18} className="mc-modal-title-icon" />
            <span>Simulated User Maintenance Screen</span>
          </div>
          <button
            onClick={onClose}
            className="mc-modal-close-btn"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mc-modal-body">
          <div className="mc-preview-screen-card">
            <div className="mc-preview-lock-icon">
              <Lock size={24} />
            </div>
            <div>
              <span className="mc-preview-badge">
                Under Scheduled Maintenance
              </span>
              <h3 className="mc-preview-name">{moduleData.name}</h3>
              <p className="mc-preview-msg">
                "{moduleData.message}"
              </p>
            </div>
            <div className="mc-preview-target">
              <Info size={13} className="mc-preview-target-icon" />
              <span>Target Role Restricted: <strong>{moduleData.role}</strong></span>
            </div>
          </div>
        </div>

        <div className="mc-modal-footer">
          <button
            type="button"
            onClick={onClose}
            className="sa-btn-primary"
          >
            <span>Close Preview</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function MaintenanceControls() {
  const {
    config,
    toggleModule,
    toggleModuleEnabled,
    updateModuleMessage,
    toggleGlobalEmergencyMode,
    turnAllModulesOn,
  } = useSystemMaintenance();
  const [collegesList, setCollegesList] = useState([
    { id: "all", name: "All Partner Colleges (Global System Default)" },
  ]);
  const [selectedCollege, setSelectedCollege] = useState("all");

  const [activeCategory, setActiveCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all"); // "all" | "on" | "off"
  const [searchQuery, setSearchQuery] = useState("");
  const [editingModule, setEditingModule] = useState(null);
  const [previewModule, setPreviewModule] = useState(null);

  useEffect(() => {
    collegeAPI.getColleges()
      .then((data) => {
        const list = Array.isArray(data) ? data : (data?.data || []);
        if (Array.isArray(list) && list.length > 0) {
          setCollegesList([
            { id: "all", name: "All Partner Colleges (Global System Default)" },
            ...list.map((c) => ({
              id: String(c.id || c.code),
              name: c.name || c.college_name || "Partner College",
            })),
          ]);
        }
      })
      .catch((err) => console.error("Error fetching colleges:", err));
  }, []);


  const selectedCollegeObj = collegesList.find(c => c.id === selectedCollege) || collegesList[0];

  const modulesList = Object.values(config.modules);

  const filteredModules = modulesList.filter((mod) => {
    const isEnabled = mod.enabled !== false;
    const isModActive = isEnabled && mod.active && !config.globalEmergencyMode;
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "on" && isModActive) ||
      (statusFilter === "off" && !isModActive);
    const matchesSearch =
      mod.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      mod.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      mod.role.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory =
      activeCategory === "all" || mod.category === activeCategory;
    return matchesStatus && matchesSearch && matchesCategory;
  });

  const totalModules = modulesList.length;
  const activeCount = modulesList.filter((m) => m.enabled !== false && m.active && !config.globalEmergencyMode).length;
  const maintenanceCount = totalModules - activeCount;
  const uspCount = modulesList.filter((m) => m.isUSP).length;

  const getCategoryIcon = (category) => {
    switch (category) {
      case "Auth & Security":
        return Shield;
      case "Student Features":
        return Code;
      case "Mentor Features":
        return Users;
      case "Trainer Features":
        return LayoutDashboard;
      case "Coordinator Features":
        return CalendarCheck;
      case "College Admin":
        return SlidersHorizontal;
      default:
        return SlidersHorizontal;
    }
  };

  const handleSaveMessage = (key, msg) => {
    updateModuleMessage(key, msg);
    setEditingModule(null);
  };

  const categories = [
    { id: "all", label: "All Sub-Features", count: totalModules },
    { id: "Auth & Security", label: "Auth & Security", count: modulesList.filter(m => m.category === "Auth & Security").length },
    { id: "Student Features", label: "Student Portal", count: modulesList.filter(m => m.category === "Student Features").length },
    { id: "Mentor Features", label: "Mentor Workspace", count: modulesList.filter(m => m.category === "Mentor Features").length },
    { id: "Trainer Features", label: "Trainer Portal", count: modulesList.filter(m => m.category === "Trainer Features").length },
    { id: "Coordinator Features", label: "Coordinator Faculty", count: modulesList.filter(m => m.category === "Coordinator Features").length },
    { id: "College Admin", label: "College Admin", count: modulesList.filter(m => m.category === "College Admin").length },
    { id: "Super Admin", label: "Super Admin", count: modulesList.filter(m => m.category === "Super Admin").length },
  ];

  return (
    <div className="maintenancecontrols-page-wrap">
      {/* Page Header */}
      <div className="maintenancecontrols-header-wrap">
        <div>
          <h2 className="maintenancecontrols-header-title">
            <span>Feature Switches &amp; Module Controls</span>
          </h2>
          <p className="maintenancecontrols-header-subtitle">
            Manage deep granular accessibility controls across all platform sub-features for Student, Coordinator, Mentor, and Admin roles
          </p>
        </div>
        <div className="maintenancecontrols-header-actions">
          <button
            type="button"
            onClick={toggleGlobalEmergencyMode}
            className={`maintenancecontrols-btn-emergency ${config.globalEmergencyMode ? 'maintenancecontrols-btn-emergency--on' : ''}`}
          >
            <Power size={15} />
            <span>{config.globalEmergencyMode ? "Emergency Mode ON" : "Emergency Maintenance"}</span>
          </button>
          <button type="button" onClick={turnAllModulesOn} className="sa-btn-primary">
            <RefreshCw size={15} />
            <span>Restore All Systems ON</span>
          </button>
        </div>
      </div>

      {/* Global Emergency Alert Banner if ON */}
      {config.globalEmergencyMode && (
        <div className="maintenancecontrols-emergency-banner">
          <div className="maintenancecontrols-emergency-banner-content">
            <div className="maintenancecontrols-emergency-icon-wrap">
              <AlertTriangle size={20} color="#d97706" className="maintenancecontrols-emergency-icon" />
            </div>
            <p className="maintenancecontrols-emergency-text">
              Emergency Maintenance Mode is currently active. All role dashboards are temporarily redirected to scheduled maintenance screens.
            </p>
          </div>
        </div>
      )}

      {/* Standardized KPI Grid */}
      <div className="sa-kpi-grid">
        <div
          className={`sa-stats-card sa-stats-card--clickable ${statusFilter === 'all' ? 'sa-stats-card--selected' : ''}`}
          onClick={() => setStatusFilter('all')}
          title="Click to view all features"
        >
          <div className="sa-stats-card-header">
            <span className="sa-stats-label">Managed Modules</span>
            <div className="sa-stats-icon-box sa-stats-icon-box--default">
              <SlidersHorizontal size={18} />
            </div>
          </div>
          <div className="sa-stats-card-body">
            <h3 className="sa-stats-val">
              {totalModules} <span className="sa-stats-unit">Systems</span>
            </h3>
            <p className="sa-stats-change">
              <span className="sa-stats-change-text--up">Full feature inventory</span>
            </p>
          </div>
        </div>

        <div
          className={`sa-stats-card sa-stats-card--clickable ${statusFilter === 'on' ? 'sa-stats-card--selected' : ''}`}
          onClick={() => setStatusFilter(statusFilter === 'on' ? 'all' : 'on')}
          title="Click to filter ON (Active) features"
        >
          <div className="sa-stats-card-header">
            <span className="sa-stats-label">Active Online</span>
            <div className="sa-stats-icon-box sa-stats-icon-box--default">
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div className="sa-stats-card-body">
            <h3 className="sa-stats-val sa-stats-val--emerald">
              {activeCount} <span className="sa-stats-unit">Systems</span>
            </h3>
            <p className="sa-stats-change">
              <span className="sa-stats-change-text--up">
                {((activeCount / totalModules) * 100).toFixed(0)}% Operational
              </span>
            </p>
          </div>
        </div>

        <div
          className={`sa-stats-card sa-stats-card--clickable ${statusFilter === 'off' ? 'sa-stats-card--selected' : ''}`}
          onClick={() => setStatusFilter(statusFilter === 'off' ? 'all' : 'off')}
          title="Click to filter OFF (Under Maintenance) features"
        >
          <div className="sa-stats-card-header">
            <span className="sa-stats-label">Under Maintenance</span>
            <div className="sa-stats-icon-box sa-stats-icon-box--default">
              <Wrench size={18} />
            </div>
          </div>
          <div className="sa-stats-card-body">
            <h3 className="sa-stats-val text-amber-600">
              {maintenanceCount} <span className="sa-stats-unit">Systems</span>
            </h3>
            <p className="sa-stats-change">
              <span className="sa-stats-change-text--up">Toggled OFF</span>
            </p>
          </div>
        </div>

        <div className="sa-stats-card">
          <div className="sa-stats-card-header">
            <span className="sa-stats-label">Core USPs</span>
            <div className="sa-stats-icon-box sa-stats-icon-box--default">
              <Sparkles size={18} />
            </div>
          </div>
          <div className="sa-stats-card-body">
            <h3 className="sa-stats-val text-purple-600">
              {uspCount} <span className="sa-stats-unit">Key Features</span>
            </h3>
            <p className="sa-stats-change">
              <span className="sa-stats-change-text--up">AI Roadmaps, Interviews, etc.</span>
            </p>
          </div>
        </div>
      </div>

      {/* Sub-Tab Navigation Bar */}
      <div className="maintenancecontrols-categories-wrap">
        {categories.map((tab) => {
          const isActive = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveCategory(tab.id)}
              className={`maintenancecontrols-category-pill ${isActive ? 'maintenancecontrols-category-pill--active' : ''}`}
            >
              <span>{tab.label}</span>
              <span className="mc-tab-badge">{tab.count}</span>
            </button>
          );
        })}
      </div>

      {/* College Selector & Search Filter Bar */}
      <div className="mc-college-filter-card">
        <div className="mc-college-selector-wrap">
          <div className="mc-college-label-row">
            <Building2 size={18} className="mc-college-icon" />
            <span className="mc-college-label">Institution Scope:</span>
          </div>
          <div className="mc-college-select-box">
            <CustomSelect
              value={selectedCollege}
              onChange={setSelectedCollege}
              options={collegesList.map((c) => ({
                value: c.id,
                label: c.name,
              }))}
            />
          </div>
        </div>

        {/* Live Status Filter Toggle: All / ON / OFF */}
        <div className="mc-status-toggle-group">
          <button
            type="button"
            className={`mc-status-btn ${statusFilter === "all" ? "mc-status-btn--active" : ""}`}
            onClick={() => setStatusFilter("all")}
            title="Show all features"
          >
            <span>All</span>
            <span className="mc-status-btn-count">{totalModules}</span>
          </button>
          <button
            type="button"
            className={`mc-status-btn mc-status-btn--on ${statusFilter === "on" ? "mc-status-btn--active" : ""}`}
            onClick={() => setStatusFilter("on")}
            title="Show only Active (ON) features"
          >
            <span className="mc-status-indicator mc-status-indicator--on"></span>
            <span>ON</span>
            <span className="mc-status-btn-count">{activeCount}</span>
          </button>
          <button
            type="button"
            className={`mc-status-btn mc-status-btn--off ${statusFilter === "off" ? "mc-status-btn--active" : ""}`}
            onClick={() => setStatusFilter("off")}
            title="Show only Toggled OFF (Under Maintenance) features"
          >
            <span className="mc-status-indicator mc-status-indicator--off"></span>
            <span>OFF</span>
            <span className="mc-status-btn-count">{maintenanceCount}</span>
          </button>
        </div>

        <div className="sa-search-wrap dept-search-box mc-search-flex">
          <Search className="sa-search-icon" size={16} />
          <input
            type="text"
            placeholder="Search module or feature name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="sa-search-input"
          />
        </div>
      </div>

      {/* Selected Scope Banner */}
      <div className="mc-college-scope-banner">
        <div className="mc-scope-info">
          <Building2 size={16} className="mc-scope-icon" />
          <span className="mc-scope-title">
            Managing Feature Switch Rules for: <strong>{selectedCollegeObj?.name}</strong>
          </span>
        </div>
        <span className="mc-scope-sub font-mono">
          {selectedCollege === "all"
            ? "Global Default Policy (Applies across all university partner campuses)"
            : `Custom Policy Override active for ${selectedCollegeObj?.name}`}
        </span>
      </div>

      {/* Clean Table Card Layout */}
      <div className="maintenancecontrols-table-card">
        <div className="maintenancecontrols-table-wrap">
          <table className="maintenancecontrols-table">
            <thead>
              <tr className="maintenancecontrols-thead-row">
                <th className="maintenancecontrols-th">Module Details</th>
                <th className="maintenancecontrols-th">Category</th>
                <th className="maintenancecontrols-th">Target Role</th>
                <th className="maintenancecontrols-th">Live Status</th>
                <th className="maintenancecontrols-th-right">Switch Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredModules.map((mod) => {
                const CategoryIcon = getCategoryIcon(mod.category);
                const isEnabled = mod.enabled !== false;
                const isInMaintenance = !mod.active || config.globalEmergencyMode;
                const isCurrentlyActive = isEnabled && !isInMaintenance;

                return (
                  <tr key={mod.key} className="maintenancecontrols-tr">
                    <td className="maintenancecontrols-td">
                      <div className="mc-module-info-wrap">
                        <div className={`mc-module-icon-box ${isCurrentlyActive ? 'mc-module-icon-box--active' : !isEnabled ? 'mc-module-icon-box--disabled' : 'mc-module-icon-box--maintenance'}`}>
                          <CategoryIcon size={18} />
                        </div>
                        <div>
                          <div className="mc-module-title-row">
                            <span>{mod.name}</span>
                            {mod.isUSP && (
                              <span className="mc-usp-badge">
                                USP
                              </span>
                            )}
                          </div>
                          <div className="mc-module-desc">{mod.description}</div>
                        </div>
                      </div>
                    </td>

                    <td className="maintenancecontrols-td">
                      <span className="mc-category-badge">
                        {mod.category}
                      </span>
                    </td>

                    <td className="maintenancecontrols-td">
                      <span className="mc-role-badge">
                        {mod.role}
                      </span>
                    </td>

                    <td className="maintenancecontrols-td">
                      {!isEnabled ? (
                        <span className="mc-status-pill-disabled">
                          <span className="mc-status-dot-disabled"></span> Switched Off
                        </span>
                      ) : isCurrentlyActive ? (
                        <span className="mc-status-pill-online">
                          <span className="mc-status-dot-online"></span> Online
                        </span>
                      ) : (
                        <span className="mc-status-pill-maintenance">
                          <span className="mc-status-dot-maintenance"></span> Maintenance
                        </span>
                      )}
                    </td>

                    <td className="maintenancecontrols-td-right">
                      <div className="mc-switch-actions-group">
                        {/* Toggle 1: Module Enable / Switch Off (not maintenance) */}
                        <div className="mc-dual-toggle-item">
                          <span className="mc-dual-toggle-label">Module</span>
                          <button
                            type="button"
                            onClick={() => toggleModuleEnabled(mod.key)}
                            className={`mc-toggle-slider-btn ${
                              isEnabled
                                ? 'mc-toggle-slider-btn--active'
                                : 'mc-toggle-slider-btn--disabled'
                            }`}
                            title={isEnabled ? "Module Enabled (Click to switch OFF this module)" : "Module Switched Off (Click to Enable)"}
                          >
                            <span className="mc-toggle-track">
                              <span className="mc-toggle-knob" />
                            </span>
                          </button>
                        </div>

                        {/* Toggle 2: Maintenance Mode */}
                        <div className="mc-dual-toggle-item">
                          <span className="mc-dual-toggle-label">Maint.</span>
                          <button
                            type="button"
                            onClick={() => toggleModule(mod.key)}
                            className={`mc-toggle-slider-btn ${
                              !isInMaintenance
                                ? 'mc-toggle-slider-btn--active'
                                : 'mc-toggle-slider-btn--inactive'
                            }`}
                            title={!isInMaintenance ? "Live (Click to put into Maintenance Mode)" : "Under Maintenance (Click to end Maintenance)"}
                          >
                            <span className="mc-toggle-track">
                              <span className="mc-toggle-knob" />
                            </span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => setEditingModule(mod)}
                          className="mc-action-btn mc-action-btn--edit"
                          title="Edit Custom Maintenance Notice Message"
                        >
                          <Edit3 size={15} />
                        </button>

                        <button
                          type="button"
                          onClick={() => setPreviewModule(mod)}
                          className="mc-action-btn mc-action-btn--preview"
                          title="Preview Simulated Live Maintenance Screen"
                        >
                          <Eye size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredModules.length === 0 && (
                <tr>
                  <td colSpan={5} className="mc-empty-state-cell">
                    <SlidersHorizontal size={36} className="mc-empty-state-icon" />
                    <div className="mc-empty-state-title">
                      No feature switches match your filter
                    </div>
                    <div className="mc-empty-state-desc">
                      {statusFilter !== "all"
                        ? `No ${statusFilter === "on" ? "ACTIVE (ON)" : "MAINTENANCE (OFF)"} features found in this view.`
                        : "Try adjusting your search query or category."}
                    </div>
                    {(statusFilter !== "all" || searchQuery || activeCategory !== "all") && (
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter("all");
                          setSearchQuery("");
                          setActiveCategory("all");
                        }}
                        className="mc-empty-state-reset-btn"
                      >
                        Reset All Filters
                      </button>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Notice Modal Portal */}
      {editingModule && (
        <EditNoticeModal
          moduleData={editingModule}
          onClose={() => setEditingModule(null)}
          onSave={handleSaveMessage}
        />
      )}

      {/* Live Preview Modal Portal */}
      {previewModule && (
        <LivePreviewModal
          moduleData={previewModule}
          onClose={() => setPreviewModule(null)}
        />
      )}
    </div>
  );
}
