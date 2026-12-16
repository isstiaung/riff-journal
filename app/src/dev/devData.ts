// Dev-only data switch (break-ui): swaps the journal for one of the datasets in shared/fixtures.ts
// at the data boundary (services/journal.ts), so every screen renders it exactly as real data.
// Only read when __DEV__ is true; release builds always use the API.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDataset, type DatasetName } from '../../../shared/fixtures';
import { getTimeZone } from '../../../shared/timezone';
import { normalizeMetadata, type Metadata } from '../services/metadata';

export type DevDataChoice = 'live' | DatasetName;

const KEY = 'devDataset';
let choice: DevDataChoice = 'live';
const listeners = new Set<() => void>();

export function getDevData(): DevDataChoice {
  return choice;
}

export async function restoreDevData(): Promise<void> {
  const saved = (await AsyncStorage.getItem(KEY)) as DevDataChoice | null;
  if (saved && saved !== choice) {
    choice = saved;
    listeners.forEach((l) => l());
  }
}

export async function setDevData(next: DevDataChoice): Promise<void> {
  choice = next;
  await AsyncStorage.setItem(KEY, next);
  listeners.forEach((l) => l());
}

export function subscribeToDevData(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface DevFixture {
  metadata: Metadata;
  pendingCount: number;
  pendingError: string | null;
}

export function devFixture(name: DatasetName): DevFixture {
  const metadata = normalizeMetadata(getDataset(name, new Date(), getTimeZone()));
  if (name === 'worst') {
    // Two riffs stuck in the queue, with the longest rejection message the app writes.
    return {
      metadata,
      pendingCount: 2,
      pendingError: "The server rejected the app's API password. Check EXPO_PUBLIC_API_PASSWORD and rebuild the app.",
    };
  }
  return { metadata, pendingCount: 0, pendingError: null };
}
