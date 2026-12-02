import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Layers, Code2, Search, Plus, Users, Calendar, GraduationCap, Building2, RefreshCw, X, UserCheck, ChevronDown, MoreVertical, Edit2, Trash2, Eye, ShieldCheck, Check, Sparkles } from "lucide-react";
import { batchAPI, collegeAPI, departmentAPI } from '../../../services/api';
import { EVENTS } from '../../../utils/sharedStore';
import "../Styles/SA_Batches.css";

const generateJoinCode = (length = 8) => {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let result = "";
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

import CustomSelect from '../../../components/ui/CustomSelect';
import BatchSchedulePicker from '../../../components/ui/BatchSchedulePicker';

/* ── Inline dropdown for Batches ── */
function BatchSelect(props) {
  return <CustomSelect {...props} />;
}
function StatusBadge({ status }) {
  let modifier = '';
  if (status === 'Active' || status === 'active' || status === 'Verified' || status === 'Available') {
    modifier = 'batch-status--active';
  } else if (status === 'Inactive' || status === 'inactive' || status === 'Disabled') {
    modifier = 'batch-status--inactive';
  } else if (status === 'High' || status === 'In Progress') {
    modifier = 'batch-status--progress';
  } else if (status === 'Busy' || status === 'Medium') {
    modifier = 'batch-status--warning';
  } else if (status === 'Near Completion') {
    modifier = 'batch-status--purple';
  }

  return (
    <span className={`batch-status-badge ${modifier}`}>
      <span className="batch-status-badge-dot"></span>
      {status}
    </span>
  );
}

function ActionDropdown({ onEdit, onDelete, onView, onVerify, customActions = [] }) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, right: 0 });
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  const toggleDropdown = () => {
    if (!open && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom + 4,
        right: window.innerWidth - rect.right,
      });
    }
    setOpen(!open);
  };

  useEffect(() => {
    function handleClickOutside(event) {
      if (
        buttonRef.current && !buttonRef.current.contains(event.target) &&
        menuRef.current && !menuRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    function handleScrollOrResize() {
      if (open && buttonRef.current) {
        const rect = buttonRef.current.getBoundingClientRect();
        setCoords({
          top: rect.bottom + 4,
          right: window.innerWidth - rect.right,
        });
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open]);

  return (
    <div className="action-dropdown-container">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggleDropdown}
        className={`action-dropdown-trigger ${open ? 'open' : ''}`}
        title="Actions"
      >
        <MoreVertical size={16} />
      </button>

      {open && createPortal(
        <div
          ref={menuRef}
          className="action-dropdown-menu action-dropdown-portal"
          style={{
            top: `${coords.top}px`,
            right: `${coords.right}px`,
          }}
        >
          {onView && (
            <button
              type="button"
              onClick={() => { onView(); setOpen(false); }}
              className="action-dropdown-item"
            >
              <Eye className="action-dropdown-icon" />
              <span>View Details</span>
            </button>
          )}

          {onVerify && (
            <button
              type="button"
              onClick={() => { onVerify(); setOpen(false); }}
              className="action-dropdown-item action-dropdown-item--verify"
            >
              <ShieldCheck className="action-dropdown-icon" />
              <span>Verify Access</span>
            </button>
          )}

          {onEdit && (
            <button
              type="button"
              onClick={() => { onEdit(); setOpen(false); }}
              className="action-dropdown-item"
            >
              <Edit2 className="action-dropdown-icon" />
              <span>Edit Record</span>
            </button>
          )}

          {customActions.map((action, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => { action.onClick(); setOpen(false); }}
              className="action-dropdown-item"
            >
              {action.icon && <action.icon className="action-dropdown-icon" />}
              <span>{action.label}</span>
            </button>
          ))}

          {onDelete && (
            <>
              <div className="action-dropdown-divider" />
              <button
                type="button"
                onClick={() => { onDelete(); setOpen(false); }}
                className="action-dropdown-item action-dropdown-item--danger"
              >
                <Trash2 className="action-dropdown-icon" />
                <span>Remove Record</span>
              </button>
            </>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}

export default function Batches() {
  const [batches, setBatches] = useState([]);
  const [colleges, setColleges] = useState([]);
  const [departments, setDepartments] = useState([]);

  // Cascading Filter States
  const [filterCollegeId, setFilterCollegeId] = useState('all');
  const [filterDeptId, setFilterDeptId] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewBatch, setViewBatch] = useState(null);
  const [editBatch, setEditBatch] = useState(null);
  const [deleteBatch, setDeleteBatch] = useState(null);

  // Modal Form Cascading States
  const [modalCollegeId, setModalCollegeId] = useState('');
  const [modalDeptId, setModalDeptId] = useState('');
  const [batchForm, setBatchForm] = useState({
    name: '',
    code: '',
    trainer: '',
    schedule: '',
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [collegesData, deptsData, batchesData] = await Promise.all([
        collegeAPI.getColleges().catch(() => []),
        departmentAPI.getDepartments().catch(() => []),
        batchAPI.getBatches(
          filterCollegeId === 'all' ? null : filterCollegeId,
          filterDeptId === 'all' ? null : filterDeptId
        ).catch(() => []),
      ]);

      setColleges(Array.isArray(collegesData) ? collegesData : []);
      setDepartments(Array.isArray(deptsData) ? deptsData : []);
      setBatches(Array.isArray(batchesData) ? batchesData : []);
    } catch (err) {
      console.warn("API load failed, maintaining fallback state.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const handleBatchUpdate = () => loadData();
    const handleCollegeUpdate = () => loadData();
    window.addEventListener(EVENTS.BATCH_UPDATED, handleBatchUpdate);
    window.addEventListener(EVENTS.COLLEGE_UPDATED, handleCollegeUpdate);
    return () => {
      window.removeEventListener(EVENTS.BATCH_UPDATED, handleBatchUpdate);
      window.removeEventListener(EVENTS.COLLEGE_UPDATED, handleCollegeUpdate);
    };
  }, [filterCollegeId, filterDeptId]);

  const availableFilterDepartments = filterCollegeId === 'all'
    ? departments
    : departments.filter((d) => String(d.collegeId || d.college_id) === String(filterCollegeId));

  const availableModalDepartments = modalCollegeId
    ? departments.filter((d) => String(d.collegeId || d.college_id) === String(modalCollegeId))
    : departments;

  const handleCollegeFilterChange = (e) => {
    const cid = e.target.value;
    setFilterCollegeId(cid);
    setFilterDeptId('all');
  };

  const filteredBatches = batches.filter((b) => {
    const matchesSearch =
      (b.name && b.name.toLowerCase().includes(search.toLowerCase())) ||
      (b.college && b.college.toLowerCase().includes(search.toLowerCase())) ||
      (b.collegeName && b.collegeName.toLowerCase().includes(search.toLowerCase())) ||
      (b.department && b.department.toLowerCase().includes(search.toLowerCase())) ||
      (b.departmentName && b.departmentName.toLowerCase().includes(search.toLowerCase()));

    const matchesCollege =
      filterCollegeId === 'all' ||
      String(b.collegeId) === String(filterCollegeId);

    const matchesDept =
      filterDeptId === 'all' ||
      String(b.departmentId) === String(filterDeptId);

    const isNotInactive = b.status !== "Inactive" && b.status !== "inactive";
    return isNotInactive && matchesSearch && matchesCollege && matchesDept;
  });

  const handleCreateBatch = async (e) => {
    e.preventDefault();
    if (!batchForm.name || !batchForm.code) return;

    const selectedCol = colleges.find((c) => String(c.id) === String(modalCollegeId));
    const selectedDep = departments.find((d) => String(d.id) === String(modalDeptId));

    const newBatch = {
      id: Date.now(),
      name: batchForm.name,
      code: batchForm.code,
      collegeId: modalCollegeId || 1,
      collegeName: selectedCol ? selectedCol.name : 'Apex Institute of Technology',
      departmentId: modalDeptId || 1,
      departmentName: selectedDep ? selectedDep.name : 'Computer Science',
      trainer: batchForm.trainer || 'Prof. Active Trainer',
      schedule: batchForm.schedule || 'Mon, Wed, Fri (10:00 AM)',
      studentsCount: 0,
      completionRate: '0%',
      status: 'Active',
    };

    try {
      const created = await batchAPI.createBatch(newBatch);
      setBatches([created, ...batches]);
      window.dispatchEvent(new CustomEvent(EVENTS.BATCH_UPDATED, { detail: created }));
    } catch (err) {
      setBatches([newBatch, ...batches]);
      window.dispatchEvent(new CustomEvent(EVENTS.BATCH_UPDATED, { detail: newBatch }));
    }

    setIsModalOpen(false);
    setBatchForm({ name: '', code: '', trainer: '', schedule: '' });
    setModalCollegeId('');
    setModalDeptId('');
  };

  const handleDelete = async (id) => {
    setBatches((prev) => prev.filter((b) => String(b.id) !== String(id)));
    try {
      await batchAPI.deleteBatch(id);
    } catch (err) {
      console.error('Failed to mark batch as inactive:', err);
    }
    loadData();
    window.dispatchEvent(new Event(EVENTS.BATCH_UPDATED));
  };

  return (
    <div className="batches-page-wrap">
      {/* Header Bar */}
      <div className="batches-header-wrap">
        <div>
          <h2 className="batches-header-title">
            <span>Training Batches</span>
          </h2>
          <p className="batches-header-subtitle">Monitor batch timelines, completion progress, and assigned mentors</p>
        </div>

        <div className="batches-actions-wrap">
          <button
            onClick={() => setIsModalOpen(true)}
            className="sa-btn-primary"
          >
            <Plus size={16} />
            <span>Create New Batch</span>
          </button>
        </div>
      </div>

      {/* Cascading Filter Bar */}
      <div className="batches-filter-card">
        <div className="sa-search-wrap batches-search-box">
          <Search className="sa-search-icon" size={16} />
          <input
            type="text"
            placeholder="Search batch name, code, or college..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="sa-search-input"
          />
          {search && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => setSearch("")}
              title="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="batches-select-group">
          {/* Select College */}
          <BatchSelect
            icon={Building2}
            value={filterCollegeId}
            wrapperClass="batch-select"
            onChange={(val) => {
              setFilterCollegeId(val);
              setFilterDeptId('all');
            }}
            options={[
              { value: 'all', label: 'All Colleges' },
              ...colleges.map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }))
            ]}
          />

          {/* Select Department */}
          <BatchSelect
            icon={GraduationCap}
            value={filterDeptId}
            wrapperClass="batch-select"
            onChange={(val) => setFilterDeptId(val)}
            options={[
              { value: 'all', label: 'All Departments' },
              ...availableFilterDepartments.map((d) => ({ value: d.id, label: `${d.name} (${d.code})` }))
            ]}
          />
        </div>
      </div>

      {/* Batches Table */}
      <div className="batches-table-card">
        <div className="batches-table-wrap">
          <table className="batches-table">
            <thead>
              <tr className="batches-thead-row">
                <th className="batches-th">Batch Batch</th>
                <th className="batches-th">Institution & Stream</th>
                <th className="batches-th">Assigned Lead Mentor</th>
                <th className="batches-th">Enrolled Students</th>
                <th className="batches-th">Weekly Schedule</th>
                <th className="batches-th">Progress</th>
                <th className="batches-th">Status</th>
                <th className="batches-th-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredBatches.map((b) => (
                <tr key={b.id} className="batches-tr">
                  <td className="batches-td">
                    <div className="batches-batch-title">{b.name}</div>
                    <div className="batches-batch-sub">{b.code || `BTC-${b.id}`}</div>
                  </td>
                  <td className="batches-td">
                    <div className="batches-institution">{b.collegeName || b.college || "Apex Tech"}</div>
                    <div className="batches-dept-tag">{b.departmentName || b.department || "Computer Science"}</div>
                  </td>
                  <td className="batches-td">
                    <div className="batches-trainer-name">
                      <UserCheck className="batches-trainer-icon" />
                      <span>{b.trainer || "Prof. Sharma"}</span>
                    </div>
                  </td>
                  <td className="batches-td">
                    <div className="batches-students-count">
                      <Users size={13} />
                      <span>{b.studentsCount !== undefined && b.studentsCount !== null ? b.studentsCount : (b.students !== undefined ? b.students : 0)}</span>
                    </div>
                  </td>
                  <td className="batches-td">
                    <div className="batches-schedule">
                      <Calendar size={13} />
                      <span>{b.schedule || "Mon - Fri (10 AM)"}</span>
                    </div>
                  </td>
                  <td className="batches-td">
                    <div className="batches-progress-wrap">
                      <div className="batches-progress-bar-bg">
                        <div
                          className="batches-progress-bar-fill"
                          style={{ width: b.completionRate || (b.progressPct !== undefined ? `${b.progressPct}%` : '0%') }}
                        ></div>
                      </div>
                      <span className="batches-progress-text">{b.completionRate || (b.progressPct !== undefined ? `${b.progressPct}%` : '0%')}</span>
                    </div>
                  </td>
                  <td className="batches-td">
                    <StatusBadge status={b.status || "Active"} />
                  </td>
                  <td className="batches-td-right">
                    <ActionDropdown
                      onView={() => setViewBatch(b)}
                      onEdit={() => setEditBatch(b)}
                      onDelete={() => setDeleteBatch(b)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Batch Modal */}
      {isModalOpen && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setIsModalOpen(false); }}>
          <div className="modal-dialog" style={{ width: "95%", maxWidth: "880px" }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--indigo">
                  <Layers size={20} />
                </div>
                <div>
                  <h2 className="modal-title">Create Training Batch</h2>
                  <p className="modal-subtitle">Setup a new batch scoped by college & department.</p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setIsModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateBatch}>
              <div className="modal-body">
                <div className="bsp-split-grid">
                  {/* Left Column: Institution & Batch Details */}
                  <div className="bsp-split-col">
                    {/* College Selection */}
                    <div className="form-group-admin">
                      <label>College Institution *</label>
                      <BatchSelect
                        value={modalCollegeId}
                        options={colleges.map((c) => ({
                          value: c.id,
                          label: `${c.name} (${c.code})`
                        }))}
                        onChange={(val) => {
                          setModalCollegeId(val);
                          setModalDeptId('');
                        }}
                        placeholder="Select College"
                      />
                    </div>

                    {/* Department Selection */}
                    <div className="form-group-admin">
                      <label>Select Academic Department *</label>
                      <BatchSelect
                        value={modalDeptId}
                        disabled={!modalCollegeId && availableModalDepartments.length === 0}
                        options={availableModalDepartments.map((d) => ({
                          value: d.id,
                          label: `${d.name} (${d.code})`
                        }))}
                        onChange={(val) => setModalDeptId(val)}
                        placeholder="Select Department"
                      />
                    </div>

                    <div className="form-row-2 mobile-pair-2">
                      <div className="form-group-admin">
                        <label>Batch Name *</label>
                        <input
                          type="text"
                          required
                          className="form-input-admin"
                          placeholder="e.g. Full Stack 2026 Batch A"
                          value={batchForm.name}
                          onChange={(e) => setBatchForm({ ...batchForm, name: e.target.value })}
                        />
                      </div>
                      <div className="form-group-admin">
                        <label>Batch Code *</label>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', width: '100%' }}>
                          <input
                            type="text"
                            required
                            className="form-input-admin"
                            style={{ flex: 1, minWidth: 0 }}
                            placeholder="e.g. FS-2026-A"
                            value={batchForm.code}
                            onChange={(e) => setBatchForm({ ...batchForm, code: e.target.value.toUpperCase() })}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const generated = generateJoinCode(batchForm.name);
                              setBatchForm({ ...batchForm, code: generated });
                            }}
                            title="Auto-generate or regenerate batch code"
                            style={{
                              display: 'none',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: '42px',
                              height: '42px',
                              flexShrink: 0,
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              backgroundColor: '#f8fafc',
                              color: '#4f46e5',
                              cursor: 'pointer',
                              transition: 'all 0.2s',
                            }}
                          >
                            <RefreshCw size={18} />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="form-group-admin">
                      <label>Assigned Lead Trainer</label>
                      <input
                        type="text"
                        className="form-input-admin"
                        placeholder="e.g. Prof. Vikram Joshi"
                        value={batchForm.trainer}
                        onChange={(e) => setBatchForm({ ...batchForm, trainer: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Right Column: Calendar & Repeat Schedule */}
                  <div className="bsp-split-col">
                    <div className="form-group-admin">
                      <label>Schedule (Select Days &amp; Repeat)</label>
                      <BatchSchedulePicker
                        value={batchForm.schedule}
                        onChange={(val) => setBatchForm({ ...batchForm, schedule: val })}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-modal-cancel"
                  onClick={() => setIsModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-modal-submit">
                  Create Batch
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* View Batch Modal */}
      {viewBatch && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setViewBatch(null); }}>
          <div className="modal-dialog" style={{ maxWidth: "520px" }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--indigo">
                  <Eye size={20} />
                </div>
                <div>
                  <h2 className="modal-title">{viewBatch.name}</h2>
                  <p className="modal-subtitle">Batch Code: <strong className="sa-batch-code-highlight">{viewBatch.code || 'BCH-2026'}</strong></p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setViewBatch(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              <div className="sa-modal-details-grid">
                <div className="sa-modal-detail-item">
                  <span className="sa-modal-detail-label">
                    <Building2 size={13} className="sa-detail-label-icon" />
                    <span>Institution</span>
                  </span>
                  <span className="sa-modal-detail-value">{viewBatch.collegeName || viewBatch.college || "Apex Tech"}</span>
                </div>

                <div className="sa-modal-detail-item">
                  <span className="sa-modal-detail-label">
                    <GraduationCap size={13} className="sa-detail-label-icon" />
                    <span>Department</span>
                  </span>
                  <span className="sa-modal-detail-value sa-detail-dept-value">{viewBatch.departmentName || viewBatch.department || "Computer Science"}</span>
                </div>

                <div className="sa-modal-detail-item">
                  <span className="sa-modal-detail-label">
                    <UserCheck size={13} className="sa-detail-label-icon" />
                    <span>Assigned Lead Mentor</span>
                  </span>
                  <span className="sa-modal-detail-value">{viewBatch.trainer || 'Prof. Active Trainer'}</span>
                </div>

                <div className="sa-modal-detail-item">
                  <span className="sa-modal-detail-label">
                    <Calendar size={13} className="sa-detail-label-icon" />
                    <span>Weekly Schedule</span>
                  </span>
                  <span className="sa-modal-detail-value sa-detail-schedule-value">
                    {viewBatch.schedule || 'Mon - Fri (10 AM)'}
                  </span>
                </div>

                <div className="sa-modal-detail-item">
                  <span className="sa-modal-detail-label">
                    <Users size={13} className="sa-detail-label-icon" />
                    <span>Enrolled Students</span>
                  </span>
                  <span className="sa-modal-detail-value">{viewBatch.studentsCount !== undefined && viewBatch.studentsCount !== null ? viewBatch.studentsCount : (viewBatch.students !== undefined ? viewBatch.students : 0)} Students</span>
                </div>

                <div className="sa-modal-detail-item">
                  <span className="sa-modal-detail-label">
                    <ShieldCheck size={13} className="sa-detail-label-icon" />
                    <span>Status</span>
                  </span>
                  <div className="mt-1">
                    <StatusBadge status={viewBatch.status || 'Active'} />
                  </div>
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button type="button" className="btn-modal-cancel" onClick={() => setViewBatch(null)}>
                Close
              </button>
              <button
                type="button"
                className="sa-btn-primary"
                onClick={() => {
                  setEditBatch(viewBatch);
                  setViewBatch(null);
                }}
              >
                <Edit2 size={15} />
                <span>Edit Batch</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Batch Modal */}
      {editBatch && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setEditBatch(null); }}>
          <div className="modal-dialog" style={{ maxWidth: "540px" }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon--indigo">
                  <Edit2 size={20} />
                </div>
                <div>
                  <h2 className="modal-title">Edit Batch Record</h2>
                  <p className="modal-subtitle">Update Batch parameters and mentor assignment</p>

                  <p className="modal-subtitle">Update batch parameters and mentor assignment</p>

                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setEditBatch(null)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                const updated = await batchAPI.updateBatch(editBatch.id, {
                  name: editBatch.name,
                  code: editBatch.code,
                  trainer: editBatch.trainer,
                  schedule: editBatch.schedule,
                  status: editBatch.status,
                  college_id: editBatch.college_id || editBatch.collegeId,
                  department_id: editBatch.department_id || editBatch.departmentId,
                });
                setBatches(batches.map(b => b.id === editBatch.id ? { ...b, ...editBatch, ...(updated || {}) } : b));
              } catch (err) {
                console.error("Failed to update batch on server:", err);
                setBatches(batches.map(b => b.id === editBatch.id ? editBatch : b));
              } finally {
                setEditBatch(null);
              }
            }}>
              <div className="modal-body">
                <div className="form-row-2 mobile-pair-2">
                  <div className="form-group-admin">
                    <label>Batch / Batch Name *</label>
                    <input
                      type="text"
                      required
                      className="form-input-admin"
                      value={editBatch.name}
                      onChange={(e) => setEditBatch({ ...editBatch, name: e.target.value })}
                    />
                  </div>
                  <div className="form-group-admin">
                    <label>Batch Code *</label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', width: '100%' }}>
                      <input
                        type="text"
                        required
                        className="form-input-admin"
                        style={{ flex: 1, minWidth: 0 }}
                        value={editBatch.code || ''}
                        onChange={(e) => setEditBatch({ ...editBatch, code: e.target.value.toUpperCase() })}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const generated = generateJoinCode(editBatch.name);
                          setEditBatch({ ...editBatch, code: generated });
                        }}
                        title="Auto-generate or regenerate batch code"
                        style={{
                          display: 'none',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '42px',
                          height: '42px',
                          flexShrink: 0,
                          borderRadius: '8px',
                          border: '1px solid #cbd5e1',
                          backgroundColor: '#f8fafc',
                          color: '#4f46e5',
                          cursor: 'pointer',
                          transition: 'all 0.2s',
                        }}
                      >
                        <RefreshCw size={18} />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="form-row-2 mobile-pair-2">
                  <div className="form-group-admin">
                    <label>Assigned Mentor / Trainer</label>
                    <input
                      type="text"
                      className="form-input-admin"
                      value={editBatch.trainer || ''}
                      onChange={(e) => setEditBatch({ ...editBatch, trainer: e.target.value })}
                    />
                  </div>
                  <div className="form-group-admin">
                    <label>Schedule</label>
                    <input
                      type="text"
                      className="form-input-admin"
                      value={editBatch.schedule || ''}
                      onChange={(e) => setEditBatch({ ...editBatch, schedule: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group-admin">
                  <label>Status</label>
                  <BatchSelect
                    value={editBatch.status || 'Active'}
                    options={[
                      { value: 'Active', label: 'Active' },
                      { value: 'In Progress', label: 'In Progress' },
                      { value: 'Completed', label: 'Completed' },
                      { value: 'Upcoming', label: 'Upcoming' }
                    ]}
                    onChange={(val) => setEditBatch({ ...editBatch, status: val })}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-modal-cancel"
                  onClick={() => setEditBatch(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-modal-submit">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Confirmation Modal */}
      {deleteBatch && createPortal(
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setDeleteBatch(null); }}>
          <div className="modal-dialog" style={{ maxWidth: "440px" }}>
            <div className="modal-header">
              <div className="modal-header-left">
                <div className="modal-header-icon-wrap modal-header-icon-danger">
                  <Trash2 size={20} />
                </div>
                <div>
                  <h2 className="modal-title">Remove Batch</h2>
                  <p className="modal-subtitle">Confirm batch deletion</p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setDeleteBatch(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              <p className="batches-delete-confirm-text">
                Are you sure you want to remove <strong className="batches-delete-confirm-name">{deleteBatch.name}</strong>? This action cannot be undone.
              </p>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn-modal-cancel"
                onClick={() => setDeleteBatch(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="manageusers-btn-reject modal-btn-confirm-delete"
                onClick={async () => {
                  if (deleteBatch) {
                    await handleDelete(deleteBatch.id);
                    setDeleteBatch(null);
                  }
                }}
              >
                <Trash2 size={15} />
                <span>Confirm Deactivation</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
