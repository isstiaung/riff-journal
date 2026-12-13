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
  /** Why the server refused a queued riff, if it did. */
  pendingError: string | null;
  /** true when the API couldn't be reached and the last cached copy is shown. */
  offline: boolean;
}

/**
 * Everything the screens need, merging server data with the local upload queue.
 * With network: false it only uses the cached server copy (no request), which is enough
 * to redraw after the upload queue changes.
 */
export async function loadJournal({ network = true }: { network?: boolean } = {}): Promise<Journal> {
  let metadata: Metadata;
  let offline = false;
  if (network) {
    try {
      metadata = await fetchMetadata();
    } catch (err) {
      console.warn('[journal] using cached data:', err);
      offline = true;
      metadata = (await getCachedServerMetadata()) ?? emptyMetadata();
    }
  } else {
    metadata = (await getCachedServerMetadata()) ?? emptyMetadata();
  }

  // A broken queue must not blank the screens: show the server copy without it.
  const pending = await getPendingUploads().catch(() => []);
  const onServer = new Set(metadata.riffs.map((r) => r.id));
  const pendingLocalUris: Record<string, string> = {};
  const queuedOnly: Riff[] = [];
  for (const p of pending) {
    pendingLocalUris[p.riff.id] = p.localUri;
    if (!onServer.has(p.riff.id)) queuedOnly.push(p.riff);
  }

  const time = (r: Riff) => {
    const t = new Date(r.recordedAt).getTime();
    return Number.isNaN(t) ? 0 : t;
  };
  const riffs = [...queuedOnly, ...metadata.riffs].sort((a, b) => time(b) - time(a));

  return {
    riffs,
    streaks: computeStreaks(riffs, metadata.streaks.longestStreak),
    digests: metadata.digests,
    pendingLocalUris,
    pendingCount: pending.length,
    pendingError: pending.find((p) => p.lastError)?.lastError ?? null,
    offline,
  };
}
