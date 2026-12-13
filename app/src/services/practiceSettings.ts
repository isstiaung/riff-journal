import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

// Practice preferences kept on the phone: the weekly goal (a forgiving target next to the strict
// streak) and whether the metronome keeps clicking once recording starts.

export interface PracticeSettings {
  /** Days per week, 1–7 */
  weeklyGoal: number;
  /** Keep the click going during the take (it ends up in the recording, which lets you hear your timing) */
  clickWhileRecording: boolean;
}

export const DEFAULT_PRACTICE_SETTINGS: PracticeSettings = { weeklyGoal: 4, clickWhileRecording: true };
const KEY = 'practiceSettings';

let current: PracticeSettings = DEFAULT_PRACTICE_SETTINGS;
let loaded: Promise<PracticeSettings> | null = null;
const listeners = new Set<(s: PracticeSettings) => void>();

function sanitize(raw: Partial<PracticeSettings> | null): PracticeSettings {
  const goal = Math.round(Number(raw?.weeklyGoal));
  return {
    weeklyGoal: goal >= 1 && goal <= 7 ? goal : DEFAULT_PRACTICE_SETTINGS.weeklyGoal,
    clickWhileRecording: typeof raw?.clickWhileRecording === 'boolean' ? raw.clickWhileRecording : DEFAULT_PRACTICE_SETTINGS.clickWhileRecording,
  };
}

export function getPracticeSettings(): Promise<PracticeSettings> {
  loaded ??= AsyncStorage.getItem(KEY)
    .then((json) => (current = sanitize(json ? JSON.parse(json) : null)))
    .catch(() => current);
  return loaded;
}

export async function updatePracticeSettings(patch: Partial<PracticeSettings>): Promise<void> {
  await getPracticeSettings();
  current = sanitize({ ...current, ...patch });
  loaded = Promise.resolve(current);
  listeners.forEach((l) => l(current));
  await AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => undefined);
}

export function usePracticeSettings(): PracticeSettings {
  const [settings, setSettings] = useState(current);
  useEffect(() => {
    let alive = true;
    getPracticeSettings().then((s) => alive && setSettings(s));
    listeners.add(setSettings);
    return () => {
      alive = false;
      listeners.delete(setSettings);
    };
  }, []);
  return settings;
}
