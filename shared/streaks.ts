// Streak logic shared by the app (app/src/utils/streaks.ts) and the API
// (web/functions/api/_shared.ts). Keep this file dependency-free so both can bundle it.
//
// A "day" runs midnight to midnight in the journal's timezone (shared/timezone.ts: one IANA zone
// per copy of Riff Journal, Asia/Kolkata unless the API's TIMEZONE setting says otherwise).

import { dayInZone, wallTimeInZone } from './timezone';

export interface Streaks {
  currentStreak: number;
  longestStreak: number;
  lastRecordedDate: string;
}

/** The journal day ("yyyy-MM-dd") that an instant falls on. */
export function toJournalDay(date: Date): string {
  return dayInZone(date);
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * Derives streaks from the riffs themselves, so a missed day shows immediately.
 * The current streak stays alive through today if yesterday was active.
 * storedLongest keeps the all-time best from ever going down.
 */
export function computeStreaks(
  riffs: { recordedAt: string }[],
  storedLongest = 0,
  now: Date = new Date()
): Streaks {
  const days = [
    ...new Set(
      riffs
        .map((r) => new Date(r.recordedAt))
        .filter((d) => !Number.isNaN(d.getTime()))
        .map(toJournalDay)
    ),
  ].sort();

  if (days.length === 0) {
    return { currentStreak: 0, longestStreak: storedLongest || 0, lastRecordedDate: '' };
  }

  let run = 1;
  let longest = 1;
  for (let i = 1; i < days.length; i++) {
    run = dayNumber(days[i]) - dayNumber(days[i - 1]) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }

  const lastRecordedDate = days[days.length - 1];
  const daysSinceLast = dayNumber(toJournalDay(now)) - dayNumber(lastRecordedDate);

  return {
    currentStreak: daysSinceLast <= 1 ? run : 0,
    longestStreak: Math.max(longest, storedLongest || 0),
    lastRecordedDate,
  };
}

/** The day `n` days after `day` (n may be negative). Plain calendar arithmetic, no timezone. */
export function addDays(day: string, n: number): string {
  return new Date((dayNumber(day) + n) * 86_400_000).toISOString().slice(0, 10);
}

/** Whole days from day `a` to day `b`. */
export function daysBetween(a: string, b: string): number {
  return dayNumber(b) - dayNumber(a);
}

/** The instant at which the journal's wall clock shows hour:minute on journal day `day`. */
export function journalDateTime(day: string, hour: number, minute: number): Date {
  return wallTimeInZone(day, hour, minute);
}
