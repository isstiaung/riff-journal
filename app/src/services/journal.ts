import { emptyMetadata, fetchMetadata, getCachedServerMetadata, type Digest, type Metadata, type Riff, type Streaks } from './metadata';
import { getPendingUploads } from './offlineQueue';
import { computeStreaks } from '../utils/streaks';

export interface Journal {
  /** Riffs on the server plus riffs still waiting to upload, newest first. */
  riffs: Riff[];
  /** Computed now from all riffs, so missed days and offline riffs are reflected. */
  streaks: Streaks;
  digests: Digest[];
  /** riff id -> local file, for riffs that haven't finished uploading. */
  pendingLocalUris: Record<string, string>;
  pendingCount: number;
  /** true when the API couldn't be reached and the last cached copy is shown. */
  offline: boolean;
}

/** Everything the screens need, merging server data with the local upload queue. */
export async function loadJournal(): Promise<Journal> {
  let metadata: Metadata;
  let offline = false;
  try {
    metadata = await fetchMetadata();
  } catch (err) {
    console.warn('[journal] using cached data:', err);
    offline = true;
    metadata = (await getCachedServerMetadata()) ?? emptyMetadata();
  }

  const pending = await getPendingUploads();
  const onServer = new Set(metadata.riffs.map((r) => r.id));
  const pendingLocalUris: Record<string, string> = {};
  const queuedOnly: Riff[] = [];
  for (const p of pending) {
    pendingLocalUris[p.riff.id] = p.localUri;
    if (!onServer.has(p.riff.id)) queuedOnly.push(p.riff);
  }

  const riffs = [...queuedOnly, ...metadata.riffs].sort(
    (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
  );

  return {
    riffs,
    streaks: computeStreaks(riffs, metadata.streaks.longestStreak),
    digests: metadata.digests,
    pendingLocalUris,
    pendingCount: pending.length,
    offline,
  };
}
