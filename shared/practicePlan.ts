// The practice plan: four levels, from getting back into shape to intermediate playing. A practice
// day has three steps (warm-up, main exercise, something fun), about ten minutes in all. Used by the
// app's Home and practice screens, the reminder text and the web listener (exercise names).
//
// Levels move on tempo: each exercise has a target, and after a take you say whether it was clean.
// Clean raises the next suggestion by BPM_STEP; not clean repeats it. When all but one of a level's
// main exercises have been played clean at their target, the next level starts the following day.
//
// Which exercise comes next depends on what you practised least recently, never on the calendar,
// so a missed day never skips one.
//
// Keep ids stable: they are stored on riffs (Riff.promptId). Remove an exercise by leaving it out;
// old riffs keep the id and simply show no exercise name.

import { daysBetween, toJournalDay } from './streaks';
import { SCALES, type Note } from './shapes';

export type Slot = 'warmup' | 'main' | 'fun';
export const SLOTS: Slot[] = ['warmup', 'main', 'fun'];
export const SLOT_INFO: Record<Slot, { label: string; minutes: number }> = {
  warmup: { label: 'Warm-up', minutes: 2 },
  main: { label: 'Main exercise', minutes: 5 },
  fun: { label: 'For fun', minutes: 3 },
};

/** One cue: what to play for the next `beats` clicks. Steps loop for as long as you play. */
export interface Step {
  beats: number;
  /** A chord from shapes.ts */
  chord?: string;
  /** One note, two notes across the beat, or (with `together`) notes plucked at once */
  notes?: Note[];
  together?: boolean;
  /** Said instead of the chord or note name, e.g. "Bend up to match" */
  label?: string;
}

export interface PracticePrompt {
  id: string;
  /** Short, fits one line on a phone */
  title: string;
  /** One or two sentences: what to play and the one thing to watch */
  how: string;
  /** Tag pre-selected when saving */
  tag: string;
  level: number;
  slot: Slot;
  /** Starting tempo for the count-in; null = free time, no metronome */
  bpm: number | null;
  /** Clean at this tempo and the exercise is done; suggestions stop climbing here */
  target?: number;
  steps?: Step[];
  /** Diagrams to show when there are no chord steps to take them from */
  chords?: string[];
  /** A scale box from shapes.ts */
  scale?: string;
  /** Strumming hand for each of the four beats: D, DU, U (miss the beat, catch the up) */
  strum?: string[];
}

// ── Building blocks ─────────────────────────────────────────────────────────

const each = (beats: number, ...chords: string[]): Step[] => chords.map((chord) => ({ beats, chord }));
const perClick = (notes: Note[]): Step[] => notes.map((n) => ({ beats: 1, notes: [n] }));
const pairs = (notes: Note[]): Step[] => {
  const steps: Step[] = [];
  for (let i = 0; i + 1 < notes.length; i += 2) steps.push({ beats: 1, notes: [notes[i], notes[i + 1]] });
  return steps;
};
/** Up and back down without repeating the top or bottom note */
const upDown = (notes: Note[]): Note[] => [...notes, ...notes.slice(1, -1).reverse()];

const spider: Note[] = [6, 5, 4, 3, 2, 1].flatMap((s) => [1, 2, 3, 4].map((f): Note => [s, f]));
const D_DU_UDU = ['D', 'DU', 'U', 'DU'];

// Ode to Joy (Beethoven, public domain) in C, open position
const N = { G3: [6, 3], C: [5, 3], D: [4, 0], E: [4, 2], F: [4, 3], G: [3, 0] } as Record<string, Note>;
const n = (name: string, beats = 1): Step => ({ beats, notes: name.split(' ').map((k) => N[k]) });
const odeStart = [n('E'), n('E'), n('F'), n('G'), n('G'), n('F'), n('E'), n('D'), n('C'), n('C'), n('D'), n('E')];
const odeA = [...odeStart, n('E'), n('D'), n('D', 2)];
const odeB = [...odeStart, n('D'), n('C'), n('C', 2)];
const odeBridge = [
  n('D'), n('D'), n('E'), n('C'), n('D'), n('E F'), n('E'), n('C'),
  n('D'), n('E F'), n('E'), n('D'), n('C'), n('D'), n('G3', 2),
];
/** The same tune an octave up, with a bass note under the first beat of each bar */
const withBass = (melody: Note, bass: Note, beats = 1): Step => ({ beats, notes: [bass, melody], together: true });
const odeBass: Step[] = [
  withBass([1, 0], [5, 3]), ...perClick([[1, 0], [1, 1], [1, 3]]),
  withBass([1, 3], [5, 3]), ...perClick([[1, 1], [1, 0], [2, 3]]),
  withBass([2, 1], [5, 3]), ...perClick([[2, 1], [2, 3], [1, 0]]),
  withBass([1, 0], [6, 3]), ...perClick([[2, 3]]), { beats: 2, notes: [[2, 3]] },
];

