import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import tpoHeaderBanner from "../../../assets/tpo-header.png";
import { CheckCircle2, XCircle, QrCode, RefreshCw, Copy, Check, Calendar, CalendarCheck, Users, ShieldCheck, Download, Clock, Info, Sparkles, X, History, Eye, FileText, ArrowLeft, Zap, FileSpreadsheet, ChevronDown, Search, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/Card";
import { apiFetch } from "../../../utils/api";
import { getLocalTodayISO } from "../../../utils/dateTime";
import "../Styles/AD_Attendance.css";

import CustomSelect from "../../../components/ui/CustomSelect";

/* ── Dropdown for Admin Attendance ── */
function AdminAttSelect(props) {
  return <CustomSelect {...props} />;
}

const defaultStudentsMap = {};
const defaultHistoryRecords = [];

// Helper functions for Excel (.xlsx) export
const exportRosterToExcel = async (record, departmentFilter = "ALL") => {
  if (!record || !record.roster) return;

  const normalizedDept = String(departmentFilter || "ALL").trim();
  const isDeptFiltered = normalizedDept && normalizedDept.toUpperCase() !== "ALL";
  const scopedRoster = isDeptFiltered
    ? record.roster.filter(
        (s) => String(s.department || "").trim().toLowerCase() === normalizedDept.toLowerCase()
      )
    : record.roster;

  if (scopedRoster.length === 0) {
    window.alert(`No student records found for department "${normalizedDept}".`);
    return;
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TrainX";
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet("Attendance Roster", {
    pageSetup: {
      paperSize: 9, // A4
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
  });

  // Column definitions (total width ~96 chars, matches banner proportions cleanly)
  worksheet.columns = [
    { key: "srNo", width: 8 },
    { key: "rollNo", width: 18 },
    { key: "name", width: 32 },
    { key: "department", width: 24 },
    { key: "status", width: 14 },
  ];

  // Embed College TPO Header Banner across A1:E4
  try {
    const response = await fetch(tpoHeaderBanner);
    const arrayBuffer = await response.arrayBuffer();
    const imageId = workbook.addImage({
      buffer: arrayBuffer,
      extension: "png",
    });

    worksheet.mergeCells("A1:E4");
    for (let r = 1; r <= 4; r += 1) {
      worksheet.getRow(r).height = 20;
    }

    worksheet.addImage(imageId, {
      tl: { col: 0, row: 0 },
      br: { col: 5, row: 4 },
      editAs: "oneCell",
    });
  } catch (imgErr) {
    console.warn("Could not embed TPO header banner:", imgErr);
    worksheet.mergeCells("A1:E2");
    const fallbackCell = worksheet.getCell("A1");
    fallbackCell.value = "VASANTDADA PATIL PRATISHTHAN'S COLLEGE OF ENGINEERING & VISUAL ARTS\nTRAINING AND PLACEMENT DEPARTMENT | AN AUTONOMOUS INSTITUTE";
    fallbackCell.font = { bold: true, size: 12, color: { argb: "FF0F172A" } };
    fallbackCell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    worksheet.getRow(1).height = 24;
    worksheet.getRow(2).height = 22;
  }

  const thinBorder = {
    top: { style: "thin", color: { argb: "FFCBD5E1" } },
    left: { style: "thin", color: { argb: "FFCBD5E1" } },
    bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
    right: { style: "thin", color: { argb: "FFCBD5E1" } },
  };

  // Heading row: <Batch Name> Training
  const rawBatchTitle = String(record.batchName || record.batchCode || "Batch").trim();
  const formattedTitle = rawBatchTitle;
  worksheet.mergeCells("A5:E5");
  const titleCell = worksheet.getCell("A5");
  titleCell.value = formattedTitle;
  titleCell.font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  titleCell.border = thinBorder;
  worksheet.getRow(5).height = 28;

  // Normalize & sort rows by Department (A-Z), then Roll Number (natural order)
  const normalizedRows = scopedRoster.map((student) => ({
    ...student,
    status: String(student.status || "").toLowerCase() === "present" ? "Present" : "Absent",
  }));
  const sortedRows = [...normalizedRows].sort((a, b) => {
    const deptA = String(a.department || "").trim();
    const deptB = String(b.department || "").trim();
    const deptCmp = deptA.localeCompare(deptB, undefined, { sensitivity: "base" });
    if (deptCmp !== 0) return deptCmp;
    const rollA = String(a.rollNo || "").trim();
    const rollB = String(b.rollNo || "").trim();
    return rollA.localeCompare(rollB, undefined, { numeric: true, sensitivity: "base" });
  });

  // Summary row (Row 6): Trainer | Batch Code | Present / Total Enrolled | Absent Count
  const totalCount = sortedRows.length;
  const portalTotal = isDeptFiltered ? totalCount : (Number(record.portalTotalStudents) || totalCount);
  const presentCount = sortedRows.filter((s) => s.status === "Present").length;
  const absentCount = totalCount - presentCount;
  const trainerName = String(record.trainer || record.trainerName || record.savedBy || "Not Assigned").trim();

  worksheet.mergeCells("A6:B6");
  const trainerCell = worksheet.getCell("A6");
  trainerCell.value = `Trainer: ${trainerName}`;
  trainerCell.font = { bold: true, size: 10.5, color: { argb: "FF334155" } };
  trainerCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
  trainerCell.alignment = { horizontal: "center", vertical: "middle" };
  trainerCell.border = thinBorder;

  const batchCodeCell = worksheet.getCell("C6");
  batchCodeCell.value = `Batch Code: ${record.batchCode || ""}`;
  batchCodeCell.font = { bold: true, size: 10.5, color: { argb: "FF334155" } };
  batchCodeCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
  batchCodeCell.alignment = { horizontal: "center", vertical: "middle" };
  batchCodeCell.border = thinBorder;

  const presentCell = worksheet.getCell("D6");
  presentCell.value = `Present: ${presentCount} / ${portalTotal}`;
  presentCell.font = { bold: true, size: 10.5, color: { argb: "FF15803D" } };
  presentCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
  presentCell.alignment = { horizontal: "center", vertical: "middle" };
  presentCell.border = thinBorder;

  const absentCell = worksheet.getCell("E6");
  absentCell.value = `Absent: ${absentCount}`;
  absentCell.font = { bold: true, size: 10.5, color: { argb: "FFB91C1C" } };
  absentCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF2F2" } };
  absentCell.alignment = { horizontal: "center", vertical: "middle" };
  absentCell.border = thinBorder;

  worksheet.getRow(6).height = 24;

  // Row 7: Left ("Attendance Sheet") | Right ("Date: YYYY-MM-DD")
  worksheet.mergeCells("A7:C7");
  const sheetLabelCell = worksheet.getCell("A7");
  sheetLabelCell.value = isDeptFiltered ? `Attendance Sheet (${normalizedDept})` : "Attendance Sheet";
  sheetLabelCell.font = { bold: true, size: 11, color: { argb: "FF0F172A" } };
  sheetLabelCell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };

  worksheet.mergeCells("D7:E7");
  const dateRightCell = worksheet.getCell("D7");
  dateRightCell.value = `Date: ${record.date || ""}`;
  dateRightCell.font = { bold: true, size: 11, color: { argb: "FF0F172A" } };
  dateRightCell.alignment = { horizontal: "right", vertical: "middle", indent: 1 };

  worksheet.getRow(7).height = 22;

  // Blank spacer row (Row 8)
  worksheet.getRow(8).height = 18;

  // Table header row (Row 9)
  const headers = ["Sr No", "Roll Number", "Full Name", "Department", "Status"];
  const headerRow = worksheet.getRow(9);
  headerRow.values = headers;
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = {
      top: { style: "thin", color: { argb: "FF1E3A8A" } },
      left: { style: "thin", color: { argb: "FF1E3A8A" } },
      bottom: { style: "thin", color: { argb: "FF1E3A8A" } },
      right: { style: "thin", color: { argb: "FF1E3A8A" } },
    };
  });

  // Student rows (Row 9+)
  sortedRows.forEach((student, idx) => {
    const row = worksheet.addRow([
      idx + 1,
      student.rollNo || "",
      student.name || "",
      student.department || "",
      student.status,
    ]);
    row.height = 20;
    row.eachCell((cell, colNumber) => {
      cell.border = thinBorder;
      cell.font = { size: 10.5, color: { argb: "FF0F172A" } };
      cell.alignment = {
        horizontal: colNumber === 3 ? "left" : "center",
        vertical: "middle",
      };
      if (colNumber === 5) {
        if (student.status === "Present") {
          cell.font = { bold: true, size: 10.5, color: { argb: "FF15803D" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
        } else {
          cell.font = { bold: true, size: 10.5, color: { argb: "FFB91C1C" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF2F2" } };
        }
      }
    });
  });

  // Download file
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const deptFilePart = isDeptFiltered ? `_${normalizedDept.replace(/[^a-zA-Z0-9_-]/g, "_")}` : "";
  link.download = `Attendance_${record.batchCode}${deptFilePart}_${record.date}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const exportAllHistoryToExcel = (records) => {
  if (!records || records.length === 0) return;
  const excelData = records.map((rec, idx) => ({
    "S.No": idx + 1,
    "Session Date": rec.date,
    "Batch Code": rec.batchCode,
    "Batch Name": rec.batchName,
    "Total Enrolled": rec.total,
    "Present Count": rec.present,
    "Absent Count": rec.absent,
    "Attendance Rate (%)": `${rec.rate}%`,
    "Saved By": rec.savedBy,
    "Saved At": rec.savedAt
  }));

  const worksheet = XLSX.utils.json_to_sheet(excelData);
  worksheet["!cols"] = [
    { wch: 6 }, { wch: 14 }, { wch: 14 },
    { wch: 30 }, { wch: 16 }, { wch: 16 },
    { wch: 16 }, { wch: 20 }, { wch: 18 }, { wch: 24 }
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Attendance History");
  const fileName = `All_Attendance_History_${getLocalTodayISO()}.xlsx`;
  XLSX.writeFile(workbook, fileName);
};

export default function AdminAttendance() {
  const [batches, setBatches] = useState([]);
  const [selectedBatchCode, setSelectedBatchCode] = useState("");

  const handleBatchChange = (newCode) => {
    setSelectedBatchCode(newCode);
  };

  const [sessionDate, setSessionDate] = useState(getLocalTodayISO());
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [qrScannedMap, setQrScannedMap] = useState({});
  const [rosterFilter, setRosterFilter] = useState("all"); // "all" | "qr_scanned" | "present" | "absent"
  const [rosterDeptFilter, setRosterDeptFilter] = useState("ALL");
  const [rosterSearch, setRosterSearch] = useState("");
  const [saved, setSaved] = useState(false);
  const [lastScannedName, setLastScannedName] = useState("");

  // History state
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyRecords, setHistoryRecords] = useState([]);
  const [selectedHistoryDetail, setSelectedHistoryDetail] = useState(null);
  const [historyDeptFilter, setHistoryDeptFilter] = useState("ALL");

  // QR Config state
  const [hoursPerSession, setHoursPerSession] = useState(8);
  const [sessionHoursSaved, setSessionHoursSaved] = useState(false);

  // Student Leave Applications state
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [leaveFilter, setLeaveFilter] = useState("all");
  const [actionLoadingId, setActionLoadingId] = useState(null);

  const loadLeaveRequests = useCallback(async () => {
    try {
      const res = await apiFetch("/attendance/leave-requests");
      if (res && res.data && Array.isArray(res.data)) {
        setLeaveRequests(res.data);
      }
    } catch (err) {
      console.warn("Failed to load leave requests from DB:", err);
    }
  }, []);

  const loadHistoryRecords = useCallback(async () => {
    try {
      const res = await apiFetch("/attendance/history-records");
      if (res && res.data && Array.isArray(res.data)) {
        setHistoryRecords(res.data);
      }
    } catch (err) {
      console.warn("Failed to load history records from DB:", err);
    }
  }, []);

  useEffect(() => {
    loadHistoryRecords();
    loadLeaveRequests();
  }, [loadHistoryRecords, loadLeaveRequests]);

  const handleLeaveStatusUpdate = async (id, newStatus) => {
    setActionLoadingId(id);
    try {
      const res = await apiFetch(`/attendance/leave-requests/${id}/status`, {
        method: "PUT",
        body: JSON.stringify({ status: newStatus })
      });
      if (res && res.success) {
        setLeaveRequests(prev => prev.map(l => l.id === id ? { ...l, status: newStatus } : l));
        await loadLeaveRequests();
        await fetchStudentsAndAttendance(false);
        window.dispatchEvent(new Event('attendanceUpdated'));
        window.dispatchEvent(new Event('portal_attendance_updated'));
      }
    } catch (e) {
      console.error("Failed to update leave request status:", e);
      alert("Error updating leave status: " + (e.message || "Network error"));
    } finally {
      setActionLoadingId(null);
    }
  };

  const [rosterLoading, setRosterLoading] = useState(false);
  const [deletingHistoryId, setDeletingHistoryId] = useState(null);

  const handleDeleteHistoryRoster = async (rec) => {
    if (!rec || !rec.batchId || !rec.date) return;
    const confirmed = window.confirm(
      `Delete attendance roster for "${rec.batchName || rec.batchCode}" on ${rec.date} (${rec.present}/${rec.total} records)? This cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingHistoryId(rec.id);
    try {
      await apiFetch(
        `/attendance/session-roster?batch_id=${encodeURIComponent(rec.batchId)}&date=${encodeURIComponent(rec.date)}`,
        { method: "DELETE" }
      );
      setHistoryRecords((prev) => prev.filter((item) => item.id !== rec.id));
      if (selectedHistoryDetail && selectedHistoryDetail.id === rec.id) {
        setSelectedHistoryDetail(null);
      }
      if (sessionDate === rec.date) {
        fetchStudentsAndAttendance(false);
      }
    } catch (err) {
      console.error("Failed to delete session roster:", err);
      window.alert(err?.message || "Failed to delete attendance roster.");
    } finally {
      setDeletingHistoryId(null);
    }
  };

  const handleViewHistoryRoster = async (rec) => {
    setHistoryDeptFilter("ALL");
    setSelectedHistoryDetail(rec);
    if (rec.roster && rec.roster.length > 0) {
      return;
    }
    setRosterLoading(true);
    try {
      const res = await apiFetch(`/attendance/session-roster?batch_id=${rec.batchId}&date=${rec.date}`);
      const rosterData = (res && res.data && Array.isArray(res.data)) ? res.data : [];
      setSelectedHistoryDetail(prev => ({
        ...(prev || rec),
        roster: rosterData.map(r => {
          const normalizedStatus = (r.status || '').toLowerCase() === 'present' ? 'Present' : (r.status || '').toLowerCase() === 'excused' ? 'Excused' : 'Absent';
          return {
            rollNo: r.rollNo,
            department: r.department || '',
            name: r.name,
            status: normalizedStatus,
            mode: normalizedStatus === 'Absent' ? '—' : (r.mode || (normalizedStatus === 'Excused' ? 'Excused' : 'Manual'))
          };
        })
      }));
    } catch (e) {
      console.error("Failed to load session roster:", e);
      setSelectedHistoryDetail(prev => ({ ...(prev || rec), roster: [] }));
    } finally {
      setRosterLoading(false);
    }
  };

  // QR Modal state
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrCodePayload, setQrCodePayload] = useState("");
  const [copied, setCopied] = useState(false);
  const [refreshIntervalSec, setRefreshIntervalSec] = useState(5); // Refresh seconds (default 5s)
  const [maxRefreshCycles, setMaxRefreshCycles] = useState(10); // Number of times it will refresh (default 10 times)
  const [timeLeft, setTimeLeft] = useState(5);
  const [autoRefreshCount, setAutoRefreshCount] = useState(0);
  const canvasRef = useRef(null);
  const isDirtyRef = useRef(false);
  const manualOverridesRef = useRef({});
  const lastLoadedBatchRef = useRef(selectedBatchCode);
  const lastLoadedDateRef = useRef(sessionDate);

  // Fetch all strictly active system batches from backend API (filter out inactive batches)
  useEffect(() => {
    const loadBatches = async () => {
      try {
        const res = await apiFetch("/batches?status=active");
        const list = Array.isArray(res) ? res : (res && Array.isArray(res.data) ? res.data : []);

        // Filter strictly for active batches (excluding inactive, disabled, or archived)
        const isActiveBatch = (b) => {
          if (!b) return false;
          const s = String(b.status || 'Active').toLowerCase().trim();
          return s === 'active' || s === 'ongoing' || s === 'in progress';
        };

        const activeList = list.filter(isActiveBatch);

        // Deduplicate batches by ID and Code
        const seenIds = new Set();
        const seenCodes = new Set();
        const uniqueActive = [];

        for (const b of activeList) {
          const id = b.id;
          const code = b.join_code || b.code || `BATCH-${id}`;
          if (!seenIds.has(id) && !seenCodes.has(code)) {
            seenIds.add(id);
            seenCodes.add(code);
            uniqueActive.push({
              id: b.id,
              name: b.name || b.title || "Training Batch",
              code: code,
              status: b.status || 'Active'
            });
          }
        }

        // Sort alphabetically by batch name
        uniqueActive.sort((a, b) => (a.name || "").localeCompare(b.name || ""));

        setBatches(uniqueActive);
        if (uniqueActive.length > 0) {
          setSelectedBatchCode((prev) => {
            const exists = uniqueActive.some((b) => b.code === prev);
            return exists ? prev : uniqueActive[0].code;
          });
        } else {
          setSelectedBatchCode("");
        }
      } catch (err) {
        console.error("Failed to load active batches:", err);
        setBatches([]);
      }
    };

    loadBatches();
  }, []);

  // Fetch student roster & live attendance records from API
  const fetchStudentsAndAttendance = useCallback(async (isPolling = false) => {
    if (isPolling && (isDirtyRef.current || Object.keys(manualOverridesRef.current).length > 0)) {
      return; // User has unsaved manual edits, skip overwriting local attendance state during background sync
    }

    const currentBatch = batches.find(b => b.code === selectedBatchCode);
    const batchId = currentBatch ? currentBatch.id : null;

    let fetchedStudents = [];
    if (batchId) {
      try {
        const res = await apiFetch(`/batches/${batchId}/students`);
        if (res && res.data && Array.isArray(res.data)) {
          fetchedStudents = res.data.map((s, idx) => ({
            id: s.id || s.user_id || `S-${idx + 1}`,
            userId: s.user_id || s.id,
            studentId: s.id,
            rollNo: s.roll_number || s.rollNo || `STU-${String(idx + 1).padStart(2, '0')}`,
            name: s.name || s.full_name || "Student User",
            department: s.department || s.department_code || s.dept || "",
            status: false
          }));
        }
      } catch (_) { }
    }

    // Query database for attendance marked on the selected date or present via live scan
    try {
      const queryDate = sessionDate || getLocalTodayISO();
      const attRes = await apiFetch(`/attendance/list?date=${queryDate}&batch=${encodeURIComponent(selectedBatchCode || '')}&batch_id=${batchId || ''}&include_all=1`);
      const dbList = attRes && attRes.data && Array.isArray(attRes.data) ? attRes.data : [];

      // Dynamic union: include all college students regardless of whether they joined the batch
      const studentMap = new Map();
      fetchedStudents.forEach(s => studentMap.set(String(s.userId || s.id), s));

      dbList.forEach(d => {
        const dId = String(d.id || d.student_id || d.user_id || d.studentId || d.userId || '');
        if (dId && !studentMap.has(dId)) {
          const isPres = d.today_status === 'present' || d.is_scanned || String(d.status || '').toLowerCase() === 'present';
          const extraStudent = {
            id: dId,
            userId: d.userId || d.user_id || dId,
            studentId: d.studentId || d.student_id || dId,
            rollNo: d.roll_number || d.rollNo || `STU-${dId}`,
            name: d.student_name || d.name || d.studentName || 'Student User',
            department: d.department || d.department_code || d.dept || "",
            status: Boolean(isPres)
          };
          studentMap.set(dId, extraStudent);
        }
      });

      const unifiedStudents = Array.from(studentMap.values());
      setStudents(unifiedStudents);

      const attendanceMap = {};
      const scannedMap = {};

      unifiedStudents.forEach((s) => {
        // Check if student has marked attendance present on DB (by ID, roll number, or student name)
        const record = dbList.find(d => {
          const dId = Number(d.id || d.student_id || d.user_id || d.studentId || d.userId);
          const matchesId = dId && (dId === Number(s.id) || dId === Number(s.userId) || dId === Number(s.studentId));
          const matchesRoll = d.roll_number && s.rollNo && String(d.roll_number).trim().toLowerCase() === String(s.rollNo).trim().toLowerCase();
          const matchesName = (d.student_name && s.name && d.student_name.toLowerCase().trim() === s.name.toLowerCase().trim()) ||
            (d.studentName && s.name && d.studentName.toLowerCase().trim() === s.name.toLowerCase().trim());
          return matchesId || matchesRoll || matchesName;
        });

        // Respect explicit saved status in DB (admin changes take precedence over initial scan flag)
        let isPresentInDb = false;
        if (record) {
          const rawToday = (record.today_status !== undefined && record.today_status !== null) ? String(record.today_status).toLowerCase() : null;
          const rawStatus = (record.status !== undefined && record.status !== null) ? String(record.status).toLowerCase() : null;

          if (rawToday) {
            isPresentInDb = (rawToday === 'present' || rawToday === 'late');
          } else if (rawStatus) {
            isPresentInDb = (rawStatus === 'present' || rawStatus === 'late');
          } else if (record.is_scanned) {
            isPresentInDb = true;
          }
        }

        attendanceMap[s.id] = isPresentInDb;
        if (record && (record.is_scanned || (record.remarks && String(record.remarks).includes('QR')))) {
          scannedMap[s.id] = true;
        }
      });

      // Set attendance strictly for THIS sessionDate, preserving any user manual toggle overrides
      setAttendance(prev => {
        const merged = { ...attendanceMap };
        if (isDirtyRef.current || Object.keys(manualOverridesRef.current).length > 0) {
          Object.keys(manualOverridesRef.current).forEach(id => {
            merged[id] = manualOverridesRef.current[id];
          });
        }
        return merged;
      });
      setQrScannedMap(scannedMap);
    } catch (_) {
      setStudents(fetchedStudents);
      const initialMap = {};
      fetchedStudents.forEach(s => { initialMap[s.id] = false; });
      setAttendance(prev => {
        const merged = { ...initialMap };
        if (isDirtyRef.current || Object.keys(manualOverridesRef.current).length > 0) {
          Object.keys(manualOverridesRef.current).forEach(id => {
            merged[id] = manualOverridesRef.current[id];
          });
        }
        return merged;
      });
    }
    setSaved(false);
  }, [batches, selectedBatchCode, sessionDate]);

  // Update student roster & live attendance records from API when batch or date changes
  useEffect(() => {
    const isNewBatchOrDate = lastLoadedBatchRef.current !== selectedBatchCode || lastLoadedDateRef.current !== sessionDate;
    if (isNewBatchOrDate) {
      isDirtyRef.current = false;
      manualOverridesRef.current = {};
      lastLoadedBatchRef.current = selectedBatchCode;
      lastLoadedDateRef.current = sessionDate;
      setAttendance({});
      setQrScannedMap({});
    }

    fetchStudentsAndAttendance(false);
    const interval = setInterval(() => fetchStudentsAndAttendance(true), 3000); // 3 sec live sync poll
    return () => clearInterval(interval);
  }, [fetchStudentsAndAttendance, selectedBatchCode, sessionDate]);

  // Real-time QR Scan listener (window event & storage sync)
  const handleQrScanCheckIn = useCallback((scannedStudentName, studentId) => {
    let studentObj = null;
    if (studentId) {
      studentObj = students.find(s => Number(s.id) === Number(studentId) || Number(s.userId) === Number(studentId) || Number(s.studentId) === Number(studentId));
    }
    if (!studentObj && scannedStudentName) {
      studentObj = students.find(s => s.name.toLowerCase().trim() === scannedStudentName.toLowerCase().trim());
    }
    if (!studentObj && students.length === 1) {
      studentObj = students[0];
    }
    if (studentObj) {
      setAttendance(prev => ({ ...prev, [studentObj.id]: true }));
      setQrScannedMap(prev => ({ ...prev, [studentObj.id]: true }));
      setLastScannedName(studentObj.name);
      setTimeout(() => setLastScannedName(""), 4000);
    }
  }, [students]);

  useEffect(() => {
    const onCustomQrScan = (e) => {
      if (e && e.detail) {
        handleQrScanCheckIn(e.detail.studentName, e.detail.studentId || e.detail.userId);
      }
    };
    const onStorageSync = (e) => {
      if (e.key === "admin_live_qr_scans" && e.newValue) {
        try {
          const scans = JSON.parse(e.newValue);
          if (scans && scans[0]) {
            handleQrScanCheckIn(scans[0].studentName, scans[0].studentId || scans[0].userId);
          }
        } catch (_) { }
      }
    };

    window.addEventListener("qr_scan_completed", onCustomQrScan);
    window.addEventListener("storage", onStorageSync);
    return () => {
      window.removeEventListener("qr_scan_completed", onCustomQrScan);
      window.removeEventListener("storage", onStorageSync);
    };
  }, [handleQrScanCheckIn]);

  // Generate unique payload string and register it on backend as a live QR session
  const generateNewQrCode = useCallback(() => {
    const randomSalt = Math.random().toString(36).substring(2, 7).toUpperCase();
    const payload = `${selectedBatchCode || "JAVA-QRVL"}:${randomSalt}`;
    setQrCodePayload(payload);
    setTimeLeft(refreshIntervalSec);

    const activeBatch = batches.find(b => b.code === selectedBatchCode);
    apiFetch("/attendance/qr-session", {
      method: "POST",
      body: JSON.stringify({
        batch_id: activeBatch?.id || null,
        batch_code: selectedBatchCode,
        qr_payload: payload,
        ttl_seconds: refreshIntervalSec,
        session_date: sessionDate,
      }),
    }).catch(() => {});
  }, [selectedBatchCode, refreshIntervalSec, batches, sessionDate]);

  // Manual regenerate button resets auto-refresh counter
  const handleManualRegenerate = () => {
    setAutoRefreshCount(0);
    generateNewQrCode();
  };

  // Draw QR code onto canvas using qrcode library
  useEffect(() => {
    if (qrModalOpen && canvasRef.current && qrCodePayload) {
      QRCode.toCanvas(
        canvasRef.current,
        qrCodePayload,
        {
          width: 240,
          margin: 2,
          color: {
            dark: "#0f172a",
            light: "#ffffff"
          }
        },
        (error) => {
          if (error) console.error("QR rendering error:", error);
        }
      );
    }
  }, [qrModalOpen, qrCodePayload]);

  // QR Validity Timer & Auto-Refresh Logic with custom interval & times
  useEffect(() => {
    let timer = null;
    if (qrModalOpen) {
      if (timeLeft > 0) {
        timer = setInterval(() => {
          setTimeLeft(prev => prev - 1);
        }, 1000);
      } else if (timeLeft === 0) {
        // Trigger auto-refresh up to maxRefreshCycles
        if (autoRefreshCount < maxRefreshCycles - 1) {
          setAutoRefreshCount(prev => prev + 1);
          generateNewQrCode();
        }
      }
    }
    return () => { if (timer) clearInterval(timer); };
  }, [qrModalOpen, timeLeft, autoRefreshCount, maxRefreshCycles, generateNewQrCode]);

  const handleSaveSessionHours = async () => {
    const val = Math.min(24, Math.max(0.5, Number(hoursPerSession) || 8));
    setHoursPerSession(val);
    try {
      await apiFetch("/attendance/settings", {
        method: "PUT",
        body: JSON.stringify({ hoursPerSession: val }),
      });
      setSessionHoursSaved(true);
      setTimeout(() => setSessionHoursSaved(false), 2000);
    } catch (_) {}
  };

  useEffect(() => {
    apiFetch("/attendance/settings")
      .then((res) => {
        if (res?.data?.hoursPerSession) {
          setHoursPerSession(Number(res.data.hoursPerSession) || 8);
        }
      })
      .catch(() => {});
  }, []);

  const openQrModal = () => {
    setAutoRefreshCount(0);
    generateNewQrCode();
    setQrModalOpen(true);
  };

  const closeQrModal = () => {
    setQrModalOpen(false);
    const activeBatch = batches.find(b => b.code === selectedBatchCode);
    apiFetch("/attendance/qr-session", {
      method: "DELETE",
      body: JSON.stringify({
        batch_id: activeBatch?.id || null,
        batch_code: selectedBatchCode,
      }),
    }).catch(() => {});
  };

  const copyQrPayload = () => {
    navigator.clipboard.writeText(qrCodePayload);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const simulateStudentScan = () => {
    handleQrScanCheckIn("Ganesh Shinde");
  };

  const toggle = (id) => {
    isDirtyRef.current = true;
    setAttendance((prev) => {
      const nextVal = !prev[id];
      manualOverridesRef.current[id] = nextVal;
      return { ...prev, [id]: nextVal };
    });
    setSaved(false);
  };

  const markAll = (val) => {
    isDirtyRef.current = true;
    const all = {};
    students.forEach(s => {
      all[s.id] = val;
      manualOverridesRef.current[s.id] = val;
    });
    setAttendance(all);
    setSaved(false);
  };

  const presentCount = students.filter(s => attendance[s.id]).length;
  const qrScannedCount = students.filter(s => qrScannedMap[s.id]).length;
  const totalCount = students.length;
  const ratePct = totalCount ? Math.round((presentCount / totalCount) * 100) : 0;
  const currentBatchObj = batches.find(b => b.code === selectedBatchCode) || batches[0];

  const liveDeptOptions = Array.from(
    new Set(students.map((s) => String(s.department || "").trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const filteredStudents = students.filter(s => {
    if (rosterFilter === "qr_scanned" && !qrScannedMap[s.id]) return false;
    if (rosterFilter === "present" && !attendance[s.id]) return false;
    if (rosterFilter === "absent" && attendance[s.id]) return false;

    if (rosterDeptFilter !== "ALL") {
      const sDept = String(s.department || "").trim().toLowerCase();
      if (sDept !== rosterDeptFilter.toLowerCase()) return false;
    }

    const q = rosterSearch.trim().toLowerCase();
    if (q) {
      const name = String(s.name || "").toLowerCase();
      const roll = String(s.rollNo || "").toLowerCase();
      const dept = String(s.department || "").toLowerCase();
      if (!name.includes(q) && !roll.includes(q) && !dept.includes(q)) return false;
    }
    return true;
  });

  const pendingLeavesCount = leaveRequests.filter(l => String(l.status).toLowerCase() === 'pending').length;
  const filteredLeaves = leaveRequests.filter(l => {
    const st = String(l.status).toLowerCase();
    if (leaveFilter === "pending") return st === 'pending';
    if (leaveFilter === "approved") return st.includes('approved');
    if (leaveFilter === "rejected") return st.includes('reject');
    return true;
  });

  const handleSave = async () => {
    isDirtyRef.current = false;
    try {
      const payloadAttendance = {};
      students.forEach(s => {
        const isPresent = Boolean(attendance[s.id]);
        const targetKey = s.userId || s.studentId || s.id;
        payloadAttendance[targetKey] = isPresent;
      });

      const res = await apiFetch("/attendance/mark", {
        method: "POST",
        body: JSON.stringify({
          batch_id: currentBatchObj ? currentBatchObj.id : 1,
          date: sessionDate,
          attendance: payloadAttendance
        })
      });

      if (res && res.success) {
        isDirtyRef.current = false;
        manualOverridesRef.current = {};
        setSaved(true);
        setTimeout(() => setSaved(false), 4000);

        // 1. Immediately refresh the roster from DB so changed attendance is directly rendered
        await fetchStudentsAndAttendance(false);

        // 2. Refresh history records list
        await loadHistoryRecords();

        // 3. If History modal detail is currently open for this session, refresh its roster dynamically
        if (selectedHistoryDetail) {
          try {
            const hRes = await apiFetch(`/attendance/session-roster?batch_id=${selectedHistoryDetail.batchId}&date=${selectedHistoryDetail.date}`);
            if (hRes && hRes.data && Array.isArray(hRes.data)) {
              const freshRoster = hRes.data.map(r => {
                const normalizedStatus = (r.status || '').toLowerCase() === 'present' ? 'Present' : (r.status || '').toLowerCase() === 'excused' ? 'Excused' : 'Absent';
                return {
                  rollNo: r.rollNo,
                  department: r.department || '',
                  name: r.name,
                  status: normalizedStatus,
                  mode: normalizedStatus === 'Absent' ? '—' : (r.mode || (normalizedStatus === 'Excused' ? 'Excused' : 'Manual'))
                };
              });
              const freshPresent = freshRoster.filter(r => r.status === 'Present').length;
              const freshTotal = freshRoster.length;
              const freshRate = freshTotal ? Math.round((freshPresent / freshTotal) * 100) : 0;
              setSelectedHistoryDetail(prev => ({
                ...prev,
                present: freshPresent,
                total: freshTotal,
                rate: freshRate,
                roster: freshRoster
              }));
            }
          } catch (_) {}
        }

        // 4. Broadcast instant sync to students and other dashboards
        localStorage.setItem("admin_live_qr_scans", JSON.stringify([{ timestamp: Date.now() }]));
        localStorage.setItem("student_attendance_last_sync", String(Date.now()));
        window.dispatchEvent(new Event('attendanceUpdated'));
        window.dispatchEvent(new Event('portal_attendance_updated'));
      } else {
        alert(res?.message || "Failed to save attendance");
      }
    } catch (e) {
      console.error("Save attendance error:", e);
      alert("Error saving attendance to database: " + (e.message || "Unknown error"));
    }
  };

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="admin-attendance-container stack-6">
      {/* Create QR Modal */}
      {qrModalOpen && createPortal(
        <div className="admin-qr-modal-backdrop" onClick={closeQrModal}>
          <div className="admin-qr-modal-box" onClick={e => e.stopPropagation()}>
            <div className="admin-qr-modal-header">
              <div className="admin-qr-modal-title-box">
                <div className="admin-qr-icon-badge">
                  <QrCode size={22} />
                </div>
                <div>
                  <h3 className="admin-qr-modal-title">Live Session Attendance QR</h3>
                </div>
              </div>
              <button className="admin-qr-close-btn" onClick={closeQrModal}>
                <X size={18} />
              </button>
            </div>

            <div className="admin-qr-modal-body">
              {/* QR Canvas Display */}
              <div className="admin-qr-canvas-wrapper" style={{ position: "relative" }}>
                <canvas
                  ref={canvasRef}
                  width="240"
                  height="240"
                  className="admin-qr-canvas"
                  style={{ filter: timeLeft === 0 ? "blur(6px) opacity(0.3)" : "none", transition: "filter 0.3s ease" }}
                />
                {timeLeft === 0 && (
                  <div style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    background: "rgba(255, 255, 255, 0.94)",
                    borderRadius: "14px",
                    padding: "16px",
                    textAlign: "center"
                  }}>
                    <XCircle size={36} color="#ef4444" />
                    <span style={{ fontSize: "14px", fontWeight: "700", color: "#0f172a" }}>
                      {autoRefreshCount + 1 >= maxRefreshCycles ? "QR Session Completed" : "Refreshing QR..."}
                    </span>
                    <span style={{ fontSize: "12px", color: "#64748b" }}>
                      {autoRefreshCount + 1 >= maxRefreshCycles 
                        ? `All ${maxRefreshCycles} auto-refresh cycles (${refreshIntervalSec}s each) finished.` 
                        : `${refreshIntervalSec} second window reached. Generating next cycle...`}
                    </span>
                    <button className="admin-qr-regen-btn" onClick={handleManualRegenerate} style={{ marginTop: "6px", background: "#2563eb", color: "#ffffff", border: "none" }}>
                      <RefreshCw size={14} /> Restart QR Cycles
                    </button>
                  </div>
                )}
                <div className="admin-qr-batch-pill">
                  {currentBatchObj ? currentBatchObj.name : "Java Full Stack"}
                </div>
              </div>

              {/* Timer Countdown & Cycle Progress */}
              <div className="admin-qr-details">
                <div style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "center", flexWrap: "wrap", width: "100%" }}>
                  <div className="admin-qr-timer-box" style={{ background: timeLeft <= 3 ? "#fef2f2" : "#f1f5f9", border: timeLeft <= 3 ? "1px solid #fecaca" : "1px solid #e2e8f0" }}>
                    <Clock size={16} className={timeLeft <= 3 ? "text-red-600 animate-pulse" : "text-blue-600"} />
                    <span>Valid: <strong style={{ color: timeLeft <= 3 ? "#dc2626" : "#0f172a" }}>{formatTimer(timeLeft)}</strong></span>
                  </div>
                  <div className="admin-qr-timer-box" style={{ background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                    <RefreshCw size={14} color="#6366f1" />
                    <span>Cycle: <strong>{autoRefreshCount + 1}</strong> of <strong>{maxRefreshCycles}</strong> ({refreshIntervalSec}s)</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Previous Attendance History Modal */}
      {historyModalOpen && createPortal(
        <div className="admin-qr-modal-backdrop" onClick={() => { setHistoryModalOpen(false); setSelectedHistoryDetail(null); }}>
          <div className="admin-qr-modal-box admin-history-modal-box" onClick={e => e.stopPropagation()}>
            <div className="admin-qr-modal-header">
              <div className="admin-qr-modal-title-box">
                <div className="admin-qr-icon-badge" style={{ background: "#f5f3ff", color: "#7c3aed" }}>
                  <History size={22} />
                </div>
                <div>
                  <h3 className="admin-qr-modal-title">Previous Attendance Log History</h3>
                  <p className="admin-qr-modal-subtitle">Review saved session records, attendance rates & student rosters</p>
                </div>
              </div>
              <button className="admin-qr-close-btn" onClick={() => { setHistoryModalOpen(false); setSelectedHistoryDetail(null); }}>
                <X size={18} />
              </button>
            </div>

            <div className="admin-qr-modal-body">
              {selectedHistoryDetail ? (() => {
                const rawHistoryRoster = selectedHistoryDetail.roster || [];
                const historyDeptOptions = Array.from(
                  new Set(rawHistoryRoster.map((r) => String(r.department || "").trim()).filter(Boolean))
                ).sort((a, b) => a.localeCompare(b));
                const filteredHistoryRoster =
                  historyDeptFilter === "ALL"
                    ? rawHistoryRoster
                    : rawHistoryRoster.filter(
                        (r) => String(r.department || "").trim().toLowerCase() === historyDeptFilter.toLowerCase()
                      );
                const dispPresent = historyDeptFilter === "ALL"
                  ? selectedHistoryDetail.present
                  : filteredHistoryRoster.filter((r) => r.status === "Present").length;
                const dispTotal = historyDeptFilter === "ALL"
                  ? selectedHistoryDetail.total
                  : filteredHistoryRoster.length;
                const dispRate = dispTotal > 0 ? Math.round((dispPresent / dispTotal) * 100) : 0;

                return (
                /* History Detail Roster View */
                <div style={{ width: "100%", flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: "16px" }}>
                  <div className="flex-between" style={{ flexWrap: "wrap", gap: "10px" }}>
                    <button
                      onClick={() => { setSelectedHistoryDetail(null); setHistoryDeptFilter("ALL"); }}
                      style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: "600", color: "#2563eb", background: "none", border: "none", cursor: "pointer" }}
                    >
                      <ArrowLeft size={16} /> Back to History List
                    </button>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                      <span style={{ fontSize: "12px", color: "#64748b", fontWeight: "600" }}>
                        Session Date: {selectedHistoryDetail.date}
                      </span>
                      <select
                        value={historyDeptFilter}
                        onChange={(e) => setHistoryDeptFilter(e.target.value)}
                        title="Filter Attendance & Export by Department"
                        style={{
                          padding: "6px 10px",
                          borderRadius: "6px",
                          border: "1px solid #cbd5e1",
                          fontSize: "12px",
                          fontWeight: "600",
                          color: "#0f172a",
                          background: "#ffffff",
                          cursor: "pointer",
                          outline: "none",
                        }}
                      >
                        <option value="ALL">All Departments</option>
                        {historyDeptOptions.map((dept) => (
                          <option key={dept} value={dept}>{dept}</option>
                        ))}
                      </select>
                      <button
                        onClick={() => {
                          const matchedBatch = batches.find(
                            (b) => String(b.id) === String(selectedHistoryDetail.batchId) || b.code === selectedHistoryDetail.batchCode
                          );
                          exportRosterToExcel(
                            {
                              ...selectedHistoryDetail,
                              trainer: selectedHistoryDetail.trainer || matchedBatch?.trainer || matchedBatch?.mentor || "",
                            },
                            historyDeptFilter
                          );
                        }}
                        style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "6px 14px", background: "linear-gradient(135deg, #15803d 0%, #16a34a 100%)", color: "#ffffff", border: "none", borderRadius: "6px", fontSize: "12px", fontWeight: "600", cursor: "pointer", boxShadow: "0 2px 6px rgba(22, 163, 74, 0.25)" }}
                      >
                        <FileSpreadsheet size={15} /> {historyDeptFilter !== "ALL" ? `Export ${historyDeptFilter} (.xlsx)` : "Export Excel (.xlsx)"}
                      </button>
                    </div>
                  </div>

                  <div style={{ padding: "12px 16px", background: "#f8fafc", borderRadius: "10px", border: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" }}>
                    <div>
                      <h4 style={{ margin: 0, fontSize: "15px", fontWeight: "700", color: "#0f172a" }}>{selectedHistoryDetail.batchName}</h4>
                      <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>Batch Code: {selectedHistoryDetail.batchCode} · Saved by {selectedHistoryDetail.savedBy}</p>
                    </div>
                    <div style={{ display: "flex", gap: "16px" }}>
                      <div><span style={{ fontSize: "11px", color: "#64748b" }}>Present</span><br /><strong style={{ color: "#16a34a" }}>{dispPresent} / {dispTotal}</strong></div>
                      <div><span style={{ fontSize: "11px", color: "#64748b" }}>Attendance Rate</span><br /><strong style={{ color: "#2563eb" }}>{dispRate}%</strong></div>
                    </div>
                  </div>

                  <div style={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: "10px" }}>
                    <table className="att-table">
                      <thead>
                        <tr>
                          <th>Roll No</th>
                          <th>Student Name</th>
                          <th>Department</th>
                          <th>Status</th>
                          <th>Verification Mode</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rosterLoading ? (
                          <tr>
                            <td colSpan="5" style={{ textAlign: "center", padding: "28px 16px", color: "#64748b" }}>
                              <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "13px", fontWeight: "600" }}>
                                <RefreshCw size={16} className="animate-spin" />
                                <span>Loading student roster from database...</span>
                              </div>
                            </td>
                          </tr>
                        ) : filteredHistoryRoster.length === 0 ? (
                          <tr>
                            <td colSpan="5" style={{ textAlign: "center", padding: "28px 16px", color: "#64748b", fontSize: "13px" }}>
                              No student attendance records found for this selection.
                            </td>
                          </tr>
                        ) : (
                          filteredHistoryRoster.map((s, idx) => (
                            <tr key={idx}>
                              <td className="att-roll">{s.rollNo}</td>
                              <td className="att-name">{s.name}</td>
                              <td><span style={{ fontSize: "11.5px", fontWeight: "600", color: "#475569", background: "#f1f5f9", padding: "2px 8px", borderRadius: "6px" }}>{s.department || "—"}</span></td>
                              <td>
                                <span className={`att-status-pill ${s.status === "Present" ? "att-pill-present" : s.status === "Excused" ? "att-pill-excused" : "att-pill-absent"}`}>
                                  {s.status}
                                </span>
                              </td>
                              <td>
                                {s.status === "Absent" || !s.mode || s.mode === "—" ? (
                                  <span style={{ fontSize: "12px", fontWeight: "600", color: "#94a3b8", paddingLeft: "8px" }}>—</span>
                                ) : (
                                  <span style={{
                                    fontSize: "11px",
                                    fontWeight: "600",
                                    padding: "3px 10px",
                                    borderRadius: "12px",
                                    background: s.mode === "QR Scan" ? "#eff6ff" : s.mode === "Excused" ? "#fef3c7" : "#f1f5f9",
                                    color: s.mode === "QR Scan" ? "#1d4ed8" : s.mode === "Excused" ? "#b45309" : "#475569",
                                    border: s.mode === "QR Scan" ? "1px solid #bfdbfe" : s.mode === "Excused" ? "1px solid #fde68a" : "1px solid #cbd5e1",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "5px"
                                  }}>
                                    {s.mode === "QR Scan" && <QrCode size={12} />}
                                    {s.mode === "Manual" && <ShieldCheck size={12} />}
                                    {s.mode}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                );
              })() : (
                /* History Records Table */
                <div style={{ width: "100%", flex: 1, minHeight: 0, overflowY: "auto", overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: "10px" }}>
                  <table className="att-table">
                    <thead>
                      <tr>
                        <th>Date & Time</th>
                        <th>Batch Group</th>
                        <th>Present / Total</th>
                        <th>Rate</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyRecords.length === 0 ? (
                        <tr>
                          <td colSpan="5" className="admin-table-empty-cell">
                            No previous attendance logs recorded yet.
                          </td>
                        </tr>
                      ) : (
                        historyRecords.map((rec) => (
                          <tr key={rec.id}>
                            <td>
                              <div className="flex-col">
                                <span style={{ fontWeight: "700", color: "#0f172a", fontSize: "13px" }}>{rec.date}</span>
                                <span style={{ fontSize: "11px", color: "#64748b" }}>{rec.savedAt}</span>
                              </div>
                            </td>
                            <td>
                              <div className="flex-col">
                                <span style={{ fontWeight: "600", fontSize: "13px" }}>{rec.batchName}</span>
                                <span style={{ fontSize: "11px", color: "#64748b" }}>{rec.batchCode}</span>
                              </div>
                            </td>
                            <td style={{ fontWeight: "700", color: "#0f172a" }}>
                              {rec.present} / {rec.total}
                            </td>
                            <td>
                              <span style={{ padding: "3px 10px", borderRadius: "14px", fontSize: "12px", fontWeight: "700", background: rec.rate >= 75 ? "#dcfce7" : "#fee2e2", color: rec.rate >= 75 ? "#15803d" : "#b91c1c" }}>
                                {rec.rate}%
                              </span>
                            </td>
                            <td>
                              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                                <button
                                  onClick={() => handleViewHistoryRoster(rec)}
                                  style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "5px 12px", borderRadius: "6px", fontSize: "12px", fontWeight: "600", background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe", cursor: "pointer", whiteSpace: "nowrap" }}
                                >
                                  <Eye size={14} /> View Roster
                                </button>
                                <button
                                  onClick={() => handleDeleteHistoryRoster(rec)}
                                  disabled={deletingHistoryId === rec.id}
                                  title="Delete this attendance roster"
                                  style={{ display: "inline-flex", alignItems: "center", gap: "4px", padding: "5px 10px", borderRadius: "6px", fontSize: "12px", fontWeight: "600", background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", cursor: deletingHistoryId === rec.id ? "not-allowed" : "pointer", opacity: deletingHistoryId === rec.id ? 0.6 : 1, whiteSpace: "nowrap" }}
                                >
                                  <Trash2 size={13} /> {deletingHistoryId === rec.id ? "Deleting..." : "Delete"}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="admin-qr-modal-footer">
              <span className="admin-qr-verified-text">
                <ShieldCheck size={14} className="admin-qr-verified-icon" /> Database Verified
              </span>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  onClick={() => exportAllHistoryToExcel(historyRecords)}
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "7px 15px", background: "#f0fdf4", color: "#15803d", border: "1px solid #bbf7d0", borderRadius: "8px", fontSize: "12.5px", fontWeight: "600", cursor: "pointer" }}
                >
                  <FileSpreadsheet size={15} /> Download All History (.xlsx)
                </button>
                <button className="admin-qr-done-btn" onClick={() => { setHistoryModalOpen(false); setSelectedHistoryDetail(null); }}>
                  Close History
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Student Applied Leaves Modal Portal */}
      {leaveModalOpen && createPortal(
        <div className="admin-qr-modal-backdrop" onClick={() => setLeaveModalOpen(false)}>
          <div className="admin-qr-modal-box" style={{ maxWidth: "900px", width: "95%" }} onClick={e => e.stopPropagation()}>
            <div className="admin-qr-modal-header">
              <div className="admin-qr-modal-title-box">
                <div className="admin-qr-icon-badge" style={{ background: "#eff6ff", color: "#2563eb" }}>
                  <FileText size={22} />
                </div>
                <div>
                  <h3 className="admin-qr-modal-title">Student Leave Applications</h3>
                  <p className="admin-qr-modal-subtitle">Review student absence submissions, proof attachments & mentor verification status</p>
                </div>
              </div>
              <button className="admin-qr-close-btn" onClick={() => setLeaveModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="admin-qr-modal-body" style={{ padding: "20px" }}>
              {/* Filter Tabs */}
              <div style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
                {[
                  { id: "all", label: `All Requests (${leaveRequests.length})` },
                  { id: "pending", label: `Pending Review (${leaveRequests.filter(l => String(l.status).toLowerCase() === 'pending').length})` },
                  { id: "approved", label: `Approved (${leaveRequests.filter(l => String(l.status).toLowerCase().includes('approved')).length})` },
                  { id: "rejected", label: `Rejected (${leaveRequests.filter(l => String(l.status).toLowerCase().includes('reject')).length})` },
                ].map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setLeaveFilter(tab.id)}
                    style={{
                      padding: "6px 14px",
                      borderRadius: "20px",
                      fontSize: "12.5px",
                      fontWeight: "600",
                      border: leaveFilter === tab.id ? "1px solid #4f46e5" : "1px solid #e2e8f0",
                      background: leaveFilter === tab.id ? "#eef2ff" : "#ffffff",
                      color: leaveFilter === tab.id ? "#4f46e5" : "#64748b",
                      cursor: "pointer",
                      transition: "all 0.15s ease"
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Leave Requests Table */}
              <div style={{ maxHeight: "380px", overflowY: "auto", border: "1px solid #e2e8f0", borderRadius: "10px" }}>
                <table className="att-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Category & Dates</th>
                      <th>Reason & Proof</th>
                      <th>Assigned Mentor</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLeaves.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="admin-table-empty-cell" style={{ textAlign: "center", padding: "36px 16px" }}>
                          <FileText size={32} style={{ color: "#94a3b8", margin: "0 auto 8px", display: "block" }} />
                          <p style={{ margin: 0, fontSize: "14px", fontWeight: "600", color: "#64748b" }}>No student leave applications matching this filter.</p>
                        </td>
                      </tr>
                    ) : (
                      filteredLeaves.map((leave) => {
                        const isPending = String(leave.status).toLowerCase() === 'pending';
                        const isApproved = String(leave.status).toLowerCase().includes('approved');
                        const isRejected = String(leave.status).toLowerCase().includes('reject');

                        return (
                          <tr key={leave.id}>
                            <td>
                              <div className="flex-col">
                                <span style={{ fontWeight: "700", color: "#0f172a", fontSize: "13px" }}>{leave.studentName}</span>
                                <span style={{ fontSize: "11px", color: "#64748b" }}>{leave.rollNo} · {leave.batch}</span>
                              </div>
                            </td>
                            <td>
                              <div className="flex-col">
                                <span style={{ fontWeight: "600", color: "#1e293b", fontSize: "12.5px" }}>{leave.category}</span>
                                <span style={{ fontSize: "11px", color: "#64748b" }}>
                                  📅 {leave.startDate} {leave.endDate && leave.endDate !== leave.startDate ? `to ${leave.endDate}` : ''} ({leave.days}d)
                                </span>
                              </div>
                            </td>
                            <td>
                              <div className="flex-col" style={{ maxWidth: "200px" }}>
                                <span style={{ fontSize: "12px", color: "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={leave.reason}>
                                  {leave.reason || "No reason specified"}
                                </span>
                                {leave.attachment && (
                                  <span style={{ fontSize: "11px", color: "#2563eb", fontWeight: "600", display: "inline-flex", alignItems: "center", gap: "3px", marginTop: "2px" }}>
                                    📎 {leave.attachment}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td>
                              <span style={{ fontSize: "12px", color: "#475569", fontWeight: "500" }}>
                                {leave.mentorName || "Assigned Mentor"}
                              </span>
                            </td>
                            <td>
                              <span style={{
                                padding: "3px 10px",
                                borderRadius: "12px",
                                fontSize: "11.5px",
                                fontWeight: "700",
                                background: isApproved ? "#ecfdf5" : isRejected ? "#fef2f2" : "#fffbeb",
                                color: isApproved ? "#059669" : isRejected ? "#dc2626" : "#d97706",
                                border: `1px solid ${isApproved ? "#a7f3d0" : isRejected ? "#fecaca" : "#fde68a"}`
                              }}>
                                {leave.status}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: "6px" }}>
                                <button
                                  onClick={() => handleLeaveStatusUpdate(leave.id, "Approved")}
                                  disabled={actionLoadingId === leave.id || isApproved}
                                  style={{
                                    padding: "4px 10px",
                                    borderRadius: "6px",
                                    fontSize: "11.5px",
                                    fontWeight: "600",
                                    background: isApproved ? "#f1f5f9" : "#16a34a",
                                    color: isApproved ? "#94a3b8" : "#ffffff",
                                    border: "none",
                                    cursor: isApproved ? "default" : "pointer"
                                  }}
                                  title="Approve student leave & excuse attendance"
                                >
                                  Approve
                                </button>
                                <button
                                  onClick={() => handleLeaveStatusUpdate(leave.id, "Rejected")}
                                  disabled={actionLoadingId === leave.id || isRejected}
                                  style={{
                                    padding: "4px 10px",
                                    borderRadius: "6px",
                                    fontSize: "11.5px",
                                    fontWeight: "600",
                                    background: isRejected ? "#f1f5f9" : "#ef4444",
                                    color: isRejected ? "#94a3b8" : "#ffffff",
                                    border: "none",
                                    cursor: isRejected ? "default" : "pointer"
                                  }}
                                  title="Reject student leave"
                                >
                                  Reject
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

            <div className="admin-qr-modal-footer">
              <span className="admin-qr-verified-text">
                <ShieldCheck size={14} className="admin-qr-verified-icon" /> Mentor & Admin Verified
              </span>
              <button className="admin-qr-done-btn" onClick={() => setLeaveModalOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Real-time Toast notification when student scans */}
      {lastScannedName && (
        <div style={{
          position: "fixed",
          bottom: "24px",
          right: "24px",
          zIndex: 99999,
          background: "#0f172a",
          color: "#ffffff",
          padding: "12px 18px",
          borderRadius: "12px",
          boxShadow: "0 10px 25px rgba(0, 0, 0, 0.25)",
          display: "flex",
          alignItems: "center",
          gap: "12px",
          animation: "qrModalFadeIn 0.25s ease-out"
        }}>
          <div style={{ width: "32px", height: "32px", borderRadius: "50%", background: "#22c55e", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}>
            <CheckCircle2 size={20} />
          </div>
          <div>
            <span style={{ fontSize: "13px", fontWeight: "700", display: "block" }}>Live QR Check-In Verified!</span>
            <span style={{ fontSize: "12px", color: "#94a3b8" }}>{lastScannedName} marked PRESENT automatically.</span>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="admin-attendance-header-wrapper">
        <div className="ui-section-header-AD">
          <div className="ui-section-main-AD">
            <div>
              <h2 className="ui-section-title">
                <CalendarCheck size={22} className="ui-section-title-icon" />
                <span>Track Attendance</span>
              </h2>
              <p className="ui-section-desc">
                Mark attendance for batch sessions by date or create a live QR code for instant check-in.
              </p>
            </div>
          </div>
        </div>
        <div className="admin-attendance-top-actions">
          <div className="attendance-filters">
            <AdminAttSelect
              value={selectedBatchCode}
              onChange={handleBatchChange}
              options={batches.map(b => ({ value: b.code, label: b.name }))}
            />
            <input
              type="date"
              className="attendance-date-input"
              value={sessionDate}
              onChange={e => setSessionDate(e.target.value)}
            />
          </div>

          {/* Refresh Seconds & Number of Times Input Boxes */}
          <div className="attendance-qr-config-inputs">
            <div className="qr-config-field" title="Select refresh interval in seconds">
              <label className="qr-config-label">
                <Clock size={13} />
                <span>Refresh Sec:</span>
              </label>
              <input
                type="number"
                min={1}
                max={60}
                className="qr-config-input"
                value={refreshIntervalSec}
                onChange={(e) => setRefreshIntervalSec(Math.max(1, Number(e.target.value) || 5))}
              />
            </div>

            <div className="qr-config-field qr-config-field--times" title="Type how many times the QR will refresh">
              <label className="qr-config-label">
                <RefreshCw size={13} />
                <span>Times:</span>
              </label>
              <input
                type="number"
                min={1}
                max={50}
                className="qr-config-input qr-config-input--times"
                placeholder="Times"
                value={maxRefreshCycles}
                onChange={(e) => setMaxRefreshCycles(Math.max(1, parseInt(e.target.value, 10) || 1))}
              />
            </div>

            <div className="qr-config-field" title="Hours per attendance session (default 8h)">
              <label className="qr-config-label">
                <Clock size={13} />
                <span>Session Hrs:</span>
              </label>
              <input
                type="number"
                min={0.5}
                max={24}
                step={0.5}
                className="qr-config-input"
                value={hoursPerSession}
                onChange={(e) => setHoursPerSession(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleSaveSessionHours(); }}
              />
              <button
                type="button"
                onClick={handleSaveSessionHours}
                style={{
                  marginLeft: "4px",
                  padding: "3px 8px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  background: sessionHoursSaved ? "#dcfce7" : "#f8fafc",
                  color: sessionHoursSaved ? "#15803d" : "#0f172a",
                  fontSize: "11px",
                  fontWeight: "600",
                  cursor: "pointer"
                }}
              >
                {sessionHoursSaved ? "Saved" : "Save"}
              </button>
            </div>
          </div>

          <button className="admin-create-qr-btn" onClick={openQrModal}>
            <QrCode size={18} />
            Create QR
          </button>
          <button className="admin-history-btn" onClick={() => setHistoryModalOpen(true)}>
            <History size={17} />
            Previous Attendance
          </button>
          <button
            className="admin-history-btn"
            onClick={() => { setLeaveModalOpen(true); loadLeaveRequests(); }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              background: pendingLeavesCount > 0 ? "#fffbeb" : "#ffffff",
              borderColor: pendingLeavesCount > 0 ? "#fde68a" : "#cbd5e1",
              color: pendingLeavesCount > 0 ? "#b45309" : "#334155"
            }}
          >
            <FileText size={17} color={pendingLeavesCount > 0 ? "#d97706" : "#4f46e5"} />
            <span>Applied Leaves</span>
            {pendingLeavesCount > 0 && (
              <span style={{
                background: "#f59e0b",
                color: "#ffffff",
                fontSize: "11px",
                fontWeight: "700",
                padding: "2px 7px",
                borderRadius: "12px",
                marginLeft: "2px"
              }}>
                {pendingLeavesCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="attendance-stats-row att-stats-grid-5">
        <div className={`attendance-stat-card ${rosterFilter === 'all' ? 'att-stat-active' : ''}`} onClick={() => setRosterFilter('all')} style={{ cursor: 'pointer' }}>
          <span className="att-stat-val">{totalCount}</span>
          <span className="att-stat-label">Total Enrolled</span>
        </div>
        <div className={`attendance-stat-card att-qr-card ${rosterFilter === 'qr_scanned' ? 'att-stat-active' : ''}`} onClick={() => setRosterFilter('qr_scanned')} style={{ cursor: 'pointer' }}>
          <span className="att-stat-val">{qrScannedCount}</span>
          <span className="att-stat-label">QR Scanned</span>
        </div>
        <div className={`attendance-stat-card att-present ${rosterFilter === 'present' ? 'att-stat-active' : ''}`} onClick={() => setRosterFilter('present')} style={{ cursor: 'pointer' }}>
          <span className="att-stat-val">{presentCount}</span>
          <span className="att-stat-label">Present Today</span>
        </div>
        <div className={`attendance-stat-card att-absent ${rosterFilter === 'absent' ? 'att-stat-active' : ''}`} onClick={() => setRosterFilter('absent')} style={{ cursor: 'pointer' }}>
          <span className="att-stat-val">{totalCount - presentCount}</span>
          <span className="att-stat-label">Absent</span>
        </div>
        <div className="attendance-stat-card att-rate">
          <span className="att-stat-val">{ratePct}%</span>
          <span className="att-stat-label">Attendance Rate</span>
        </div>
      </div>

      {/* Student Roster Table Card */}
      <Card className="attendance-table-card">
        <CardHeader className="att-table-header">
          {/* Subtitle */}
          <div>
            <CardTitle className="att-card-title">
              Student Attendance Roster — {currentBatchObj ? currentBatchObj.name : selectedBatchCode}
            </CardTitle>
            <p className="att-card-subtitle">
              Session Date: {sessionDate} · Showing All Students ({students.length})
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <select
              value={rosterDeptFilter}
              onChange={(e) => setRosterDeptFilter(e.target.value)}
              title="Filter Roster by Department"
              style={{
                padding: "7px 10px",
                borderRadius: "8px",
                border: "1px solid #cbd5e1",
                fontSize: "12.5px",
                fontWeight: "600",
                color: "#0f172a",
                background: "#ffffff",
                outline: "none",
                cursor: "pointer",
              }}
            >
              <option value="ALL">All Departments</option>
              {liveDeptOptions.map((dept) => (
                <option key={dept} value={dept}>{dept}</option>
              ))}
            </select>
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
              <Search size={14} style={{ position: "absolute", left: "10px", color: "#64748b", pointerEvents: "none" }} />
              <input
                type="text"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Search name, roll no, dept..."
                style={{
                  padding: "7px 28px 7px 30px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  fontSize: "12.5px",
                  color: "#0f172a",
                  background: "#ffffff",
                  outline: "none",
                  width: "220px",
                }}
              />
              {rosterSearch && (
                <button
                  type="button"
                  onClick={() => setRosterSearch("")}
                  title="Clear search"
                  style={{
                    position: "absolute",
                    right: "6px",
                    border: "none",
                    background: "transparent",
                    color: "#64748b",
                    cursor: "pointer",
                    display: "inline-flex",
                    padding: "2px",
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="att-bulk-actions">
              <button className="att-mark-btn att-mark-all" onClick={() => markAll(true)} disabled={students.length === 0}>
                <CheckCircle2 size={14} /> Mark All Present
              </button>
              <button className="att-mark-btn att-mark-none" onClick={() => markAll(false)} disabled={students.length === 0}>
                <XCircle size={14} /> Mark All Absent
              </button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="att-table-body">
          <div className="att-table-wrap">
            <table className="att-table">
              <thead>
                <tr>
                  <th className="att-col-roll">Roll No</th>
                  <th className="att-col-name">Student Name</th>
                  <th className="att-col-status">Department</th>
                  <th className="att-col-vmode">Verification Mode</th>
                  <th className="att-col-toggle">Toggle Presence</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="admin-table-empty-cell">
                      {rosterFilter === 'qr_scanned' ? (
                        <div style={{ padding: "24px 12px", textAlign: "center" }}>
                          <div style={{ width: "44px", height: "44px", borderRadius: "50%", background: "#eff6ff", color: "#2563eb", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: "8px" }}>
                            <QrCode size={22} />
                          </div>
                          <p style={{ margin: "0 0 4px", fontSize: "14px", fontWeight: "700", color: "#0f172a" }}>No Students Have Scanned QR Code Yet</p>
                          <p style={{ margin: "0 0 12px", fontSize: "12.5px", color: "#64748b" }}>Students who scan the session QR code with their mobile phone will appear here in real time.</p>
                          <button className="admin-create-qr-btn" onClick={openQrModal} style={{ margin: "0 auto", display: "inline-flex" }}>
                            <QrCode size={15} /> Show Live QR Code
                          </button>
                        </div>
                      ) : (
                        "No students found matching the selected filter."
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map(s => (
                    <tr key={s.id} className={attendance[s.id] ? "att-row-present" : "att-row-absent"}>
                      <td className="att-roll">{s.rollNo}</td>
                      <td className="att-name">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <div className="att-avatar-circle">
                            {s.name.split(' ').map(n => n[0]).join('')}
                          </div>
                          <span>{s.name}</span>
                        </div>
                      </td>
                      <td>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            padding: "4px 10px",
                            borderRadius: "8px",
                            fontSize: "12px",
                            fontWeight: "600",
                            background: "#f1f5f9",
                            color: "#334155",
                            border: "1px solid #e2e8f0",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {s.department || "—"}
                        </span>
                      </td>
                      <td>
                        {qrScannedMap[s.id] ? (
                          <span className="att-vmode-badge att-vmode-qr">
                            <QrCode size={13} /> Scanned via QR
                          </span>
                        ) : (
                          <span className="att-vmode-badge att-vmode-manual">
                            <ShieldCheck size={13} /> Manual
                          </span>
                        )}
                      </td>
                      <td>
                        <button
                          className={`att-toggle-btn ${attendance[s.id] ? "att-toggle-btn--present" : "att-toggle-btn--absent"}`}
                          onClick={() => toggle(s.id)}
                          title={`Click to mark ${attendance[s.id] ? "Absent" : "Present"}`}
                        >
                          {attendance[s.id] ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                          <span>{attendance[s.id] ? "Present" : "Absent"}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="att-save-row">
            <button className="att-save-btn" onClick={handleSave} disabled={students.length === 0}>
              {saved ? "✓ Attendance Saved & Logged!" : "Save Batch Attendance"}
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}


