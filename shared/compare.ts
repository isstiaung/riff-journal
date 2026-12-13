// "Then vs now": pairs your latest riff with one from about a month earlier, so you can hear
// how you've changed. Used by the app's Home screen and the web dashboard.

export interface ThenAndNow<T> {
  then: T;
  now: T;
  /** Whole days between the two recordings */
  daysApart: number;
}

const DAY_MS = 86_400_000;

/**
 * `now` is the newest riff. `then` is the riff closest to `targetDaysAgo` days before it, among
 * riffs at least `minDaysApart` days older; with a young journal that is simply the first riff.
 * Returns null until there are two riffs far enough apart to be worth comparing.
 */
export function pickThenAndNow<T extends { recordedAt: string }>(
  riffs: T[],
  { targetDaysAgo = 30, minDaysApart = 7 }: { targetDaysAgo?: number; minDaysApart?: number } = {}
): ThenAndNow<T> | null {
  const dated = riffs
    .map((riff) => ({ riff, t: new Date(riff.recordedAt).getTime() }))
    .filter((x) => !Number.isNaN(x.t));
  if (dated.length < 2) return null;

  const latest = dated.reduce((a, b) => (b.t > a.t ? b : a));
  let best: { riff: T; t: number } | null = null;
  for (const x of dated) {
    const apart = (latest.t - x.t) / DAY_MS;
    if (apart < minDaysApart) continue;
    if (!best || Math.abs(apart - targetDaysAgo) < Math.abs((latest.t - best.t) / DAY_MS - targetDaysAgo)) best = x;
  }
  if (!best) return null;
  return { then: best.riff, now: latest.riff, daysApart: Math.round((latest.t - best.t) / DAY_MS) };
}
