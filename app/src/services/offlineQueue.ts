import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Directory, Paths } from 'expo-file-system';
import { uploadRiff } from './api';
import { Riff, fetchMetadata, saveMetadata, addRiffToMetadata, setCachedMetadata } from './metadata';
import { updateStreaks } from '../utils/streaks';

const PENDING_UPLOADS_KEY = 'pendingUploads';
const LOCAL_METADATA_KEY = 'localMetadata';

export interface PendingUpload {
  localUri: string;
  s3Key: string;
  riff: Riff;
}

export async function getPendingUploads(): Promise<PendingUpload[]> {
  const data = await AsyncStorage.getItem(PENDING_UPLOADS_KEY);
  return data ? JSON.parse(data) : [];
}

export async function addPendingUpload(upload: PendingUpload): Promise<void> {
  const pending = await getPendingUploads();
  pending.push(upload);
  await AsyncStorage.setItem(PENDING_UPLOADS_KEY, JSON.stringify(pending));
}

export async function removePendingUpload(s3Key: string): Promise<void> {
  const pending = await getPendingUploads();
  const filtered = pending.filter((u) => u.s3Key !== s3Key);
  await AsyncStorage.setItem(PENDING_UPLOADS_KEY, JSON.stringify(filtered));
}

export async function saveLocalMetadataCopy(metadata: any): Promise<void> {
  await AsyncStorage.setItem(LOCAL_METADATA_KEY, JSON.stringify(metadata));
}

export async function getLocalMetadataCopy(): Promise<any | null> {
  const data = await AsyncStorage.getItem(LOCAL_METADATA_KEY);
  return data ? JSON.parse(data) : null;
}

export async function syncPendingUploads(): Promise<{ synced: number; failed: number }> {
  const pending = await getPendingUploads();
  let synced = 0;
  let failed = 0;

  for (const upload of pending) {
    try {
      const file = new File(upload.localUri);
      if (!file.exists) {
        await removePendingUpload(upload.s3Key);
        continue;
      }

      await uploadRiff(upload.localUri, upload.riff.filename);
      await removePendingUpload(upload.s3Key);
      synced++;
    } catch {
      failed++;
    }
  }

  // If we synced anything, push the latest metadata
  if (synced > 0) {
    try {
      const localMeta = await getLocalMetadataCopy();
      if (localMeta) {
        await saveMetadata(localMeta);
      }
    } catch {
      // Metadata sync will be retried next time
    }
  }

  return { synced, failed };
}

export async function saveRiffLocally(
  localUri: string,
  s3Key: string,
  riff: Riff
): Promise<void> {
  // Copy file to app's document directory for persistence
  const riffsDir = new Directory(Paths.document, 'riffs');
  if (!riffsDir.exists) {
    riffsDir.create();
  }

  const sourceFile = new File(localUri);
  const destFile = new File(riffsDir, riff.filename);
  sourceFile.copy(destFile);

  const localPath = destFile.uri;

  // Add to pending uploads
  await addPendingUpload({ localUri: localPath, s3Key, riff });

  // Update local metadata copy
  let metadata = await getLocalMetadataCopy();
  if (!metadata) {
    try {
      metadata = await fetchMetadata();
    } catch {
      metadata = { riffs: [], streaks: { currentStreak: 0, longestStreak: 0, lastRecordedDate: '' }, digests: [] };
    }
  }
  metadata = addRiffToMetadata(metadata, riff);
  metadata.streaks = updateStreaks(metadata.streaks);
  await saveLocalMetadataCopy(metadata);
  setCachedMetadata(metadata);
}