const arpeggioAm: Step[] = perClick([[5, 0], [3, 2], [2, 1], [1, 0]]).map((s) => ({ ...s, chord: 'Am' }));
const travis = (chord: string, bass: Note, alt: Note, high: Note, mid: Note): Step[] =>
  [[bass], [alt, high], [bass, mid], [alt]].map((notes) => ({ beats: 1, chord, notes }));
const travisC = travis('C', [5, 3], [4, 2], [2, 1], [3, 0]);
const travisAm = travis('Am', [5, 0], [4, 2], [2, 1], [3, 2]);

const shuffleBar = (string: number): Step[] => {
  const five: Note = [string - 1, 2];
  const six: Note = [string - 1, 4];
  const root: Note = [string, 0];
  const name = { 6: 'E', 5: 'A', 4: 'D' }[string as 4 | 5 | 6];
  return [five, six, five, six].map((top) => ({ beats: 1, notes: [root, top], together: true, label: name }));
};
const twelveBars = <T,>(one: T[], four: T[], five: T[]): T[] => [
  ...one, ...one, ...one, ...one, ...four, ...four, ...one, ...one, ...five, ...four, ...one, ...five,
];
const BLUES = twelveBars(each(4, 'A7'), each(4, 'D7'), each(4, 'E7'));

const box1 = SCALES['am-pentatonic-1'].notes;
const box2 = SCALES['am-pentatonic-2'].notes;
/** Box 1 played two notes to a string: hammer on going up, pull off coming down */
const hammerPull = [...pairs(box1), ...pairs([...box1].reverse())];

// ── The plan ────────────────────────────────────────────────────────────────

export const LEVELS: { name: string; about: string }[] = [
  { name: 'Back in shape', about: 'Open chords, clean changes, and your picking hand' },
  { name: 'Strum, pick, riff', about: 'Changes in rhythm, first fingerpicking and power chords' },
  { name: 'Barre chords and lead', about: 'F and Bm, bends, hammer-ons and Travis picking' },
  { name: 'Putting it together', about: 'Moving barres, blues, and melody with bass' },
];

