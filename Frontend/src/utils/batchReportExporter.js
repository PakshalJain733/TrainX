import ExcelJS from "exceljs";
import tpoHeaderBanner from "../assets/tpo-header.png";
import { apiFetch } from "./api";
import { getLocalTodayDDMMYYYY } from "./dateTime";

function colLetter(n) {
  let s = "";
  let num = n;
  while (num > 0) {
    const rem = (num - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    num = Math.floor((num - 1) / 26);
  }
  return s;
}

function shortDeptCode(raw) {
  const s = String(raw || "").trim();
  if (!s) return "GEN";
  const lower = s.toLowerCase();
  if (lower.includes("artificial intelligence") || lower === "ai&ml" || lower === "aiml") return "AIML";
  if (lower.includes("electronics and computer") || lower === "ecs") return "ECS";
  if (lower.includes("information technology") || lower === "it") return "IT";
  if (lower.includes("computer") || lower === "cs" || lower === "comps" || lower === "cse") return "CS";
  if (lower.includes("mechatronics") || lower === "mech") return "MECH";
  if (lower.includes("data science") || lower === "ds" || lower === "aids") return "AIDS";
  if (s.length <= 6) return s.toUpperCase();
  return s;
}

/**
 * Downloads and generates a formatted Excel report of task submissions for a batch,
 * matching the College TPO Attendance Sheet layout (TPO header, title, summary bar,
 * sorted student rows, and color-coded task statuses).
 */
export async function downloadBatchTaskReport(batchId, batchName = "", departmentFilter = "ALL") {
  if (!batchId) {
    throw new Error("Batch ID is required");
  }

  const cleanBatchId = String(batchId).replace(/[^0-9]/g, "") || batchId;
  const res = await apiFetch(`/batches/${cleanBatchId}/task-report`);

  if (res?.error) {
    throw new Error(res.error || "Failed to fetch task report data");
  }

  const reportData = res?.data || res;
  const rawStudents = reportData?.students || [];
  const normalizedDeptFilter = String(departmentFilter || "ALL").trim();
  const isDeptFiltered = normalizedDeptFilter && normalizedDeptFilter.toUpperCase() !== "ALL";
  const students = isDeptFiltered
    ? rawStudents.filter((s) => {
        const rawDept = String(s.department || "").trim();
        const shortDept = shortDeptCode(rawDept);
        return (
          shortDept.toLowerCase() === normalizedDeptFilter.toLowerCase() ||
          rawDept.toLowerCase() === normalizedDeptFilter.toLowerCase()
        );
      })
    : rawStudents;
  const tasks = reportData?.tasks || [];
  const batchMeta = reportData?.batch || {};
  const effectiveBatchName = batchName || batchMeta?.name || `Batch_${cleanBatchId}`;
  const batchCode = batchMeta?.code || "";

  if (!students || students.length === 0) {
    return {
      success: false,
      message: isDeptFiltered
        ? `No student records found for department "${normalizedDeptFilter}" in "${effectiveBatchName}".`
        : `No student records found to generate task report for "${effectiveBatchName}".`,
    };
  }

  // Sort students by Department (A-Z), then Roll Number (natural numeric order)
  const sortedStudents = [...students].sort((a, b) => {
    const deptA = shortDeptCode(a.department);
    const deptB = shortDeptCode(b.department);
    const deptCmp = deptA.localeCompare(deptB, undefined, { sensitivity: "base" });
    if (deptCmp !== 0) return deptCmp;
    const rollA = String(a.rollNo || "").trim();
    const rollB = String(b.rollNo || "").trim();
    return rollA.localeCompare(rollB, undefined, { numeric: true, sensitivity: "base" });
  });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TrainX";
  workbook.created = new Date();

  const safeSheetName = effectiveBatchName.slice(0, 31).replace(/[:\\/?*\[\]]/g, "_") || "Task Report";
  const worksheet = workbook.addWorksheet(safeSheetName, {
    pageSetup: {
      paperSize: 9, // A4
      orientation: tasks.length > 2 ? "landscape" : "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
  });

  const taskHeaders = tasks.map((t) => t.title || `Task ${t.id}`);
  const headers = [
    "Sr No",
    "Roll Number",
    "Full Name",
    "Department",
    ...taskHeaders,
    "Completed Tasks",
    "Total Score",
    "Max Score",
    "Completion (%)",
  ];
  const totalCols = headers.length;
  const lastCol = colLetter(totalCols);

  // Set column widths
  worksheet.columns = headers.map((h, i) => {
    if (i === 0) return { width: 8 };
    if (i === 1) return { width: 17 };
    if (i === 2) return { width: 28 };
    if (i === 3) return { width: 14 };
    if (i >= 4 && i < 4 + tasks.length) return { width: Math.min(Math.max(h.length + 4, 22), 34) };
    return { width: 16 };
  });

  // Embed College TPO Header Banner across A1:<lastCol>4
  try {
    const response = await fetch(tpoHeaderBanner);
    const arrayBuffer = await response.arrayBuffer();
    const imageId = workbook.addImage({
      buffer: arrayBuffer,
      extension: "png",
    });

    worksheet.mergeCells(`A1:${lastCol}4`);
    for (let r = 1; r <= 4; r += 1) {
      worksheet.getRow(r).height = 20;
    }
    const headerBannerCell = worksheet.getCell("A1");
    headerBannerCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
    const bannerSpan = Math.min(totalCols, 6);
    const bannerStartCol = Math.max(0, (totalCols - bannerSpan) / 2);
    worksheet.addImage(imageId, {
      tl: { col: bannerStartCol, row: 0 },
      br: { col: bannerStartCol + bannerSpan, row: 4 },
      editAs: "oneCell",
    });
  } catch (imgErr) {
    console.warn("Could not embed TPO header banner:", imgErr);
    worksheet.mergeCells(`A1:${lastCol}2`);
    const fallbackCell = worksheet.getCell("A1");
    fallbackCell.value =
      batchMeta?.college ||
      "VASANTDADA PATIL PRATISHTHAN'S COLLEGE OF ENGINEERING & VISUAL ARTS\nTRAINING AND PLACEMENT DEPARTMENT | AN AUTONOMOUS INSTITUTE";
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

  // Row 5: Heading (<Batch Name> Training)
  const rawBatchTitle = String(effectiveBatchName || "Batch").trim();
  const formattedTitle = rawBatchTitle;
  worksheet.mergeCells(`A5:${lastCol}5`);
  const titleCell = worksheet.getCell("A5");
  titleCell.value = formattedTitle;
  titleCell.font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  titleCell.border = thinBorder;
  worksheet.getRow(5).height = 28;

  // Row 6: Summary Bar
  const avgCompletion =
    sortedStudents.length > 0
      ? Math.round(sortedStudents.reduce((acc, s) => acc + Number(s.completionPercentage || 0), 0) / sortedStudents.length)
      : 0;

  const midCol = Math.max(3, Math.floor(totalCols / 2));
  const c1End = colLetter(2);
  const c2Start = colLetter(3);
  const c2End = colLetter(midCol);
  const c3Start = colLetter(midCol + 1);
  const c3End = colLetter(Math.max(midCol + 1, totalCols - 2));
  const c4Start = colLetter(totalCols - 1);

  worksheet.mergeCells(`A6:${c1End}6`);
  const cellBatchCode = worksheet.getCell("A6");
  cellBatchCode.value = `Batch Code: ${batchCode || "N/A"}`;
  cellBatchCode.font = { bold: true, size: 10.5, color: { argb: "FF334155" } };
  cellBatchCode.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
  cellBatchCode.alignment = { horizontal: "center", vertical: "middle" };
  cellBatchCode.border = thinBorder;

  worksheet.mergeCells(`${c2Start}6:${c2End}6`);
  const cellStudents = worksheet.getCell(`${c2Start}6`);
  cellStudents.value = `Students: ${sortedStudents.length}`;
  cellStudents.font = { bold: true, size: 10.5, color: { argb: "FF334155" } };
  cellStudents.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
  cellStudents.alignment = { horizontal: "center", vertical: "middle" };
  cellStudents.border = thinBorder;

  worksheet.mergeCells(`${c3Start}6:${c3End}6`);
  const cellTasks = worksheet.getCell(`${c3Start}6`);
  cellTasks.value = `Assigned Tasks: ${tasks.length}`;
  cellTasks.font = { bold: true, size: 10.5, color: { argb: "FF4F46E5" } };
  cellTasks.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF2FF" } };
  cellTasks.alignment = { horizontal: "center", vertical: "middle" };
  cellTasks.border = thinBorder;

  worksheet.mergeCells(`${c4Start}6:${lastCol}6`);
  const cellAvg = worksheet.getCell(`${c4Start}6`);
  cellAvg.value = `Avg Completion: ${avgCompletion}%`;
  cellAvg.font = { bold: true, size: 10.5, color: { argb: "FF15803D" } };
  cellAvg.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
  cellAvg.alignment = { horizontal: "center", vertical: "middle" };
  cellAvg.border = thinBorder;

  worksheet.getRow(6).height = 24;

  // Row 7: Left ("Batch Task Submission Report") | Right ("Date: YYYY-MM-DD")
  const splitCol = Math.max(3, totalCols - 2);
  const leftEnd = colLetter(splitCol);
  const rightStart = colLetter(splitCol + 1);

  worksheet.mergeCells(`A7:${leftEnd}7`);
  const sheetLabelCell = worksheet.getCell("A7");
  sheetLabelCell.value = "Batch Task Submission Report";
  sheetLabelCell.font = { bold: true, size: 11, color: { argb: "FF0F172A" } };
  sheetLabelCell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };

  worksheet.mergeCells(`${rightStart}7:${lastCol}7`);
  const dateRightCell = worksheet.getCell(`${rightStart}7`);
  dateRightCell.value = `Date: ${getLocalTodayDDMMYYYY()}`;
  dateRightCell.font = { bold: true, size: 11, color: { argb: "FF0F172A" } };
  dateRightCell.alignment = { horizontal: "right", vertical: "middle", indent: 1 };

  worksheet.getRow(7).height = 22;

  // Row 8: Blank spacer row
  worksheet.getRow(8).height = 18;

  // Row 9: Table Header
  const headerRow = worksheet.getRow(9);
  headerRow.values = headers;
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10.5, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF1E3A8A" } },
      left: { style: "thin", color: { argb: "FF1E3A8A" } },
      bottom: { style: "thin", color: { argb: "FF1E3A8A" } },
      right: { style: "thin", color: { argb: "FF1E3A8A" } },
    };
  });

  // Rows 9+: Student Rows
  sortedStudents.forEach((st, idx) => {
    const taskCells = tasks.map((t) => {
      const taskInfo = st.tasks?.[t.id];
      if (taskInfo && taskInfo.submitted) {
        const score = Number(taskInfo.score || 0);
        const maxPoints = Number(taskInfo.maxPoints || t.points || 100);
        return `${taskInfo.status || "Submitted"} (${score}/${maxPoints})`;
      }
      return "Not Submitted";
    });

    const row = worksheet.addRow([
      idx + 1,
      st.rollNo || `STU-${String(st.studentId).padStart(3, "0")}`,
      st.name || "Student",
      shortDeptCode(st.department),
      ...taskCells,
      `${st.completedTasks || 0}/${tasks.length}`,
      st.totalScore || 0,
      st.maxScore || 0,
      `${st.completionPercentage || 0}%`,
    ]);
    row.height = 21;

    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.font = { size: 10, color: { argb: "FF1E293B" } };
      cell.border = thinBorder;
      cell.alignment = {
        horizontal: colNumber === 3 ? "left" : "center",
        vertical: "middle",
        indent: colNumber === 3 ? 1 : 0,
      };

      // Color-code task status cells
      if (colNumber >= 5 && colNumber < 5 + tasks.length) {
        const val = String(cell.value || "").toLowerCase();
        if (val.startsWith("passed") || val.startsWith("completed") || val.startsWith("accepted")) {
          cell.font = { bold: true, size: 10, color: { argb: "FF15803D" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
        } else if (val.startsWith("partial")) {
          cell.font = { bold: true, size: 10, color: { argb: "FFB45309" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFBEB" } };
        } else if (val === "not submitted" || val.startsWith("failed") || val.startsWith("compilation")) {
          cell.font = { bold: true, size: 10, color: { argb: "FFB91C1C" } };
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
  const safeDeptSuffix = isDeptFiltered ? `_${normalizedDeptFilter.replace(/[^a-zA-Z0-9_-]/g, "_")}` : "";
  link.download = `${effectiveBatchName.replace(/[^a-zA-Z0-9_-]/g, "_")}${safeDeptSuffix}_Task_Report.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return {
    success: true,
    message: isDeptFiltered
      ? `Task submission report for "${effectiveBatchName}" (${normalizedDeptFilter}) downloaded successfully!`
      : `Task submission report for "${effectiveBatchName}" downloaded successfully!`,
  };
}

export default downloadBatchTaskReport;
