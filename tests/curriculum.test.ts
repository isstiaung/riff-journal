import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHORDS, SCALES, chordNotes, pitchClass, midi, type Note } from '../shared/shapes';
import {
  PRACTICE_PLAN, LEVELS, SLOTS, BEATS_PER_BAR, BPM_STEP, findPrompt, promptChords, cueAt, nextChange, passes, levelProgress, currentLevel, todaysSession, suggestTempo, type PlanRiff,
} from '../shared/practicePlan';
import { journalDateTime, addDays } from '../shared/streaks';

const NOW = new Date('2026-12-16T04:30:00Z'); // Wed 10:00 in Kolkata
const on = (day: string, extra: Partial<PlanRiff> = {}, h = 21): PlanRiff => ({ recordedAt: journalDateTime(day, h, 0).toISOString(), ...extra });
const ago = (days: number) => addDays('2026-12-16', -days);

// Pitch classes, 0 = C
const CHORD_TONES: Record<string, number[]> = {
  G: [7, 11, 2], C: [0, 4, 7], D: [2, 6, 9], Em: [4, 7, 11], Am: [9, 0, 4], A: [9, 1, 4], E: [4, 8, 11], 'Small F': [5, 9, 0], F: [5, 9, 0],
  Bm: [11, 2, 6], 'G barre': [7, 11, 2], 'A barre': [9, 1, 4], A7: [9, 1, 4, 7], D7: [2, 6, 9, 0], E7: [4, 8, 11, 2], E5: [4, 11], G5: [7, 2], A5: [9, 4],
};

test('every chord shape contains exactly the notes of its chord, with the root in the bass', () => {
  assert.deepEqual(Object.keys(CHORDS).sort(), Object.keys(CHORD_TONES).sort());
  for (const [name, shape] of Object.entries(CHORDS)) {
    const notes = chordNotes(shape);
    assert.deepEqual([...new Set(notes.map(pitchClass))].sort(), [...CHORD_TONES[name]].sort(), name);
    assert.equal(pitchClass(notes[0]), CHORD_TONES[name][0], `${name} root`);
  }
});

test('fingers match frets: open and muted strings have none, no finger is in two places except a barre', () => {
  for (const [name, s] of Object.entries(CHORDS)) {
    assert.equal(s.frets.length, 6);
    assert.equal(s.fingers.length, 6);
    const where = new Map<number, number>();
    s.frets.forEach((fret, i) => {
      assert.equal(s.fingers[i] > 0, !!fret, `${name} string ${6 - i}`);
      const f = s.fingers[i];
      if (!f) return;
      if (where.has(f)) assert.ok(f === 1 && s.barre && s.barre.fret === fret, `${name} finger ${f}`);
      where.set(f, fret!);
    });
    const fretted = s.frets.filter((f): f is number => !!f);
    assert.ok(Math.max(...fretted) - Math.min(...fretted) <= 3, `${name} stretch`);
  }
});

test('scales hold only their own notes, rising', () => {
  const tones: Record<string, number[]> = { 'c-major-open': [0, 2, 4, 5, 7, 9, 11], 'g-major-open': [7, 9, 11, 0, 2, 4, 6], 'am-pentatonic-1': [9, 0, 2, 4, 7], 'am-pentatonic-2': [9, 0, 2, 4, 7] };
  for (const [id, scale] of Object.entries(SCALES)) {
    assert.deepEqual([...new Set(scale.notes.map(pitchClass))].sort(), [...tones[id]].sort(), id);
    for (let i = 1; i < scale.notes.length; i++) assert.ok(midi(scale.notes[i]) > midi(scale.notes[i - 1]), `${id} note ${i}`);
  }
});

test('Ode to Joy is Ode to Joy, in both versions', () => {
  const E = 4, F = 5, G = 7, D = 2, C = 0;
  const first = [E, E, F, G, G, F, E, D, C, C, D, E, E, D, D];
  const tune = (id: string) => findPrompt(id)!.steps!.map((s) => pitchClass(s.notes![s.notes!.length - 1]));
  assert.deepEqual(tune('ode-to-joy').slice(0, 15), first);
  assert.deepEqual(tune('melody-and-bass'), first);
});