export const PRACTICE_PLAN: PracticePrompt[] = [
  // Level 1
  {
    id: 'spider-warmup', level: 1, slot: 'warmup', tag: 'exercise', bpm: 60, target: 80,
    title: 'Spider warm-up',
    how: 'Frets 1-2-3-4 on each string, one finger per fret, one note per click. Keep your fingers close to the strings.',
    steps: perClick(upDown(spider)),
  },
  {
    id: 'alternate-picking', level: 1, slot: 'warmup', tag: 'exercise', bpm: 60, target: 80,
    title: 'Down-up on open strings',
    how: 'Two notes per click, strictly down then up, two clicks on each string. Small movements from the wrist.',
    steps: [6, 5, 4, 3, 2, 1, 2, 3, 4, 5].map((s): Step => ({ beats: 2, notes: [[s, 0], [s, 0]], label: `String ${s}` })),
  },
  {
    id: 'open-chords', level: 1, slot: 'main', tag: 'chords', bpm: 70, target: 90,
    title: 'Wake up the open chords',
    how: 'One strum per click, four on each chord. Let every string ring, and fix any buzzing note before moving on.',
    steps: each(4, 'G', 'C', 'D', 'Em'),
  },
  {
    id: 'g-c-changes', level: 1, slot: 'main', tag: 'chords', bpm: 60, target: 80,
    title: 'G\u00a0↔\u00a0C changes',
    how: 'Switch chords every two clicks. Lift all fingers together and land them together; speed comes later.',
    steps: each(2, 'G', 'C'),
  },
  {
    id: 'a-d-e-changes', level: 1, slot: 'main', tag: 'chords', bpm: 60, target: 80,
    title: 'A\u00a0–\u00a0D\u00a0–\u00a0E',
    how: 'Four strums each. From A to D, your ring finger stays on the B string and slides up one fret.',
    steps: each(4, 'A', 'D', 'A', 'E'),
  },
  {
    id: 'strum-d-du-udu', level: 1, slot: 'main', tag: 'strumming', bpm: 70, target: 90,
    title: 'Strum: D\u00a0·\u00a0DU\u00a0·\u00a0UDU',
    how: 'Down, down-up, up-down-up on a G chord. Keep your hand moving down and up the whole time, even when it misses the strings.',
    steps: each(4, 'G'),
    strum: D_DU_UDU,
  },
  {
    id: 'c-scale-open', level: 1, slot: 'main', tag: 'scales', bpm: 60, target: 80,
    title: 'C major scale, open position',
    how: 'Up and back down, one note per click, alternating down and up picks. Let each note last until the next one.',
    scale: 'c-major-open',
    steps: perClick(upDown(SCALES['c-major-open'].notes)),
  },
  {
    id: 'ode-to-joy', level: 1, slot: 'fun', tag: 'song', bpm: 70, target: 100,
    title: 'Ode to Joy',
    how: 'The tune in single notes, all in the first three frets. Follow the dots, then try it without looking.',
    steps: [...odeA, ...odeB],
  },
  {
    id: 'riff-you-know', level: 1, slot: 'fun', tag: 'riff', bpm: null,
    title: 'A riff you know',
    how: 'Play something you already love. Enjoying it counts as practice.',
  },

  // Level 2
  {
    id: 'am-pentatonic', level: 2, slot: 'warmup', tag: 'scales', bpm: 60, target: 84,
    title: 'A minor pentatonic, box 1',
    how: 'Start at the 5th fret and go up and back down, alternate picking, one note per click.',
    scale: 'am-pentatonic-1',
    steps: perClick(upDown(box1)),
  },
  {
    id: 'g-scale-open', level: 2, slot: 'warmup', tag: 'scales', bpm: 70, target: 90,
    title: 'G major scale, open position',
    how: 'All six strings, one note per click. Use the finger that matches the fret number.',
    scale: 'g-major-open',
    steps: perClick(upDown(SCALES['g-major-open'].notes)),
  },
  {
    id: 'strum-changes', level: 2, slot: 'main', tag: 'strumming', bpm: 70, target: 90,
    title: 'Strum and change: G\u00a0–\u00a0C\u00a0–\u00a0D',
    how: 'Use the D · DU · UDU pattern, one bar per chord, without stopping your strumming hand.',
    steps: each(4, 'G', 'C', 'D', 'G'),
    strum: D_DU_UDU,
  },
  {
    id: 'small-f', level: 2, slot: 'main', tag: 'chords', bpm: 50, target: 70,
    title: 'C to the small F',
    how: 'Lay your index finger flat over the top two strings for the F. Your ring and middle fingers only move one string over.',
    steps: each(4, 'C', 'Small F'),
  },
  {
    id: 'am-arpeggio', level: 2, slot: 'main', tag: 'fingerpicking', bpm: 60, target: 80,
    title: 'Fingerpicked arpeggio on Am',
    how: 'Thumb on the A string, then index, middle and ring on G, B and high e. One note per click, all left ringing.',
    steps: arpeggioAm,
  },
  {
    id: 'power-chords', level: 2, slot: 'main', tag: 'riff', bpm: 80, target: 100,
    title: 'Power chords: E5\u00a0·\u00a0G5\u00a0·\u00a0A5',
    how: 'Two-finger shapes on the low strings, palm-muted, two strums per click. Mute the strings you are not playing.',
    steps: each(4, 'E5', 'G5', 'A5', 'G5'),
  },
  {
    id: 'blues-shuffle', level: 2, slot: 'main', tag: 'riff', bpm: 80, target: 100,
    title: 'Blues shuffle in A',
    how: 'Two strings at a time, moving between frets 2 and 4. Two strums per click, long then short. It runs through a full 12 bars.',
    steps: twelveBars(shuffleBar(5), shuffleBar(4), shuffleBar(6)),
  },
  {
    id: 'ode-to-joy-full', level: 2, slot: 'fun', tag: 'song', bpm: 80, target: 108,
    title: 'Ode to Joy, the whole tune',
    how: 'Now with the middle part. Two of its clicks have two quick notes, so start slowly.',
    steps: [...odeA, ...odeB, ...odeBridge, ...odeB],
  },
  {
    id: 'improvise-am', level: 2, slot: 'fun', tag: 'noodling', bpm: null,
    title: 'Improvise in A minor',
    how: 'Noodle over box 1 with no plan. Try ending your phrases on an A.',
    scale: 'am-pentatonic-1',
  },

  // Level 3
  {
    id: 'hammer-pull', level: 3, slot: 'warmup', tag: 'exercise', bpm: 60, target: 80,
    title: 'Hammer-ons and pull-offs',
    how: 'On pentatonic box 1, pick the first note on each string and hammer on to the second. Then come back down with pull-offs.',
    scale: 'am-pentatonic-1',
    steps: hammerPull,
  },
  {
    id: 'pentatonic-doubles', level: 3, slot: 'warmup', tag: 'scales', bpm: 50, target: 72,
    title: 'Pentatonic at double speed',
    how: 'Box 1 again, now two notes per click, every one of them picked. If it blurs, drop the tempo.',
    scale: 'am-pentatonic-1',
    steps: pairs(upDown(box1)),
  },
  {
    id: 'barre-f', level: 3, slot: 'main', tag: 'chords', bpm: null,
    title: 'Barre chord check: F',
    how: 'Press, strum, then pick each string one at a time. Adjust until every note rings; it is normal for this to take weeks.',
    chords: ['F'],
  },
  {
    id: 'am-f-c-g', level: 3, slot: 'main', tag: 'chords', bpm: 60, target: 80,
    title: 'Am\u00a0–\u00a0F\u00a0–\u00a0C\u00a0–\u00a0G',
    how: 'One bar each, four strums per bar, with the full F. Use the small F if your hand gets tired.',
    steps: each(4, 'Am', 'F', 'C', 'G'),
  },
  {
    id: 'bm-changes', level: 3, slot: 'main', tag: 'chords', bpm: 60, target: 80,
    title: 'Bm\u00a0–\u00a0G\u00a0–\u00a0D\u00a0–\u00a0A',
    how: 'Bm is an Am shape moved up behind a barre at the 2nd fret. Roll the index finger slightly onto its side.',
    steps: each(4, 'Bm', 'G', 'D', 'A'),
  },
  {
    id: 'bends', level: 3, slot: 'main', tag: 'exercise', bpm: 50, target: 70,
    title: 'Bends in tune',
    how: 'On the B string: play fret 10 to hear the note, then fret 8, then push fret 8 up until it matches. Use three fingers to push.',
    steps: [
      { beats: 2, notes: [[2, 10]], label: 'Listen: fret 10' },
      { beats: 2, notes: [[2, 8]], label: 'Fret 8' },
      { beats: 4, notes: [[2, 8]], label: 'Bend up to match' },
    ],
  },
  {
    id: 'travis-c', level: 3, slot: 'main', tag: 'fingerpicking', bpm: 50, target: 70,
    title: 'Travis picking on C',
    how: 'Your thumb swaps between the A and D strings on every click. Fingers fill in between. Get the thumb steady first.',
    steps: travisC,
  },
  {
    id: 'call-and-answer', level: 3, slot: 'fun', tag: 'noodling', bpm: 70, target: 100,
    title: 'Call and answer',
    how: 'Two bars to play a phrase from box 1, two bars to answer it. Leaving gaps is half the skill.',
    scale: 'am-pentatonic-1',
    steps: [{ beats: 8, label: 'Call' }, { beats: 8, label: 'Answer' }],
  },
  {
    id: 'song-verse', level: 3, slot: 'fun', tag: 'song', bpm: null,
    title: 'One verse of a song',
    how: 'Pick a song you love and play one verse without stopping. Mistakes are fine; stopping is not.',
  },

  // Level 4
  {
    id: 'pentatonic-box-2', level: 4, slot: 'warmup', tag: 'scales', bpm: 60, target: 84,
    title: 'A minor pentatonic, box 2',
    how: 'The same notes, one position higher. Up and back down, one note per click.',
    scale: 'am-pentatonic-2',
    steps: perClick(upDown(box2)),
  },
  {
    id: 'join-the-boxes', level: 4, slot: 'warmup', tag: 'scales', bpm: 60, target: 80,
    title: 'Up box 1, down box 2',
    how: 'Go up box 1, slide the last note from fret 8 to 10, and come down box 2. This is how solos travel along the neck.',
    steps: perClick([...box1, ...[...box2].reverse()]),
  },
  {
    id: 'barre-moves', level: 4, slot: 'main', tag: 'chords', bpm: 60, target: 80,
    title: 'Moving barres: F\u00a0–\u00a0G\u00a0–\u00a0A',
    how: 'One shape, three chords. Loosen your grip to slide, and keep the shape in your hand while it moves.',
    steps: each(4, 'F', 'G barre', 'A barre', 'G barre'),
  },
  {
    id: 'strum-barre', level: 4, slot: 'main', tag: 'strumming', bpm: 70, target: 90,
    title: 'Strum with a barre: Am\u00a0–\u00a0F\u00a0–\u00a0C\u00a0–\u00a0G',
    how: 'The D · DU · UDU pattern over real song changes. Move to the F early if you need to; never stop the strumming hand.',
    steps: each(4, 'Am', 'F', 'C', 'G'),
    strum: D_DU_UDU,
  },
  {
    id: 'twelve-bar', level: 4, slot: 'main', tag: 'chords', bpm: 80, target: 100,
    title: '12-bar blues: A7\u00a0–\u00a0D7\u00a0–\u00a0E7',
    how: 'Four strums per bar for all twelve bars. Learn to feel where the change comes instead of counting it.',
    steps: BLUES,
  },
  {
    id: 'travis-changes', level: 4, slot: 'main', tag: 'fingerpicking', bpm: 56, target: 76,
    title: 'Travis picking: C to Am',
    how: 'Two bars each. Only your ring finger moves between the chords, and the thumb never stops.',
    steps: [...travisC, ...travisC, ...travisAm, ...travisAm],
  },
  {
    id: 'melody-and-bass', level: 4, slot: 'main', tag: 'fingerpicking', bpm: 50, target: 70,
    title: 'Melody with a bass note',
    how: 'Ode to Joy on the top strings, with your thumb adding a bass note on the first click of each bar.',
    steps: odeBass,
  },
  {
    id: 'solo-blues', level: 4, slot: 'fun', tag: 'noodling', bpm: 80, target: 110,
    title: 'Solo over the blues',
    how: 'Hear the 12 bars in your head and play over them from box 1. The chord names show you where you are.',
    scale: 'am-pentatonic-1',
    steps: BLUES,
  },
  {
    id: 'your-choice', level: 4, slot: 'fun', tag: 'noodling', bpm: null,
    title: 'Your choice',
    how: 'Play whatever you feel like today. Showing up is the habit.',
  },
];

