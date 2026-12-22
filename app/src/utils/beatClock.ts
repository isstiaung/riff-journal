/**
 * When to fire the next beat. Beats are timed from the start, so small delays don't add up. But after
 * a long gap (the phone slept, or another app was in front) the clock moves on instead of firing every
 * missed click at once.
 */
export function nextBeat(startedAt: number, beat: number, interval: number, now: number): { startedAt: number; delay: number } {
  const delay = startedAt + beat * interval - now;
  if (delay < -interval) return { startedAt: now - (beat - 1) * interval, delay: interval };
  return { startedAt, delay: Math.max(0, delay) };
}
