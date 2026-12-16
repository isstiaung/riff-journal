import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCalendar } from '../shared/calendar';
import { pickThenAndNow } from '../shared/compare';
import { addDays, journalDateTime, toJournalDay } from '../shared/streaks';
import { planReminders } from '../app/src/utils/reminderPlan';

// Wed 2026-12-16 10:00 in the default journal timezone (Asia/Kolkata)
const NOW = new Date('2026-12-16T04:30:00Z');
const at = (day: string, h = 21, m = 0) => ({ recordedAt: journalDateTime(day, h, m).toISOString() });

test('journal-day helpers (default zone)', () => {
  assert.equal(toJournalDay(NOW), '2026-12-16');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(journalDateTime('2026-12-16', 21, 0).toISOString(), '2026-12-16T15:30:00.000Z');
  assert.equal(toJournalDay(journalDateTime('2026-12-16', 23, 59)), '2026-12-16');
  assert.equal(toJournalDay(journalDateTime('2026-12-17', 0, 0)), '2026-12-17');
});

test('calendar: Monday-first columns, this week last, future days flagged', () => {
  const cal = buildCalendar([at('2026-12-16'), at('2026-12-16', 22), at('2026-12-14'), at('2026-12-01', 23, 59), { recordedAt: 'nope' }], { weeks: 4, now: NOW });
  assert.equal(cal.weeks.length, 4);
  const last = cal.weeks[3];
  assert.equal(last[0].day, '2026-12-14'); // Monday
  assert.equal(last[6].day, '2026-12-20');
  assert.equal(last[2].isToday, true);
  assert.equal(last[2].level, 2);
  assert.equal(last[3].isFuture, true);
  assert.equal(cal.activeDays, 3);
  assert.equal(cal.elapsedDays, 3 * 7 + 3);
  assert.equal(cal.weeks[0][0].day, '2026-11-23');
});

test('then vs now: nearest to 30 days, at least a week apart', () => {
  assert.equal(pickThenAndNow([at('2026-12-16')]), null);
  assert.equal(pickThenAndNow([at('2026-12-16'), at('2026-12-12')]), null);
  const riffs = [at('2026-12-16'), at('2026-11-20'), at('2026-11-14'), at('2026-10-01'), at('2026-12-10')];
  const pair = pickThenAndNow(riffs)!;
  assert.equal(pair.now, riffs[0]);
  assert.equal(pair.then, riffs[2]); // 32 days beats 26
  assert.equal(pair.daysApart, 32);
  const young = [at('2026-12-16'), at('2026-12-05'), at('2026-12-01')];
  assert.equal(pickThenAndNow(young)!.then, young[2]); // first riff when the journal is young
});

test('reminders: nothing today once recorded; tomorrow names the streak', () => {
  const plan = planReminders({ hour: 21, minute: 0, currentStreak: 6, longestStreak: 9, lastRecordedDate: '2026-12-16', now: NOW, days: 14 });
  assert.equal(planReminders({ hour: 21, minute: 0, currentStreak: 0, longestStreak: 0, lastRecordedDate: '', now: NOW }).length, 60); // two months by default
  assert.equal(plan[0].at.toISOString(), journalDateTime('2026-12-17', 21, 0).toISOString());
  assert.equal(plan[0].title, '🔥 Your 6-day streak ends at midnight');
  assert.equal(plan.length, 13);
  assert.match(plan[plan.length - 1].body, /keep these reminders coming/);
});

test('reminders: today, with the streak still alive from yesterday', () => {
  const plan = planReminders({ hour: 21, minute: 0, currentStreak: 4, longestStreak: 4, lastRecordedDate: '2026-12-15', now: NOW });
  assert.equal(toJournalDay(plan[0].at), '2026-12-16');
  assert.equal(plan[0].title, '🔥 Your 4-day streak ends at midnight');
  assert.equal(plan[1].title, '🎸 Time to riff'); // if today is missed, tomorrow starts fresh
  assert.match(plan[1].body, /best is 4 days/);
});

test('reminders: broken streak, and a time that already passed today', () => {
  const plan = planReminders({ hour: 8, minute: 30, currentStreak: 0, longestStreak: 1, lastRecordedDate: '2026-12-01', now: NOW });
  assert.equal(toJournalDay(plan[0].at), '2026-12-17');
  assert.equal(plan[0].title, '🎸 Time to riff');
  assert.equal(plan[0].body, 'Record a 30-second riff today.');
  assert.equal(planReminders({ hour: 21, minute: 0, currentStreak: 0, longestStreak: 0, lastRecordedDate: '', now: NOW })[0].title, '🎸 Time to riff');
});

test('the next reminder names the exercise; later ones stay generic', async () => {
  const { planReminders } = await import('../app/src/utils/reminderPlan');
  const plan = planReminders({ hour: 21, minute: 0, currentStreak: 3, longestStreak: 5, lastRecordedDate: '2026-12-15', exercise: 'G ↔ C changes', now: new Date('2026-12-16T04:30:00Z'), days: 5 });
  assert.match(plan[0].title, /3-day streak/);
  assert.match(plan[0].body, /^Today: G ↔ C changes\. /);
  assert.ok(plan.slice(1).every((r) => !r.body.includes('G ↔ C')));
});
