import type { LocalParts, Weekday } from "./types";

export const WEEKDAYS: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const WEEKDAY_SET = new Set<string>(WEEKDAYS);

const PREV_DAY: Record<Weekday, Weekday> = {
  mon: "sun",
  tue: "mon",
  wed: "tue",
  thu: "wed",
  fri: "thu",
  sat: "fri",
  sun: "sat",
};

// Intl.DateTimeFormat construction is expensive and ibb8 evaluates per
// incoming message, so keep one formatter per timezone for the process
// lifetime. Invalid timezones throw inside the constructor and are never
// cached.
const formatters = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = formatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    formatters.set(timeZone, fmt);
  }
  return fmt;
}

/**
 * Local weekday, calendar date and minutes-from-midnight of `now` in `tz`.
 * Throws RangeError on an invalid timezone (evaluatePolicy/ruleMatches catch
 * it; kori should gate with isValidTimezone at write time).
 */
export function localParts(tz: string, now: Date): LocalParts {
  const parts = getFormatter(tz).formatToParts(now);
  const v: Record<string, string> = {};
  for (const p of parts) v[p.type] = p.value;
  // With hour12: false, ICU renders local midnight as hour "24" of the day
  // that is starting; the date parts are already correct, only the hour
  // needs normalizing.
  const hour = v.hour === "24" ? 0 : Number(v.hour);
  return {
    weekday: (v.weekday || "").slice(0, 3).toLowerCase() as Weekday,
    date: `${v.year}-${v.month}-${v.day}`,
    minutes: hour * 60 + Number(v.minute),
  };
}

/** Intl probe — for kori write-time validation. */
export function isValidTimezone(tz: string): boolean {
  if (typeof tz !== "string" || tz.length === 0) return false;
  try {
    getFormatter(tz);
    return true;
  } catch {
    return false;
  }
}

export function prevDay(day: Weekday): Weekday {
  return PREV_DAY[day];
}

export function isWeekday(value: unknown): value is Weekday {
  return typeof value === "string" && WEEKDAY_SET.has(value);
}

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "HH:MM" (strict two-digit, 00:00–23:59) → minutes from midnight, or null. */
export function parseHHMM(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const m = HHMM_RE.exec(value);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" and a real calendar date (rejects 2026-02-30). */
export function isValidISODate(value: unknown): boolean {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
