import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRACTICE_PLAN } from '../shared/practicePlan';
import { weekProgress } from '../shared/calendar';
import { journalDateTime, addDays } from '../shared/streaks';
import { celebrationFor } from '../app/src/utils/celebration';

// Wed 2026-12-16 10:00 in the default journal timezone (Asia/Kolkata)
const NOW = new Date('2026-12-16T04:30:00Z');
const on = (day: string, extra: object = {}, h = 21) => ({ recordedAt: journalDateTime(day, h, 0).toISOString(), ...extra });

test('week progress is Monday-first in the journal timezone', () => {
  const w = weekProgress([on('2026-12-14'), on('2026-12-16'), on('2026-12-13')], NOW);
  assert.equal(w.days[0].day, '2026-12-14');
  assert.deepEqual(w.days.map((d) => d.active), [true, false, true, false, false, false, false]);
  assert.equal(w.activeDays, 2);
  assert.equal(w.days[2].isToday, true);
  assert.equal(w.days[3].isFuture, true);
});

test('celebrations pick the one thing worth saying', () => {
  const base = { storedLongest: 0, weeklyGoal: 4, now: NOW };
  const today = (extra = {}) => on('2026-12-16', extra, 9);
  assert.match(celebrationFor({ ...base, before: [], riff: today() }).title, /First riff/);
  // 7-day milestone
  const six = [1, 2, 3, 4, 5, 6].map((d) => on(addDays('2026-12-16', -d)));
  assert.equal(celebrationFor({ ...base, before: six, riff: today() }).title, '7 days in a row');
  // new personal best (not a milestone number)
  const four = [1, 2, 3, 4, 5, 6, 7].map((d) => on(addDays('2026-12-16', -d)));
  assert.match(celebrationFor({ ...base, storedLongest: 7, before: four, riff: today() }).title, /Day 8, a new personal best/);
  // second riff today
  assert.equal(celebrationFor({ ...base, before: [today(), ...six], riff: today() }).title, 'Another one');
  // comeback after a gap
  assert.match(celebrationFor({ ...base, storedLongest: 5, before: [on('2026-12-01')], riff: today() }).title, /Back at it/);
  // weekly goal reached on the 2nd day of the week with a goal of 2
  const goal = celebrationFor({ ...base, weeklyGoal: 2, storedLongest: 9, before: [on('2026-12-14'), on('2026-12-10')], riff: today() });
  assert.equal(goal.title, 'Weekly goal done');
});

test('celebrations compare tempo with last time, and only a clean take moves it up', () => {
  const base = { storedLongest: 9, weeklyGoal: 7, now: NOW };
  const before = [on('2026-12-15', { promptId: 'g-c-changes', bpm: 64, clean: true })];
  const detail = (extra: object) => celebrationFor({ ...base, before, riff: on('2026-12-16', extra, 9) }).detail;
  assert.match(detail({ promptId: 'g-c-changes', bpm: 68, clean: true }), /68 bpm, up 4 from last time\. Next time: 72\./);
  assert.match(detail({ promptId: 'g-c-changes', bpm: 68, clean: false }), /68 bpm, up 4 from last time\.$/);
  assert.match(detail({ promptId: 'g-c-changes', bpm: 60, clean: true }), /Slower is fine/);
  assert.match(detail({ promptId: 'am-arpeggio', bpm: 60, clean: true }), /60 bpm today\. Next time: 64\./);
  assert.match(detail({ promptId: 'g-c-changes', bpm: 80, clean: true }), /Clean at 80 bpm\. That one's done\./);
});

test('finishing a level is the news, once', () => {
  const base = { storedLongest: 9, weeklyGoal: 7, now: NOW };
  const mains = PRACTICE_PLAN.filter((p) => p.level === 1 && p.slot === 'main');
  const take = (i: number, day: string) => on(day, { promptId: mains[i].id, bpm: mains[i].target, clean: true }, 9);
  const three = [0, 1, 2].map((i) => take(i, '2026-12-14'));
  const c = celebrationFor({ ...base, before: three, riff: take(3, '2026-12-16') });
  assert.equal(c.title, 'Level 1 done');
  assert.match(c.detail, /level 2: Strum, pick, riff/);
  assert.doesNotMatch(celebrationFor({ ...base, before: [take(3, '2026-12-15'), ...three], riff: take(4, '2026-12-16') }).title, /Level/);
});

test('fixture plan ids match the real plan', async () => {
  const { getDataset } = await import('../shared/fixtures');
  const known = new Set(PRACTICE_PLAN.map((p) => p.id));
  for (const r of getDataset('demo').riffs) if (r.promptId) assert.ok(known.has(r.promptId), r.promptId);
});
