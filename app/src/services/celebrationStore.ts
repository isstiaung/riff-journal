import type { Celebration } from '../utils/celebration';

// Hands the after-save moment from the Record screen to Home, which shows it once.

let pending: Celebration | null = null;
const listeners = new Set<() => void>();

export function announce(celebration: Celebration): void {
  pending = celebration;
  listeners.forEach((l) => l());
}

/** Returns the waiting celebration (once). */
export function takeCelebration(): Celebration | null {
  const c = pending;
  pending = null;
  return c;
}

export function subscribeToCelebrations(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
