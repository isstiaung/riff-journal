// Streak logic for the API. Keep in sync with app/src/utils/streaks.ts.
// A "day" runs midnight to midnight in IST (Asia/Kolkata).

const TIMEZONE = 'Asia/Kolkata';

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function toISTDay(date: Date): string {
  const parts = dayFormatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export interface Streaks {
  currentStreak: number;
  longestStreak: number;
  lastRecordedDate: string;
}

/**
 * Derives streaks from the riffs themselves, so a missed day is reflected immediately.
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
