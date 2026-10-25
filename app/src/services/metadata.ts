import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchMetadataFromApi } from './api';

export interface Riff {
  id: string;
  filename: string;
  s3Key: string;
  recordedAt: string;
  durationSeconds: number;
  tags: string[];
  note: string;
}

export interface Streaks {
  currentStreak: number;
  longestStreak: number;
  lastRecordedDate: string;
}

export interface Digest {
  weekOf: string;
  s3Key: string;
  riffCount: number;
  totalDurationSeconds: number;
  createdAt: string;
}

export interface Metadata {
  riffs: Riff[];
  streaks: Streaks;
  digests: Digest[];
}

// Last metadata successfully loaded from the API, shown when offline.
const SERVER_CACHE_KEY = 'serverMetadataCache';

export function emptyMetadata(): Metadata {
  return {
    riffs: [],
    streaks: { currentStreak: 0, longestStreak: 0, lastRecordedDate: '' },
    digests: [],
  };
}

export function normalizeMetadata(raw: any): Metadata {
  const base = emptyMetadata();
  if (!raw || typeof raw !== 'object') return base;
  return {
    riffs: Array.isArray(raw.riffs)
      ? raw.riffs.map((r: any) => ({ ...r, tags: Array.isArray(r.tags) ? r.tags : [], note: r.note ?? '' }))
      : [],
    streaks: { ...base.streaks, ...(raw.streaks ?? {}) },
    digests: Array.isArray(raw.digests) ? raw.digests : [],
  };
}

/** Loads metadata from the API and caches it. Throws if the API can't be reached or errors. */
export async function fetchMetadata(): Promise<Metadata> {
  const metadata = normalizeMetadata(await fetchMetadataFromApi());
  await cacheServerMetadata(metadata);
  return metadata;
}

export async function cacheServerMetadata(raw: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(SERVER_CACHE_KEY, JSON.stringify(normalizeMetadata(raw)));
  } catch {
    // Cache is best effort.
  }
}

export async function getCachedServerMetadata(): Promise<Metadata | null> {
  try {
    const data = await AsyncStorage.getItem(SERVER_CACHE_KEY);
    return data ? normalizeMetadata(JSON.parse(data)) : null;
  } catch {
    return null;
  }
}
