// The streak rules live in shared/streaks.ts so the app and the API can't drift apart.
import { computeStreaks, toJournalDay, type Streaks } from '../../../shared/streaks';

export { computeStreaks, toJournalDay };

export function getJournalToday(): string {
  return toJournalDay(new Date());
}

export function hasRecordedToday(streaks: Streaks): boolean {
  return streaks.lastRecordedDate === getJournalToday();
}
