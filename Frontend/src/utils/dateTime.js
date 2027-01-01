/**
 * Centralized timezone-safe Date & Time helpers for the TrainX Frontend.
 * Prevents UTC off-by-one day bugs (e.g. `new Date().toISOString().split('T')[0]`
 * returning yesterday between 12:00 AM and 5:30 AM IST) and ensures consistent
 * local time/date rendering across dashboards, calendars, and notifications.
 */

const pad2 = (n) => String(n).padStart(2, "0");

/**
 * Returns today's date (or the given Date's local calendar date) as `YYYY-MM-DD`
 * in the user's local timezone (never UTC `toISOString()`).
 */
export function getLocalTodayISO(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Returns today's date (or the given Date's local calendar date) as `DD-MM-YYYY`
 * for user-facing downloaded reports and exports.
 */
export function getLocalTodayDDMMYYYY(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
}

/**
 * Formats any `YYYY-MM-DD` string (or string containing `YYYY-MM-DD` dates, or Date)
 * into `DD-MM-YYYY` format for downloaded reports.
 */
export function formatDateDDMMYYYY(val, fallback = "") {
  if (!val) return fallback;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? fallback : getLocalTodayDDMMYYYY(val);
  }
  const str = String(val).trim();
  if (!str) return fallback;
  if (/\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.replace(/(\d{4})-(\d{2})-(\d{2})/g, "$3-$2-$1");
  }
  return str;
}

/**
 * Safely parses any portal date value (`Date`, `YYYY-MM-DD`, MySQL `YYYY-MM-DD HH:MM:SS`,
 * or ISO timestamp `...Z` / `+05:30`).
 * - Date-only strings (`YYYY-MM-DD`) are parsed as **local calendar midnight**
 *   so they never shift back a day in any timezone.
 * - MySQL datetime strings without a timezone suffix are treated as UTC (`Z`).
 */
export function parsePortalDate(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }

  const str = String(val).trim();
  if (!str) return null;

  // Date-only "YYYY-MM-DD" -> interpret as local calendar date (not UTC midnight)
  const dateOnly = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const y = Number(dateOnly[1]);
    const m = Number(dateOnly[2]);
    const d = Number(dateOnly[3]);
    const localDate = new Date(y, m - 1, d, 0, 0, 0, 0);
    return Number.isNaN(localDate.getTime()) ? null : localDate;
  }

  // MySQL DATETIME / TIMESTAMP without timezone suffix -> treat as UTC
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(str)) {
    const utcDate = new Date(str.replace(" ", "T") + "Z");
    if (!Number.isNaN(utcDate.getTime())) return utcDate;
  }

  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Converts any date/timestamp into a local `YYYY-MM-DD` string.
 */
export function toLocalDateISO(val, fallback = "") {
  if (!val) return fallback;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  }
  const d = parsePortalDate(val);
  if (!d) return fallback;
  return getLocalTodayISO(d);
}

/**
 * Formats a date unambiguously in the user's local timezone (e.g. "01 Dec 2026").
 */
export function formatLocalDate(val, fallback = "—", options = {}) {
  if (!val) return fallback;
  const d = parsePortalDate(val);
  if (!d) return typeof val === "string" ? val : fallback;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...options,
  });
}

/**
 * Formats a date and time in the user's local timezone (e.g. "01 Dec 2026, 01:30 AM").
 */
export function formatLocalDateTime(val, fallback = "—", options = {}) {
  if (!val) return fallback;
  const d = parsePortalDate(val);
  if (!d) return typeof val === "string" ? val : fallback;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    ...options,
  });
}

/**
 * Formats a time value in the user's local timezone (e.g. "01:30 AM").
 */
export function formatLocalTime(val = new Date(), fallback = "—", options = {}) {
  if (!val) return fallback;
  const d = parsePortalDate(val);
  if (!d) return typeof val === "string" ? val : fallback;
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    ...options,
  });
}

/**
 * Parses a time string ("08:00 PM", "20:00", "04:00 PM - 05:00 PM") into { hours, minutes }.
 */
export function parseTimeSlot(timeStr, defaultHours = 20, defaultMinutes = 0) {
  const clean = String(timeStr || "").trim();
  if (!clean || /immediate|now/i.test(clean)) {
    const now = new Date();
    return { hours: now.getHours(), minutes: now.getMinutes() };
  }
  const firstPart = clean.split(/\s*[-–to]+\s*/i)[0].trim().toUpperCase();
  const match = firstPart.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/);
  if (!match) return { hours: defaultHours, minutes: defaultMinutes };

  let h = parseInt(match[1], 10);
  const m = match[2] ? parseInt(match[2], 10) : 0;
  const ampm = match[3];
  if (ampm === "PM" && h < 12) h += 12;
  if (ampm === "AM" && h === 12) h = 0;

  return {
    hours: Math.max(0, Math.min(23, h)),
    minutes: Math.max(0, Math.min(59, m)),
  };
}
