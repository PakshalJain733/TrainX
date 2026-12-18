import ExcelJS from "exceljs";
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
  const lastCol = colLetter(Math.max(5, totalCols));
  try {
    const response = await fetch(tpoHeaderBanner);
    const arrayBuffer = await response.arrayBuffer();
    const imageId = workbook.addImage({ buffer: arrayBuffer, extension: "png" });

    worksheet.mergeCells(`A1:${lastCol}4`);
    for (let r = 1; r <= 4; r += 1) worksheet.getRow(r).height = 20;
    worksheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
    const bannerSpan = Math.min(totalCols, 6);
    const bannerStartCol = Math.max(0, (totalCols - bannerSpan) / 2);
    worksheet.addImage(imageId, {
      tl: { col: bannerStartCol, row: 0 },
      br: { col: bannerStartCol + bannerSpan, row: 4 },
      editAs: "oneCell",
    });
  } catch {
    worksheet.mergeCells(`A1:${lastCol}2`);
    const c = worksheet.getCell("A1");
    c.value = collegeName || "TrainX Training & Placement Department";
    c.font = { bold: true, size: 13, color: { argb: "FF0F172A" } };
    c.alignment = { horizontal: "center", vertical: "middle" };
    worksheet.getRow(1).height = 24;
    worksheet.getRow(2).height = 20;
  }
}

function addFormattedTableSheet(workbook, { sheetName, title, subtitle, collegeName, columns, rows }) {
  const worksheet = workbook.addWorksheet(sheetName.slice(0, 31).replace(/[:\\/?*\[\]]/g, "_") || "Report", {
    pageSetup: {
      paperSize: 9,
      orientation: columns.length > 5 ? "landscape" : "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const totalCols = Math.max(columns.length, 5);
  const lastCol = colLetter(totalCols);

  worksheet.columns = columns.map((c) => ({ width: c.width || Math.min(Math.max(c.label.length + 6, 15), 34) }));

  // Row 5: Title
  worksheet.mergeCells(`A5:${lastCol}5`);
  const titleCell = worksheet.getCell("A5");
  titleCell.value = title;
  titleCell.font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  titleCell.border = thinBorder;
  worksheet.getRow(5).height = 26;

  // Row 6: Subtitle + Generation Date
  const split = Math.max(2, totalCols - 2);
  worksheet.mergeCells(`A6:${colLetter(split)}6`);
  const subCell = worksheet.getCell("A6");
  subCell.value = subtitle || collegeName || "TrainX Report";
  subCell.font = { bold: true, size: 10.5, color: { argb: "FF334155" } };
  subCell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
  subCell.border = thinBorder;

  worksheet.mergeCells(`${colLetter(split + 1)}6:${lastCol}6`);
  const dateCell = worksheet.getCell(`${colLetter(split + 1)}6`);
  dateCell.value = `Generated: ${getLocalTodayISO()}`;
  dateCell.font = { bold: true, size: 10.5, color: { argb: "FF334155" } };
  dateCell.alignment = { horizontal: "right", vertical: "middle", indent: 1 };
  dateCell.border = thinBorder;
  worksheet.getRow(6).height = 22;

  // Row 7: Header Row
  const headerRow = worksheet.getRow(7);
  headerRow.values = columns.map((c) => c.label);
  headerRow.height = 25;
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

  // Rows 8+: Data
  rows.forEach((r) => {
    const vals = columns.map((c) => {
      const v = typeof c.accessor === "function" ? c.accessor(r) : r[c.key];
      return v !== undefined && v !== null ? v : "—";
    });
    const row = worksheet.addRow(vals);
    row.height = 21;
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const colDef = columns[colNumber - 1];
      cell.font = { size: 10, color: { argb: "FF1E293B" } };
      cell.border = thinBorder;
      cell.alignment = {
        horizontal: colDef?.align || "center",
        vertical: "middle",
        indent: colDef?.align === "left" ? 1 : 0,
      };
    });
  });

  return worksheet;
}

export async function exportReportToExcel({ fileName, sheetName, title, subtitle, collegeName, columns, rows }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TrainX";
  workbook.created = new Date();

  const ws = addFormattedTableSheet(workbook, { sheetName, title, subtitle, collegeName, columns, rows });
  await addTpoBanner(workbook, ws, columns.length, collegeName);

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

export function exportReportToPdfPrint({ title, subtitle, collegeName, kpis = [], columns, rows }) {
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const kpiHtml = kpis.length
    ? `<div class="kpi-grid">${kpis
        .map((k) => `<div class="kpi-card"><div class="kpi-label">${esc(k.label)}</div><div class="kpi-val">${esc(k.value)}</div></div>`)
        .join("")}</div>`
    : "";

  const thHtml = columns.map((c) => `<th>${esc(c.label)}</th>`).join("");
  const trHtml = rows
    .map(
      (r) =>
        `<tr>${columns
          .map((c) => {
            const v = typeof c.accessor === "function" ? c.accessor(r) : r[c.key];
            return `<td>${esc(v !== undefined && v !== null ? v : "—")}</td>`;
          })
          .join("")}</tr>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(title)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 16px; }
    .brand-bar { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 14px; }
    .brand-title { font-size: 20px; font-weight: 800; color: #1e3a8a; margin: 0; }
    .college-sub { font-size: 12px; color: #475569; margin: 2px 0 0 0; }
    .meta-right { text-align: right; font-size: 11px; color: #475569; }
    .report-title { font-size: 16px; font-weight: 700; margin: 0 0 4px 0; color: #0f172a; }
    .report-sub { font-size: 12px; color: #64748b; margin: 0 0 14px 0; }
    .kpi-grid { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
    .kpi-card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; min-width: 120px; background: #f8fafc; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 15px; font-weight: 800; color: #1e3a8a; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background: #1e3a8a; color: #ffffff; padding: 7px 8px; text-align: left; font-weight: 700; }
    td { border: 1px solid #cbd5e1; padding: 6px 8px; }
    tr:nth-child(even) td { background: #f8fafc; }
  </style>
</head>
<body>
  <div class="brand-bar">
    <div>
      <h1 class="brand-title">TrainX — Institutional Report</h1>
      <p class="college-sub">${esc(collegeName || "Training & Placement Department")}</p>
    </div>
    <div class="meta-right">
      <div>Generated: <strong>${esc(getLocalTodayISO())}</strong></div>
      <div>Total Records: <strong>${rows.length}</strong></div>
    </div>
  </div>
  <h2 class="report-title">${esc(title)}</h2>
  <p class="report-sub">${esc(subtitle || "")}</p>
  ${kpiHtml}
  <table>
    <thead><tr>${thHtml}</tr></thead>
    <tbody>${trHtml}</tbody>
  </table>
  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`;

  const w = window.open("", "_blank", "width=1100,height=800");
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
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
