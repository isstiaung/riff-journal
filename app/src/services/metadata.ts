import AsyncStorage from '@react-native-async-storage/async-storage';
import { setTimeZone } from '../../../shared/timezone';
import { fetchMetadataFromApi } from './api';

export interface Riff {
  id: string;
  filename: string;
  s3Key: string;
  recordedAt: string;
  durationSeconds: number;
  tags: string[];
  note: string;
  /** Metronome tempo the riff was played to (practice plan) */
  bpm?: number;
  /** Practice-plan exercise (shared/practicePlan.ts) */
  promptId?: string;
  /** Your own verdict after a practice take; moves the tempo and the level */
  clean?: boolean;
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
  /** The journal's timezone (the API's TIMEZONE setting). Missing from older API versions. */
  timeZone?: string;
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
    ...(typeof raw.timeZone === 'string' ? { timeZone: raw.timeZone } : {}),
  };
}

// In-memory copy of the latest server metadata, kept in step with the persisted cache.
let memoryCache: Metadata | null = null;

/**
 * Keeps the server copy, and makes its timezone the journal's timezone for every screen and
 * reminder (shared/timezone.ts). Runs before anything is computed from the copy, including the
 * cached one drawn on the first frame. An unknown or missing zone leaves the current one.
 */
function remember(metadata: Metadata | null): Metadata | null {
  memoryCache = metadata;
  if (metadata) setTimeZone(metadata.timeZone);
  return metadata;
}

/** Loads metadata from the API and caches it. Throws if the API can't be reached or errors. */
export async function fetchMetadata(): Promise<Metadata> {
  const metadata = normalizeMetadata(await fetchMetadataFromApi());
  await cacheServerMetadata(metadata);
  return metadata;
}

/** Updates the in-memory copy only. Cheap enough to call after every synced riff. */
export function rememberServerMetadata(raw: unknown): void {
  remember(normalizeMetadata(raw));
}

/** Updates the in-memory copy and persists it for offline use. */
export async function cacheServerMetadata(raw: unknown): Promise<void> {
  remember(normalizeMetadata(raw));
  try {
    await AsyncStorage.setItem(SERVER_CACHE_KEY, JSON.stringify(memoryCache));
  } catch {
    // Cache is best effort.
  }
}

export async function getCachedServerMetadata(): Promise<Metadata | null> {
  if (memoryCache) return memoryCache;
  try {
    const data = await AsyncStorage.getItem(SERVER_CACHE_KEY);
    return remember(data ? normalizeMetadata(JSON.parse(data)) : null);
  } catch {
    return null;
  }
}

/** Forgets the cached server copy, when the phone is pointed at a different journal. */
export async function forgetServerMetadata(): Promise<void> {
  memoryCache = null;
  try {
    await AsyncStorage.removeItem(SERVER_CACHE_KEY);
  } catch {
    // Best effort, like the cache itself.
  }
}