/** Tempo step after a clean take. */
export const BPM_STEP = 4;
export const BEATS_PER_BAR = 4;

const byId = new Map(PRACTICE_PLAN.map((p) => [p.id, p]));

export function findPrompt(id: string | undefined | null): PracticePrompt | null {
  return (id && byId.get(id)) || null;
}

/** The chord diagrams an exercise needs, each once, in the order they are played. */
export function promptChords(prompt: PracticePrompt): string[] {
  return [...new Set([...(prompt.chords ?? []), ...(prompt.steps ?? []).flatMap((s) => (s.chord ? [s.chord] : []))])];
}

// ── Cues ────────────────────────────────────────────────────────────────────

export interface Cue {
  index: number;
  step: Step;
  next: Step;
  /** Clicks until `next`, 1 on the last one */
  beatsLeft: number;
}

/** What to play on a beat (0 = the first beat after the count-in). Steps loop. */
export function cueAt(prompt: PracticePrompt, beat: number): Cue | null {
  const steps = prompt.steps;
  if (!steps?.length) return null;
  const total = steps.reduce((sum, s) => sum + s.beats, 0);
  let left = ((beat % total) + total) % total;
  let index = 0;
  while (left >= steps[index].beats) left -= steps[index++].beats;
  return { index, step: steps[index], next: steps[(index + 1) % steps.length], beatsLeft: steps[index].beats - left };
}

