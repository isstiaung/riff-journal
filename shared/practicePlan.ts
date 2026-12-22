// "Back to guitar": a 14-exercise plan that repeats, one exercise per practice day. Used by the app's
// Today card, the reminder text and the web listener (exercise names on riff cards).
//
// The plan advances by days you actually practised, not by the calendar, so a missed day never
// skips an exercise. Each time an exercise comes round again, the suggested tempo goes up a little
// from what you last played, which turns progress into a number you can watch.
//
// Keep ids stable: they are stored on riffs (Riff.promptId). Remove an exercise by leaving it out;
// old riffs keep the id and simply show no exercise name.

import { daysBetween, toJournalDay } from './streaks';

export interface PracticePrompt {
  id: string;
  /** Short, fits one line on a phone */
  title: string;
  /** One or two sentences: what to play and the one thing to watch */
  how: string;
  /** Tag pre-selected when saving */
  tag: string;
  /** Starting tempo for the count-in; null = free time, no metronome */
  bpm: number | null;
  /** The suggested tempo stops climbing here */
  maxBpm?: number;
}

export const PRACTICE_PLAN: PracticePrompt[] = [
  {
    id: 'open-chords',
    title: 'Wake up the open chords',
    how: 'Strum G, C, D and Em, four beats each. Let every string ring, and fix any buzzing note before moving on.',
    tag: 'chords',
    bpm: 70,
    maxBpm: 120,
  },
  {
    id: 'spider-warmup',
    title: 'Spider warm-up',
    how: 'Frets 1-2-3-4 on each string, one note per click, low E to high E and back. Keep your fingers close to the strings.',
    tag: 'exercise',
    bpm: 60,
    maxBpm: 140,
  },
  {
    id: 'g-c-changes',
    title: 'G ↔ C changes',
    how: 'Switch chords every two beats. Lift all fingers together and land them together; speed comes later.',
    tag: 'chords',
    bpm: 60,
    maxBpm: 120,
  },
  {
    id: 'strum-d-du-udu',
    title: 'Strum: D · DU · UDU',
    how: 'Down, down-up, up-down-up on a G chord. Keep your hand moving down and up the whole time, even when it misses the strings.',
    tag: 'strumming',
    bpm: 70,
    maxBpm: 120,
  },
  {
    id: 'am-pentatonic',
    title: 'A minor pentatonic, box 1',
    how: 'Start at the 5th fret and go up and back down, alternate picking, one note per click.',
    tag: 'scales',
    bpm: 60,
    maxBpm: 140,
  },
  {
    id: 'riff-you-know',
    title: 'A riff you know',
    how: 'Play something you already love. Enjoying it counts as practice.',
    tag: 'riff',
    bpm: null,
  },
  {
    id: 'am-f-c-g',
    title: 'Am – F – C – G',
    how: 'One bar each, four strums per bar. Use the small F on the top four strings if the full barre fights you.',
    tag: 'chords',
    bpm: 70,
    maxBpm: 120,
  },
  {
    id: 'am-arpeggio',
    title: 'Fingerpicked arpeggio on Am',
    how: 'Thumb on the A string, then index, middle and ring on G, B and high e. One note per click.',
    tag: 'fingerpicking',
    bpm: 60,
    maxBpm: 120,
  },
  {
    id: 'power-chords',
    title: 'Power chords: E5 · G5 · A5',
    how: 'Two-finger shapes on the low strings, palm-muted, two strums per click. Mute the strings you are not playing.',
    tag: 'riff',
    bpm: 80,
    maxBpm: 140,
  },
  {
    id: 'hammer-pull',
    title: 'Hammer-ons and pull-offs',
    how: 'On pentatonic box 1, pick the first note on each string and hammer on to the second. Then come back down with pull-offs.',
    tag: 'exercise',
    bpm: 60,
    maxBpm: 120,
  },
  {
    id: 'improvise-am',
    title: 'Improvise in A minor',
    how: 'Noodle over box 1 with no plan. Try ending your phrases on an A.',
    tag: 'noodling',
    bpm: null,
  },
  {
    id: 'barre-f',
    title: 'Barre chord check: F',
    how: 'Press, strum, then pick each string one at a time. Adjust until every note rings; it is normal for this to take weeks.',
    tag: 'chords',
    bpm: null,
  },
  {
    id: 'strum-changes',
    title: 'Strum and change: G – C – D',
    how: 'Use the D · DU · UDU pattern, one bar per chord, without stopping your strumming hand.',
    tag: 'strumming',
    bpm: 70,
    maxBpm: 120,
  },
  {
    id: 'your-choice',
    title: 'Your choice',
    how: 'Play whatever you feel like today. Showing up is the habit.',
    tag: 'noodling',
    bpm: null,
  },
];

