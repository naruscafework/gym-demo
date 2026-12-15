import type { DurationUnit } from "../models/MembershipPlan.js";

export const GYM_TIMEZONE = "Asia/Kolkata";
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const kolkataDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: GYM_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const kolkataMonthFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: GYM_TIMEZONE,
  year: "numeric",
  month: "2-digit",
});

/** Return YYYY-MM-DD calendar date in Asia/Kolkata (IST, UTC+05:30). */
export function getKolkataDateKey(date: Date = new Date()): string {
  return kolkataDateFormatter.format(date);
}

/** Return YYYY-MM month key in Asia/Kolkata. */
export function getKolkataMonthKey(date: Date = new Date()): string {
  return kolkataMonthFormatter.format(date);
}

export function isValidDateKey(value: string): boolean {
  if (!DATE_KEY_PATTERN.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

export function parseDateKeyParts(dateKey: string): { year: number; month: number; day: number } {
  if (!isValidDateKey(dateKey)) {
    throw new Error(`Invalid business date key: ${dateKey}`);
  }
  const [year, month, day] = dateKey.split("-").map(Number);
  return { year, month, day };
}

export function formatPartsToDateKey(year: number, month: number, day: number): string {
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

/** Convert YYYY-MM-DD to exact start of day in Asia/Kolkata (+05:30). */
export function kolkataStartOfDay(dateKey: string): Date {
  if (!isValidDateKey(dateKey)) {
    throw new Error(`Invalid business date key: ${dateKey}`);
  }
  return new Date(`${dateKey}T00:00:00.000+05:30`);
}

/** Convert YYYY-MM-DD to exact end of day in Asia/Kolkata (+05:30). */
export function kolkataEndOfDay(dateKey: string): Date {
  if (!isValidDateKey(dateKey)) {
    throw new Error(`Invalid business date key: ${dateKey}`);
  }
  return new Date(`${dateKey}T23:59:59.999+05:30`);
}

/** Normalize an optional Date | YYYY-MM-DD input into a Kolkata dateKey. */
export function toKolkataDateKey(input?: Date | string): string {
  if (!input) return getKolkataDateKey();
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (isValidDateKey(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`Invalid date value: ${input}`);
    }
    return getKolkataDateKey(parsed);
  }
  return getKolkataDateKey(input);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const { year, month, day } = parseDateKeyParts(dateKey);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return formatPartsToDateKey(
    utc.getUTCFullYear(),
    utc.getUTCMonth() + 1,
    utc.getUTCDate(),
  );
}

export function addMonthsToDateKey(dateKey: string, months: number): string {
  const { year, month, day } = parseDateKeyParts(dateKey);
  const targetZeroMonth = month - 1 + months;
  const targetYear = year + Math.floor(targetZeroMonth / 12);
  const normalizedMonthIndex = ((targetZeroMonth % 12) + 12) % 12;
  const maxDayInTargetMonth = new Date(
    Date.UTC(targetYear, normalizedMonthIndex + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(day, maxDayInTargetMonth);
  return formatPartsToDateKey(targetYear, normalizedMonthIndex + 1, clampedDay);
}

/**
 * Calculate inclusive expiry date key for a membership plan starting on `startDateKey`.
 * Example: 1 MONTH starting 2026-01-01 -> ends 2026-01-31 (start + 1 month - 1 day).
 * Example: 30 DAYS starting 2026-01-01 -> ends 2026-01-30 (start + 29 days).
 */
export function calculateMembershipEndDateKey(
  startDateKey: string,
  duration: number,
  unit: DurationUnit,
): string {
  if (duration < 1) {
    throw new Error("Membership duration must be at least 1.");
  }

  let exclusiveNextStart: string;
  switch (unit) {
    case "DAYS":
      exclusiveNextStart = addDaysToDateKey(startDateKey, duration);
      break;
    case "WEEKS":
      exclusiveNextStart = addDaysToDateKey(startDateKey, duration * 7);
      break;
    case "MONTHS":
      exclusiveNextStart = addMonthsToDateKey(startDateKey, duration);
      break;
    case "YEARS":
      exclusiveNextStart = addMonthsToDateKey(startDateKey, duration * 12);
      break;
  }

  return addDaysToDateKey(exclusiveNextStart, -1);
}

export function getMonthDateKeyRange(monthKey: string): {
  startKey: string;
  endKey: string;
} {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) {
    throw new Error(`Invalid month key: ${monthKey}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startKey: formatPartsToDateKey(year, month, 1),
    endKey: formatPartsToDateKey(year, month, lastDay),
  };
}