test('the plan: unique ids, all slots at every level, valid references, whole bars', () => {
  assert.equal(new Set(PRACTICE_PLAN.map((p) => p.id)).size, PRACTICE_PLAN.length);
  for (let level = 1; level <= LEVELS.length; level++) {
    for (const slot of SLOTS) assert.ok(PRACTICE_PLAN.filter((p) => p.level === level && p.slot === slot).length >= 2, `${level} ${slot}`);
  }
  for (const p of PRACTICE_PLAN) {
    assert.match(p.id, /^[a-z0-9-]{1,40}$/); // what POST /api/riffs accepts
    if (p.bpm === null) assert.equal(p.steps, undefined, `${p.id}: no click, so no cues`);
    else {
      assert.ok(p.bpm >= 40 && p.target! > p.bpm && p.target! <= 200, p.id);
      assert.equal((p.target! - p.bpm) % 2, 0);
      assert.ok(p.steps?.length, `${p.id} has cues`);
    }
    for (const c of promptChords(p)) assert.ok(CHORDS[c], `${p.id}: ${c}`);
    if (p.scale) assert.ok(SCALES[p.scale], p.id);
    if (p.strum) assert.equal(p.strum.length, BEATS_PER_BAR);
    const inScale = p.scale && new Set(SCALES[p.scale].notes.map((x) => x.join()));
    for (const s of p.steps ?? []) {
      assert.ok(s.chord || s.notes || s.label, p.id);
      for (const [string, fret] of (s.notes ?? []) as Note[]) {
        assert.ok(string >= 1 && string <= 6 && fret >= 0 && fret <= 12, p.id);
        if (inScale) assert.ok(inScale.has([string, fret].join()), `${p.id}: ${string}/${fret}`);
      }
      // Notes picked out of a held chord have to be in that chord's shape
      if (s.chord && s.notes) for (const [string, fret] of s.notes) assert.equal(CHORDS[s.chord].frets[6 - string], fret, `${p.id} ${s.chord}`);
    }
    if (p.steps?.every((s) => s.chord && !s.notes) || /ode|melody|shuffle/.test(p.id)) {
      assert.equal(p.steps!.reduce((n, s) => n + s.beats, 0) % BEATS_PER_BAR, 0, `${p.id} bars`);
    }
  }
  // Exercises from the first plan keep their ids: riffs may point at them
  for (const id of ['open-chords', 'spider-warmup', 'g-c-changes', 'strum-d-du-udu', 'am-pentatonic', 'riff-you-know', 'am-f-c-g', 'am-arpeggio', 'power-chords', 'hammer-pull', 'improvise-am', 'barre-f', 'strum-changes', 'your-choice']) {
    assert.ok(findPrompt(id), id);
  }
  assert.equal(findPrompt('twelve-bar')!.steps!.length, 12);
});

test('cues follow the beat, announce the next change, and loop', () => {
  const p = findPrompt('open-chords')!; // G C D Em, four each
  const at = (b: number) => cueAt(p, b)!;
  assert.deepEqual([at(0).step.chord, at(0).next.chord, at(0).beatsLeft], ['G', 'C', 4]);
  assert.deepEqual([at(3).step.chord, at(3).beatsLeft], ['G', 1]);
  assert.equal(at(4).step.chord, 'C');
  assert.deepEqual([at(15).step.chord, at(15).next.chord], ['Em', 'G']);
  assert.equal(at(16).step.chord, 'G');
  assert.equal(cueAt(findPrompt('barre-f')!, 0), null);
});

test('the next change skips repeats: a chord held for four bars counts down through all of them', () => {
  const change = (id: string, beat: number) => {
    const c = nextChange(findPrompt(id)!, beat);
    return c && [c.step.chord ?? c.step.label, c.inBeats];
  };
  assert.deepEqual(change('twelve-bar', 0), ['D7', 16]);
  assert.deepEqual(change('twelve-bar', 15), ['D7', 1]);
  assert.deepEqual(change('twelve-bar', 44), ['A7', 4]); // the last E7 bar goes round to the top
  assert.deepEqual(change('travis-changes', 0), ['Am', 8]);
  assert.deepEqual(change('g-c-changes', 1), ['C', 1]);
  assert.equal(change('strum-d-du-udu', 0), null);
});

test('a take finishes an exercise only when clean and at the target', () => {
  const p = findPrompt('g-c-changes')!;
  assert.equal(passes(p, on(ago(1), { promptId: p.id, bpm: p.target, clean: true })), true);
  assert.equal(passes(p, on(ago(1), { promptId: p.id, bpm: p.target! - 1, clean: true })), false);
  assert.equal(passes(p, on(ago(1), { promptId: p.id, bpm: p.target, clean: false })), false);
  assert.equal(passes(p, on(ago(1), { promptId: p.id, bpm: p.target })), false);
  assert.equal(passes(findPrompt('barre-f')!, on(ago(1), { promptId: 'barre-f', clean: true })), true);
});

