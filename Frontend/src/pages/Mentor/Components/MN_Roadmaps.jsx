import React, { useState, useEffect } from "react";
import { Target, Sparkles, Search, BookOpen, Layers, CheckCircle2 } from "lucide-react";
import CustomSelect from "../../../components/ui/CustomSelect";
import { apiFetch } from "../../../utils/api";
import "../Styles/MN_Roadmaps.css";

const DEFAULT_ROADMAPS = [];

export default function MentorRoadmaps() {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedBatch, setSelectedBatch] = useState("all");
  const [roadmapTracks, setRoadmapTracks] = useState([]);

  useEffect(() => {
    apiFetch("/roadmaps")
      .then((res) => {
        if (res && res.data && Array.isArray(res.data)) {
          setRoadmapTracks(res.data);
        } else {
          setRoadmapTracks([]);
        }
      })
      .catch(() => setRoadmapTracks([]));
  }, []);

  const batchesList = Array.from(
    new Set(roadmapTracks.map((t) => t.batch).filter(Boolean))
  );

  const filteredTracks = roadmapTracks.filter((t) => {
    const q = searchTerm.toLowerCase().trim();
    const matchesQuery =
      !q ||
      t.name.toLowerCase().includes(q) ||
      (t.studentName && t.studentName.toLowerCase().includes(q)) ||
      (t.rollNo && t.rollNo.toLowerCase().includes(q)) ||
      (t.batch && t.batch.toLowerCase().includes(q));

    const matchesBatch =
      selectedBatch === "all" || t.batch === selectedBatch;

    return matchesQuery && matchesBatch;
  });

  return (
    <div className="mentor-roadmaps-container">
      {/* Header */}
      <div className="mentor-page-header">
        <div>
          <h2 className="mentor-page-title">
            <Sparkles size={22} color="#4f46e5" />
            <span>Student Adaptive Curriculum Roadmaps</span>
          </h2>
          <p className="mentor-page-subtitle">
            Track individual student learning pathways, module completion, and AI recommendations
          </p>
        </div>
      </div>

      {/* Control Search & Filter Card */}
      <div className="mentor-roadmaps-controls">
        <div className="mentor-roadmaps-search-box">
          <Search size={16} className="mentor-roadmaps-search-icon" />
          <input
            type="text"
            className="mentor-roadmaps-search-input"
            placeholder="Search student name, roll number, or roadmap..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="mentor-roadmaps-filter-group">
          <span className="mentor-roadmaps-filter-label">Filter Batch:</span>
          <div className="mentor-roadmaps-filter-select">
            <CustomSelect
              value={selectedBatch}
              onChange={setSelectedBatch}
              options={[
                { value: "all", label: `All Batches (${roadmapTracks.length})` },
                ...batchesList.map((b) => ({ value: b, label: b }))
              ]}
              placeholder="All Batches"
            />
          </div>
        </div>
      </div>

      {/* Main Unified Table Card */}
      <div className="mentor-roadmap-table-container">
        {filteredTracks.length === 0 ? (
          <div className="mentor-roadmaps-empty" style={{ padding: '48px 24px' }}>
            <BookOpen size={36} style={{ color: '#94a3b8', margin: '0 auto 12px' }} />
            <p style={{ margin: 0, fontWeight: 700, color: '#475569', fontSize: '0.95rem' }}>
              No matching student roadmaps found.
            </p>
            <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
              Try adjusting your search criteria or clear batch filters.
            </p>
          </div>
        ) : (
          <table className="mentor-roadmap-table">
            <thead>
              <tr>
                <th style={{ width: '60px' }}>Sr No</th>
                <th>Student Roster</th>
                <th>Batch</th>
                <th>Adaptive Roadmap</th>
                <th>Roadmap Progress & Milestone</th>
              </tr>
            </thead>
            <tbody>
              {filteredTracks.map((t, index) => {
                const initials = (t.studentName || "Student")
                  .split(" ")
                  .map((n) => n[0])
                  .join("")
                  .toUpperCase();

                return (
                  <tr key={t.id || index}>
                    <td style={{ fontWeight: 700, color: '#64748b', fontSize: '0.82rem' }}>
                      #{index + 1}
                    </td>
                    <td>
                      <div className="mentor-table-student">
                        <div className="mentor-table-avatar">
                          {initials}
                        </div>
                        <div>
                          <div className="mentor-table-name">{t.studentName}</div>
                          <div className="mentor-table-roll">{t.rollNo}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="mentor-roadmap-batch-tag">
                        {t.batch}
                      </span>
                    </td>
                    <td>
                      <div className="mentor-table-roadmap">
                        {t.name}
                      </div>
                    </td>
                    <td>
                      <div className="mentor-table-progress-wrap">
                        <div className="mentor-table-progress-head">
                          <span>Overall Completion</span>
                          <span className="mentor-table-progress-val">{t.completion}</span>
                        </div>
                        <div className="mentor-table-track">
                          <div className="mentor-table-fill" style={{ width: t.completion }}></div>
                        </div>
                        <div className="mentor-table-milestone">
                          <Sparkles size={13} color="#6366f1" />
                          <span>Milestone: <strong>{t.milestone}</strong></span>
                        </div>
                      </div>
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
}
