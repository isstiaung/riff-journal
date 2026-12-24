import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Directory, Paths } from 'expo-file-system';
import { ApiError, addRiffToApi, uploadRiff } from './api';
import { cacheServerMetadata, rememberServerMetadata, type Riff } from './metadata';
import { deleteFileQuietly, fileExists } from '../utils/files';
import { fitRiffToLimits } from '../utils/riffLimits';

// Every saved riff goes through this queue: the recording is copied into app storage,
// then uploaded and registered with the API. Riffs stay queued until both steps succeed.

const PENDING_UPLOADS_KEY = 'pendingUploads';
// Written by older app versions. The server now merges riffs itself (POST /api/riffs),
// so this stale copy must never be pushed again.
const LEGACY_LOCAL_METADATA_KEY = 'localMetadata';

export interface PendingUpload {
  localUri: string;
  s3Key: string;
  riff: Riff;
  /** true once the audio is on S3, so a retry only needs to register the riff. */
  audioUploaded?: boolean;
  /** Set when the server rejected this riff (not just a network problem). */
  lastError?: string;
}

export interface SyncResult {
  synced: number;
  failed: number;
  remaining: number;
}

// ---------- Change notifications ----------

const listeners = new Set<() => void>();

/** Called whenever the queue changes or a sync starts or finishes. Returns an unsubscribe function. */
export function subscribeToQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // A broken listener must not break syncing.
    }
  }
}

// ---------- Storage ----------

function isValidUpload(u: any): u is PendingUpload {
  return (
    u &&
    typeof u.localUri === 'string' &&
    typeof u.s3Key === 'string' &&
    u.riff &&
    typeof u.riff.id === 'string' &&
    typeof u.riff.filename === 'string' &&
    typeof u.riff.recordedAt === 'string'
  );
}

// Serialises read-modify-write of the pending list, so a save during a sync can't drop entries.
let lock: Promise<unknown> = Promise.resolve();
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = lock.then(fn, fn);
  lock = run.catch(() => undefined);
  return run;
}

async function readPending(): Promise<PendingUpload[]> {
  const data = await AsyncStorage.getItem(PENDING_UPLOADS_KEY);
  if (!data) return [];
  try {
    const parsed = JSON.parse(data);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(isValidUpload);
    if (valid.length !== parsed.length) {
      // Unusable entries (no riff or date) can never upload; skipping them keeps the rest moving.
      console.warn('[queue] ignoring', parsed.length - valid.length, 'malformed entries');
    }
    return valid;
  } catch {
    return [];
  }
}

async function writePending(list: PendingUpload[]): Promise<void> {
  await AsyncStorage.setItem(PENDING_UPLOADS_KEY, JSON.stringify(list));
  notify();
}

function updatePending(s3Key: string, change: (u: PendingUpload) => PendingUpload | null): Promise<void> {
  return withLock(async () => {
    const next: PendingUpload[] = [];
    for (const u of await readPending()) {
      if (u.s3Key !== s3Key) next.push(u);
      else {
        const changed = change(u);
        if (changed) next.push(changed);
      }
    }
    await writePending(next);
  });
}

export function getPendingUploads(): Promise<PendingUpload[]> {
  return readPending();
}

/** Copies a finished recording into permanent app storage and queues it for upload. */
export async function queueRiff(sourceUri: string, riff: Riff): Promise<void> {
  const riffsDir = new Directory(Paths.document, 'riffs');
  if (!riffsDir.exists) riffsDir.create({ intermediates: true });

  const dest = new File(riffsDir, riff.filename);
  if (!dest.exists) await new File(sourceUri).copy(dest); // async since SDK 56

  const upload: PendingUpload = { localUri: dest.uri, s3Key: riff.s3Key, riff: fitRiffToLimits(riff), audioUploaded: false };
  await withLock(async () => {
    const list = await readPending();
    if (!list.some((u) => u.s3Key === upload.s3Key)) {
      list.push(upload);
      await writePending(list);
    }
  });
}

// ---------- Sync ----------

/** Errors that mean "try again later" rather than "the server rejected this riff". */
function isTemporary(err: unknown): boolean {
  if (!(err instanceof ApiError)) return true; // network failure or timeout
  return err.status >= 500 || err.status === 408 || err.status === 429;
}

function describeRejection(err: ApiError): string {
  if (err.status === 401 || err.status === 403) {
    return "The server rejected the app's API password. Check EXPO_PUBLIC_API_PASSWORD and rebuild the app.";
  }
  return `The server rejected this riff (${err.status}). ${err.message}`;
}

async function runSync(): Promise<SyncResult> {
  await AsyncStorage.removeItem(LEGACY_LOCAL_METADATA_KEY).catch(() => undefined);

  const pending = (await readPending()).sort((a, b) => a.riff.recordedAt.localeCompare(b.riff.recordedAt));
  let synced = 0;
  let failed = 0;
  let latestMetadata: unknown = null;

  for (const upload of pending) {
    const riff = fitRiffToLimits(upload.riff);
    try {
      if (!upload.audioUploaded) {
        if (!fileExists(upload.localUri)) {
          // The audio is gone, so this can never upload; keeping it would block the queue.
          console.warn('[sync] local file missing, dropping', upload.s3Key);
          await updatePending(upload.s3Key, () => null);
          continue;
        }
        await uploadRiff(upload.localUri, riff.filename);
        await updatePending(upload.s3Key, (u) => ({ ...u, audioUploaded: true }));
      }

      latestMetadata = await addRiffToApi(riff);
      // Update the in-memory copy before dropping the queue entry, so screens never
      // see the riff in neither place.
      rememberServerMetadata(latestMetadata);
      await updatePending(upload.s3Key, () => null);
      deleteFileQuietly(upload.localUri);
      synced++;
    } catch (err) {
      failed++;
      console.warn('[sync] failed for', upload.s3Key, err);
      if (isTemporary(err)) {
        // Offline, timed out or server trouble: the rest would fail the same way. Try later.
        break;
      }
      // The server refused this riff. Keep it on the phone, record why, and carry on with the rest.
      const message = describeRejection(err as ApiError);
      await updatePending(upload.s3Key, (u) => ({ ...u, lastError: message }));
    }
  }

  // Persist the newest server copy once, rather than after every riff.
  if (latestMetadata) await cacheServerMetadata(latestMetadata);

  return { synced, failed, remaining: (await readPending()).length };
}

let currentRun: Promise<SyncResult> | null = null;
let followUpRun: Promise<SyncResult> | null = null;

export function isSyncing(): boolean {
  return currentRun !== null;
}

/**
 * Uploads queued riffs. Safe to call often.
 * If a run is already going it may have started before the newest riff was queued,
 * so callers get one shared follow-up run that starts as soon as it finishes.
 */
export function syncPendingUploads(): Promise<SyncResult> {
  if (!currentRun) {
    currentRun = runSync().finally(() => {
      currentRun = null;
      notify();
    });
    notify();
    return currentRun;
  }
  if (!followUpRun) {
    followUpRun = currentRun
      .catch(() => undefined)
      .then(() => {
        followUpRun = null;
        return syncPendingUploads();
      });
  }
  return followUpRun;
}
