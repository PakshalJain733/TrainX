import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import tpoHeaderBanner from "../assets/tpo-header.png";
import { getLocalTodayISO } from "./dateTime";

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

const thinBorder = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

async function addTpoBanner(workbook, worksheet, totalCols, collegeName) {
  const effectiveCols = Math.max(5, totalCols);
  const lastCol = colLetter(effectiveCols);
  try {
    const response = await fetch(tpoHeaderBanner);
    const arrayBuffer = await response.arrayBuffer();
    const imageId = workbook.addImage({ buffer: arrayBuffer, extension: "png" });

    worksheet.mergeCells(`A1:${lastCol}4`);
    for (let r = 1; r <= 4; r += 1) worksheet.getRow(r).height = 20;
    worksheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
    worksheet.addImage(imageId, {
      tl: { col: 0, row: 0 },
      br: { col: effectiveCols, row: 4 },
      editAs: "oneCell",
    });
  } catch {
    worksheet.mergeCells(`A1:${lastCol}2`);
    const c = worksheet.getCell("A1");
    c.value = collegeName || "VASANTDADA PATIL PRATISHTHAN'S COLLEGE OF ENGINEERING & VISUAL ARTS\nTRAINING AND PLACEMENT DEPARTMENT | AN AUTONOMOUS INSTITUTE";
    c.font = { bold: true, size: 12, color: { argb: "FF0F172A" } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    worksheet.getRow(1).height = 24;
    worksheet.getRow(2).height = 22;
  }
}

function addFormattedTableSheet(workbook, { sheetName, title, subtitle, trainerName, reportDate, collegeName, columns, rows }) {
  const hasSrNo = columns.some(
    (c) => String(c.key || "").toLowerCase() === "srno" || String(c.label || "").toLowerCase().replace(/\./g, "").trim() === "sr no"
  );
  const sheetColumns = hasSrNo
    ? columns
    : [{ key: "__srNo", label: "Sr. No.", width: 9, align: "center", accessor: (_r, idx) => idx + 1 }, ...columns];

  const worksheet = workbook.addWorksheet(sheetName.slice(0, 31).replace(/[:\\/?*\[\]]/g, "_") || "Report", {
    views: [{ state: "frozen", ySplit: 9 }],
    pageSetup: {
      paperSize: 9,
      orientation: sheetColumns.length > 5 ? "landscape" : "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
  });

  const totalCols = Math.max(sheetColumns.length, 5);
  const lastCol = colLetter(totalCols);

  worksheet.columns = sheetColumns.map((c) => ({ width: c.width || Math.min(Math.max(c.label.length + 6, 16), 34) }));

  // Row 5: Title (matches Previous Attendance Sheet)
  worksheet.mergeCells(`A5:${lastCol}5`);
  const titleCell = worksheet.getCell("A5");
  titleCell.value = title;
  titleCell.font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  titleCell.border = thinBorder;
  worksheet.getRow(5).height = 28;

  // Row 6: 4-cell Summary Bar (Institution | Records | Report Type | Date)
  const seg1End = Math.max(2, Math.floor(totalCols * 0.4));
  const seg2Col = seg1End + 1;
  const seg3Col = Math.min(totalCols - 1, seg2Col + 1);
  const seg4Start = Math.min(totalCols, seg3Col + 1);

  worksheet.mergeCells(`A6:${colLetter(seg1End)}6`);
  const instCell = worksheet.getCell("A6");
  instCell.value = trainerName ? `Trainer: ${trainerName}` : (subtitle || "All Trainers");
  instCell.font = { bold: true, size: 10.5, color: { argb: "FF334155" } };
  instCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
  instCell.alignment = { horizontal: "center", vertical: "middle" };
  instCell.border = thinBorder;

  if (seg2Col < seg3Col) {
    worksheet.mergeCells(`${colLetter(seg2Col)}6:${colLetter(seg3Col - 1)}6`);
  }
  const countCell = worksheet.getCell(`${colLetter(seg2Col)}6`);
  countCell.value = `Total Records: ${rows.length}`;
  countCell.font = { bold: true, size: 10.5, color: { argb: "FF15803D" } };
  countCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
  countCell.alignment = { horizontal: "center", vertical: "middle" };
  countCell.border = thinBorder;

  if (seg3Col < seg4Start - 1) {
    worksheet.mergeCells(`${colLetter(seg3Col)}6:${colLetter(seg4Start - 1)}6`);
  }
  if (seg3Col < totalCols) {
    const sheetTypeCell = worksheet.getCell(`${colLetter(seg3Col)}6`);
    sheetTypeCell.value = `Section: ${sheetName}`;
    sheetTypeCell.font = { bold: true, size: 10.5, color: { argb: "FF334155" } };
    sheetTypeCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
    sheetTypeCell.alignment = { horizontal: "center", vertical: "middle" };
    sheetTypeCell.border = thinBorder;
  }

  if (seg4Start <= totalCols) {
    if (seg4Start < totalCols) {
      worksheet.mergeCells(`${colLetter(seg4Start)}6:${lastCol}6`);
    }
    const dateCell = worksheet.getCell(`${colLetter(seg4Start)}6`);
    dateCell.value = `Date: ${reportDate || getLocalTodayISO()}`;
    dateCell.font = { bold: true, size: 10.5, color: { argb: "FF1E3A8A" } };
    dateCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF6FF" } };
    dateCell.alignment = { horizontal: "center", vertical: "middle" };
    dateCell.border = thinBorder;
  }
  worksheet.getRow(6).height = 24;

  // Row 7: Left (Sheet Label) | Right (Generated Date)
  const row7Split = Math.max(2, Math.floor(totalCols * 0.6));
  worksheet.mergeCells(`A7:${colLetter(row7Split)}7`);
  const sheetLabelCell = worksheet.getCell("A7");
  sheetLabelCell.value = title || "Report Sheet";
  sheetLabelCell.font = { bold: true, size: 11, color: { argb: "FF0F172A" } };
  sheetLabelCell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };

  worksheet.mergeCells(`${colLetter(row7Split + 1)}7:${lastCol}7`);
  const dateRightCell = worksheet.getCell(`${colLetter(row7Split + 1)}7`);
  dateRightCell.value = `Date: ${reportDate || getLocalTodayISO()}`;
  dateRightCell.font = { bold: true, size: 11, color: { argb: "FF0F172A" } };
  dateRightCell.alignment = { horizontal: "right", vertical: "middle", indent: 1 };
  worksheet.getRow(7).height = 22;

  // Row 8: Blank spacer row
  worksheet.getRow(8).height = 18;

  // Row 9: Table Header Row
  const headerRow = worksheet.getRow(9);
  headerRow.values = sheetColumns.map((c) => c.label);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF1E3A8A" } },
      left: { style: "thin", color: { argb: "FF1E3A8A" } },
      bottom: { style: "thin", color: { argb: "FF1E3A8A" } },
      right: { style: "thin", color: { argb: "FF1E3A8A" } },
    };
  });
  worksheet.autoFilter = { from: "A9", to: `${colLetter(sheetColumns.length)}9` };

  // Rows 10+: Data
  rows.forEach((r, rowIdx) => {
    const vals = sheetColumns.map((c) => {
      const v = typeof c.accessor === "function" ? c.accessor(r, rowIdx) : r[c.key];
      return v !== undefined && v !== null ? v : "—";
    });
    const row = worksheet.addRow(vals);
    let maxLines = 1;
    vals.forEach((v, idx) => {
      const colW = Math.max(12, (worksheet.columns[idx]?.width || 16) - 2);
      const lines = Math.ceil(String(v).length / colW);
      if (lines > maxLines) maxLines = lines;
    });
    row.height = Math.min(Math.max(20, maxLines * 15 + 6), 90);
    const rowBg = rowIdx % 2 === 1 ? "FFF8FAFC" : "FFFFFFFF";
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const colDef = sheetColumns[colNumber - 1];
      cell.font = { size: 10.5, color: { argb: "FF0F172A" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: rowBg } };
      cell.border = thinBorder;
      cell.alignment = {
        horizontal: colDef?.align || "center",
        vertical: "middle",
        wrapText: true,
        indent: colDef?.align === "left" ? 1 : 0,
      };
    });
  });

  return worksheet;
}

