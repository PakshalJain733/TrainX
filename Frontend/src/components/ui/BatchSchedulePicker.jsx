import React, { useState, useEffect, useMemo } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Repeat, Clock, X } from "lucide-react";
import CustomSelect from "./CustomSelect";
import "./BatchSchedulePicker.css";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const REPEAT_OPTIONS = [
  { value: "none", label: "One-time (Selected dates)" },
  { value: "weekly", label: "Weekly (Same weekdays)" },
  { value: "monthly", label: "Monthly (Same day numbers)" },
  { value: "weekdays", label: "Every Weekday (Mon - Fri)" },
  { value: "daily", label: "Daily (Every day)" },
];

const toOrdinal = (n) => {
  const num = Number(n);
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
  switch (num % 10) {
    case 1: return `${num}st`;
    case 2: return `${num}nd`;
    case 3: return `${num}rd`;
    default: return `${num}th`;
  }
};

const formatTime12h = (time24) => {
  if (!time24 || !time24.includes(":")) return "";
  const [hRaw, mRaw] = time24.split(":");
  const h = parseInt(hRaw, 10);
  const m = parseInt(mRaw, 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "";
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
};

const formatDateShort = (iso, includeYear = false) => {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return includeYear
    ? `${d} ${SHORT_MONTHS[m - 1]} ${y}`
    : `${d} ${SHORT_MONTHS[m - 1]}`;
};

export function buildScheduleString(selectedDates, repeatMode, sessionTime) {
  const sorted = [...selectedDates].sort();
  const timeSuffix = sessionTime ? ` • ${formatTime12h(sessionTime)}` : "";

  if (repeatMode === "daily") {
    const startText = sorted.length > 0 ? ` (From ${formatDateShort(sorted[0], true)})` : "";
    return `Daily${startText}${timeSuffix}`.slice(0, 240);
  }

  if (repeatMode === "weekdays") {
    const startText = sorted.length > 0 ? ` (From ${formatDateShort(sorted[0], true)})` : "";
    return `Every Weekday (Mon-Fri)${startText}${timeSuffix}`.slice(0, 240);
  }

  if (sorted.length === 0) return "";

  if (repeatMode === "weekly") {
    const weekdayIndices = [...new Set(
      sorted.map((iso) => {
        const [y, m, d] = iso.split("-").map(Number);
        return new Date(y, m - 1, d).getDay();
      })
    )].sort((a, b) => a - b);
    const dayNames = weekdayIndices.map((idx) => WEEKDAY_HEADERS[idx]).join(", ");
    return `Weekly (${dayNames}) • From ${formatDateShort(sorted[0], true)}${timeSuffix}`.slice(0, 240);
  }

  if (repeatMode === "monthly") {
    const dayNums = [...new Set(sorted.map((iso) => parseInt(iso.split("-")[2], 10)))].sort((a, b) => a - b);
    const ordList = dayNums.slice(0, 6).map(toOrdinal).join(", ");
    const extra = dayNums.length > 6 ? ` +${dayNums.length - 6} more` : "";
    return `Monthly (${ordList}${extra})${timeSuffix}`.slice(0, 240);
  }

  // repeatMode === "none"
  const years = new Set(sorted.map((iso) => iso.split("-")[0]));
  const singleYear = years.size === 1 ? ` ${sorted[0].split("-")[0]}` : "";
  const formattedList = sorted.slice(0, 5).map((iso) => formatDateShort(iso, years.size > 1));
  const extra = sorted.length > 5 ? ` +${sorted.length - 5} more` : "";
  return `${formattedList.join(", ")}${extra}${singleYear}${timeSuffix}`.slice(0, 240);
}

export default function BatchSchedulePicker({ value = "", onChange, required = false, leftFields = null }) {
  const today = useMemo(() => new Date(), []);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDates, setSelectedDates] = useState([]);
  const [repeatMode, setRepeatMode] = useState("none");
  const [sessionTime, setSessionTime] = useState("");
  const [showRequiredError, setShowRequiredError] = useState(false);

  // Reset internal selections cleanly when parent clears schedule (e.g. after modal submit)
  useEffect(() => {
    if (!value) {
      setSelectedDates([]);
      setRepeatMode("none");
      setSessionTime("");
    } else {
      setShowRequiredError(false);
    }
  }, [value]);

  const emitSchedule = (nextDates, nextRepeat, nextTime) => {
    const formatted = buildScheduleString(nextDates, nextRepeat, nextTime);
    if (onChange) onChange(formatted);
  };

  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      cells.push({ day, iso });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleToggleDate = (iso) => {
    const next = selectedDates.includes(iso)
      ? selectedDates.filter((d) => d !== iso)
      : [...selectedDates, iso].sort();
    setSelectedDates(next);
    emitSchedule(next, repeatMode, sessionTime);
  };

  const handleRepeatChange = (nextRepeat) => {
    setRepeatMode(nextRepeat);
    emitSchedule(selectedDates, nextRepeat, sessionTime);
  };

  const handleTimeChange = (nextTime) => {
    setSessionTime(nextTime);
    emitSchedule(selectedDates, repeatMode, nextTime);
  };

  const handleClearDates = () => {
    setSelectedDates([]);
    emitSchedule([], repeatMode, sessionTime);
  };

  const calendarBlock = (
    <div className={`bsp-calendar-card${showRequiredError ? " has-error" : ""}`}>
      <div className="bsp-calendar-header">
        <button
          type="button"
          className="bsp-nav-btn"
          onClick={handlePrevMonth}
          title="Previous Month"
          aria-label="Previous Month"
        >
          <ChevronLeft size={16} />
        </button>
        <div className="bsp-month-label">
          <CalendarDays size={15} />
          <span>{MONTH_NAMES[viewMonth]} {viewYear}</span>
        </div>
        <button
          type="button"
          className="bsp-nav-btn"
          onClick={handleNextMonth}
          title="Next Month"
          aria-label="Next Month"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      <div className="bsp-weekdays-row">
        {WEEKDAY_HEADERS.map((wd) => (
          <span key={wd} className="bsp-weekday-cell">{wd}</span>
        ))}
      </div>

      <div className="bsp-days-grid">
        {calendarCells.map((cell, idx) => {
          if (!cell) {
            return <span key={`empty-${idx}`} className="bsp-day-empty" />;
          }
          const isSelected = selectedDates.includes(cell.iso);
          const isToday = cell.iso === todayIso;
          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => handleToggleDate(cell.iso)}
              className={`bsp-day-btn${isSelected ? " is-selected" : ""}${isToday ? " is-today" : ""}`}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      {selectedDates.length > 0 && (
        <div className="bsp-selected-chips-wrap">
          <div className="bsp-selected-meta">
            <span>{selectedDates.length} day{selectedDates.length === 1 ? "" : "s"} selected</span>
            <button type="button" className="bsp-clear-btn" onClick={handleClearDates}>
              Clear all
            </button>
          </div>
          <div className="bsp-chips-list">
            {selectedDates.map((iso) => (
              <span key={iso} className="bsp-date-chip">
                <span>{formatDateShort(iso, true)}</span>
                <button
                  type="button"
                  onClick={() => handleToggleDate(iso)}
                  title={`Remove ${iso}`}
                  aria-label={`Remove ${iso}`}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const controlsBlock = (
    <div className="bsp-controls-row">
      <div className="bsp-control-field">
        <label className="bsp-control-label">
          <Repeat size={13} />
          <span>Repeat Schedule</span>
        </label>
        <CustomSelect
          className="bsp-select"
          direction="down"
          value={repeatMode}
          options={REPEAT_OPTIONS}
          onChange={(val) => handleRepeatChange(val)}
          placeholder="Select repeat..."
        />
      </div>

      <div className="bsp-control-field bsp-time-field">
        <label className="bsp-control-label">
          <Clock size={13} />
          <span>Time (Optional)</span>
        </label>
        <input
          type="time"
          className="form-input-admin bsp-time-input"
          value={sessionTime}
          onChange={(e) => handleTimeChange(e.target.value)}
        />
      </div>
    </div>
  );

  const summaryBlock = (
    <div className={`bsp-summary-bar${value ? " has-value" : ""}`}>
      <span className="bsp-summary-title">Schedule Preview:</span>
      <span className="bsp-summary-value">
        {value || "Select days from the calendar or choose a repeat pattern"}
      </span>
    </div>
  );

  if (leftFields) {
    return (
      <div className="bsp-split-grid">
        <div className="bsp-split-col">
          {leftFields}
          {controlsBlock}
        </div>
        <div className="bsp-split-col">
          <div className="form-group-admin" style={{ position: "relative" }}>
            <label>Select Schedule Days *</label>
            {required && (
              <input
                type="text"
                required
                value={value || ""}
                onChange={() => {}}
                onInvalid={() => setShowRequiredError(true)}
                tabIndex={-1}
                aria-hidden="true"
                className="bsp-hidden-validator"
              />
            )}
            {calendarBlock}
            {showRequiredError && (
              <span className="bsp-error-text">Please select at least one day or repeat pattern.</span>
            )}
          </div>
          {summaryBlock}
        </div>
      </div>
    );
  }

  return (
    <div className="bsp-container">
      {required && (
        <input
          type="text"
          required
          value={value || ""}
          onChange={() => {}}
          onInvalid={() => setShowRequiredError(true)}
          tabIndex={-1}
          aria-hidden="true"
          className="bsp-hidden-validator"
        />
      )}
      {calendarBlock}
      {showRequiredError && (
        <span className="bsp-error-text">Please select at least one day or repeat pattern.</span>
      )}
      {controlsBlock}
      {summaryBlock}
    </div>
  );
}