/** What a step is called on screen: its label or chord. Null for plain notes. */
export const stepName = (step: Step): string | null => step.label ?? step.chord ?? null;

/**
 * The next step with a different name, and in how many clicks. A chord held for several bars counts
 * down to the real change, not to itself. Null when the exercise stays on one thing.
 */
export function nextChange(prompt: PracticePrompt, beat: number): { step: Step; inBeats: number } | null {
  const cue = cueAt(prompt, beat);
  if (!cue || !prompt.steps) return null;
  const { steps } = prompt;
  let inBeats = cue.beatsLeft;
  for (let i = 1; i < steps.length; i++) {
    const step = steps[(cue.index + i) % steps.length];
    if (stepName(step) !== stepName(cue.step)) return { step, inBeats };
    inBeats += step.beats;
  }
  return null;
}

// ── Progress ────────────────────────────────────────────────────────────────

export interface PlanRiff {
  recordedAt: string;
  promptId?: string;
  bpm?: number;
  /** Your own verdict after the take */
  clean?: boolean;
}

/** An exercise played along to without recording (kept on the phone) */
export interface PracticeLogEntry {
  id: string;
  /** Journal day */
  day: string;
}

/** A level picked in Settings, and when. Null: work it out from the takes. */
export interface LevelChoice {
  level: number;
  setAt: string;
}

