// The streak rules live in shared/streaks.ts so the app and the API can't drift apart.
import { computeStreaks, toISTDay, type Streaks } from '../../../shared/streaks';

export { computeStreaks, toISTDay };

export function getTodayIST(): string {
  return toISTDay(new Date());
}

export function hasRecordedToday(streaks: Streaks): boolean {
  return streaks.lastRecordedDate === getTodayIST();
}
