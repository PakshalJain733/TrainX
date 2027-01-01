import React, { useState, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import {
  FileSpreadsheet,
  FileText,
  BarChart3,
  CheckSquare,
  GraduationCap,
  CalendarCheck,
  Search,
  RotateCcw,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Loader2,
    UserCheck,
  Send,
  Trash2
} from "lucide-react";
import { apiFetch } from "../../../utils/api";
import CustomSelect from "../../../components/ui/CustomSelect";
import {
  exportReportToExcel,
  exportReportToPdf,
  exportCompleteStudentExcel
} from "../../../utils/reportExporter";
import { downloadBatchTaskReport } from "../../../utils/batchReportExporter";
import { exportRosterToExcel } from "../../../utils/attendanceSheetExporter";
import "../Styles/AD_Reports.css";

const INITIAL_FILTERS = {
  academicYear: "all",
  departmentId: "all",
  batchId: "all",
  mentorId: "all",
  taskId: "all",
  quizId: "all",
  status: "all",
  search: "",
  startDate: "",
  endDate: "",
};

export default function AD_Reports() {
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => searchParams.get("tab") || "overall"); // overall | tasks | quizzes | attendance | mentors
  const [overallGroupBy, setOverallGroupBy] = useState(() => searchParams.get("groupBy") || "student"); // college | department | batch | student
  const [taskMode, setTaskMode] = useState("overall"); // overall | batch | student
  const [quizMode, setQuizMode] = useState("overall"); // overall | batch | student
  const [attMode, setAttMode] = useState("overall"); // overall | batch | mentor | student | datewise
  const [attMentorView, setAttMentorView] = useState("overall"); // overall | student
  const [mentorMode, setMentorMode] = useState("overall"); // overall | mentees

  const [filters, setFilters] = useState(() => ({
    ...INITIAL_FILTERS,
    departmentId: searchParams.get("departmentId") || "all",
  }));

  useEffect(() => {
    const paramDept = searchParams.get("departmentId");
    const paramTab = searchParams.get("tab");
    const paramGroup = searchParams.get("groupBy");
    if (paramTab) setActiveTab(paramTab);
    if (paramGroup) setOverallGroupBy(paramGroup);
    if (paramDept) {
      setFilters((prev) => ({ ...prev, departmentId: paramDept }));
      setPage(1);
    }
  }, [searchParams]);
  const [filterOptions, setFilterOptions] = useState({
    college: { name: "TrainX Institution" },
    academicYears: [],
    departments: [],
    batches: [],
    tasks: [],
    quizzes: [],
  });

  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  const [page, setPage] = useState(1);
  const [sortCol, setSortCol] = useState("");
  const [sortDir, setSortDir] = useState("asc");

  // Individual Complete Student Report modal
  const [studentModalData, setStudentModalData] = useState(null);
  const [loadingStudent, setLoadingStudent] = useState(false);
  const [downloadingSheetKey, setDownloadingSheetKey] = useState("");

  // Mentor Report Broadcast modal
  const [broadcastModalOpen, setBroadcastModalOpen] = useState(false);
  const [broadcastTab, setBroadcastTab] = useState("send"); // send | history
  const [broadcastDate, setBroadcastDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [broadcastMentorIds, setBroadcastMentorIds] = useState([]);
  const [broadcastAttendance, setBroadcastAttendance] = useState(true);
  const [broadcastTask, setBroadcastTask] = useState(false);
  const [broadcastNote, setBroadcastNote] = useState("");
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [broadcastFeedback, setBroadcastFeedback] = useState({ type: "", message: "" });
  const [broadcastHistory, setBroadcastHistory] = useState([]);
  const [loadingBroadcastHistory, setLoadingBroadcastHistory] = useState(false);
  const [deletingBroadcastId, setDeletingBroadcastId] = useState(null);

  const handleDeleteBroadcastHistory = async (id) => {
    if (!id) return;
    setDeletingBroadcastId(id);
    try {
      const res = await apiFetch(`/admin/reports/mentors/broadcast-history/${id}`, { method: "DELETE" });
      if (res?.error) throw new Error(res.error);
      setBroadcastHistory((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      alert(err?.message || "Failed to delete broadcast history.");
    } finally {
      setDeletingBroadcastId(null);
    }
  };
  const [broadcastPreviewMap, setBroadcastPreviewMap] = useState({});
  const [loadingBroadcastPreview, setLoadingBroadcastPreview] = useState(false);

  const loadBroadcastPreview = useCallback(async (dateVal) => {
    setLoadingBroadcastPreview(true);
    try {
      const qs = dateVal ? `?date=${encodeURIComponent(dateVal)}` : "";
      const res = await apiFetch(`/admin/reports/mentors/broadcast-preview${qs}`);
      const list = Array.isArray(res?.data?.mentors) ? res.data.mentors : [];
      const map = {};
      list.forEach((m) => {
        map[Number(m.mentorId)] = m;
      });
      setBroadcastPreviewMap(map);
    } catch (_) {
      setBroadcastPreviewMap({});
    } finally {
      setLoadingBroadcastPreview(false);
    }
  }, []);

  useEffect(() => {
    if (broadcastModalOpen && broadcastTab === "send") {
      loadBroadcastPreview(broadcastDate);
    }
  }, [broadcastModalOpen, broadcastTab, broadcastDate, loadBroadcastPreview]);

  const loadBroadcastHistory = async () => {
    setLoadingBroadcastHistory(true);
    try {
      const res = await apiFetch("/admin/reports/mentors/broadcast-history");
      setBroadcastHistory(Array.isArray(res?.data) ? res.data : []);
    } catch (_) {
      setBroadcastHistory([]);
    } finally {
      setLoadingBroadcastHistory(false);
    }
  };

  const openBroadcastModal = () => {
    const mentors = reportData?.mentors || [];
    if (filters.mentorId !== "all") {
      setBroadcastMentorIds([Number(filters.mentorId)]);
    } else {
      setBroadcastMentorIds(mentors.map((m) => Number(m.id)));
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    setBroadcastDate(todayIso);
    setBroadcastTab("send");
    setBroadcastAttendance(true);
    setBroadcastTask(false);
    setBroadcastNote("");
    setBroadcastFeedback({ type: "", message: "" });
    setBroadcastModalOpen(true);
    loadBroadcastHistory();
  };

  const handleSendMentorBroadcast = async () => {
    if (!broadcastAttendance && !broadcastTask) {
      setBroadcastFeedback({ type: "error", message: "Please select Attendance, Task, or both." });
      return;
    }
    if (broadcastMentorIds.length === 0) {
      setBroadcastFeedback({ type: "error", message: "Please select at least one mentor." });
      return;
    }
    const reportType =
      broadcastAttendance && broadcastTask
        ? "both"
        : broadcastAttendance
        ? "attendance"
        : "task";

    setSendingBroadcast(true);
    setBroadcastFeedback({ type: "", message: "" });
    try {
      const res = await apiFetch("/admin/reports/mentors/broadcast", {
        method: "POST",
        body: JSON.stringify({
          mentorIds: broadcastMentorIds,
          reportType,
          note: broadcastNote,
          date: broadcastDate,
        }),
      });
      if (res?.error) throw new Error(res.error);
      setBroadcastFeedback({
        type: "success",
        message: res?.message || `Broadcast sent to ${broadcastMentorIds.length} mentor(s).`,
      });
      loadBroadcastHistory();
      setTimeout(() => {
        setBroadcastModalOpen(false);
        setBroadcastFeedback({ type: "", message: "" });
      }, 1400);
    } catch (err) {
      setBroadcastFeedback({
        type: "error",
        message: err?.message || "Failed to send broadcast.",
      });
    } finally {
      setSendingBroadcast(false);
    }
  };

  useEffect(() => {
    apiFetch("/admin/reports/filters")
      .then((res) => {
        if (res?.data) {
          setFilterOptions(res.data);
        }
      })
      .catch(() => {});
  }, []);

  const buildQueryParams = useCallback(
    (extra = {}) => {
      const qs = new URLSearchParams();
      if (filters.academicYear !== "all") qs.set("academicYear", filters.academicYear);
      if (filters.departmentId !== "all") qs.set("departmentId", filters.departmentId);
      if (filters.batchId !== "all") qs.set("batchId", filters.batchId);
      if (filters.mentorId !== "all") qs.set("mentorId", filters.mentorId);
      if (filters.taskId !== "all") qs.set("taskId", filters.taskId);
      if (filters.quizId !== "all") qs.set("quizId", filters.quizId);
      if (filters.status !== "all") qs.set("status", filters.status);
      if (filters.search.trim()) qs.set("search", filters.search.trim());
      if (filters.startDate) qs.set("startDate", filters.startDate);
      if (filters.endDate) qs.set("endDate", filters.endDate);
      qs.set("page", String(extra.page ?? page));
      qs.set("limit", String(extra.limit ?? 25));
      if (extra.exportAll) qs.set("exportAll", "true");

      if (activeTab === "overall") qs.set("groupBy", overallGroupBy);
      if (activeTab === "tasks") qs.set("mode", taskMode);
      if (activeTab === "quizzes") qs.set("mode", quizMode);
      if (activeTab === "attendance") {
        qs.set("mode", attMode);
        if (attMode === "mentor") qs.set("mentorView", attMentorView);
      }
      if (activeTab === "mentors") qs.set("mode", mentorMode);
      return qs.toString();
    },
    [activeTab, overallGroupBy, taskMode, quizMode, attMode, attMentorView, mentorMode, filters, page]
  );

  const effectiveTaskBatch = useMemo(() => {
    const batches = filterOptions.batches || [];
    if (filters.batchId !== "all") {
      const found = batches.find((b) => String(b.id) === String(filters.batchId));
      return found || { id: filters.batchId, name: "" };
    }
    return batches[0] || null;
  }, [filters.batchId, filterOptions.batches]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (activeTab === "tasks" && taskMode === "batch") {
        if (!effectiveTaskBatch?.id) {
          setReportData({ batch: null, tasks: [], rows: [], pagination: { page: 1, totalPages: 1, total: 0 } });
          return;
        }
        const res = await apiFetch(`/batches/${effectiveTaskBatch.id}/task-report`);
        if (res?.error) throw new Error(res.error);
        const raw = res?.data || {};
        const allTasks = raw.tasks || [];
        const visibleTasks =
          filters.taskId !== "all"
            ? allTasks.filter((t) => String(t.id) === String(filters.taskId))
            : allTasks;

        let students = raw.students || [];
        if (filters.departmentId !== "all") {
          const deptObj = (filterOptions.departments || []).find(
            (d) => String(d.id) === String(filters.departmentId)
          );
          if (deptObj) {
            const dCode = String(deptObj.code || "").trim().toLowerCase();
            const dName = String(deptObj.name || "").trim().toLowerCase();
            students = students.filter((s) => {
              const sd = String(s.department || "").trim().toLowerCase();
              return (dCode && sd === dCode) || (dName && sd === dName) || (dName && sd.includes(dName));
            });
          }
        }
        if (filters.search.trim()) {
          const q = filters.search.trim().toLowerCase();
          students = students.filter(
            (s) =>
              String(s.name || "").toLowerCase().includes(q) ||
              String(s.rollNo || "").toLowerCase().includes(q) ||
              String(s.email || "").toLowerCase().includes(q)
          );
        }

        const limit = 25;
        const total = students.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        const rows = students.slice((safePage - 1) * limit, safePage * limit);

        setReportData({
          batch: raw.batch || effectiveTaskBatch,
          tasks: visibleTasks,
          rows,
          pagination: { page: safePage, totalPages, total },
        });
        return;
      }

      const endpointMap = {
        overall: "/admin/reports/overall",
        tasks: "/admin/reports/tasks",
        quizzes: "/admin/reports/quizzes",
        attendance: "/admin/reports/attendance",
        mentors: "/admin/reports/mentors",
      };
      const res = await apiFetch(`${endpointMap[activeTab]}?${buildQueryParams()}`);
      if (res?.error) throw new Error(res.error);
      setReportData(res?.data || null);
    } catch (err) {
      setError(err?.message || "Failed to load report data.");
      setReportData(null);
    } finally {
      setLoading(false);
    }
  }, [activeTab, taskMode, effectiveTaskBatch, filters.taskId, filters.departmentId, filters.search, filterOptions.departments, page, buildQueryParams]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setPage(1);
    setSortCol("");
  };

  const handleDownloadAttendanceSheet = async (row) => {
    if (!row?.batchId || !row?.sessionDate) return;
    const key = `${row.batchId}_${row.sessionDate}`;
    setDownloadingSheetKey(key);
    try {
      const res = await apiFetch(
        `/attendance/session-roster?batch_id=${encodeURIComponent(row.batchId)}&date=${encodeURIComponent(row.sessionDate)}`
      );
      const rosterData = Array.isArray(res?.data) ? res.data : [];
      const deptObj =
        filters.departmentId !== "all"
          ? (filterOptions.departments || []).find((d) => String(d.id) === String(filters.departmentId))
          : null;
      const deptFilterCode = deptObj ? deptObj.code || deptObj.name || "ALL" : "ALL";
      await exportRosterToExcel(
        {
          batchId: row.batchId,
          batchCode: row.batchCode || `BATCH-${row.batchId}`,
          batchName: row.batchName || "Training Batch",
          trainer: row.trainer || "",
          date: row.sessionDate,
          portalTotalStudents: row.portalTotalStudents || row.totalStudents,
          roster: rosterData.map((r) => ({
            rollNo: r.rollNo,
            name: r.name,
            department: r.department || "",
            status: String(r.status || "").toLowerCase() === "present" ? "Present" : "Absent",
          })),
        },
        deptFilterCode
      );
    } catch (err) {
      alert(err?.message || "Failed to download attendance sheet.");
    } finally {
      setDownloadingSheetKey("");
    }
  };

  const openCompleteStudentReport = async (userId) => {
    if (!userId) return;
    setStudentModalData(null);
    setLoadingStudent(true);
    try {
      const res = await apiFetch(`/admin/reports/student/${userId}`);
      if (res?.data) setStudentModalData(res.data);
    } catch (err) {
      alert(err?.message || "Failed to load student report");
    } finally {
      setLoadingStudent(false);
    }
  };

  const columns = useMemo(() => {
    if (activeTab === "overall") {
      if (overallGroupBy === "batch") {
        return [
          { key: "groupName", label: "Batch", align: "left" },
          { key: "studentsCount", label: "Students" },
          { key: "assignedTasks", label: "Assigned Tasks" },
          { key: "assignedQuizzes", label: "Assigned Quiz" },
          { key: "practiceQuestions", label: "Practice Question" },
          { key: "attendancePct", label: "Attendance Rate", accessor: (r) => `${r.attendancePct ?? 0}%` },
        ];
      }
      if (overallGroupBy === "department") {
        return [
          { key: "groupName", label: "Department", align: "left" },
          { key: "studentsCount", label: "Students" },
          { key: "assignedTasks", label: "Assigned Tasks" },
          { key: "completedTasks", label: "Completed Tasks" },
          { key: "taskCompletionPct", label: "Task %", accessor: (r) => `${r.taskCompletionPct ?? 0}%` },
          { key: "codingPct", label: "Coding %", accessor: (r) => `${r.codingPct ?? 0}%` },
          { key: "quizzesAttempted", label: "Quizzes Attempted" },
          { key: "avgQuizPct", label: "Avg Quiz %", accessor: (r) => `${r.avgQuizPct ?? 0}%` },
          { key: "roadmapPct", label: "AI Roadmap %", accessor: (r) => `${r.roadmapPct ?? 0}%` },
          { key: "attendancePct", label: "Attendance %", accessor: (r) => `${r.attendancePct ?? 0}%` },
          { key: "overallPct", label: "Overall %", accessor: (r) => `${r.overallPct ?? 0}%` },
        ];
      }
      return [
        { key: "rollNumber", label: "College ID" },
        { key: "studentName", label: "Student Name", align: "left" },
        { key: "department", label: "Dept" },
        { key: "batchName", label: "Batch" },
        { key: "completedTasks", label: "Tasks", accessor: (r) => `${r.completedTasks}/${r.assignedTasks}` },
        { key: "codingPct", label: "Coding", accessor: (r) => `${r.solvedCoding ?? 0}/${r.assignedCoding ?? 0} (${r.codingPct ?? 0}%)` },
        { key: "avgQuizPct", label: "Avg Quiz %", accessor: (r) => `${r.avgQuizPct}%` },
        { key: "roadmapPct", label: "AI Roadmap %", accessor: (r) => `${r.roadmapPct ?? 0}%` },
        { key: "attendancePct", label: "Attendance %", accessor: (r) => `${r.attendancePct}%` },
        { key: "overallPct", label: "Overall %", accessor: (r) => `${r.overallPct}%` },
        { key: "status", label: "Status" },
      ];
    }

    if (activeTab === "tasks") {
      if (taskMode === "overall") {
        return [
          { key: "taskTitle", label: "Task Name", align: "left" },
          { key: "batchName", label: "Batch" },
          { key: "assignedDate", label: "Assigned Date" },
          { key: "dueDate", label: "Due Date" },
          { key: "totalAssigned", label: "Assigned" },
          { key: "submittedCount", label: "Submitted" },
          { key: "pendingCount", label: "Pending" },
          { key: "lateCount", label: "Late" },
          { key: "completionPct", label: "Completion %", accessor: (r) => `${r.completionPct}%` },
        ];
      }
      if (taskMode === "batch") {
        const taskCols = (reportData?.tasks || []).map((t) => ({
          key: `task_${t.id}`,
          label: t.title || `Task ${t.id}`,
          isTaskMatrixCol: true,
          accessor: (r) => {
            const d = r.tasks?.[t.id];
            if (!d || !d.submitted) return "Not Submitted";
            return `${d.status || "Submitted"} (${d.score ?? 0}/${d.maxPoints ?? 100})`;
          },
        }));
        return [
          { key: "rollNo", label: "Roll Number" },
          { key: "name", label: "Full Name", align: "left" },
          { key: "department", label: "Department" },
          ...taskCols,
          { key: "completedTasks", label: "Completed Tasks", accessor: (r) => `${r.completedTasks ?? 0}/${r.totalTasks ?? 0}` },
          { key: "totalScore", label: "Total Score" },
          { key: "maxScore", label: "Max Score" },
          { key: "completionPercentage", label: "Completion (%)", accessor: (r) => `${r.completionPercentage ?? 0}%` },
        ];
      }
      return [
        { key: "rollNumber", label: "College ID" },
        { key: "studentName", label: "Student Name", align: "left" },
        { key: "department", label: "Dept" },
        { key: "batchName", label: "Batch" },
        { key: "taskTitle", label: "Task Title", align: "left" },
        { key: "assignedDate", label: "Assigned On" },
        {
          key: "submittedAt",
          label: "Submitted On",
          accessor: (r) => (r.submittedAt ? String(r.submittedAt).slice(0, 10) : "—"),
        },
        { key: "status", label: "Submission Status" },
        { key: "marks", label: "Score", accessor: (r) => `${r.marks}/${r.maxMarks}` },
      ];
    }

    if (activeTab === "quizzes") {
      if (quizMode === "overall") {
        return [
          { key: "quizTitle", label: "Quiz Title", align: "left" },
          { key: "batchName", label: "Batch" },
          { key: "quizDate", label: "Quiz Date" },
          { key: "totalStudents", label: "Total Students" },
          { key: "attemptedStudents", label: "Attempted" },
          { key: "notAttemptedStudents", label: "Not Attempted" },
          { key: "totalMarks", label: "Total Marks" },
          { key: "avgScore", label: "Avg Score" },
          { key: "highestScore", label: "Highest" },
          { key: "lowestScore", label: "Lowest" },
        ];
      }
      return [
        { key: "rollNumber", label: "College ID" },
        { key: "studentName", label: "Student Name", align: "left" },
        { key: "department", label: "Dept" },
        { key: "batchName", label: "Batch" },
        { key: "quizTitle", label: "Quiz Title", align: "left" },
        { key: "marksObtained", label: "Marks", accessor: (r) => `${r.marksObtained}/${r.totalMarks}` },
        { key: "percentage", label: "Percentage", accessor: (r) => `${r.percentage}%` },
        { key: "correctCount", label: "Correct" },
        { key: "incorrectCount", label: "Incorrect" },
        { key: "status", label: "Status" },
      ];
    }

    // Attendance
    if (attMode === "datewise") {
      return [
        { key: "sessionDate", label: "Date" },
        { key: "batchName", label: "Batch", align: "left" },
        { key: "totalStudents", label: "Total Students" },
        { key: "presentCount", label: "Present" },
        { key: "absentCount", label: "Absent" },
        { key: "attendancePct", label: "Attendance %", accessor: (r) => `${r.attendancePct ?? 0}%` },
      ];
    }
    if (attMode === "batch") {
      return [
        { key: "batchName", label: "Batch", align: "left" },
        { key: "totalStudents", label: "Students" },
        { key: "totalSessions", label: "Total Sessions" },
        { key: "presentCount", label: "Present" },
        { key: "absentCount", label: "Absent" },
        { key: "attendancePct", label: "Attendance %", accessor: (r) => `${r.attendancePct ?? 0}%` },
      ];
    }
    if (attMode === "mentor") {
      if (attMentorView === "student") {
        const mentorStudentCols = [
          { key: "rollNumber", label: "College ID" },
          { key: "studentName", label: "Student Name", align: "left" },
          { key: "mentorName", label: "Mentor", align: "left" },
          { key: "department", label: "Dept" },
          { key: "batchName", label: "Batch" },
          { key: "totalSessions", label: "Total Sessions" },
        ];
        if (filters.status !== "absent") {
          mentorStudentCols.push({ key: "presentCount", label: "Present" });
        }
        if (filters.status !== "present") {
          mentorStudentCols.push({ key: "absentCount", label: "Absent" });
          mentorStudentCols.push({ key: "reasons", label: "Reasons", align: "left" });
        }
        mentorStudentCols.push(
          { key: "attendancePct", label: "Attendance %", accessor: (r) => `${r.attendancePct}%` },
          { key: "status", label: "Status" }
        );
        return mentorStudentCols;
      }
      const mentorAttCols = [
        { key: "mentorName", label: "Mentor Name", align: "left" },
        { key: "totalMentees", label: "Mentees" },
        { key: "totalSessions", label: "Total Sessions" },
      ];
      if (filters.status !== "absent") {
        mentorAttCols.push({ key: "presentCount", label: "Present" });
      }
      if (filters.status !== "present") {
        mentorAttCols.push({ key: "absentCount", label: "Absent" });
      }
      mentorAttCols.push({ key: "attendancePct", label: "Attendance %", accessor: (r) => `${r.attendancePct ?? 0}%` });
      return mentorAttCols;
    }
    if (activeTab === "mentors") {
      if (mentorMode === "mentees") {
        return [
          { key: "mentorName", label: "Mentor", align: "left" },
          { key: "rollNumber", label: "College ID" },
          { key: "studentName", label: "Student Name", align: "left" },
          { key: "department", label: "Dept" },
          { key: "batchName", label: "Batch" },
          { key: "completedTasks", label: "Tasks", accessor: (r) => `${r.completedTasks}/${r.assignedTasks}` },
          { key: "codingPct", label: "Coding", accessor: (r) => `${r.solvedCoding ?? 0}/${r.assignedCoding ?? 0} (${r.codingPct ?? 0}%)` },
          { key: "avgQuizPct", label: "Avg Quiz %", accessor: (r) => `${r.avgQuizPct}%` },
          { key: "roadmapPct", label: "AI Roadmap %", accessor: (r) => `${r.roadmapPct ?? 0}%` },
          { key: "attendancePct", label: "Attendance %", accessor: (r) => `${r.attendancePct}%` },
          { key: "overallPct", label: "Overall %", accessor: (r) => `${r.overallPct}%` },
          { key: "status", label: "Status" },
        ];
      }
      return [
        { key: "rank", label: "Rank", accessor: (r) => `#${r.rank}` },
        { key: "mentorName", label: "Mentor Name", align: "left" },
        { key: "studentsCount", label: "Mentees" },
        { key: "assignedTasks", label: "Assigned Tasks" },
        { key: "taskCompletionPct", label: "Task %", accessor: (r) => `${r.taskCompletionPct ?? 0}%` },
        { key: "codingPct", label: "Coding %", accessor: (r) => `${r.codingPct ?? 0}%` },
        { key: "quizzesAttempted", label: "Quizzes" },
        { key: "avgQuizPct", label: "Avg Quiz %", accessor: (r) => `${r.avgQuizPct ?? 0}%` },
        { key: "roadmapPct", label: "Roadmap %", accessor: (r) => `${r.roadmapPct ?? 0}%` },
        { key: "attendancePct", label: "Attendance %", accessor: (r) => `${r.attendancePct ?? 0}%` },
        { key: "overallPct", label: "Overall %", accessor: (r) => `${r.overallPct ?? 0}%` },
      ];
    }

    const attCols = [
      { key: "rollNumber", label: "College ID" },
      { key: "studentName", label: "Student Name", align: "left" },
      { key: "department", label: "Dept" },
      { key: "batchName", label: "Batch" },
      { key: "totalSessions", label: "Total Sessions" },
    ];
    if (filters.status !== "absent") {
      attCols.push({ key: "presentCount", label: "Present" });
    }
    if (filters.status !== "present") {
      attCols.push({ key: "absentCount", label: "Absent" });
      attCols.push({ key: "reasons", label: "Reasons", align: "left" });
    }
    attCols.push(
      { key: "attendancePct", label: "Attendance %", accessor: (r) => `${r.attendancePct}%` },
      { key: "status", label: "Status" }
    );
    return attCols;
  }, [activeTab, overallGroupBy, taskMode, quizMode, attMode, attMentorView, mentorMode, filters.status, reportData?.tasks]);

  const sortedRows = useMemo(() => {
    const raw = reportData?.rows || [];
    if (!sortCol) return raw;
    return [...raw].sort((a, b) => {
      const av = a[sortCol] ?? "";
      const bv = b[sortCol] ?? "";
      const cmp =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [reportData, sortCol, sortDir]);

  const showCompleteReportCol =
    (activeTab === "overall" && overallGroupBy === "student") ||
    (activeTab === "tasks" && taskMode === "student") ||
    (activeTab === "quizzes" && quizMode === "student") ||
    (activeTab === "mentors" && mentorMode === "mentees");
  const showAttendanceSheetCol = activeTab === "attendance" && attMode === "datewise";
  const showViewMenteesCol = activeTab === "mentors" && mentorMode === "overall";

  const handleSort = (key) => {
    if (sortCol === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(key);
      setSortDir("asc");
    }
  };

  const handleExport = async (format) => {
    setExporting(true);
    try {
      if (activeTab === "tasks" && taskMode === "batch" && format === "xlsx") {
        if (!effectiveTaskBatch?.id) {
          alert("Please select a batch first.");
          return;
        }
        const deptObj =
          filters.departmentId !== "all"
            ? (filterOptions.departments || []).find((d) => String(d.id) === String(filters.departmentId))
            : null;
        const deptFilterCode = deptObj ? deptObj.code || deptObj.name || "ALL" : "ALL";
        const result = await downloadBatchTaskReport(
          effectiveTaskBatch.id,
          effectiveTaskBatch.name || reportData?.batch?.name || "",
          deptFilterCode
        );
        if (result && result.success === false) {
          alert(result.message || "No records found to export.");
        }
        return;
      }

      const endpointMap = {
        overall: "/admin/reports/overall",
        tasks: "/admin/reports/tasks",
        quizzes: "/admin/reports/quizzes",
        attendance: "/admin/reports/attendance",
        mentors: "/admin/reports/mentors",
      };
      const res = await apiFetch(`${endpointMap[activeTab]}?${buildQueryParams({ exportAll: true, page: 1, limit: 10000 })}`);
      let allRows = Array.isArray(res?.data?.rows) ? [...res.data.rows] : [...sortedRows];
      const totalPages = Number(res?.data?.pagination?.totalPages || 1);
      if (totalPages > 1) {
        for (let p = 2; p <= totalPages; p += 1) {
          const nextRes = await apiFetch(`${endpointMap[activeTab]}?${buildQueryParams({ exportAll: true, page: p, limit: 10000 })}`);
          if (Array.isArray(nextRes?.data?.rows) && nextRes.data.rows.length > 0) {
            allRows = allRows.concat(nextRes.data.rows);
          }
        }
      }

      const collegeName = filterOptions.college?.name || "TrainX Institution";
      const selectedBatch =
        filters.batchId !== "all"
          ? (filterOptions.batches || []).find((b) => String(b.id) === String(filters.batchId))
          : null;
      const selectedMentor =
        filters.mentorId !== "all"
          ? (filterOptions.mentors || []).find((m) => String(m.id) === String(filters.mentorId))
          : null;
      const rowTrainers = Array.from(
        new Set(allRows.map((r) => String(r.trainerName || r.trainer || "").trim()).filter(Boolean))
      );
      const batchTrainers = Array.from(
        new Set((filterOptions.batches || []).map((b) => String(b.trainer || "").trim()).filter(Boolean))
      );
      const resolvedTrainerName =
        (selectedBatch?.trainer && String(selectedBatch.trainer).trim()) ||
        (selectedMentor?.name && String(selectedMentor.name).trim()) ||
        (rowTrainers.length > 0 ? rowTrainers.join(", ") : "") ||
        (batchTrainers.length === 1 ? batchTrainers[0] : "") ||
        "All Trainers";

      const tabTitles = {
        overall: `Overall ${overallGroupBy.charAt(0).toUpperCase() + overallGroupBy.slice(1)} Report`,
        tasks: `Task Report (${taskMode})`,
        quizzes: `Quiz Report (${quizMode})`,
        attendance: `Attendance Report (${attMode})`,
        mentors: mentorMode === "overall" ? "Mentor Overall & Ranks Report" : "Mentor's Mentees Report",
      };
      const title = tabTitles[activeTab];
      const now = new Date();
      const todayLocal = `${String(now.getDate()).padStart(2, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${now.getFullYear()}`;
      const toDDMMYYYY = (s) => String(s || "").replace(/(\d{4})-(\d{2})-(\d{2})/g, "$3-$2-$1");
      const startFmt = toDDMMYYYY(filters.startDate);
      const endFmt = toDDMMYYYY(filters.endDate);
      const reportDateForFile =
        startFmt && endFmt
          ? startFmt === endFmt
            ? startFmt
            : `${startFmt}_to_${endFmt}`
          : startFmt
          ? `from_${startFmt}`
          : endFmt
          ? `until_${endFmt}`
          : todayLocal;
      const reportDateLabel =
        startFmt && endFmt
          ? startFmt === endFmt
            ? startFmt
            : `${startFmt} to ${endFmt}`
          : startFmt
          ? `From ${startFmt}`
          : endFmt
          ? `Until ${endFmt}`
          : todayLocal;
      const fileName = `TrainX_${activeTab}_${reportDateForFile}`;

      if (format === "xlsx") {
        await exportReportToExcel({
          fileName,
          sheetName: activeTab.toUpperCase(),
          title,
          subtitle: `Trainer: ${resolvedTrainerName}`,
          trainerName: resolvedTrainerName,
          reportDate: reportDateLabel,
          collegeName,
          columns,
          rows: allRows,
        });
      } else if (format === "pdf") {
        const kpiList =
          activeTab === "overall"
            ? [
                { label: "Total Students", value: kpis.totalStudents ?? 0 },
                { label: "Active Batches", value: kpis.totalBatches ?? 0 },
                { label: "Assigned Tasks", value: kpis.totalTasks ?? 0 },
                { label: "Completed / Pending", value: `${kpis.completedTasks ?? 0} / ${kpis.pendingTasks ?? 0}` },
                { label: "Assigned Coding Practice", value: kpis.totalCodingProblems ?? 0 },
                { label: "Quizzes Conducted", value: kpis.totalQuizzes ?? 0 },
                { label: "AI Roadmap Generated", value: kpis.totalRoadmapsGenerated ?? 0 },
                { label: "Overall Attendance", value: `${kpis.overallAttendancePct ?? 0}%` },
              ]
            : [];
        await exportReportToPdf({
          fileName,
          title,
          subtitle: collegeName,
          collegeName,
          kpis: kpiList,
          columns,
          rows: allRows,
        });
      }
    } catch (err) {
      alert(err?.message || "Failed to export report.");
    } finally {
      setExporting(false);
    }
  };

  const kpis = reportData?.kpis || {};
  const pagination = reportData?.pagination || { page: 1, totalPages: 1, total: 0 };

  return (
    <div className="ad-reports-page">
      {/* Header */}
      <div className="ad-reports-header">
        <div>
          <h1 className="ad-reports-title">
            <BarChart3 size={24} color="#1e3a8a" />
            <span>Reports &amp; Analytics Center</span>
          </h1>
          <p className="ad-reports-subtitle">
            Generate, filter, and export college-wide, batch-wise, and individual student reports
          </p>
        </div>

        <div className="ad-reports-export-bar">
          <button type="button" className="ad-rep-btn ad-rep-btn--excel" disabled={exporting || loading} onClick={() => handleExport("xlsx")}>
            <FileSpreadsheet size={15} />
            <span>Export Excel</span>
          </button>
          {activeTab === "mentors" && (
            <button
              type="button"
              className="ad-rep-btn ad-rep-btn--pdf"
              disabled={loading}
              onClick={openBroadcastModal}
            >
              <Send size={15} />
              <span>Broadcast</span>
            </button>
          )}
          {activeTab === "overall" && (
            <button type="button" className="ad-rep-btn ad-rep-btn--pdf" disabled={exporting || loading} onClick={() => handleExport("pdf")}>
              <FileText size={15} />
              <span>Export PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary Tabs */}
      <div className="ad-reports-tabs">
        {[
          { id: "overall", label: "Overall Reports", icon: BarChart3 },
          { id: "tasks", label: "Task Reports", icon: CheckSquare },
          { id: "quizzes", label: "Quiz Reports", icon: GraduationCap },
          { id: "attendance", label: "Attendance Reports", icon: CalendarCheck },
          { id: "mentors", label: "Mentor Reports", icon: UserCheck },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              className={`ad-reports-tab ${activeTab === t.id ? "active" : ""}`}
              onClick={() => {
                setActiveTab(t.id);
                setPage(1);
                setSortCol("");
              }}
            >
              <Icon size={16} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Overall KPI Strip */}
      {activeTab === "overall" && (
        <div className="ad-kpi-grid">
          <div className="ad-kpi-card ad-kpi-card--blue">
            <span className="ad-kpi-label">Total Students</span>
            <span className="ad-kpi-val">{kpis.totalStudents ?? 0}</span>
          </div>
          <div className="ad-kpi-card">
            <span className="ad-kpi-label">Active Batches</span>
            <span className="ad-kpi-val">{kpis.totalBatches ?? 0}</span>
          </div>
          <div className="ad-kpi-card ad-kpi-card--cyan">
            <span className="ad-kpi-label">Tasks Assigned</span>
            <span className="ad-kpi-val">{kpis.totalTasks ?? 0}</span>
          </div>
          {/* <div className="ad-kpi-card ad-kpi-card--green">
            <span className="ad-kpi-label">Completed / Pending</span>
            <span className="ad-kpi-val">{kpis.completedTasks ?? 0} / {kpis.pendingTasks ?? 0}</span>
          </div> */}
          <div className="ad-kpi-card">
            <span className="ad-kpi-label">Quizzes Assigned</span>
            <span className="ad-kpi-val">{kpis.totalQuizzes ?? 0}</span>
          </div>
          <div className="ad-kpi-card ad-kpi-card--blue">
            <span className="ad-kpi-label">Practice Assigned</span>
            <span className="ad-kpi-val">{kpis.totalCodingProblems ?? 0}</span>
          </div>
          <div className="ad-kpi-card ad-kpi-card--cyan">
            <span className="ad-kpi-label">AI Roadmap Generated</span>
            <span className="ad-kpi-val">{kpis.totalRoadmapsGenerated ?? 0}</span>
          </div>
          <div className="ad-kpi-card ad-kpi-card--green">
            <span className="ad-kpi-label">Overall Attendance</span>
            <span className="ad-kpi-val">{kpis.overallAttendancePct ?? 0}%</span>
          </div>
        </div>
      )}

      {/* Sub-mode Switcher */}
      <div className="ad-reports-submodes">
        <div className="ad-submode-pills">
          {activeTab === "overall" &&
            [
              { id: "student", label: "Individual Students" },
              { id: "batch", label: "Batch-wise Report" },
              { id: "department", label: "Department-wise Report" },
            ].map((m) => (
              <button key={m.id} type="button" className={`ad-submode-pill ${overallGroupBy === m.id ? "active" : ""}`} onClick={() => { setOverallGroupBy(m.id); setPage(1); }}>
                {m.label}
              </button>
            ))}

          {activeTab === "tasks" &&
            [
              { id: "overall", label: "Overall Task Report" },
              { id: "batch", label: "Batch-wise Task Report" },
              { id: "student", label: "Individual Student Task Report" },
            ].map((m) => (
              <button key={m.id} type="button" className={`ad-submode-pill ${taskMode === m.id ? "active" : ""}`} onClick={() => { setTaskMode(m.id); setPage(1); }}>
                {m.label}
              </button>
            ))}

          {activeTab === "quizzes" &&
            [
              { id: "overall", label: "Overall Quiz Report" },
              { id: "batch", label: "Batch-wise Quiz Report" },
              { id: "student", label: "Individual Student Quiz Report" },
            ].map((m) => (
              <button key={m.id} type="button" className={`ad-submode-pill ${quizMode === m.id ? "active" : ""}`} onClick={() => { setQuizMode(m.id); setPage(1); }}>
                {m.label}
              </button>
            ))}

          {activeTab === "attendance" &&
            [
              { id: "overall", label: "Overall Attendance" },
              { id: "batch", label: "Batch-wise Attendance" },
              { id: "mentor", label: "Mentor-wise Attendance" },
              { id: "student", label: "Individual Student" },
              { id: "datewise", label: "Date-wise Attendance" },
            ].map((m) => (
              <button key={m.id} type="button" className={`ad-submode-pill ${attMode === m.id ? "active" : ""}`} onClick={() => { setAttMode(m.id); setPage(1); }}>
                {m.label}
              </button>
            ))}

          {activeTab === "mentors" &&
            [
              { id: "overall", label: "Mentor Overall & Ranks" },
              { id: "mentees", label: "Mentor's Mentees" },
            ].map((m) => (
              <button key={m.id} type="button" className={`ad-submode-pill ${mentorMode === m.id ? "active" : ""}`} onClick={() => { setMentorMode(m.id); setPage(1); }}>
                {m.label}
              </button>
            ))}
        </div>

        <button type="button" className="ad-rep-btn ad-rep-btn--ghost" onClick={handleResetFilters}>
          <RotateCcw size={14} />
          <span>Reset Filters</span>
        </button>
      </div>

      {/* Department-wise Quick Selector (when in Department-wise Report) */}
      {activeTab === "overall" && overallGroupBy === "department" && filterOptions.departments.length > 0 && (
        <div className="ad-dept-strip">
          <span className="ad-dept-strip-label">Departments:</span>
          <button
            type="button"
            className={`ad-dept-chip ${filters.departmentId === "all" ? "active" : ""}`}
            onClick={() => { setFilters({ ...filters, departmentId: "all" }); setPage(1); }}
          >
            All Departments
          </button>
          {filterOptions.departments.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`ad-dept-chip ${String(filters.departmentId) === String(d.id) ? "active" : ""}`}
              onClick={() => { setFilters({ ...filters, departmentId: String(d.id) }); setPage(1); }}
            >
              {d.code || d.name}
            </button>
          ))}
        </div>
      )}

      {/* Dynamic Filters Bar */}
      {!(activeTab === "overall" && overallGroupBy === "department") && (() => {
        const isOverallBatch = activeTab === "overall" && overallGroupBy === "batch";
        const isTaskOverall = activeTab === "tasks" && taskMode === "overall";
        const isTaskBatch = activeTab === "tasks" && taskMode === "batch";
        const isQuizOverall = activeTab === "quizzes" && quizMode === "overall";
        const isAttDatewise = activeTab === "attendance" && attMode === "datewise";
        const isAttBatch = activeTab === "attendance" && attMode === "batch";
        const isAttMentor = activeTab === "attendance" && attMode === "mentor" && attMentorView === "overall";
        const isMentorOverall = activeTab === "mentors" && mentorMode === "overall";
        const isMentorMentees = activeTab === "mentors" && mentorMode === "mentees";
        const showAcademicYear =
          activeTab === "overall" ||
          (activeTab === "tasks" && taskMode === "student") ||
          (activeTab === "quizzes" && quizMode === "student") ||
          (activeTab === "attendance" && (attMode === "overall" || attMode === "student")) ||
          activeTab === "mentors";
        const showDepartment =
          (activeTab === "overall" && overallGroupBy === "student") ||
          (activeTab === "tasks" && (taskMode === "student" || taskMode === "batch")) ||
          (activeTab === "quizzes" && quizMode === "student") ||
          (activeTab === "attendance" && (attMode === "overall" || attMode === "student" || attMode === "datewise" || attMode === "mentor")) ||
          activeTab === "mentors";
        const showDates = !isOverallBatch && !isTaskBatch && activeTab !== "mentors";

        const searchLabel = isOverallBatch || isAttBatch
          ? "Search Batch"
          : isTaskOverall
          ? "Search Task"
          : isQuizOverall
          ? "Search Quiz"
          : isAttDatewise
          ? "Search Batch / Date"
          : isMentorOverall || isAttMentor
          ? "Search Mentor"
          : "Search Student";
        const searchPlaceholder = isOverallBatch || isAttBatch
          ? "Search batch name..."
          : isTaskOverall
          ? "Search task or batch..."
          : isQuizOverall
          ? "Search quiz title..."
          : isAttDatewise
          ? "Batch name or YYYY-MM-DD..."
          : isMentorOverall || isAttMentor
          ? "Search mentor name or email..."
          : "Name, PRN, email...";

        return (
          <div className="ad-filters-card">
            <div className="ad-filters-grid">
              <div className="ad-filter-field">
                <label className="ad-filter-label" htmlFor="ad-reports-search">{searchLabel}</label>
                <div style={{ position: "relative" }}>
                  <Search size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                  <input
                    id="ad-reports-search"
                    name="search"
                    type="text"
                    className="ad-filter-input"
                    style={{ paddingLeft: "30px" }}
                    placeholder={searchPlaceholder}
                    value={filters.search}
                    onChange={(e) => { setFilters({ ...filters, search: e.target.value }); setPage(1); }}
                  />
                </div>
              </div>

              {showAcademicYear && (
                <div className="ad-filter-field">
                  <label className="ad-filter-label">Academic Year</label>
                  <CustomSelect
                    value={filters.academicYear}
                    onChange={(v) => { setFilters({ ...filters, academicYear: v }); setPage(1); }}
                    options={[
                      { value: "all", label: "All Years" },
                      ...filterOptions.academicYears.map((y) => ({ value: y, label: y })),
                    ]}
                  />
                </div>
              )}

              {showDepartment && (
                <div className="ad-filter-field">
                  <label className="ad-filter-label">Department</label>
                  <CustomSelect
                    value={filters.departmentId}
                    onChange={(v) => { setFilters({ ...filters, departmentId: v }); setPage(1); }}
                    options={[
                      { value: "all", label: "All Departments" },
                      ...filterOptions.departments.map((d) => ({ value: String(d.id), label: `${d.code || d.name} — ${d.name}` })),
                    ]}
                  />
                </div>
              )}

              {(isMentorMentees || (activeTab === "attendance" && (attMode === "overall" || attMode === "student" || attMode === "mentor"))) && (
                <div className="ad-filter-field">
                  <label className="ad-filter-label">Mentor</label>
                  <CustomSelect
                    value={filters.mentorId}
                    onChange={(v) => { setFilters({ ...filters, mentorId: v }); setPage(1); }}
                    options={[
                      { value: "all", label: "All Mentors" },
                      ...((filterOptions.mentors && filterOptions.mentors.length > 0 ? filterOptions.mentors : reportData?.mentors) || []).map((m) => ({ value: String(m.id), label: m.name })),
                    ]}
                  />
                </div>
              )}

              <div className="ad-filter-field">
                <label className="ad-filter-label">Batch</label>
                <CustomSelect
                  value={isTaskBatch && effectiveTaskBatch?.id ? String(effectiveTaskBatch.id) : filters.batchId}
                  onChange={(v) => { setFilters({ ...filters, batchId: v }); setPage(1); }}
                  options={
                    isTaskBatch && filterOptions.batches.length > 0
                      ? filterOptions.batches.map((b) => ({ value: String(b.id), label: b.name }))
                      : [
                          { value: "all", label: "All Batches" },
                          ...filterOptions.batches.map((b) => ({ value: String(b.id), label: b.name })),
                        ]
                  }
                />
              </div>

              {activeTab === "attendance" && (attMode === "overall" || attMode === "student" || attMode === "mentor") && (
                <div className="ad-filter-field">
                  <label className="ad-filter-label">Attendance Status</label>
                  <CustomSelect
                    value={filters.status}
                    onChange={(v) => { setFilters({ ...filters, status: v }); setPage(1); }}
                    options={[
                      { value: "all", label: "All (Present & Absent)" },
                      { value: "present", label: "Present" },
                      { value: "absent", label: "Absent" },
                    ]}
                  />
                </div>
              )}

              {activeTab === "tasks" && (
                <>
                  <div className="ad-filter-field">
                    <label className="ad-filter-label">Task</label>
                    <CustomSelect
                      value={filters.taskId}
                      onChange={(v) => { setFilters({ ...filters, taskId: v }); setPage(1); }}
                      options={[
                        { value: "all", label: "All Tasks" },
                        ...filterOptions.tasks.map((t) => ({ value: String(t.id), label: t.title })),
                      ]}
                    />
                  </div>
                  {taskMode === "student" && (
                    <div className="ad-filter-field">
                      <label className="ad-filter-label">Task Status</label>
                      <CustomSelect
                        value={filters.status}
                        onChange={(v) => { setFilters({ ...filters, status: v }); setPage(1); }}
                        options={[
                          { value: "all", label: "All Statuses" },
                          { value: "completed", label: "Completed" },
                          { value: "pending", label: "Pending" },
                          { value: "overdue", label: "Overdue" },
                          { value: "partial", label: "Partial" },
                          { value: "failed", label: "Failed" },
                        ]}
                      />
                    </div>
                  )}
                </>
              )}

              {activeTab === "quizzes" && (
                <div className="ad-filter-field">
                  <label className="ad-filter-label">Quiz</label>
                  <CustomSelect
                    value={filters.quizId}
                    onChange={(v) => { setFilters({ ...filters, quizId: v }); setPage(1); }}
                    options={[
                      { value: "all", label: "All Quizzes" },
                      ...filterOptions.quizzes.map((q) => ({ value: String(q.id), label: q.title })),
                    ]}
                  />
                </div>
              )}

              {showDates && (
                <>
                  <div className="ad-filter-field">
                    <label className="ad-filter-label" htmlFor="ad-reports-start-date">Start Date</label>
                    <input
                      id="ad-reports-start-date"
                      name="startDate"
                      type="date"
                      className="ad-filter-input"
                      value={filters.startDate}
                      onChange={(e) => { setFilters({ ...filters, startDate: e.target.value }); setPage(1); }}
                    />
                  </div>

                  <div className="ad-filter-field">
                    <label className="ad-filter-label" htmlFor="ad-reports-end-date">End Date</label>
                    <input
                      id="ad-reports-end-date"
                      name="endDate"
                      type="date"
                      className="ad-filter-input"
                      value={filters.endDate}
                      onChange={(e) => { setFilters({ ...filters, endDate: e.target.value }); setPage(1); }}
                    />
                  </div>
                </>
              )}

              {activeTab === "attendance" && attMode === "mentor" && (
                <div className="ad-filter-field">
                  <label className="ad-filter-label">View Type</label>
                  <div style={{ display: "flex", alignItems: "center", gap: "16px", minHeight: "38px" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: 600, color: "#1e293b", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={attMentorView === "overall"}
                        onChange={() => { setAttMentorView("overall"); setPage(1); }}
                        style={{ width: "15px", height: "15px", accentColor: "#2563eb", cursor: "pointer" }}
                      />
                      <span>Overall</span>
                    </label>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: 600, color: "#1e293b", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={attMentorView === "student"}
                        onChange={() => { setAttMentorView("student"); setPage(1); }}
                        style={{ width: "15px", height: "15px", accentColor: "#2563eb", cursor: "pointer" }}
                      />
                      <span>Student Wise</span>
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Data Table */}
      <div className="ad-table-card">
        {error ? (
          <div style={{ padding: "32px", textAlign: "center", color: "#b91c1c", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        ) : loading ? (
          <div style={{ padding: "48px", textAlign: "center", color: "#64748b", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px" }}>
            <Loader2 size={18} className="animate-spin" />
            <span>Loading report data...</span>
          </div>
        ) : sortedRows.length === 0 ? (
          <div style={{ padding: "48px", textAlign: "center", color: "#64748b" }}>
            No records matched the selected filters.
          </div>
        ) : (
          <>
            <div className="ad-table-wrap">
              <table className="ad-reports-table">
                <thead>
                  <tr>
                    {columns.map((c) => (
                      <th key={c.key} onClick={() => handleSort(c.key)}>
                        {c.label}
                      </th>
                    ))}
                    {showCompleteReportCol && <th>Complete Report</th>}
                    {showAttendanceSheetCol && <th>Attendance Sheet</th>}
                    {showViewMenteesCol && <th>Mentees</th>}
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((r, idx) => (
                    <tr key={r.userId ? `${r.userId}-${idx}` : idx}>
                      {columns.map((c) => {
                        const val = typeof c.accessor === "function" ? c.accessor(r) : r[c.key];
                        if (c.key === "rank") {
                          const rNum = Number(r.rank);
                          const badgeBg =
                            rNum === 1 ? "#fef3c7" : rNum === 2 ? "#f1f5f9" : rNum === 3 ? "#ffedd5" : "#f8fafc";
                          const badgeColor =
                            rNum === 1 ? "#b45309" : rNum === 2 ? "#334155" : rNum === 3 ? "#c2410c" : "#475569";
                          return (
                            <td key={c.key}>
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  minWidth: "34px",
                                  padding: "3px 8px",
                                  borderRadius: "999px",
                                  fontWeight: 700,
                                  fontSize: "12px",
                                  background: badgeBg,
                                  color: badgeColor,
                                }}
                              >
                                #{r.rank}
                              </span>
                            </td>
                          );
                        }
                        if (c.isTaskMatrixCol) {
                          const low = String(val || "").toLowerCase();
                          const cls =
                            low.startsWith("completed") || low.startsWith("submitted") || low.startsWith("passed")
                              ? "ad-status-pill--ok"
                              : low.startsWith("failed") || low.startsWith("overdue")
                              ? "ad-status-pill--bad"
                              : "ad-status-pill--warn";
                          return (
                            <td key={c.key}>
                              <span className={`ad-status-pill ${cls}`}>{val || "Not Submitted"}</span>
                            </td>
                          );
                        }
                        if (c.key === "status") {
                          const low = String(val || "").toLowerCase();
                          const cls =
                            low.includes("pass") || low.includes("complet") || low === "present" || low === "regular" || low === "on track"
                              ? "ad-status-pill--ok"
                              : low === "partial" || low === "moderate"
                              ? "ad-status-pill--warn"
                              : low === "no sessions"
                              ? "ad-status-pill--info"
                              : "ad-status-pill--bad";
                          return (
                            <td key={c.key}>
                              <span className={`ad-status-pill ${cls}`}>{val || "—"}</span>
                            </td>
                          );
                        }
                        return (
                          <td key={c.key} className={c.key === "reasons" ? "ad-cell-wrap" : undefined}>
                            {val !== undefined && val !== null ? val : "—"}
                          </td>
                        );
                      })}
                      {showCompleteReportCol && (
                        <td>
                          {r.userId ? (
                            <button
                              type="button"
                              className="ad-rep-btn ad-rep-btn--ghost"
                              style={{ padding: "5px 10px", fontSize: "11.5px" }}
                              onClick={() => openCompleteStudentReport(r.userId)}
                            >
                              <Eye size={13} />
                              <span>View Report</span>
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                      )}
                      {showAttendanceSheetCol && (
                        <td>
                          {r.batchId && r.sessionDate ? (
                            <button
                              type="button"
                              className="ad-rep-btn ad-rep-btn--excel"
                              style={{ padding: "5px 10px", fontSize: "11.5px" }}
                              disabled={downloadingSheetKey === `${r.batchId}_${r.sessionDate}`}
                              onClick={() => handleDownloadAttendanceSheet(r)}
                            >
                              <FileSpreadsheet size={13} />
                              <span>
                                {downloadingSheetKey === `${r.batchId}_${r.sessionDate}`
                                  ? "Exporting..."
                                  : "Download (.xlsx)"}
                              </span>
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                      )}
                      {showViewMenteesCol && (
                        <td>
                          <button
                            type="button"
                            className="ad-rep-btn ad-rep-btn--ghost"
                            style={{ padding: "5px 10px", fontSize: "11.5px" }}
                            onClick={() => {
                              setFilters((prev) => ({ ...prev, mentorId: String(r.mentorId) }));
                              setMentorMode("mentees");
                              setPage(1);
                            }}
                          >
                            <Eye size={13} />
                            <span>View Mentees</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="ad-pagination-bar">
              <span>
                Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> ({pagination.total} total records)
              </span>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  className="ad-rep-btn ad-rep-btn--ghost"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <button
                  type="button"
                  className="ad-rep-btn ad-rep-btn--ghost"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Complete Individual Student Report Modal */}
      {(studentModalData || loadingStudent) &&
        createPortal(
          <div
            style={{
              position: "fixed",
              inset: 0,
              backgroundColor: "rgba(15, 23, 42, 0.65)",
              backdropFilter: "blur(6px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 100000,
              padding: "16px",
            }}
            onClick={() => !loadingStudent && setStudentModalData(null)}
          >
            <div
              style={{
                background: "#ffffff",
                borderRadius: "16px",
                width: "min(1120px, calc(100vw - 32px))",
                maxHeight: "90vh",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                border: "1px solid #cbd5e1",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {loadingStudent ? (
                <div style={{ padding: "56px 24px", textAlign: "center", color: "#475569", display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
                  <Loader2 size={28} className="ad-rep-spin" style={{ color: "#2563eb" }} />
                  <div style={{ fontWeight: 700, fontSize: "15px", color: "#0f172a" }}>Loading Complete Student Report...</div>
                  <div style={{ fontSize: "13px", color: "#64748b" }}>Fetching task submissions, quiz scores, and attendance history</div>
                </div>
              ) : (
                <>
                  <div style={{ padding: "16px 24px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                      <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#eff6ff", color: "#1d4ed8", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <UserCheck size={20} />
                      </div>
                      <div>
                        <h3 style={{ margin: 0, fontSize: "17px", fontWeight: 800, color: "#0f172a" }}>
                          {studentModalData.student.studentName} — Complete Report
                        </h3>
                        <p style={{ margin: "2px 0 0 0", fontSize: "12px", color: "#64748b" }}>
                          PRN: <strong>{studentModalData.student.rollNumber}</strong> • {studentModalData.student.department} • {studentModalData.student.batchName}
                        </p>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <button
                        type="button"
                        className="ad-rep-btn ad-rep-btn--excel"
                        onClick={() => exportCompleteStudentExcel(studentModalData)}
                      >
                        <FileSpreadsheet size={14} /> Download Complete Excel
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudentModalData(null)}
                        style={{ background: "#f1f5f9", border: "none", borderRadius: "8px", width: "32px", height: "32px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  </div>

                  <div style={{ padding: "20px 24px", flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: "16px", background: "#f8fafc" }}>
                    <div className="ad-kpi-grid" style={{ flexShrink: 0 }}>
                      <div className="ad-kpi-card ad-kpi-card--blue">
                        <span className="ad-kpi-label">Tasks Completed</span>
                        <span className="ad-kpi-val">{studentModalData.summary.completedTasks} / {studentModalData.summary.totalTasks}</span>
                      </div>
                      <div className="ad-kpi-card ad-kpi-card--cyan">
                        <span className="ad-kpi-label">Quizzes Attempted</span>
                        <span className="ad-kpi-val">{studentModalData.summary.quizzesAttempted} ({studentModalData.summary.avgQuizPct}%)</span>
                      </div>
                      <div className="ad-kpi-card ad-kpi-card--green">
                        <span className="ad-kpi-label">Attendance</span>
                        <span className="ad-kpi-val">{studentModalData.summary.presentCount} / {studentModalData.summary.totalSessions} ({studentModalData.summary.attendancePct}%)</span>
                      </div>
                    </div>

                    <div className="ad-table-card" style={{ flexShrink: 0 }}>
                      <div style={{ padding: "10px 14px", fontWeight: 700, fontSize: "13px", borderBottom: "1px solid #e2e8f0" }}>
                        Task Submission History ({studentModalData.tasks?.length || 0})
                      </div>
                      <div className="ad-table-wrap" style={{ maxHeight: "240px", overflowY: "auto", overflowX: "auto" }}>
                        <table className="ad-reports-table" style={{ width: "100%", tableLayout: "auto" }}>
                          <thead>
                            <tr><th>Task</th><th>Batch</th><th>Assigned</th><th>Status</th><th style={{ whiteSpace: "nowrap", textAlign: "right", paddingRight: "16px" }}>Marks</th></tr>
                          </thead>
                          <tbody>
                            {(studentModalData.tasks || []).length > 0 ? (
                              (studentModalData.tasks || []).map((t, i) => (
                                <tr key={i}>
                                  <td>{t.taskTitle}</td>
                                  <td>{t.batchName}</td>
                                  <td style={{ whiteSpace: "nowrap" }}>{t.assignedDate}</td>
                                  <td style={{ whiteSpace: "nowrap" }}>{t.status}</td>
                                  <td style={{ whiteSpace: "nowrap", textAlign: "right", paddingRight: "16px" }}>{t.marks || 0} / {t.maxMarks || 100}</td>
                                </tr>
                              ))
                            ) : (
                              <tr><td colSpan={5} style={{ textAlign: "center", color: "#64748b", padding: "16px" }}>No task submissions found.</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="ad-table-card" style={{ flexShrink: 0 }}>
                      <div style={{ padding: "10px 14px", fontWeight: 700, fontSize: "13px", borderBottom: "1px solid #e2e8f0" }}>
                        Quiz Participation &amp; Scores ({studentModalData.quizzes?.length || 0})
                      </div>
                      <div className="ad-table-wrap" style={{ overflowX: "auto" }}>
                        <table className="ad-reports-table" style={{ width: "100%", tableLayout: "auto" }}>
                          <thead>
                            <tr><th>Quiz</th><th>Date</th><th>Marks</th><th>Percentage</th><th>Status</th></tr>
                          </thead>
                          <tbody>
                            {(studentModalData.quizzes || []).length > 0 ? (
                              (studentModalData.quizzes || []).map((q, i) => (
                                <tr key={i}>
                                  <td>{q.quizTitle}</td>
                                  <td>{q.quizDate}</td>
                                  <td>{q.marksObtained} / {q.totalMarks}</td>
                                  <td>{q.percentage}%</td>
                                  <td>{q.status}</td>
                                </tr>
                              ))
                            ) : (
                              <tr><td colSpan={5} style={{ textAlign: "center", color: "#64748b", padding: "16px" }}>No quiz attempts recorded.</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="ad-table-card" style={{ flexShrink: 0 }}>
                      <div style={{ padding: "10px 14px", fontWeight: 700, fontSize: "13px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                        <span>Attendance History ({studentModalData.summary?.presentCount ?? 0} / {studentModalData.summary?.totalSessions ?? 0} attended)</span>
                        <span style={{ display: "inline-flex", gap: "6px", fontSize: "11.5px" }}>
                          <span style={{ padding: "2px 8px", borderRadius: "999px", background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0", fontWeight: 700 }}>
                            {studentModalData.summary?.presentCount ?? 0} Present
                          </span>
                          <span style={{ padding: "2px 8px", borderRadius: "999px", background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca", fontWeight: 700 }}>
                            {studentModalData.summary?.absentCount ?? 0} Absent / Missed
                          </span>
                        </span>
                      </div>
                      <div className="ad-table-wrap" style={{ overflowX: "auto" }}>
                        <table className="ad-reports-table" style={{ width: "100%", tableLayout: "auto" }}>
                          <thead>
                            <tr><th>Session Date</th><th>Batch</th><th style={{ whiteSpace: "nowrap", paddingRight: "16px" }}>Status</th></tr>
                          </thead>
                          <tbody>
                            {(studentModalData.attendance || []).length > 0 ? (
                              (studentModalData.attendance || []).map((a, i) => {
                                const st = String(a.status || "").toLowerCase();
                                const isPresent = st === "present" || st === "late";
                                const label = st === "present" ? "Present" : st === "late" ? "Late" : st === "absent" ? "Absent" : (a.status || "Not Attended");
                                return (
                                  <tr key={i}>
                                    <td style={{ whiteSpace: "nowrap" }}>{a.sessionDate}</td>
                                    <td>{a.batchName}</td>
                                    <td>
                                      <span
                                        style={{
                                          display: "inline-flex",
                                          alignItems: "center",
                                          padding: "2px 10px",
                                          borderRadius: "999px",
                                          fontSize: "12px",
                                          fontWeight: 700,
                                          background: isPresent ? "#ecfdf5" : "#fef2f2",
                                          color: isPresent ? "#047857" : "#b91c1c",
                                          border: `1px solid ${isPresent ? "#a7f3d0" : "#fecaca"}`,
                                        }}
                                      >
                                        {label}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })
                            ) : (
                              <tr><td colSpan={3} style={{ textAlign: "center", color: "#64748b", padding: "16px" }}>No attendance sessions recorded.</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Broadcast Mentor Report Modal */}
      {broadcastModalOpen &&
        createPortal(
          <div
            style={{
              position: "fixed",
              inset: 0,
              backgroundColor: "rgba(15, 23, 42, 0.65)",
              backdropFilter: "blur(6px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 100000,
              padding: "16px",
            }}
            onClick={() => !sendingBroadcast && setBroadcastModalOpen(false)}
          >
            <div
              style={{
                background: "#ffffff",
                borderRadius: "16px",
                width: "min(860px, calc(100vw - 32px))",
                minHeight: "540px",
                maxHeight: "90vh",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                border: "1px solid #cbd5e1",
                boxShadow: "0 20px 50px rgba(15, 23, 42, 0.25)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ padding: "16px 20px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <div style={{ width: "36px", height: "36px", borderRadius: "10px", background: "#eff6ff", color: "#1d4ed8", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Send size={18} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 800, color: "#0f172a" }}>
                      Broadcast Mentor Report
                    </h3>
                    <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                      Select mentor(s) and choose whether to broadcast Attendance or Task report
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !sendingBroadcast && setBroadcastModalOpen(false)}
                  style={{ background: "#f1f5f9", border: "none", borderRadius: "8px", width: "30px", height: "30px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                  <X size={15} />
                </button>
              </div>

              <div style={{ padding: "10px 20px", borderBottom: "1px solid #e2e8f0", display: "flex", gap: "8px", background: "#f8fafc" }}>
                {[
                  { id: "send", label: "Send Broadcast" },
                  { id: "history", label: `Broadcast History (${broadcastHistory.length})` },
                ].map((tab) => {
                  const active = broadcastTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setBroadcastTab(tab.id);
                        if (tab.id === "history") loadBroadcastHistory();
                      }}
                      style={{
                        padding: "6px 14px",
                        borderRadius: "999px",
                        border: active ? "1.5px solid #1d4ed8" : "1.5px solid #e2e8f0",
                        background: active ? "#eff6ff" : "#ffffff",
                        color: active ? "#1d4ed8" : "#475569",
                        fontSize: "12.5px",
                        fontWeight: active ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {broadcastTab === "history" ? (
                <div style={{ padding: "16px 20px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: "10px", background: "#f8fafc" }}>
                  {loadingBroadcastHistory ? (
                    <div style={{ padding: "32px", textAlign: "center", color: "#64748b", fontSize: "13px" }}>
                      Loading broadcast history...
                    </div>
                  ) : broadcastHistory.length === 0 ? (
                    <div style={{ padding: "32px", textAlign: "center", color: "#64748b", fontSize: "13px" }}>
                      No mentor report broadcasts sent yet.
                    </div>
                  ) : (
                    broadcastHistory.map((h) => {
                      const rawLines = String(h.message || "")
                        .split("\n")
                        .map((l) => l.replace(/\s+/g, " ").trim())
                        .filter(Boolean);

                      return (
                        <div
                          key={h.id}
                          style={{
                            background: "#ffffff",
                            border: "1px solid #e2e8f0",
                            borderRadius: "12px",
                            padding: "14px 16px",
                            display: "flex",
                            flexDirection: "column",
                            gap: "10px",
                            boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap", borderBottom: "1px solid #f1f5f9", paddingBottom: "8px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                              <span style={{ background: "#eff6ff", color: "#1d4ed8", fontWeight: 700, fontSize: "12px", padding: "3px 10px", borderRadius: "999px" }}>
                                {h.mentorName}
                              </span>
                              <span style={{ fontWeight: 700, fontSize: "13.5px", color: "#0f172a" }}>
                                {h.title}
                              </span>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                              <span style={{ fontSize: "11.5px", color: "#64748b", fontWeight: 500 }}>
                                {h.createdAt ? new Date(h.createdAt).toLocaleString() : ""}
                              </span>
                              <button
                                type="button"
                                disabled={deletingBroadcastId === h.id}
                                onClick={() => handleDeleteBroadcastHistory(h.id)}
                                title="Delete broadcast"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px",
                                  padding: "4px 9px",
                                  borderRadius: "7px",
                                  border: "1px solid #fecaca",
                                  background: "#fef2f2",
                                  color: "#dc2626",
                                  fontSize: "11.5px",
                                  fontWeight: 600,
                                  cursor: deletingBroadcastId === h.id ? "not-allowed" : "pointer",
                                }}
                              >
                                <Trash2 size={12} />
                                <span>{deletingBroadcastId === h.id ? "Deleting..." : "Delete"}</span>
                              </button>
                            </div>
                          </div>

                          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                            {rawLines.map((line, idx) => {
                              const lower = line.toLowerCase();
                              if (lower.startsWith("absent students:")) {
                                const listStr = line.replace(/^absent students:\s*/i, "");
                                const items = listStr ? listStr.split(",").map((s) => s.trim()).filter(Boolean) : [];
                                return (
                                  <div key={idx} style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "8px", padding: "8px 10px" }}>
                                    <div style={{ fontSize: "11px", fontWeight: 700, color: "#b91c1c", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: items.length > 0 ? "5px" : 0 }}>
                                      Absent Students
                                    </div>
                                    {items.length > 0 && (
                                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                                        {items.map((studentTxt, sIdx) => (
                                          <span key={sIdx} style={{ background: "#ffffff", border: "1px solid #fca5a5", color: "#991b1b", fontSize: "11.5px", fontWeight: 600, padding: "2px 8px", borderRadius: "6px" }}>
                                            {studentTxt}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              }
                              if (line.startsWith("•")) {
                                return (
                                  <div key={idx} style={{ fontSize: "12px", color: "#991b1b", fontWeight: 600, paddingLeft: "10px" }}>
                                    {line}
                                  </div>
                                );
                              }
                              if (lower.startsWith("action required:")) {
                                return (
                                  <div key={idx} style={{ background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", borderRadius: "8px", padding: "7px 10px", fontSize: "12px", fontWeight: 600 }}>
                                    {line}
                                  </div>
                                );
                              }
                              if (lower.startsWith("admin note:")) {
                                return (
                                  <div key={idx} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", color: "#334155", borderRadius: "8px", padding: "7px 10px", fontSize: "12px" }}>
                                    {line}
                                  </div>
                                );
                              }
                              return (
                                <div key={idx} style={{ fontSize: "12.5px", color: "#1e293b", fontWeight: 500, lineHeight: 1.45 }}>
                                  {line}
                                </div>
                              );
                            })}
                          </div>

                          <div style={{ fontSize: "11.5px", color: "#64748b", borderTop: "1px solid #f1f5f9", paddingTop: "6px" }}>
                            Sent by: <strong style={{ color: "#334155" }}>{h.sentBy}</strong>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                <>
                  <div style={{ padding: "18px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "16px" }}>
                    {broadcastFeedback.message && (
                      <div
                        style={{
                          padding: "10px 12px",
                          borderRadius: "8px",
                          fontSize: "13px",
                          fontWeight: 600,
                          background: broadcastFeedback.type === "success" ? "#dcfce7" : "#fee2e2",
                          color: broadcastFeedback.type === "success" ? "#166534" : "#991b1b",
                          border: `1px solid ${broadcastFeedback.type === "success" ? "#bbf7d0" : "#fecaca"}`,
                        }}
                      >
                        {broadcastFeedback.message}
                      </div>
                    )}

                    {/* Calendar Date Picker */}
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap", background: "#f8fafc", padding: "10px 14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
                      <div>
                        <div style={{ fontSize: "12px", fontWeight: 700, color: "#334155", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                          Select Date
                        </div>
                        <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "2px" }}>
                          Fetches absent students &amp; pending tasks for this date
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <input
                          type="date"
                          className="ad-filter-input"
                          value={broadcastDate}
                          onChange={(e) => setBroadcastDate(e.target.value)}
                          style={{ width: "170px", background: "#ffffff" }}
                        />
                        {loadingBroadcastPreview && (
                          <Loader2 size={16} className="ad-rep-spin" style={{ color: "#2563eb" }} />
                        )}
                      </div>
                    </div>

                    {/* Report Part Selection (Checkboxes) */}
                    <div>
                      <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "8px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                        What to Broadcast
                      </label>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
                        <label
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "12px",
                            padding: "12px 14px",
                            borderRadius: "10px",
                            border: broadcastAttendance ? "1.5px solid #2563eb" : "1.5px solid #e2e8f0",
                            background: broadcastAttendance ? "#eff6ff" : "#ffffff",
                            cursor: "pointer",
                            transition: "all 0.15s ease",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={broadcastAttendance}
                            onChange={(e) => setBroadcastAttendance(e.target.checked)}
                            style={{ width: "16px", height: "16px", margin: 0, accentColor: "#2563eb", cursor: "pointer", flexShrink: 0 }}
                          />
                          <div>
                            <div style={{ fontSize: "13.5px", fontWeight: 700, color: broadcastAttendance ? "#1e40af" : "#0f172a", lineHeight: 1.2 }}>
                              Attendance
                            </div>
                            <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "2px" }}>
                              Daily mentee attendance summary
                            </div>
                          </div>
                        </label>
                        <label
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "12px",
                            padding: "12px 14px",
                            borderRadius: "10px",
                            border: broadcastTask ? "1.5px solid #2563eb" : "1.5px solid #e2e8f0",
                            background: broadcastTask ? "#eff6ff" : "#ffffff",
                            cursor: "pointer",
                            transition: "all 0.15s ease",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={broadcastTask}
                            onChange={(e) => setBroadcastTask(e.target.checked)}
                            style={{ width: "16px", height: "16px", margin: 0, accentColor: "#2563eb", cursor: "pointer", flexShrink: 0 }}
                          />
                          <div>
                            <div style={{ fontSize: "13.5px", fontWeight: 700, color: broadcastTask ? "#1e40af" : "#0f172a", lineHeight: 1.2 }}>
                              Task
                            </div>
                            <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "2px" }}>
                              Today&apos;s tasks &amp; completion rate
                            </div>
                          </div>
                        </label>
                      </div>
                    </div>

                {/* Mentor Selection */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                    <label style={{ fontSize: "12px", fontWeight: 700, color: "#334155", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                      Select Mentors ({broadcastMentorIds.length} / {reportData?.mentors?.length || 0})
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const allIds = (reportData?.mentors || []).map((m) => Number(m.id));
                        setBroadcastMentorIds(broadcastMentorIds.length === allIds.length ? [] : allIds);
                      }}
                      style={{ background: "none", border: "none", color: "#2563eb", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}
                    >
                      {broadcastMentorIds.length === (reportData?.mentors?.length || 0) ? "Deselect All" : "Select All"}
                    </button>
                  </div>
                  <div style={{ maxHeight: "260px", overflowY: "auto", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "6px", display: "flex", flexDirection: "column", gap: "4px", background: "#f8fafc" }}>
                    {(reportData?.mentors || []).length === 0 ? (
                      <div style={{ padding: "14px", textAlign: "center", fontSize: "12.5px", color: "#64748b" }}>
                        No active mentors found for this institution.
                      </div>
                    ) : (
                      (reportData?.mentors || []).map((m) => {
                        const mId = Number(m.id);
                        const checked = broadcastMentorIds.includes(mId);
                        const p = broadcastPreviewMap[mId];
                        return (
                          <label
                            key={mId}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "10px",
                              padding: "8px 10px",
                              borderRadius: "8px",
                              background: checked ? "#eff6ff" : "#ffffff",
                              border: `1px solid ${checked ? "#bfdbfe" : "#e2e8f0"}`,
                              cursor: "pointer",
                              fontSize: "13px",
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setBroadcastMentorIds((prev) =>
                                  prev.includes(mId) ? prev.filter((id) => id !== mId) : [...prev, mId]
                                )
                              }
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                                <div>
                                  <span style={{ fontWeight: 600, color: "#0f172a" }}>{m.name}</span>
                                  {m.email && <span style={{ fontSize: "11.5px", color: "#64748b", marginLeft: "8px" }}>{m.email}</span>}
                                </div>
                                {p && (
                                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                    {broadcastAttendance && (
                                      p.hasAttendanceSession ? (
                                        <span
                                          style={{
                                            fontSize: "11px",
                                            fontWeight: 700,
                                            padding: "2px 8px",
                                            borderRadius: "999px",
                                            background: p.absentCount > 0 ? "#fee2e2" : "#dcfce7",
                                            color: p.absentCount > 0 ? "#b91c1c" : "#15803d",
                                          }}
                                        >
                                          {p.absentCount > 0 ? `Absent: ${p.absentCount}/${p.menteesCount}` : `All Present (${p.presentCount}/${p.menteesCount})`}
                                        </span>
                                      ) : (
                                        <span style={{ fontSize: "11px", fontWeight: 600, padding: "2px 8px", borderRadius: "999px", background: "#f1f5f9", color: "#64748b" }}>
                                          No session on {broadcastDate}
                                        </span>
                                      )
                                    )}
                                    {broadcastTask && (
                                      <span
                                        style={{
                                          fontSize: "11px",
                                          fontWeight: 700,
                                          padding: "2px 8px",
                                          borderRadius: "999px",
                                          background: p.pendingTasksCount > 0 ? "#fef3c7" : "#dcfce7",
                                          color: p.pendingTasksCount > 0 ? "#b45309" : "#15803d",
                                        }}
                                      >
                                        {p.tasksCount > 0
                                          ? `${p.tasksCount} Task(s) • ${p.pendingTasksCount} Pending`
                                          : `0 Tasks on ${broadcastDate}`}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                              {p && broadcastAttendance && p.hasAttendanceSession && p.absentStudents?.length > 0 && (
                                <div style={{ fontSize: "11px", color: "#b91c1c", marginTop: "3px" }}>
                                  Absent: {p.absentStudents.slice(0, 5).map((s) => s.name).join(", ")}
                                  {p.absentStudents.length > 5 ? ` +${p.absentStudents.length - 5} more` : ""}
                                </div>
                              )}
                            </div>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Optional Note */}
                <div>
                  <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "6px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    Optional Note
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Add a custom message or instructions for the selected mentor(s)..."
                    value={broadcastNote}
                    onChange={(e) => setBroadcastNote(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", resize: "vertical", boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div style={{ padding: "14px 20px", borderTop: "1px solid #e2e8f0", display: "flex", justifyContent: "flex-end", gap: "10px", background: "#f8fafc" }}>
                <button
                  type="button"
                  className="ad-rep-btn ad-rep-btn--ghost"
                  disabled={sendingBroadcast}
                  onClick={() => setBroadcastModalOpen(false)}
                >
                  {broadcastTab === "history" ? "Close" : "Cancel"}
                </button>
                {broadcastTab === "send" && (
                  <button
                    type="button"
                    className="ad-rep-btn ad-rep-btn--pdf"
                    disabled={sendingBroadcast || broadcastMentorIds.length === 0 || (!broadcastAttendance && !broadcastTask)}
                    onClick={handleSendMentorBroadcast}
                  >
                    <Send size={14} />
                    <span>{sendingBroadcast ? "Sending..." : "Send Broadcast"}</span>
                  </button>
                )}
              </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