function journalDay(iso: string): string | null {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? null : toJournalDay(t);
}

/** Days you practised before today (journal days). */
export function practiceDaysBefore(riffs: PlanRiff[], now = new Date()): number {
  const today = toJournalDay(now);
  const days = new Set<string>();
  for (const r of riffs) {
    const day = journalDay(r.recordedAt);
    if (day && day < today) days.add(day);
  }
  return days.size;
}

/** This take finishes the exercise: clean, and at the target tempo if it has one. */
export function passes(prompt: PracticePrompt, riff: PlanRiff): boolean {
  if (riff.promptId !== prompt.id || riff.clean !== true) return false;
  return prompt.bpm === null || (typeof riff.bpm === 'number' && riff.bpm >= (prompt.target ?? prompt.bpm));
}

export interface LevelProgress {
  /** Main exercises already clean at their target */
  passed: number;
  /** How many open the next level: all but one */
  needed: number;
  total: number;
  /** When the level was finished (ISO), or null */
  finishedAt: string | null;
}

/**
 * How far along a level is. If you went back to a level you had already finished, only takes since
 * then count, so it can be finished again.
 */
export function levelProgress(riffs: PlanRiff[], level: number, choice: LevelChoice | null = null): LevelProgress {
  if (choice) {
    const setAt = new Date(choice.setAt).getTime();
    const isBefore = (r: PlanRiff) => new Date(r.recordedAt).getTime() <= setAt;
    if (levelProgress(riffs.filter(isBefore), level).finishedAt) return levelProgress(riffs.filter((x) => !isBefore(x)), level);
  }
  const mains = PRACTICE_PLAN.filter((p) => p.level === level && p.slot === 'main');
  const times = mains
    .map((p) => riffs.filter((r) => passes(p, r) && journalDay(r.recordedAt)).map((r) => new Date(r.recordedAt).toISOString()).sort()[0])
    .filter((t): t is string => !!t)
    .sort();
  const needed = mains.length - 1;
  return { passed: times.length, needed, total: mains.length, finishedAt: times[needed - 1] ?? null };
}

/**
 * The level you're on. Without a choice it's the first unfinished one. A level picked in Settings
 * stays until you finish it again after picking it, so going back to an old level works.
 */
export function currentLevel(riffs: PlanRiff[], choice: LevelChoice | null = null): number {
  let level = choice ? Math.min(LEVELS.length, Math.max(1, choice.level)) : 1;
  while (level < LEVELS.length && levelProgress(riffs, level, choice).finishedAt) level += 1;
  return level;
}

export interface SessionStep {
  slot: Slot;
  prompt: PracticePrompt;
  /** Recorded or played along to today */
  doneToday: boolean;
}

