import ExcelJS from "exceljs";
import tpoHeaderBanner from "../assets/tpo-header.png";
import { formatDateDDMMYYYY } from "./dateTime";

/**
 * Exports a session attendance roster to a formatted TPO-header Excel (.xlsx) sheet.
 */
export async function exportRosterToExcel(record, departmentFilter = "ALL") {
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
  const absentCount = Math.max(0, portalTotal - presentCount);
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
  dateRightCell.value = `Date: ${formatDateDDMMYYYY(record.date, "")}`;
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
  link.download = `Attendance_${record.batchCode || "Batch"}${deptFilePart}_${formatDateDDMMYYYY(record.date, "Sheet")}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
