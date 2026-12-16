// The journal's timezone (shared/timezone.ts). Runs with TZ=America/Los_Angeles (tests/run.mjs),
// so nothing here may depend on the machine's own zone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TIME_ZONE,
  dayInZone,
  getTimeZone,
  isValidTimeZone,
  setTimeZone,
  timeZoneCity,
  wallTimeInZone,
  zoneOffsetMs,
} from '../shared/timezone';
import { computeStreaks, journalDateTime, toJournalDay } from '../shared/streaks';
import { buildCalendar } from '../shared/calendar';
import { practiceDaysBefore } from '../shared/practicePlan';
import { planReminders } from '../app/src/utils/reminderPlan';
import { getDataset } from '../shared/fixtures';
import { applyTimeZone, forClient, normalizeMetadata } from '../web/functions/api/_shared';

const HOUR = 3_600_000;
const iso = (d: Date) => d.toISOString();

/** Runs `fn` with the journal in `zone`, then puts the default back. */
function inZone(zone: string, fn: () => void) {
  assert.ok(setTimeZone(zone), zone);
  try {
    fn();
  } finally {
    setTimeZone(DEFAULT_TIME_ZONE);
  }
}

test('default is Asia/Kolkata, identical to the old fixed +05:30 rule', () => {
  assert.equal(getTimeZone(), 'Asia/Kolkata');
  const IST = 330 * 60_000;
  for (let t = Date.UTC(2019, 0, 1); t < Date.UTC(2028, 0, 1); t += 97 * 60_000) {
    assert.equal(toJournalDay(new Date(t)), new Date(t + IST).toISOString().slice(0, 10));
  }
  // The old istDateTime: midnight UTC of the day + wall time - 5:30.
  for (const [h, m] of [[0, 0], [5, 29], [5, 30], [21, 0], [23, 59]]) {
    assert.equal(journalDateTime('2026-12-16', h, m).getTime(), Date.UTC(2026, 11, 16, h, m) - IST);
  }
});

test('zone names: valid, invalid, unchanged on a bad one', () => {
  assert.equal(isValidTimeZone('Europe/London'), true);
  assert.equal(isValidTimeZone('UTC'), true);
  for (const bad of ['Mars/Base', '', '  ', undefined, null, 42]) assert.equal(isValidTimeZone(bad), false);
  assert.equal(setTimeZone('Mars/Base'), false);
  assert.equal(getTimeZone(), 'Asia/Kolkata');
  assert.equal(timeZoneCity('America/New_York'), 'New York');
  assert.equal(timeZoneCity('UTC'), 'UTC');
});

test('offsets: daylight saving, half-hour DST and +05:45', () => {
  assert.equal(zoneOffsetMs(Date.UTC(2026, 0, 15), 'America/New_York'), -5 * HOUR);
  assert.equal(zoneOffsetMs(Date.UTC(2026, 6, 15), 'America/New_York'), -4 * HOUR);
  assert.equal(zoneOffsetMs(Date.UTC(2026, 0, 15), 'Australia/Lord_Howe'), 11 * HOUR);
  assert.equal(zoneOffsetMs(Date.UTC(2026, 6, 15), 'Australia/Lord_Howe'), 10.5 * HOUR);
  assert.equal(zoneOffsetMs(Date.UTC(2026, 6, 15), 'Asia/Kathmandu'), 5.75 * HOUR);
  // Right at New York's spring change (07:00Z) and either side of it, through the caches.
  assert.equal(zoneOffsetMs(Date.UTC(2026, 2, 8, 6, 59), 'America/New_York'), -5 * HOUR);
  assert.equal(zoneOffsetMs(Date.UTC(2026, 2, 8, 7, 0), 'America/New_York'), -4 * HOUR);
});

test('every quarter hour of 2026 round-trips to the same day, in DST and odd zones', () => {
  for (const zone of ['America/New_York', 'Europe/London', 'Pacific/Auckland', 'Australia/Lord_Howe', 'Asia/Kathmandu', 'America/Santiago', 'Pacific/Chatham']) {
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 15 * 60_000) {
      const day = dayInZone(new Date(t), zone);
      const wall = new Date(t + zoneOffsetMs(t, zone));
      const back = wallTimeInZone(day, wall.getUTCHours(), wall.getUTCMinutes(), zone);
      assert.equal(dayInZone(back, zone), day, `${zone} ${new Date(t).toISOString()}`);
    }
  }
});

