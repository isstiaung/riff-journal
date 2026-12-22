import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { addDays, toJournalDay } from '../../../shared/streaks';
import type { PracticeLogEntry } from '../../../shared/practicePlan';

// Exercises played along to without recording, kept on the phone only. They tick a step on Home and
// decide what comes up next; streaks and levels count recorded takes, not these.

const KEY = 'practiceLog';
const KEEP_DAYS = 120;

let current: PracticeLogEntry[] = [];
let loaded: Promise<PracticeLogEntry[]> | null = null;
const listeners = new Set<(log: PracticeLogEntry[]) => void>();

function sanitize(raw: unknown): PracticeLogEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((e) => typeof e?.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e?.day)).map(({ id, day }) => ({ id, day }));
}

export function getPracticeLog(): Promise<PracticeLogEntry[]> {
  loaded ??= AsyncStorage.getItem(KEY)
    .then((json) => (current = sanitize(json ? JSON.parse(json) : null)))
    .catch(() => current);
  return loaded;
}

export async function logPractice(id: string, now = new Date()): Promise<void> {
  await getPracticeLog();
  const day = toJournalDay(now);
  if (current.some((e) => e.id === id && e.day === day)) return;
  const oldest = addDays(day, -KEEP_DAYS);
  current = [...current.filter((e) => e.day >= oldest), { id, day }];
  loaded = Promise.resolve(current);
  listeners.forEach((l) => l(current));
  await AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => undefined);
}

export function usePracticeLog(): PracticeLogEntry[] {
  const [log, setLog] = useState(current);
  useEffect(() => {
    let alive = true;
    getPracticeLog().then((l) => alive && setLog(l));
    listeners.add(setLog);
    return () => {
      alive = false;
      listeners.delete(setLog);
    };
  }, []);
  return log;
}
