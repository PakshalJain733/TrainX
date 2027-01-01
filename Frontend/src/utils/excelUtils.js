import ExcelJS from "exceljs";

/**
 * Trigger a browser download for an Excel (.xlsx) file generated from an array of row objects.
 * Replacement for xlsx's json_to_sheet + writeFile without the vulnerable SheetJS dependency.
 *
 * @param {Array<Object>} rows
 * @param {Object} options
 * @param {string} [options.sheetName="Sheet1"]
 * @param {string} [options.fileName="export.xlsx"]
 * @param {Array<number|{wch?: number}>} [options.colWidths]
 * @param {Array<string>} [options.headers]
 */
export async function exportJsonToExcel(
  rows,
  { sheetName = "Sheet1", fileName = "export.xlsx", colWidths = [], headers = null } = {}
) {
  const workbook = new ExcelJS.Workbook();
  const safeSheetName = String(sheetName || "Sheet1")
    .slice(0, 31)
    .replace(/[:\\/?*[\]]/g, "_");
  const sheet = workbook.addWorksheet(safeSheetName);

  const safeRows = Array.isArray(rows) ? rows : [];
  const keys =
    Array.isArray(headers) && headers.length > 0
      ? headers
      : safeRows.length > 0
        ? Object.keys(safeRows[0])
        : [];

  if (keys.length > 0) {
    sheet.columns = keys.map((key, idx) => {
      const configured = colWidths[idx];
      let width = typeof configured === "number" ? configured : configured?.wch;
      if (!width) {
        let maxLen = String(key).length;
        for (const r of safeRows) {
          const val = r?.[key];
          const len = val !== null && val !== undefined ? String(val).length : 0;
          if (len > maxLen) maxLen = len;
        }
        width = Math.min(Math.max(maxLen + 3, 12), 50);
      }
      return { header: key, key, width };
    });

    safeRows.forEach((row) => {
      sheet.addRow(row);
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Unwrap an ExcelJS cell value into a plain primitive matching sheet_to_json({ defval: "" }).
 */
function unwrapCellValue(val) {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "object") {
    if (Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text || "").join("");
    }
    if (val.text !== undefined) return String(val.text);
    if (val.result !== undefined) return unwrapCellValue(val.result);
    if (val.hyperlink !== undefined) return String(val.text || val.hyperlink);
    return "";
  }
  return val;
}

/**
 * Simple RFC-4180 CSV parser so .csv uploads continue to work alongside .xlsx without SheetJS.
 */
function parseCsvToRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => String(v).trim() !== ""));
}

/**
 * Parse an uploaded .xlsx or .csv File/ArrayBuffer into an array of row objects
 * keyed by the first sheet's header row (with empty cells defaulting to "").
 *
 * @param {ArrayBuffer|Uint8Array} input
 * @param {string} [fileName=""]
 * @returns {Promise<Array<Object>>}
 */
export async function readSpreadsheetToJson(input, fileName = "") {
  const buffer = input instanceof ArrayBuffer ? input : input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
  const isCsv = String(fileName).toLowerCase().endsWith(".csv");

  if (isCsv) {
    const text = new TextDecoder("utf-8").decode(buffer).replace(/^\uFEFF/, "");
    const matrix = parseCsvToRows(text);
    if (matrix.length < 2) return [];
    const headers = matrix[0].map((h, i) => String(h || `Column_${i + 1}`).trim());
    return matrix.slice(1).map((vals) => {
      const obj = {};
      headers.forEach((h, i) => {
        obj[h] = vals[i] !== undefined ? vals[i] : "";
      });
      return obj;
    });
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) return [];

  const headerRow = worksheet.getRow(1);
  const headers = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    const raw = unwrapCellValue(cell.value);
    headers[colNumber] = String(raw || "").trim();
  });

  // Trim trailing empty headers and keep index mapping
  let maxCol = headers.length - 1;
  while (maxCol >= 1 && !headers[maxCol]) {
    maxCol--;
  }
  if (maxCol < 1) return [];

  const rows = [];
  for (let r = 2; r <= worksheet.rowCount; r++) {
    const row = worksheet.getRow(r);
    const obj = {};
    let hasValue = false;
    for (let c = 1; c <= maxCol; c++) {
      const header = headers[c] || `__EMPTY_${c}`;
      const val = unwrapCellValue(row.getCell(c).value);
      obj[header] = val;
      if (val !== "" && val !== null && val !== undefined) {
        hasValue = true;
      }
    }
    if (hasValue) rows.push(obj);
  }
  return rows;
}