const finish = (level: number, days: number, count = 4): PlanRiff[] =>
  PRACTICE_PLAN.filter((p) => p.level === level && p.slot === 'main').slice(0, count)
    .map((p) => on(ago(days), { promptId: p.id, clean: true, ...(p.bpm === null ? {} : { bpm: p.target }) }));

test('the next level opens at all-but-one, from the following day', () => {
  assert.equal(currentLevel([]), 1);
  assert.equal(currentLevel(finish(1, 3, 3)), 1);
  assert.equal(currentLevel(finish(1, 3)), 2);
  assert.equal(levelProgress(finish(1, 3, 3), 1).passed, 3);
  assert.equal(todaysSession(finish(1, 0), { now: NOW }).level, 1); // finished today: today's plan stays
  assert.equal(todaysSession(finish(1, 0), { now: new Date(NOW.getTime() + 86_400_000) }).level, 2);
  assert.equal(currentLevel([1, 2, 3, 4].flatMap((l) => finish(l, 9 - l))), 4); // nothing after the last one
});

test('a level picked in Settings sticks: skipping ahead and going back', () => {
  const since = journalDateTime(ago(2), 12, 0).toISOString();
  assert.equal(currentLevel([], { level: 3, setAt: since }), 3);
  assert.equal(currentLevel(finish(1, 5), { level: 1, setAt: since }), 1); // back to a finished level
  assert.equal(currentLevel([...finish(1, 5), ...finish(1, 1)], { level: 1, setAt: since }), 2); // finished again since
  assert.equal(currentLevel(finish(3, 1), { level: 3, setAt: since }), 4);
  // Tapping the level up and down again keeps the progress on an unfinished one
  assert.equal(levelProgress(finish(1, 5, 3), 1, { level: 1, setAt: since }).passed, 3);
  assert.equal(levelProgress(finish(1, 5), 1, { level: 1, setAt: since }).passed, 0);
});

test('a session is warm-up, main, fun; missed days skip nothing; practising never reshuffles today', () => {
  const s = todaysSession([], { now: NOW });
  assert.deepEqual(s.steps.map((x) => x.prompt.id), ['spider-warmup', 'open-chords', 'ode-to-joy']);
  assert.equal(s.current, 0);
  const log = [{ id: 'spider-warmup', day: ago(0) }];
  const riffs = [on(ago(0), { promptId: 'open-chords', bpm: 70, clean: true }, 9)];
  const later = todaysSession(riffs, { now: NOW, log });
  assert.deepEqual(later.steps.map((x) => x.prompt.id), s.steps.map((x) => x.prompt.id));
  assert.deepEqual(later.steps.map((x) => x.doneToday), [true, true, false]);
  assert.equal(later.current, 2);
  // Three weeks later: what was practised moves back in the queue, what wasn't comes first
  const back = todaysSession(riffs, { now: new Date(NOW.getTime() + 21 * 86_400_000), log });
  assert.deepEqual(back.steps.map((x) => x.prompt.id), ['alternate-picking', 'g-c-changes', 'ode-to-joy']);
  const all = todaysSession([...riffs, on(ago(0), { promptId: 'ode-to-joy', bpm: 70 }, 9)], { now: NOW, log });
  assert.equal(all.allDone, true);
  assert.equal(all.steps[all.current].slot, 'main');
});

test('finished main exercises wait for the unfinished ones; "something else" moves one step only', () => {
  const s = todaysSession([on(ago(9), { promptId: 'open-chords', bpm: 90, clean: true }), on(ago(1), { promptId: 'g-c-changes', bpm: 60, clean: true })], { now: NOW });
  assert.equal(s.steps[1].prompt.id, 'a-d-e-changes');
  const queue = [0, 1, 2, 3, 4].map((main) => todaysSession([on(ago(9), { promptId: 'open-chords', bpm: 90, clean: true })], { now: NOW, skips: { main } }).steps.map((x) => x.prompt.id));
  assert.equal(new Set(queue.map((q) => q[1])).size, 5);
  assert.equal(queue[4][1], 'open-chords');
  assert.equal(new Set(queue.map((q) => q[0])).size, 1);
});

test('tempo goes up only after a clean take', () => {
  const p = findPrompt('g-c-changes')!; // 60 to 80
  const last = (bpm: number, clean?: boolean) => suggestTempo(p, [on(ago(1), { promptId: p.id, bpm, clean })], NOW).bpm;
  assert.equal(suggestTempo(p, [], NOW).bpm, 60);
  assert.equal(last(64, true), 64 + BPM_STEP);
  assert.equal(last(64, false), 64);
  assert.equal(last(64), 64);
  assert.equal(last(78, true), 80); // stops at the target
  assert.equal(last(92, true), 92); // but never drops below what you played
});
