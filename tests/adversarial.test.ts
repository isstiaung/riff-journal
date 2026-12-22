import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHORDS } from '../shared/shapes';
import { findPrompt, todaysSession, type PlanRiff } from '../shared/practicePlan';
import { journalDateTime } from '../shared/streaks';
import { nextBeat } from '../app/src/utils/beatClock';

// Ways real use bends the practice plan: swapped exercises, restarts, bad data.
const NOW = new Date('2026-12-16T04:30:00Z');
const today = '2026-12-16';
const on = (day: string, extra: Partial<PlanRiff> = {}, h = 9): PlanRiff => ({ recordedAt: journalDateTime(day, h, 0).toISOString(), ...extra });

test('an exercise you swapped in and played is still ticked after the app restarts', () => {
  const swapped = todaysSession([], { now: NOW, skips: { main: 2 } }).steps[1].prompt.id;
  const take = [on(today, { promptId: swapped, bpm: 60, clean: true })];
  const restarted = todaysSession(take, { now: NOW }); // "Something else" isn't remembered
  assert.equal(restarted.steps[1].prompt.id, swapped);
  assert.equal(restarted.steps[1].doneToday, true);
});

test('a clean take with an unreadable date does not crash Home', () => {
  const p = findPrompt('open-chords')!;
  assert.doesNotThrow(() => todaysSession([{ recordedAt: 'nope', promptId: p.id, bpm: p.target, clean: true }], { now: NOW }));
});

test('what the text says about moving fingers is true of the shapes', () => {
  const moved = (a: string, b: string) =>
    [1, 2, 3, 4].filter((f) => {
      const at = (c: string) => CHORDS[c].fingers.flatMap((x, i) => (x === f ? [`${i}/${CHORDS[c].frets[i]}`] : [])).join();
      return at(a) !== at(b);
    });
  assert.deepEqual(moved('C', 'Am'), [3]);
  assert.match(findPrompt('travis-changes')!.how, /ring finger/i);
});

test('coming back after a minute away carries on with the beat instead of firing every missed click', () => {
  let clock = { startedAt: 0, delay: 0 };
  let now = 0;
  const fired: number[] = [];
  for (let beat = 1; beat <= 20; beat++) {
    clock = nextBeat(clock.startedAt, beat, 1000, now);
    now += clock.delay;
    if (beat === 8) now += 60_000; // asleep
    fired.push(now);
  }
  const gaps = fired.slice(1).map((t, i) => t - fired[i]);
  assert.deepEqual(gaps, [1000, 1000, 1000, 1000, 1000, 1000, 61_000, ...Array(12).fill(1000)]);
  // A small hiccup is still made up for, so the tempo doesn't drift
  assert.deepEqual(nextBeat(0, 5, 1000, 4300), { startedAt: 0, delay: 700 });
});
