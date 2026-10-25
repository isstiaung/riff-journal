// Streak logic for the app. Keep in sync with web/functions/api/_streaks.ts.
// A "day" runs midnight to midnight in IST (Asia/Kolkata).
import { formatInTimeZone } from 'date-fns-tz';
import { IST_TIMEZONE } from '../constants/config';
import type { Streaks } from '../services/metadata';

export function toISTDay(date: Date): string {
  return formatInTimeZone(date, IST_TIMEZONE, 'yyyy-MM-dd');
}

export function getTodayIST(): string {
  return toISTDay(new Date());
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * Derives streaks from the riffs themselves, so a missed day shows immediately
 * and riffs still waiting to upload count too.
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
        .map(toISTDay)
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
  const daysSinceLast = dayNumber(toISTDay(now)) - dayNumber(lastRecordedDate);

  return {
    currentStreak: daysSinceLast <= 1 ? run : 0,
    longestStreak: Math.max(longest, storedLongest || 0),
    lastRecordedDate,
  };
}

export function hasRecordedToday(streaks: Streaks): boolean {
  return streaks.lastRecordedDate === getTodayIST();
}
