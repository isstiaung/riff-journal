import { format, differenceInCalendarDays, parseISO } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { IST_TIMEZONE } from '../constants/config';
import { Streaks } from '../services/metadata';

export function getTodayIST(): string {
  const now = new Date();
  const istNow = toZonedTime(now, IST_TIMEZONE);
  return format(istNow, 'yyyy-MM-dd');
}

export function updateStreaks(streaks: Streaks): Streaks {
  const today = getTodayIST();

  // Already recorded today
  if (streaks.lastRecordedDate === today) {
    return streaks;
  }

  let newCurrentStreak: number;

  if (!streaks.lastRecordedDate) {
    // First ever recording
    newCurrentStreak = 1;
  } else {
    const lastDate = parseISO(streaks.lastRecordedDate);
    const todayDate = parseISO(today);
    const daysDiff = differenceInCalendarDays(todayDate, lastDate);

    if (daysDiff === 1) {
      // Consecutive day
      newCurrentStreak = streaks.currentStreak + 1;
    } else {
      // Gap - reset streak
      newCurrentStreak = 1;
    }
  }

  const newLongestStreak = Math.max(streaks.longestStreak, newCurrentStreak);

  return {
    currentStreak: newCurrentStreak,
    longestStreak: newLongestStreak,
    lastRecordedDate: today,
  };
}

export function hasRecordedToday(lastRecordedDate: string): boolean {
  return lastRecordedDate === getTodayIST();
}
