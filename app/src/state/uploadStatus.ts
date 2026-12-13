import { plural } from '../utils/format';

// The one line Home (and Timeline) show about getting riffs off the phone. Derived, never stored:
// it is a function of the upload queue, whether a sync is running, and whether the API answered.

export type UploadStatus =
  | { kind: 'synced' }
  | { kind: 'offline' }
  | { kind: 'uploading'; count: number }
  | { kind: 'waiting'; count: number }
  | { kind: 'rejected'; count: number; reason: string };

export function deriveUploadStatus(input: {
  pendingCount: number;
  pendingError: string | null;
  syncing: boolean;
  offline: boolean;
}): UploadStatus {
  const { pendingCount: count, pendingError, syncing, offline } = input;
  if (count > 0) {
    if (syncing) return { kind: 'uploading', count };
    if (pendingError) return { kind: 'rejected', count, reason: pendingError };
    return { kind: 'waiting', count };
  }
  return offline ? { kind: 'offline' } : { kind: 'synced' };
}

function riffCount(n: number): string {
  return plural(n, 'riff', 'riffs');
}

/** `tappable`: whether the line it appears on retries or explains when tapped (Home) or not (Timeline). */
export function describeUploadStatus(status: UploadStatus, { tappable = true }: { tappable?: boolean } = {}): string {
  if (!tappable) {
    if (status.kind === 'waiting') return `${riffCount(status.count)} waiting to upload`;
    if (status.kind === 'rejected') return `${riffCount(status.count)} couldn't upload · details on Home`;
  }
  switch (status.kind) {
    case 'synced':
      return '';
    case 'offline':
      return 'Offline · showing your last synced data';
    case 'uploading':
      return `Uploading ${riffCount(status.count)}…`;
    case 'waiting':
      return `${riffCount(status.count)} waiting to upload · Tap to retry`;
    case 'rejected':
      return `${riffCount(status.count)} couldn't upload · Tap for details`;
  }
}
