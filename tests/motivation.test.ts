import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRACTICE_PLAN, practiceDaysBefore, todaysPractice, suggestTempo, findPrompt, BPM_STEP } from '../shared/practicePlan';
import { weekProgress } from '../shared/calendar';
import { journalDateTime, addDays } from '../shared/streaks';
import { celebrationFor } from '../app/src/utils/celebration';

// Wed 2026-12-16 10:00 in the default journal timezone (Asia/Kolkata)
const NOW = new Date('2026-12-16T04:30:00Z');
const on = (day: string, extra: object = {}, h = 21) => ({ recordedAt: journalDateTime(day, h, 0).toISOString(), ...extra });

test('plan ids are unique, kebab-case, and every tempo exercise has a sensible range', () => {
  const ids = PRACTICE_PLAN.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of PRACTICE_PLAN) {
    assert.match(p.id, /^[a-z0-9-]{1,40}$/); // what POST /api/riffs accepts
    if (p.bpm !== null) assert.ok(p.bpm >= 40 && (p.maxBpm ?? 300) > p.bpm);
  }
});

test('the plan advances by practice days, not calendar days', () => {
  assert.equal(todaysPractice([], { now: NOW }).prompt.id, PRACTICE_PLAN[0].id);
  // Practised on two days, with a two-week gap: day 3 of the plan, nothing skipped
  const riffs = [on('2026-11-20'), on('2026-11-20', {}, 8), on('2026-12-05')];
  assert.equal(practiceDaysBefore(riffs, NOW), 2);
  const t = todaysPractice(riffs, { now: NOW });
  assert.equal(t.prompt.id, PRACTICE_PLAN[2].id);
  assert.equal(t.dayInPlan, 3);
  assert.equal(t.round, 1);
  assert.equal(t.next.id, PRACTICE_PLAN[3].id);
  // Recording today doesn't move today's exercise, and marks it done
  const done = todaysPractice([...riffs, on('2026-12-16', { promptId: t.prompt.id })], { now: NOW });
  assert.equal(done.prompt.id, t.prompt.id);
  assert.equal(done.doneToday, true);
  // "Try another"
  assert.equal(todaysPractice(riffs, { now: NOW, skip: 1 }).prompt.id, PRACTICE_PLAN[3].id);
});

test('the plan wraps into round 2', () => {
  const riffs = PRACTICE_PLAN.map((_, i) => on(addDays('2026-12-15', -i)));
  const t = todaysPractice(riffs, { now: NOW });
  assert.equal(t.dayInPlan, 1);
  assert.equal(t.round, 2);
});

test('tempo: start tempo first, then last + step, capped, free-time has none', () => {
  const p = findPrompt('g-c-changes')!;
  assert.deepEqual(suggestTempo(p, [], NOW), { bpm: p.bpm, last: null });
  const s = suggestTempo(p, [on('2026-12-01', { promptId: p.id, bpm: 64 }), on('2026-12-09', { promptId: p.id, bpm: 68 }), on('2026-12-10', { promptId: 'other', bpm: 200 })], NOW);
  assert.equal(s.bpm, 68 + BPM_STEP);
  assert.equal(s.last?.bpm, 68);
  assert.equal(s.last?.daysAgo, 7);
  assert.equal(suggestTempo(p, [on('2026-12-09', { promptId: p.id, bpm: 119 })], NOW).bpm, p.maxBpm);
  assert.equal(suggestTempo(findPrompt('your-choice')!, [], NOW).bpm, null);
  assert.equal(findPrompt('removed-exercise'), null);
});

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

test('celebrations compare tempo with the last time on the same exercise', () => {
  const base = { storedLongest: 9, weeklyGoal: 7, now: NOW };
  const before = [on('2026-12-15', { promptId: 'g-c-changes', bpm: 64 })];
  assert.match(celebrationFor({ ...base, before, riff: on('2026-12-16', { promptId: 'g-c-changes', bpm: 68 }, 9) }).detail, /68 bpm, up 4 from last time\. Next time: 72\./);
  assert.match(celebrationFor({ ...base, before, riff: on('2026-12-16', { promptId: 'g-c-changes', bpm: 60 }, 9) }).detail, /Slower is fine/);
  assert.match(celebrationFor({ ...base, before, riff: on('2026-12-16', { promptId: 'am-arpeggio', bpm: 60 }, 9) }).detail, /60 bpm today\. Next time: 64\./);
});

test('fixture plan ids match the real plan', async () => {
  const { getDataset } = await import('../shared/fixtures');
  const known = new Set(PRACTICE_PLAN.map((p) => p.id));
  for (const r of getDataset('demo').riffs) if (r.promptId) assert.ok(known.has(r.promptId), r.promptId);
});