export interface PracticeSession {
  level: number;
  levelName: string;
  progress: LevelProgress;
  steps: SessionStep[];
  /** Where to carry on: the first step not done today, or the main exercise once all are */
  current: number;
  allDone: boolean;
}

export interface SessionOptions {
  now?: Date;
  log?: PracticeLogEntry[];
  choice?: LevelChoice | null;
  /** "Something else", counted per step */
  skips?: Partial<Record<Slot, number>>;
}

/** Today's three steps. Only earlier days decide them, so practising never reshuffles today. */
export function todaysSession(riffs: PlanRiff[], { now = new Date(), log = [], choice = null, skips = {} }: SessionOptions = {}): PracticeSession {
  const today = toJournalDay(now);
  const dated = riffs.flatMap((r) => {
    const day = journalDay(r.recordedAt);
    return day ? [{ riff: r, day }] : [];
  });
  const earlier = dated.filter((d) => d.day < today).map((d) => d.riff);
  const level = currentLevel(earlier, choice);

  const lastDay = new Map<string, string>();
  const doneToday = new Set<string>();
  const played = [...dated.flatMap((d) => (d.riff.promptId ? [{ id: d.riff.promptId, day: d.day }] : [])), ...log];
  for (const { id, day } of played) {
    if (day === today) doneToday.add(id);
    else if (day < today && day > (lastDay.get(id) ?? '')) lastDay.set(id, day);
  }

  const steps = SLOTS.map((slot): SessionStep => {
    const candidates = PRACTICE_PLAN.filter((p) => p.level === level && p.slot === slot)
      .map((prompt, order) => ({
        prompt,
        order,
        // Finished main exercises wait until the others are finished too
        finished: slot === 'main' && earlier.some((r) => passes(prompt, r)) ? 1 : 0,
        last: lastDay.get(prompt.id) ?? '',
      }))
      .sort((a, b) => a.finished - b.finished || a.last.localeCompare(b.last) || a.order - b.order);
    const skipped = Math.max(0, skips[slot] ?? 0) % candidates.length;
    // Swaps aren't remembered after a restart, so an exercise already played today keeps its place
    const played = skipped === 0 ? candidates.find((c) => doneToday.has(c.prompt.id)) : undefined;
    const { prompt } = played ?? candidates[skipped];
    return { slot, prompt, doneToday: doneToday.has(prompt.id) };
  });

  const firstOpen = steps.findIndex((s) => !s.doneToday);
  return {
    level,
    levelName: LEVELS[level - 1].name,
    progress: levelProgress(riffs, level, choice),
    steps,
    current: firstOpen === -1 ? SLOTS.indexOf('main') : firstOpen,
    allDone: firstOpen === -1,
  };
}

export interface TempoSuggestion {
  /** null for free-time exercises */
  bpm: number | null;
  /** The last time you played this exercise with a tempo */
  last: { bpm: number; recordedAt: string; daysAgo: number; clean: boolean } | null;
}

/** One step up after a clean take, the same tempo again otherwise, or the starting tempo the first time. */
export function suggestTempo(prompt: PracticePrompt, riffs: PlanRiff[], now = new Date()): TempoSuggestion {
  if (prompt.bpm === null) return { bpm: null, last: null };
  let latest: PlanRiff | null = null;
  for (const r of riffs) {
    if (r.promptId !== prompt.id || typeof r.bpm !== 'number' || !journalDay(r.recordedAt)) continue;
    if (!latest || new Date(r.recordedAt) > new Date(latest.recordedAt)) latest = r;
  }
  if (!latest || typeof latest.bpm !== 'number') return { bpm: prompt.bpm, last: null };
  const clean = latest.clean === true;
  return {
    bpm: clean ? nextTempo(prompt, latest.bpm) : latest.bpm,
    last: { bpm: latest.bpm, recordedAt: latest.recordedAt, daysAgo: daysBetween(journalDay(latest.recordedAt)!, toJournalDay(now)), clean },
  };
}

/** The tempo after a clean take at `bpm`: a step up, stopping at the target (never below what you played). */
export function nextTempo(prompt: PracticePrompt, bpm: number): number {
  return Math.max(bpm, Math.min(prompt.target ?? 300, bpm + BPM_STEP));
}
