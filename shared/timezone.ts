// The journal's timezone. Each copy of Riff Journal has exactly one, set on the API (the TIMEZONE
// setting) and handed to the app and the web listener with the journal. Days, streaks, the practice
// calendar and reminders all use it, never the phone's or the browser's zone, so the app, the API
// and the web listener always agree on what "today" is, even while you travel.
//
// Dependency-free: only Intl, which Workers, browsers, Node and Hermes all provide, so there is no
// timezone database to bundle. Handles daylight saving (23- and 25-hour days) and odd offsets
// such as +05:45.

export const DEFAULT_TIME_ZONE = 'Asia/Kolkata';

const MINUTE = 60_000;
const QUARTER_HOUR = 15 * MINUTE;
const WEEK = 7 * 86_400_000;

let current = DEFAULT_TIME_ZONE;
const formatters = new Map<string, Intl.DateTimeFormat>();
// Intl is slow on Android (about 0.1 ms a call), so offsets are cached in two layers:
// - per UTC week: if the offset is the same at both ends of the week, it holds for the whole week
//   (no zone changes its clock twice within seven days); null marks a week with a change in it;
// - per quarter hour, for those weeks only. Every modern offset change happens on a quarter
//   hour (UTC), so an offset never changes inside one.
const weekOffsets = new Map<string, number | null>();
const quarterOffsets = new Map<string, number>();
const MAX_CACHED = 20_000;

function formatterFor(zone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(zone);
  if (!formatter) {
    // Throws a RangeError for a zone the engine doesn't know.
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    });
    formatters.set(zone, formatter);
  }
  return formatter;
}

/** True for an IANA zone name this engine knows, such as "Europe/London". */
export function isValidTimeZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || zone.trim() === '') return false;
  try {
    formatterFor(zone);
    return true;
  } catch {
    return false;
  }
}

/** Sets the journal's timezone. Returns false, and keeps the current one, for an unknown zone. */
export function setTimeZone(zone: unknown): boolean {
  if (!isValidTimeZone(zone)) return false;
  current = zone;
  return true;
}

export function getTimeZone(): string {
  return current;
}

/** "Asia/Kolkata" → "Kolkata", "America/New_York" → "New York". */
export function timeZoneCity(zone: string = current): string {
  return zone.split('/').pop()!.replace(/_/g, ' ');
}

/** The offset at `at` (a whole minute), straight from Intl. */
function intlOffset(at: number, zone: string): number {
  const parts: Record<string, number> = {};
  for (const part of formatterFor(zone).formatToParts(new Date(at))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  // Some engines print midnight as hour 24 even with h23.
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute) - at;
}

function remember<V>(map: Map<string, V>, key: string, value: V): V {
  if (map.size >= MAX_CACHED) map.clear();
  map.set(key, value);
  return value;
}

/** How far the zone's wall clock is ahead of UTC at `instant`, in ms (negative west of UTC). */
export function zoneOffsetMs(instant: number, zone: string = current): number {
  const week = Math.floor(instant / WEEK);
  const weekKey = `${zone}|${week}`;
  let steady = weekOffsets.get(weekKey);
  if (steady === undefined) {
    const first = intlOffset(week * WEEK, zone);
    const last = intlOffset((week + 1) * WEEK - QUARTER_HOUR, zone);
    steady = remember(weekOffsets, weekKey, first === last ? first : null);
  }
  if (steady !== null) return steady;

  const quarter = Math.floor(instant / QUARTER_HOUR);
  const quarterKey = `${zone}|${quarter}`;
  const cached = quarterOffsets.get(quarterKey);
  return cached !== undefined ? cached : remember(quarterOffsets, quarterKey, intlOffset(quarter * QUARTER_HOUR, zone));
}

/** The calendar day ("yyyy-MM-dd") that `date` falls on in the zone. */
export function dayInZone(date: Date, zone: string = current): string {
  const t = date.getTime();
  return new Date(t + zoneOffsetMs(t, zone)).toISOString().slice(0, 10);
}

/**
 * The instant at which the zone's wall clock shows hour:minute on `day` ("yyyy-MM-dd").
 * A time skipped by daylight saving (02:30 on a spring-forward night) gives the first valid
 * instant after it; a time that happens twice (autumn) gives the first of the two.
 */
export function wallTimeInZone(day: string, hour: number, minute: number, zone: string = current): Date {
  const [y, m, d] = day.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d, hour, minute);
  let t = wall - zoneOffsetMs(wall, zone);
  const offset = zoneOffsetMs(t, zone);
  const other = wall - offset;
  if (other !== t && zoneOffsetMs(other, zone) === offset) t = other;
  return new Date(t);
}
