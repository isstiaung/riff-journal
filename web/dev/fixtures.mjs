// Dev-only datasets for the fixture server (web/dev/server.mjs). Never deployed: build.js copies src/ only.
// Every dataset is shaped exactly like GET /api/metadata. Dates are relative to "now" so streaks stay live.
//
// demo  - kind data, the way the pages were designed
// worst - the realistic worst case for every rendered field (limits from web/functions/api/riffs.ts)
// empty - a brand-new journal
// one   - a single riff, so every count is exactly 1
// huge  - 1,500 riffs (four years of daily practice) to check render cost

const DAY = 86_400_000;
const IST = 330 * 60_000;

/** An ISO time `daysAgo` IST days back, at hh:mm IST. */
function istTime(now, daysAgo, hh = 21, mm = 15) {
  const istNow = new Date(now.getTime() + IST);
  const base = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() - daysAgo, hh, mm);
  return new Date(base - IST).toISOString();
}

function riff(now, n, daysAgo, extra = {}) {
  const recordedAt = extra.recordedAt ?? istTime(now, daysAgo, extra.hh, extra.mm);
  const t = new Date(recordedAt);
  const day = Number.isNaN(t.getTime()) ? '2026-01-01' : new Date(t.getTime() + IST).toISOString().slice(0, 10);
  const filename = `${day}_${1700000000 + n}.m4a`;
  return {
    id: `fixture-${n}`,
    filename,
    s3Key: `riffs/${filename}`,
    recordedAt,
    durationSeconds: 28,
    tags: ['chords'],
    note: '',
    ...extra,
  };
}

function streaks(currentStreak, longestStreak, now) {
  return { currentStreak, longestStreak, lastRecordedDate: istTime(now, 0).slice(0, 10) };
}

function demo(now) {
  const notes = ['Working on Em to C transition', '', 'Cleaner barre on F', '', 'Pentatonic box 1 at 80bpm', ''];
  const tagSets = [['chords'], ['fingerpicking', 'song'], ['scales'], ['strumming'], ['riff', 'noodling'], ['exercise']];
  const days = [0, 1, 2, 3, 4, 6, 7, 9, 12, 13, 14, 17, 20, 23, 27, 30, 31, 34, 38, 41];
  const riffs = days.map((d, i) => riff(now, i, d, { tags: tagSets[i % 6], note: notes[i % 6], durationSeconds: 22 + (i * 3) % 9 }));
  return {
    riffs,
    streaks: streaks(5, 9, now),
    digests: [
      { weekOf: istTime(now, 14).slice(0, 10), s3Key: 'digests/week-a.m4a', riffCount: 5, totalDurationSeconds: 131, createdAt: istTime(now, 8) },
      { weekOf: istTime(now, 7).slice(0, 10), s3Key: 'digests/week-b.m4a', riffCount: 4, totalDurationSeconds: 104, createdAt: istTime(now, 1) },
    ],
  };
}

function worst(now) {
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
    riff(now, 3, 1, { tags: ['रियाज़', '練習'], note: '🎸🔥 Raag Yaman आलाप on guitar — slide from Ni to Re', durationSeconds: 17 }),
    // Markup typed into a note must render as literal text
    riff(now, 4, 2, { tags: ['<b>bold</b>'], note: '<script>alert(1)</script> &amp; **not bold**', durationSeconds: 29 }),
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
      { weekOf: istTime(now, 7).slice(0, 10), s3Key: 'digests/week-one.m4a', riffCount: 1, totalDurationSeconds: 59, createdAt: istTime(now, 1) },
      { weekOf: 'garbage', s3Key: 'digests/week-bad.m4a', riffCount: null, totalDurationSeconds: null, createdAt: null },
      { weekOf: istTime(now, 14).slice(0, 10), s3Key: 'digests/week-big.m4a', riffCount: 1284, totalDurationSeconds: 77040, createdAt: istTime(now, 8) },
    ],
  };
}

function empty() {
  return { riffs: [], streaks: { currentStreak: 0, longestStreak: 0, lastRecordedDate: '' }, digests: [] };
}

function one(now) {
  return {
    riffs: [riff(now, 1, 0, { durationSeconds: 1, tags: ['riff'], note: 'First one!' })],
    streaks: streaks(1, 1, now),
    digests: [{ weekOf: istTime(now, 0).slice(0, 10), s3Key: 'digests/week-1.m4a', riffCount: 1, totalDurationSeconds: 1, createdAt: istTime(now, 0) }],
  };
}

function huge(now) {
  const tags = [['chords'], ['scales', 'exercise'], ['song'], ['fingerpicking'], ['strumming', 'riff']];
  const riffs = [];
  for (let i = 0; i < 1500; i++) {
    riffs.push(riff(now, i, i, { tags: tags[i % 5], note: i % 3 === 0 ? 'Daily warmup then a song' : '', durationSeconds: 15 + (i % 16) }));
  }
  return { riffs, streaks: streaks(1500, 1500, now), digests: [] };
}

export const DATASETS = { demo, worst, empty, one, huge };

export function getDataset(name, now = new Date()) {
  const make = DATASETS[name] ?? DATASETS.demo;
  const data = make(now);
  // GET /api/metadata returns riffs newest-first (withLiveStreaks); invalid dates sort last.
  const time = (r) => { const t = new Date(r.recordedAt).getTime(); return Number.isNaN(t) ? -Infinity : t; };
  data.riffs.sort((a, b) => time(b) - time(a));
  return data;
}
