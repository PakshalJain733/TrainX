/**
 * Centralized timezone-safe Date & Time helpers for the TrainX Backend.
 * Ensures consistent IST (Asia/Kolkata, UTC+05:30) date calculations and formatting
 * regardless of the host server's OS timezone (e.g. UTC cloud VPS vs IST local).
 */

export const PORTAL_TIMEZONE = 'Asia/Kolkata';

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Safely parses a MySQL DATE, DATETIME, ISO string, or Date object.
 * - Date-only strings ("YYYY-MM-DD") are returned anchored at noon UTC so date math never shifts a day.
 * - MySQL datetime strings ("YYYY-MM-DD HH:MM:SS") without an explicit offset are parsed as UTC.
 */
export function parseDbDate(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }
  const str = String(val).trim();
  if (!str) return null;

  // Date-only "YYYY-MM-DD"
  const dateOnly = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const [, y, m, d] = dateOnly;
    return new Date(`${y}-${m}-${d}T12:00:00Z`);
  }

  // MySQL DATETIME/TIMESTAMP without timezone suffix
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(str)) {
    const d = new Date(str.replace(' ', 'T') + 'Z');
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Converts a DB timestamp/Date to a canonical UTC ISO string (`...Z`).
 */
export function toIsoUtc(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val.toISOString();
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return `${str}T00:00:00.000Z`;
  }
  const parsed = parseDbDate(str);
  return parsed ? parsed.toISOString() : str;
}

/**
 * Returns `YYYY-MM-DD` in IST (`Asia/Kolkata`).
 * - Preserves `"YYYY-MM-DD"` strings directly without timezone conversion.
 * - For `Date` objects coming from MySQL DATE columns at local midnight, or live `new Date()`,
 *   formats cleanly in `Asia/Kolkata` (en-CA locale yields YYYY-MM-DD).
 */
export function getISTDateString(val = new Date()) {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match && !trimmed.includes('T') && !/\d{2}:\d{2}:\d{2}/.test(trimmed)) {
      return match[1];
    }
  }
  const d = parseDbDate(val);
  if (!d) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: PORTAL_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    // Manual +05:30 offset fallback
    const istMs = d.getTime() + 330 * 60 * 1000;
    const ist = new Date(istMs);
    return `${ist.getUTCFullYear()}-${pad2(ist.getUTCMonth() + 1)}-${pad2(ist.getUTCDate())}`;
  }
}

/**
 * Formats a date into readable IST calendar date (e.g. "01 Dec 2026").
 */
export function formatISTDate(val, options = {}) {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    const [y, m, d] = val.trim().split('-').map(Number);
    const utcNoon = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return utcNoon.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: PORTAL_TIMEZONE,
      ...options,
    });
  }
  const d = parseDbDate(val);
  if (!d) return String(val);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: PORTAL_TIMEZONE,
    ...options,
  });
}

/**
 * Formats a date+time into readable IST timestamp (e.g. "01 Dec 2026, 01:30 AM").
 */
export function formatISTDateTime(val, options = {}) {
  const d = parseDbDate(val);
  if (!d) return val ? String(val) : '';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: PORTAL_TIMEZONE,
    ...options,
  });
}

/**
 * Formats time in IST (e.g. "01:30 AM").
 */
export function formatISTTime(val = new Date(), options = {}) {
  const d = parseDbDate(val);
  if (!d) return val ? String(val) : '';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: PORTAL_TIMEZONE,
    ...options,
  });
}

/**
 * Parses duration strings like "30 mins", "45 minutes", "1 hr", or numeric minutes.
 */
export function parseDurationMinutes(durationVal, fallback = 60) {
  if (typeof durationVal === 'number' && Number.isFinite(durationVal) && durationVal > 0) {
    return durationVal;
  }
  const str = String(durationVal || '').toLowerCase();
  const numMatch = str.match(/(\d+)/);
  if (!numMatch) return fallback;
  const num = parseInt(numMatch[1], 10);
  if (str.includes('hr') || str.includes('hour')) {
    return num * 60;
  }
  return num > 0 ? num : fallback;
}

/**
 * Combines a date string ("YYYY-MM-DD") and a human time string ("08:00 PM", "16:00",
 * "04:00 PM - 05:00 PM", or "Immediate / Now") into an accurate Date object in IST (+05:30).
 */
export function parseScheduleDateTime(dateStr, timeStr) {
  const cleanTime = String(timeStr || '').trim();
  if (!cleanTime || /immediate|now/i.test(cleanTime)) {
    return new Date();
  }

  const baseDateStr = getISTDateString(dateStr || new Date());
  const dateParts = baseDateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateParts) {
    return new Date();
  }

  // Extract start time from ranges like "04:00 PM - 05:00 PM"
  const startSegment = cleanTime.split(/\s*[-–to]+\s*/i)[0].trim();
  const timeMatch = startSegment.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (!timeMatch) {
    return new Date(`${baseDateStr}T10:00:00+05:30`);
  }

  let hours = parseInt(timeMatch[1], 10);
  const minutes = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
  const ampm = timeMatch[3] ? timeMatch[3].toUpperCase() : null;

  if (ampm === 'PM' && hours < 12) hours += 12;
  if (ampm === 'AM' && hours === 12) hours = 0;
  hours = Math.max(0, Math.min(23, hours));
  const safeMinutes = Math.max(0, Math.min(59, minutes));

  const isoIst = `${baseDateStr}T${pad2(hours)}:${pad2(safeMinutes)}:00+05:30`;
  const parsed = new Date(isoIst);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}
