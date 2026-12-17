const SHORT_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAY_MAP = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function toIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseReadableDate(str) {
  if (!str) return null;
  const clean = String(str).trim();
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }
  const dmyMatch = clean.match(/(\d{1,2})\s+([A-Za-z]{3,9})(?:\s+(\d{4}))?/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const monthIdx = SHORT_MONTHS.indexOf(dmyMatch[2].slice(0, 3).toLowerCase());
    const year = dmyMatch[3] ? Number(dmyMatch[3]) : new Date().getFullYear();
    if (monthIdx >= 0 && day >= 1 && day <= 31) {
      return new Date(year, monthIdx, day);
    }
  }
  const parsed = new Date(clean);
  return isNaN(parsed.getTime()) ? null : startOfDay(parsed);
}

function extractTimeSuffix(scheduleStr) {
  const m = String(scheduleStr || "").match(/•\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?(?:\s*-\s*\d{1,2}:\d{2}\s*(?:AM|PM)?)?)\s*$/i);
  return m ? m[1].trim() : "";
}

/**
 * Generates upcoming class occurrences from batches based on the schedule
 * selected by Admin during batch creation.
 */
export function generateUpcomingBatchSessions(batches = [], { maxPerBatch = 4, lookaheadDays = 30 } = {}) {
  if (!Array.isArray(batches) || batches.length === 0) return [];

  const today = startOfDay(new Date());
  const results = [];

  batches.forEach((b) => {
    const batchStatus = String(b?.status || "active").toLowerCase();
    if (batchStatus === "inactive" || batchStatus === "archived") return;

    const schedule = String(b?.schedule || "").trim();
    const fallbackDate = b?.date ? parseReadableDate(b.date) : null;
    const batchName = b?.name || b?.batchName || b?.batch_name || "Batch";
    const batchCode = b?.code || b?.batchCode || b?.batch_code || "";
    const batchTopic = b?.topic || b?.subject || "";
    const timeStr = extractTimeSuffix(schedule) || "Scheduled Session";

    const pushOccurrence = (dateObj) => {
      results.push({
        id: `batch-${b.id}-${toIsoDate(dateObj)}`,
        title: batchTopic ? `${batchName} — ${batchTopic}` : `${batchName} Class`,
        batch: batchCode ? `${batchName} (${batchCode})` : batchName,
        date: toIsoDate(dateObj),
        time: timeStr,
        room: b?.college || "Batch Schedule",
        status: toIsoDate(dateObj) === toIsoDate(today) ? "Today" : "Scheduled",
        scheduleText: schedule,
      });
    };

    if (!schedule) {
      if (fallbackDate && fallbackDate >= today) {
        pushOccurrence(fallbackDate);
      }
      return;
    }

    // Parse "From <date>" if present
    const fromMatch = schedule.match(/From\s+(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}|\d{4}-\d{2}-\d{2})/i);
    const startDate = fromMatch ? parseReadableDate(fromMatch[1]) : fallbackDate;
    const effectiveStart = startDate && startDate > today ? startDate : today;

    let count = 0;

    if (/^Daily\b/i.test(schedule)) {
      for (let i = 0; i < lookaheadDays && count < maxPerBatch; i++) {
        const d = new Date(effectiveStart);
        d.setDate(effectiveStart.getDate() + i);
        pushOccurrence(d);
        count++;
      }
      return;
    }

    if (/^Every Weekday\b/i.test(schedule)) {
      for (let i = 0; i < lookaheadDays && count < maxPerBatch; i++) {
        const d = new Date(effectiveStart);
        d.setDate(effectiveStart.getDate() + i);
        const day = d.getDay();
        if (day >= 1 && day <= 5) {
          pushOccurrence(d);
          count++;
        }
      }
      return;
    }

    const weeklyMatch = schedule.match(/^Weekly\s*\(([^)]+)\)/i);
    if (weeklyMatch) {
      const targetDays = new Set(
        weeklyMatch[1]
          .split(",")
          .map((s) => WEEKDAY_MAP[s.trim().toLowerCase()])
          .filter((n) => n !== undefined)
      );
      if (targetDays.size > 0) {
        for (let i = 0; i < lookaheadDays && count < maxPerBatch; i++) {
          const d = new Date(effectiveStart);
          d.setDate(effectiveStart.getDate() + i);
          if (targetDays.has(d.getDay())) {
            pushOccurrence(d);
            count++;
          }
        }
      }
      return;
    }

    const monthlyMatch = schedule.match(/^Monthly\s*\(([^)]+)\)/i);
    if (monthlyMatch) {
      const targetDates = new Set(
        monthlyMatch[1]
          .split(",")
          .map((s) => parseInt(s.replace(/[^0-9]/g, ""), 10))
          .filter((n) => Number.isFinite(n) && n >= 1 && n <= 31)
      );
      if (targetDates.size > 0) {
        for (let i = 0; i < 62 && count < maxPerBatch; i++) {
          const d = new Date(effectiveStart);
          d.setDate(effectiveStart.getDate() + i);
          if (targetDates.has(d.getDate())) {
            pushOccurrence(d);
            count++;
          }
        }
      }
      return;
    }

    // One-time / comma-separated dates e.g. "12 Dec, 14 Dec 2026"
    const yearMatch = schedule.match(/\b(20\d{2})\b/);
    const defaultYear = yearMatch ? Number(yearMatch[1]) : today.getFullYear();
    const dateMatches = [...schedule.matchAll(/(\d{1,2})\s+([A-Za-z]{3,9})(?:\s+(20\d{2}))?/g)];
    dateMatches.forEach((m) => {
      if (count >= maxPerBatch) return;
      const day = Number(m[1]);
      const monthIdx = SHORT_MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
      const yr = m[3] ? Number(m[3]) : defaultYear;
      if (monthIdx >= 0 && day >= 1 && day <= 31) {
        const d = new Date(yr, monthIdx, day);
        if (d >= today) {
          pushOccurrence(d);
          count++;
        }
      }
    });
  });

  return results.sort((a, b) => a.date.localeCompare(b.date));
}