test('wall times: skipped and repeated hours', () => {
  const ny = (day: string, h: number, m: number) => iso(wallTimeInZone(day, h, m, 'America/New_York'));
  assert.equal(ny('2026-03-08', 2, 30), '2026-03-08T07:30:00.000Z'); // 02:30 doesn't exist: 03:30 EDT
  assert.equal(ny('2026-11-01', 1, 30), '2026-11-01T05:30:00.000Z'); // 01:30 happens twice: the first
  assert.equal(ny('2026-03-07', 21, 0), '2026-03-08T02:00:00.000Z');
  assert.equal(ny('2026-03-08', 21, 0), '2026-03-09T01:00:00.000Z');
  assert.equal(iso(wallTimeInZone('2026-12-16', 21, 0, 'Asia/Kathmandu')), '2026-12-16T15:15:00.000Z');
});

test('streaks across a 23-hour day (New York, spring forward)', () => {
  inZone('America/New_York', () => {
    const riffs = [
      { recordedAt: '2026-03-08T04:30:00Z' }, // Sat 7 Mar 23:30 EST
      { recordedAt: '2026-03-08T05:30:00Z' }, // Sun 8 Mar 00:30 EST
      { recordedAt: '2026-03-10T03:59:00Z' }, // Mon 9 Mar 23:59 EDT
    ];
    const s = computeStreaks(riffs, 0, new Date('2026-03-10T14:00:00Z'));
    assert.deepEqual(s, { currentStreak: 3, longestStreak: 3, lastRecordedDate: '2026-03-09' });
  });
});

test('Auckland is already tomorrow, and the calendar agrees', () => {
  inZone('Pacific/Auckland', () => {
    const now = new Date('2026-12-16T11:30:00Z'); // Thu 17 Dec 00:30 NZDT
    assert.equal(toJournalDay(now), '2026-12-17');
    const riffs = [{ recordedAt: now.toISOString() }, { recordedAt: '2026-12-16T10:59:00Z' }]; // 23:59 Wed
    assert.equal(computeStreaks(riffs, 0, now).currentStreak, 2);
    const week = buildCalendar(riffs, { weeks: 1, now }).weeks[0];
    assert.equal(week[0].day, '2026-12-14'); // Monday
    assert.equal(week[3].isToday, true);
    assert.deepEqual(week.map((d) => d.riffCount), [0, 0, 1, 1, 0, 0, 0]);
    assert.equal(practiceDaysBefore(riffs, now), 1);
  });
});

test('the same riffs give different days in different journals', () => {
  const riffs = [{ recordedAt: '2026-12-15T19:00:00Z' }, { recordedAt: '2026-12-16T09:00:00Z' }];
  const now = new Date('2026-12-16T10:00:00Z');
  assert.equal(computeStreaks(riffs, 0, now).currentStreak, 1); // Kolkata: both on 16 Dec
  inZone('America/Los_Angeles', () => assert.equal(computeStreaks(riffs, 0, now).currentStreak, 2)); // 15 and 16 Dec
});

test('reminders stay at 21:00 on the journal clock across a DST change', () => {
  inZone('Europe/London', () => {
    const plan = planReminders({ hour: 21, minute: 0, currentStreak: 0, longestStreak: 0, lastRecordedDate: '', now: new Date('2026-03-27T12:00:00Z'), days: 4 });
    assert.deepEqual(plan.map((r) => iso(r.at)), [
      '2026-03-27T21:00:00.000Z', // GMT
      '2026-03-28T21:00:00.000Z',
      '2026-03-29T20:00:00.000Z', // BST from 29 Mar
      '2026-03-30T20:00:00.000Z',
    ]);
  });
});

test('dev fixtures are built in the journal timezone', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  for (const zone of ['Asia/Kolkata', 'America/New_York', 'Pacific/Auckland']) {
    inZone(zone, () => {
      const data = getDataset('demo', now, zone);
      assert.equal(data.timeZone, zone);
      assert.equal(computeStreaks(data.riffs, 0, now).lastRecordedDate, data.streaks.lastRecordedDate, zone);
      assert.equal(data.streaks.lastRecordedDate, toJournalDay(now), zone);
    });
  }
});

test('API: TIMEZONE setting, sent to clients, never stored', () => {
  const env = (TIMEZONE?: string) => ({ TIMEZONE } as never);
  assert.equal(applyTimeZone(env()), null);
  assert.equal(getTimeZone(), 'Asia/Kolkata');
  assert.equal(applyTimeZone(env(' Europe/London ')), null);
  assert.equal(getTimeZone(), 'Europe/London');
  assert.match(applyTimeZone(env('Mars/Base'))!, /TIMEZONE "Mars\/Base" is not an IANA timezone/);
  assert.equal(getTimeZone(), 'Europe/London');
  assert.equal(forClient(normalizeMetadata({ riffs: [] })).timeZone, 'Europe/London');
  // A PUT from a client that echoes the zone back must not write it into metadata.json.
  assert.equal('timeZone' in normalizeMetadata({ riffs: [], timeZone: 'Asia/Tokyo' } as never), false);
  setTimeZone(DEFAULT_TIME_ZONE);
});
