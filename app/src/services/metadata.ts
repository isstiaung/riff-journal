import { METADATA_KEY } from '../constants/config';
import { downloadJson, uploadJson } from './s3';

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

const DEFAULT_METADATA: Metadata = {
  riffs: [],
  streaks: {
    currentStreak: 0,
    longestStreak: 0,
    lastRecordedDate: '',
  },
  digests: [],
};

let cachedMetadata: Metadata | null = null;

export async function fetchMetadata(): Promise<Metadata> {
  const data = await downloadJson<Metadata>(METADATA_KEY);
  cachedMetadata = data ?? { ...DEFAULT_METADATA };
  return cachedMetadata;
}

export async function saveMetadata(metadata: Metadata): Promise<void> {
  cachedMetadata = metadata;
  await uploadJson(METADATA_KEY, metadata);
}

export function getCachedMetadata(): Metadata | null {
  return cachedMetadata;
}

export function setCachedMetadata(metadata: Metadata): void {
  cachedMetadata = metadata;
}

export function addRiffToMetadata(metadata: Metadata, riff: Riff): Metadata {
  return {
    ...metadata,
    riffs: [riff, ...metadata.riffs],
  };
}
