// Dev-only datasets, shaped exactly like GET /api/metadata, used by the web fixture server
// (web/dev/server.mjs) and the app's dev data switch (app/src/dev/DevDataToggle.tsx, __DEV__ only).
// Never deployed: web/build.js copies src/ only, and the app only reads this in __DEV__.
// Dates are relative to "now" in the journal's timezone so streaks stay live. Plain TypeScript (types
// only) with no imports, so Node runs it directly.
//
// demo  - kind data, the way the pages were designed
// worst - the realistic worst case for every rendered field (limits from web/functions/api/riffs.ts)
// empty - a brand-new journal
// one   - a single riff, so every count is exactly 1
// huge  - 1,500 riffs (four years of daily practice) to check render cost

// The zone the datasets are built in (getDataset sets it). The offset helper is a small copy of
// shared/timezone.ts rather than an import, so Node can load this file directly.
let zone = 'Asia/Kolkata';
const formatters = new Map<string, Intl.DateTimeFormat>();

/** How far `zone`'s wall clock is ahead of UTC at instant `t`, in ms. */
function offsetAt(t: number): number {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
    formatters.set(zone, f);
  }
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(new Date(t))) if (part.type !== 'literal') p[part.type] = Number(part.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - Math.floor(t / 60_000) * 60_000;
}

function dayOf(t: number): string {
  return new Date(t + offsetAt(t)).toISOString().slice(0, 10);
}

export interface FixtureRiff {
  id: string;
  filename: string;
  s3Key: string;
  recordedAt: string;
  durationSeconds: number;
  tags: string[];
  note: string;
  bpm?: number;
  promptId?: string;
}

export interface FixtureMetadata {
  riffs: FixtureRiff[];
  streaks: { currentStreak: number; longestStreak: number; lastRecordedDate: string };
  digests: { weekOf: string; s3Key: string; riffCount: number | null; totalDurationSeconds: number | null; createdAt: string | null }[];
  /** The journal's timezone, as GET /api/metadata returns it */
  timeZone?: string;
}

type Extra = Partial<FixtureRiff> & { hh?: number; mm?: number };

/** An ISO time `daysAgo` journal days back, at hh:mm on the journal's clock. */
function journalTime(now: Date, daysAgo: number, hh = 21, mm = 15): string {
  const [y, m, d] = dayOf(now.getTime()).split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d - daysAgo, hh, mm);
  return new Date(wall - offsetAt(wall - offsetAt(wall))).toISOString();
}

/** The journal day ("yyyy-MM-dd") `daysAgo` days back. */
function journalDate(now: Date, daysAgo: number): string {
  return dayOf(Date.parse(journalTime(now, daysAgo)));
}

function riff(now: Date, n: number, daysAgo: number, extra: Extra = {}): FixtureRiff {
  const recordedAt = extra.recordedAt ?? journalTime(now, daysAgo, extra.hh, extra.mm);
  const t = new Date(recordedAt);
  const day = Number.isNaN(t.getTime()) ? '2026-01-01' : dayOf(t.getTime());
  const filename = `${day}_${1700000000 + n}.m4a`;
  const { hh: _hh, mm: _mm, ...fields } = extra;
  return {
    id: `fixture-${n}`,
    filename,
    s3Key: `riffs/${filename}`,
    recordedAt,
    durationSeconds: 28,
    tags: ['chords'],
    note: '',
    ...fields,
  };
}

function streaks(currentStreak: number, longestStreak: number, now: Date) {
  return { currentStreak, longestStreak, lastRecordedDate: journalDate(now, 0) };
}

// The first plan exercises and their starting tempos (shared/practicePlan.ts). Copied rather than
// imported, so Node can load this file directly for the web dev server.
const PLAN_START: [string, number | null][] = [
  ['open-chords', 70], ['spider-warmup', 60], ['g-c-changes', 60], ['strum-d-du-udu', 70], ['am-pentatonic', 60],
  ['riff-you-know', null], ['am-f-c-g', 70], ['am-arpeggio', 60], ['power-chords', 80], ['hammer-pull', 60],
  ['improvise-am', null], ['barre-f', null], ['strum-changes', 70], ['your-choice', null],
];

/** Practice fields for the riff on the `position`-th practice day: the plan in order, tempos climbing each round. */
function planned(position: number): Pick<FixtureRiff, 'promptId' | 'bpm'> {
  const [promptId, start] = PLAN_START[position % PLAN_START.length];
  const round = Math.floor(position / PLAN_START.length);
  return start === null ? { promptId } : { promptId, bpm: start + round * 4 };
}

function demo(now: Date): FixtureMetadata {
  const notes = ['Working on Em to C transition', '', 'Cleaner barre on F', '', 'Pentatonic box 1 at 80bpm', ''];
  const tagSets = [['chords'], ['fingerpicking', 'song'], ['scales'], ['strumming'], ['riff', 'noodling'], ['exercise']];
  const days = [0, 1, 2, 3, 4, 6, 7, 9, 12, 13, 14, 17, 20, 23, 27, 30, 31, 34, 38, 41];
  // Every riff follows the practice plan except every fourth, which is a free recording
  const riffs = days.map((d, i): FixtureRiff =>
    riff(now, i, d, { tags: tagSets[i % 6], note: notes[i % 6], durationSeconds: 22 + (i * 3) % 9, ...(i % 4 === 3 ? {} : planned(days.length - 1 - i)) })
  );
  return {
    riffs,
    streaks: streaks(5, 9, now),
    digests: [
      { weekOf: journalDate(now, 14), s3Key: 'digests/week-a.m4a', riffCount: 5, totalDurationSeconds: 131, createdAt: journalTime(now, 8) },
      { weekOf: journalDate(now, 7), s3Key: 'digests/week-b.m4a', riffCount: 4, totalDurationSeconds: 104, createdAt: journalTime(now, 1) },
    ],
  };
}

