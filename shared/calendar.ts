// Practice calendar: a GitHub-style grid of journal days (shared/timezone.ts), used by the app's Home screen and the
// web dashboard. Dependency-free apart from shared/streaks.ts.

import { addDays, daysBetween, toJournalDay } from './streaks';

export interface CalendarDay {
  /** Journal day, yyyy-MM-dd */
  day: string;
  riffCount: number;
  /** 0 = no riff, 1 = one, 2 = two, 3 = three or more */
  level: 0 | 1 | 2 | 3;
  isToday: boolean;
  /** Later this week: drawn empty, not as a missed day */
  isFuture: boolean;
}

export interface PracticeCalendar {
  /** Columns oldest to newest, each Monday to Sunday */
  weeks: CalendarDay[][];
  /** Days with at least one riff inside the grid (future days excluded) */
  activeDays: number;
  /** Days shown so far, not counting the rest of this week */
  elapsedDays: number;
}

export function buildCalendar(
  riffs: { recordedAt: string }[],
  { weeks = 16, now = new Date() }: { weeks?: number; now?: Date } = {}
): PracticeCalendar {
  const counts = new Map<string, number>();
  for (const r of riffs) {
    const t = new Date(r.recordedAt);
    if (Number.isNaN(t.getTime())) continue;
    const day = toJournalDay(t);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }

  const today = toJournalDay(now);
  // 1970-01-01 was a Thursday, so Monday-based weekday = (dayNumber + 3) % 7.
  const weekday = (((daysBetween('1970-01-01', today) + 3) % 7) + 7) % 7;
  const firstDay = addDays(today, -weekday - (weeks - 1) * 7);

  const columns: CalendarDay[][] = [];
  let activeDays = 0;
  let elapsedDays = 0;
  for (let w = 0; w < weeks; w++) {
    const column: CalendarDay[] = [];
    for (let d = 0; d < 7; d++) {
      const day = addDays(firstDay, w * 7 + d);
      const riffCount = counts.get(day) ?? 0;
      const isFuture = day > today;
      if (!isFuture) {
        elapsedDays++;
        if (riffCount > 0) activeDays++;
      }
      column.push({
        day,
        riffCount,
        level: riffCount === 0 ? 0 : riffCount === 1 ? 1 : riffCount === 2 ? 2 : 3,
        isToday: day === today,
        isFuture,
      });
    }
    columns.push(column);
  }
  return { weeks: columns, activeDays, elapsedDays };
}

export interface WeekProgress {
  /** Monday to Sunday of this journal week */
  days: { day: string; active: boolean; isToday: boolean; isFuture: boolean }[];
  activeDays: number;
}

/** This week (Monday start, journal timezone) at a glance, for the weekly goal. */
export function weekProgress(riffs: { recordedAt: string }[], now = new Date()): WeekProgress {
  const week = buildCalendar(riffs, { weeks: 1, now }).weeks[0];
  const days = week.map((d) => ({ day: d.day, active: d.riffCount > 0, isToday: d.isToday, isFuture: d.isFuture }));
  return { days, activeDays: days.filter((d) => d.active).length };
}