/** Tempo step each time an exercise comes round again. */
export const BPM_STEP = 4;

const byId = new Map(PRACTICE_PLAN.map((p) => [p.id, p]));

export function findPrompt(id: string | undefined | null): PracticePrompt | null {
  return (id && byId.get(id)) || null;
}

interface PlanRiff {
  recordedAt: string;
  promptId?: string;
  bpm?: number;
}

function journalDay(iso: string): string | null {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? null : toJournalDay(t);
}

/** Days you practised before today (journal days): the plan's position, so missed days never skip an exercise. */
export function practiceDaysBefore(riffs: PlanRiff[], now = new Date()): number {
  const today = toJournalDay(now);
  const days = new Set<string>();
  for (const r of riffs) {
    const day = journalDay(r.recordedAt);
    if (day && day < today) days.add(day);
  }
  return days.size;
}

export interface TodaysPractice {
  prompt: PracticePrompt;
  /** 1-based position in the plan, for "Day 3 of 14" */
  dayInPlan: number;
  /** How many times through the plan, starting at 1 */
  round: number;
  /** A riff for this exercise was already recorded today */
  doneToday: boolean;
  /** What comes up next time */
  next: PracticePrompt;
}

/** Today's exercise. `skip` moves to later exercises when you ask for another one today. */
export function todaysPractice(riffs: PlanRiff[], { now = new Date(), skip = 0 }: { now?: Date; skip?: number } = {}): TodaysPractice {
  const position = practiceDaysBefore(riffs, now) + Math.max(0, skip);
  const prompt = PRACTICE_PLAN[position % PRACTICE_PLAN.length];
  const today = toJournalDay(now);
  return {
    prompt,
    dayInPlan: (position % PRACTICE_PLAN.length) + 1,
    round: Math.floor(position / PRACTICE_PLAN.length) + 1,
    doneToday: riffs.some((r) => r.promptId === prompt.id && journalDay(r.recordedAt) === today),
    next: PRACTICE_PLAN[(position + 1) % PRACTICE_PLAN.length],
  };
}

export interface TempoSuggestion {
  /** null for free-time exercises */
  bpm: number | null;
  /** The last time you played this exercise with a tempo */
  last: { bpm: number; recordedAt: string; daysAgo: number } | null;
}

/** Last tempo + one step (capped), or the exercise's starting tempo the first time. */
export function suggestTempo(prompt: PracticePrompt, riffs: PlanRiff[], now = new Date()): TempoSuggestion {
  if (prompt.bpm === null) return { bpm: null, last: null };
  let latest: PlanRiff | null = null;
  for (const r of riffs) {
    if (r.promptId !== prompt.id || typeof r.bpm !== 'number' || !journalDay(r.recordedAt)) continue;
    if (!latest || r.recordedAt > latest.recordedAt) latest = r;
  }
  if (!latest || typeof latest.bpm !== 'number') return { bpm: prompt.bpm, last: null };
  const max = prompt.maxBpm ?? 300;
  return {
    bpm: Math.min(max, Math.max(prompt.bpm, latest.bpm + BPM_STEP)),
    last: { bpm: latest.bpm, recordedAt: latest.recordedAt, daysAgo: daysBetween(journalDay(latest.recordedAt)!, toJournalDay(now)) },
  };
}
