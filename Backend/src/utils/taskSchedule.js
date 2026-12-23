/**
 * Helpers for scheduled batch task visibility and release timing.
 *
 * `scheduled_at` is stored in the same string format as `deadline`
 * (e.g. "2026-12-23T11:00" from HTML datetime-local input).
 * Naive YYYY-MM-DD[ T]HH:mm(:ss) values are interpreted as IST (+05:30)
 * so scheduled times behave consistently on both local IST and UTC servers.
 */

export function parseScheduledAtMs(scheduledAt) {
  if (!scheduledAt || typeof scheduledAt !== 'string') return NaN;
  const clean = scheduledAt.trim();
  if (!clean) return NaN;

  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return Date.parse(`${clean}T00:00:00.000+05:30`);
  }
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(clean)) {
    const iso = clean.replace(' ', 'T');
    const withSec = iso.length === 16 ? `${iso}:00` : iso;
    return Date.parse(`${withSec}+05:30`);
  }
  return Date.parse(clean);
}

/**
 * Returns true if the task has no scheduled time OR its scheduled release time has passed.
 */
export function isTaskPublished(taskOrScheduledAt) {
  const raw = typeof taskOrScheduledAt === 'string'
    ? taskOrScheduledAt
    : (taskOrScheduledAt?.scheduled_at ?? taskOrScheduledAt?.scheduledAt ?? null);
  const ms = parseScheduledAtMs(raw);
  if (isNaN(ms)) return true;
  return ms <= Date.now();
}

export function isTaskScheduledForFuture(taskOrScheduledAt) {
  return !isTaskPublished(taskOrScheduledAt);
}

/**
 * Normalize a user-supplied scheduled_at string (empty -> null).
 */
export function normalizeScheduledAt(raw) {
  if (raw === undefined || raw === null) return null;
  const clean = String(raw).trim();
  return clean ? clean : null;
}
