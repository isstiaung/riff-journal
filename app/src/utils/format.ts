// Number and duration formatting shared by every screen, so counts never render as "1284" or "600s".

export function formatCount(n: number): string {
  return Math.round(Number(n) || 0).toLocaleString('en-IN');
}

/** "28s" under a minute, "1:05" from a minute up. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Total practice time: "45 sec", "12 min", "3 h 20 min". */
export function formatTotalTime(seconds: number): string {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s < 60) return `${s} sec`;
  const minutes = Math.round(s / 60);
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  // From 10 hours up the minutes stop mattering, and the stat stays short enough for one line.
  return m && h < 10 ? `${h} h ${m} min` : `${formatCount(h)} h`;
}

export function plural(n: number, one: string, many: string): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}
