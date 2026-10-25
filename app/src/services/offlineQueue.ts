import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Directory, Paths } from 'expo-file-system';
import { ApiError, addRiffToApi, uploadRiff } from './api';
import { cacheServerMetadata, type Riff } from './metadata';
import { deleteFileQuietly, fileExists } from '../utils/files';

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
}

export interface SyncResult {
  synced: number;
  failed: number;
  remaining: number;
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
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writePending(list: PendingUpload[]): Promise<void> {
  await AsyncStorage.setItem(PENDING_UPLOADS_KEY, JSON.stringify(list));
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
  if (!dest.exists) new File(sourceUri).copy(dest);

  const upload: PendingUpload = { localUri: dest.uri, s3Key: riff.s3Key, riff, audioUploaded: false };
  await withLock(async () => {
    const list = await readPending();
    if (!list.some((u) => u.s3Key === upload.s3Key)) {
      list.push(upload);
      await writePending(list);
    }
  });
}

async function runSync(): Promise<SyncResult> {
  await AsyncStorage.removeItem(LEGACY_LOCAL_METADATA_KEY).catch(() => undefined);

  const pending = (await readPending()).sort((a, b) => a.riff.recordedAt.localeCompare(b.riff.recordedAt));
  let synced = 0;
  let failed = 0;

  for (const upload of pending) {
    try {
      if (!upload.audioUploaded) {
        if (!fileExists(upload.localUri)) {
          // The audio is gone, so this can never upload; keeping it would block the queue.
          console.warn('[sync] local file missing, dropping', upload.s3Key);
          await updatePending(upload.s3Key, () => null);
          continue;
        }
        await uploadRiff(upload.localUri, upload.riff.filename);
        await updatePending(upload.s3Key, (u) => ({ ...u, audioUploaded: true }));
      }

      await cacheServerMetadata(await addRiffToApi(upload.riff));
      await updatePending(upload.s3Key, () => null);
      deleteFileQuietly(upload.localUri);
      synced++;
    } catch (err) {
      failed++;
      console.warn('[sync] failed for', upload.s3Key, err);
      // Offline or timed out: the rest would fail the same way, so try again later.
      if (!(err instanceof ApiError)) break;
    }
  }

  return { synced, failed, remaining: (await readPending()).length };
}

let currentRun: Promise<SyncResult> | null = null;
let followUpRun: Promise<SyncResult> | null = null;

/**
 * Uploads queued riffs. Safe to call often.
 * If a run is already going it may have started before the newest riff was queued,
 * so callers get one shared follow-up run that starts as soon as it finishes.
 */
export function syncPendingUploads(): Promise<SyncResult> {
  if (!currentRun) {
    currentRun = runSync().finally(() => {
      currentRun = null;
    });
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