function worst(now: Date): FixtureMetadata {
  const twentyTags = [
    'chords', 'scales', 'song', 'fingerpicking', 'strumming', 'noodling', 'riff', 'exercise',
    'alternate-picking', 'travis-picking', 'drop-d', 'capo-2', 'barre-chords', 'hammer-ons',
    'pull-offs', 'vibrato', 'bends', 'legato', 'sweep-picking', 'warmup',
  ];
  const riffs = [
    // Today: every tag the API accepts (20), one of them at the 40-character limit
    riff(now, 1, 0, {
      tags: [...twentyTags.slice(0, 19), 'sixteenth-note-triplets-at-120bpm-drill1'],
      note: 'Recorded right after the gig, hands still shaking a bit. ' .repeat(8).trim().slice(0, 500),
      durationSeconds: 30,
    }),
    // A note at the API's 500-character limit, pasted with a line break
    riff(now, 2, 0, {
      hh: 7, mm: 5,
      tags: ['song'],
      note: 'Wonderwall intro\nThen the bridge from "Blackbird" — the hammer-on into the G is still sloppy, need to slow it right down to 60bpm and build back up. ' + 'Again tomorrow. '.repeat(24),
      durationSeconds: 5,
    }),
    // Non-Latin text and emoji, as people type them
    riff(now, 3, 1, { tags: ['रियाज़', '練習'], note: '🎸🔥 Raag Yaman आलाप on guitar — slide from Ni to Re', durationSeconds: 17, promptId: 'strum-changes', bpm: 300 }),
    // Markup typed into a note must render as literal text
    // An exercise id this build doesn't know (removed from the plan): shows the tempo, no name
    riff(now, 4, 2, { tags: ['<b>bold</b>'], note: '<script>alert(1)</script> &amp; **not bold**', durationSeconds: 29, promptId: 'removed-exercise', bpm: 20 }),
    // Unbreakable tag and URL-like note
    riff(now, 5, 3, {
      tags: ['IMG_20250914_183022_HDR_edited.m4a'],
      note: 'https://example.com/tabs/guitar/songs/the-long-and-winding-road/version-12?capo=2&tuning=dadgad',
      durationSeconds: 0,
    }),
    // A riff the API stored before dates were validated
    riff(now, 6, 4, { recordedAt: 'not-a-date', tags: [], note: '' }),
    // Very long older recording (API allows up to 600 s)
    riff(now, 7, 9, { durationSeconds: 600, tags: ['exercise'], note: '   ' }),
    // No tags, no note
    riff(now, 8, 40, { tags: [], note: '' }),
  ];
  // Pad to 1,284 total so counts need separators
  for (let i = 0; i < 1276; i++) riffs.push(riff(now, 100 + i, 41 + Math.floor(i / 2), { tags: ['chords'], note: '' }));
  return {
    riffs,
    streaks: streaks(1284, 1284, now),
    digests: [
      { weekOf: journalDate(now, 7), s3Key: 'digests/week-one.m4a', riffCount: 1, totalDurationSeconds: 59, createdAt: journalTime(now, 1) },
      { weekOf: 'garbage', s3Key: 'digests/week-bad.m4a', riffCount: null, totalDurationSeconds: null, createdAt: null },
      { weekOf: journalDate(now, 14), s3Key: 'digests/week-big.m4a', riffCount: 1284, totalDurationSeconds: 77040, createdAt: journalTime(now, 8) },
    ],
  };
}

function empty(): FixtureMetadata {
  return { riffs: [], streaks: { currentStreak: 0, longestStreak: 0, lastRecordedDate: '' }, digests: [] };
}

function one(now: Date): FixtureMetadata {
  return {
    riffs: [riff(now, 1, 0, { durationSeconds: 1, tags: ['riff'], note: 'First one!' })],
    streaks: streaks(1, 1, now),
    digests: [{ weekOf: journalDate(now, 0), s3Key: 'digests/week-1.m4a', riffCount: 1, totalDurationSeconds: 1, createdAt: journalTime(now, 0) }],
  };
}

function huge(now: Date): FixtureMetadata {
  const tags = [['chords'], ['scales', 'exercise'], ['song'], ['fingerpicking'], ['strumming', 'riff']];
  const riffs: FixtureRiff[] = [];
  for (let i = 0; i < 1500; i++) {
    riffs.push(riff(now, i, i, { tags: tags[i % 5], note: i % 3 === 0 ? 'Daily warmup then a song' : '', durationSeconds: 15 + (i % 16) }));
  }
  return { riffs, streaks: streaks(1500, 1500, now), digests: [] };
}

export const DATASETS = { demo, worst, empty, one, huge };
export type DatasetName = keyof typeof DATASETS;
export const DATASET_LABELS: Record<DatasetName, string> = { demo: 'Demo', worst: 'Worst case', empty: 'Empty', one: 'One', huge: '1,500' };

/** A dataset built in the journal timezone `timeZone` (an IANA name such as "Europe/London"). */
export function getDataset(name: string, now = new Date(), timeZone = 'Asia/Kolkata'): FixtureMetadata {
  zone = timeZone;
  const make = DATASETS[name as DatasetName] ?? DATASETS.demo;
  const data = make(now);
  data.timeZone = timeZone;
  // GET /api/metadata returns riffs newest-first (withLiveStreaks); invalid dates sort last.
  const time = (r: FixtureRiff) => { const t = new Date(r.recordedAt).getTime(); return Number.isNaN(t) ? -Infinity : t; };
  data.riffs.sort((a, b) => time(b) - time(a));
  return data;
}