export async function exportReportToExcel({ fileName, sheetName, title, subtitle, trainerName, reportDate, collegeName, columns, rows }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TrainX";
  workbook.created = new Date();

  const ws = addFormattedTableSheet(workbook, { sheetName, title, subtitle, trainerName, reportDate, collegeName, columns, rows });
  await addTpoBanner(workbook, ws, ws.columnCount || columns.length, collegeName);

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${fileName.replace(/[^a-zA-Z0-9_-]/g, "_")}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportReportToCsv({ fileName, columns, rows }) {
  const escapeCsv = (val) => {
    const s = String(val ?? "");
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const headerLine = columns.map((c) => escapeCsv(c.label)).join(",");
  const dataLines = rows.map((r) =>
    columns
      .map((c) => {
        const v = typeof c.accessor === "function" ? c.accessor(r) : r[c.key];
        return escapeCsv(v !== undefined && v !== null ? v : "");
      })
      .join(",")
  );
  const csvContent = `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${fileName.replace(/[^a-zA-Z0-9_-]/g, "_")}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function loadImageAsDataUrl(src) {
  const response = await fetch(src);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function getImageDimensions(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 800, height: img.naturalHeight || 160 });
    img.onerror = () => resolve({ width: 800, height: 160 });
    img.src = dataUrl;
  });
}

export async function exportReportToPdf({ fileName, title, subtitle, collegeName, kpis = [], columns, rows }) {
  const doc = new jsPDF({
    orientation: columns.length > 5 ? "landscape" : "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  let cursorY = 10;

  // 1. Centered TPO / College Header Banner
  try {
    const dataUrl = await loadImageAsDataUrl(tpoHeaderBanner);
    const dims = await getImageDimensions(dataUrl);
    const maxBannerW = Math.min(pageWidth - marginX * 2, 165);
    const maxBannerH = 22;
    const ratio = Math.min(maxBannerW / dims.width, maxBannerH / dims.height);
    const drawW = dims.width * ratio;
    const drawH = dims.height * ratio;
    doc.addImage(dataUrl, "PNG", (pageWidth - drawW) / 2, cursorY, drawW, drawH);
    cursorY += drawH + 3;
  } catch {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(collegeName || "TrainX Training & Placement Department", pageWidth / 2, cursorY + 6, { align: "center" });
    cursorY += 10;
  }

  // Navy divider
  doc.setDrawColor(30, 58, 138);
  doc.setLineWidth(0.7);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 6;

  // 2. Title + Meta bar (separate lines so title and metadata never collide)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(30, 58, 138);
  doc.text(String(title || "TrainX Overall Report"), marginX, cursorY);
  cursorY += 5.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(String(subtitle || collegeName || "TrainX Training & Placement Department"), marginX, cursorY);
  doc.text(`Generated: ${getLocalTodayISO()}   |   Total Records: ${rows.length}`, pageWidth - marginX, cursorY, {
    align: "right",
  });
  cursorY += 6;

  // 3. KPI Summary Strip
  if (kpis.length > 0) {
    const gap = 3;
    const cardW = (pageWidth - marginX * 2 - gap * (kpis.length - 1)) / kpis.length;
    const cardH = 14;
    kpis.forEach((k, idx) => {
      const x = marginX + idx * (cardW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.roundedRect(x, cursorY, cardW, cardH, 1.5, 1.5, "FD");

      // Top accent line
      doc.setFillColor(37, 99, 235);
      doc.rect(x, cursorY, cardW, 1, "F");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(String(k.label || "").toUpperCase(), x + 2.5, cursorY + 5);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(String(k.value ?? 0), x + 2.5, cursorY + 11);
    });
    cursorY += cardH + 5;
  }

  // 4. Data Table
  const head = [["#", ...columns.map((c) => c.label)]];
  const body = rows.map((r, idx) => [
    idx + 1,
    ...columns.map((c) => {
      const v = typeof c.accessor === "function" ? c.accessor(r) : r[c.key];
      return v !== undefined && v !== null ? String(v) : "—";
    }),
  ]);

  const statusColIdx = columns.findIndex((c) => c.key === "status") + 1;
  const columnStyles = { 0: { halign: "center", cellWidth: 10 } };
  columns.forEach((c, idx) => {
    columnStyles[idx + 1] = { halign: c.align === "left" ? "left" : "center" };
  });

  autoTable(doc, {
    startY: cursorY,
    head,
    body,
    margin: { left: marginX, right: marginX, bottom: 14 },
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles,
    didParseCell: (data) => {
      if (data.section === "body" && statusColIdx > 0 && data.column.index === statusColIdx) {
        const low = String(data.cell.raw || "").toLowerCase();
        data.cell.styles.fontStyle = "bold";
        if (low.includes("on track") || low.includes("pass") || low.includes("complet") || low === "present") {
          data.cell.styles.fillColor = [220, 252, 231];
          data.cell.styles.textColor = [21, 128, 61];
        } else if (low === "moderate" || low === "partial") {
          data.cell.styles.fillColor = [254, 243, 199];
          data.cell.styles.textColor = [180, 83, 9];
        } else if (low.includes("attention") || low === "absent" || low.includes("pend")) {
          data.cell.styles.fillColor = [254, 226, 226];
          data.cell.styles.textColor = [185, 28, 28];
        }
      }
    },
  });

  // 5. Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, pageHeight - 10, pageWidth - marginX, pageHeight - 10);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`TrainX Training & Assessment Portal  •  ${collegeName || "Institutional Report"}`, marginX, pageHeight - 5.5);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 5.5, { align: "right" });
  }

  doc.save(`${fileName || "TrainX_Overall_Report"}.pdf`);
}

export async function exportCompleteStudentExcel(report) {
  if (!report?.student) return;
  const st = report.student;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TrainX";
  workbook.created = new Date();

  const summaryCols = [
    { key: "metric", label: "Metric", width: 28, align: "left" },
    { key: "value", label: "Value", width: 32, align: "left" },
  ];
  const summaryRows = [
    { metric: "Student Name", value: st.studentName },
    { metric: "Roll Number / PRN", value: st.rollNumber },
    { metric: "Department", value: st.departmentFull || st.department },
    { metric: "Batch", value: st.batchName },
    { metric: "Email", value: st.email },
    { metric: "Tasks Completed", value: `${report.summary.completedTasks} / ${report.summary.totalTasks} (${report.summary.taskCompletionPct}%)` },
    { metric: "Quizzes Attempted", value: report.summary.quizzesAttempted },
    { metric: "Average Quiz Score", value: `${report.summary.avgQuizPct}%` },
    { metric: "Attendance", value: `${report.summary.presentCount} / ${report.summary.totalSessions} (${report.summary.attendancePct}%)` },
  ];
  const s1 = addFormattedTableSheet(workbook, {
    sheetName: "Student Summary",
    title: `${st.studentName} — Complete Performance Report`,
    subtitle: `${st.rollNumber} • ${st.department} • ${st.batchName}`,
    collegeName: st.collegeName,
    columns: summaryCols,
    rows: summaryRows,
  });
  await addTpoBanner(workbook, s1, 5, st.collegeName);

  const taskCols = [
    { key: "taskTitle", label: "Task Title", width: 28, align: "left" },
    { key: "batchName", label: "Batch", width: 18 },
    { key: "assignedDate", label: "Assigned Date", width: 14 },
    { key: "status", label: "Status", width: 14 },
    { key: "marks", label: "Marks", width: 14, accessor: (r) => `${r.marks || 0} / ${r.maxMarks || 100}` },
  ];
  addFormattedTableSheet(workbook, {
    sheetName: "Task History",
    title: `${st.studentName} — Task Submissions`,
    subtitle: `Completed: ${report.summary.completedTasks}/${report.summary.totalTasks}`,
    collegeName: st.collegeName,
    columns: taskCols,
    rows: report.tasks || [],
  });

  const quizCols = [
    { key: "quizTitle", label: "Quiz Title", width: 28, align: "left" },
    { key: "quizDate", label: "Quiz Date", width: 14 },
    { key: "marksObtained", label: "Marks", width: 14, accessor: (r) => `${r.marksObtained ?? 0} / ${r.totalMarks ?? 0}` },
    { key: "percentage", label: "Percentage", width: 14, accessor: (r) => `${r.percentage ?? 0}%` },
    { key: "status", label: "Status", width: 14 },
  ];
  addFormattedTableSheet(workbook, {
    sheetName: "Quiz History",
    title: `${st.studentName} — Quiz Performance`,
    subtitle: `Average Score: ${report.summary.avgQuizPct}%`,
    collegeName: st.collegeName,
    columns: quizCols,
    rows: report.quizzes || [],
  });

  const attCols = [
    { key: "sessionDate", label: "Session Date", width: 16 },
    { key: "batchName", label: "Batch", width: 22 },
    { key: "status", label: "Status", width: 14 },
  ];
  addFormattedTableSheet(workbook, {
    sheetName: "Attendance History",
    title: `${st.studentName} — Attendance History`,
    subtitle: `Attendance: ${report.summary.attendancePct}%`,
    collegeName: st.collegeName,
    columns: attCols,
    rows: report.attendance || [],
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${String(st.studentName || "Student").replace(/[^a-zA-Z0-9_-]/g, "_")}_Complete_Report.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
