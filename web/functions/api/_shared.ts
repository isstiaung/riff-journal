import { AwsClient } from 'aws4fetch';
import { computeStreaks } from '../../../shared/streaks';
import { DEFAULT_TIME_ZONE, getTimeZone, setTimeZone } from '../../../shared/timezone';

export interface Env {
  AUTH_PASSWORD: string;
  AWS_ACCESS_KEY_ID: string;
  AWS_SECRET_ACCESS_KEY: string;
  AWS_REGION: string;
  /** Your bucket's name. Kept out of wrangler.toml: set it with `wrangler pages secret put`. */
  S3_BUCKET_NAME: string;
  /** The journal's IANA timezone, e.g. "Europe/London". Optional, default Asia/Kolkata. */
  TIMEZONE?: string;
  // Optional, for local testing only: point at an S3-compatible mock (path-style),
  // e.g. http://localhost:9000. Leave unset in production.
  S3_ENDPOINT?: string;
}

export interface Riff {
  id: string;
  filename: string;
  s3Key: string;
  recordedAt: string;
  durationSeconds: number;
  tags: string[];
  note: string;
  /** Tempo of the count-in / visual metronome, when the riff was recorded with one */
  bpm?: number;
  /** Practice-plan exercise this riff was recorded for (shared/practicePlan.ts) */
  promptId?: string;
  /** The player's own verdict on a practice take */
  clean?: boolean;
}

export interface Metadata {
  riffs: Riff[];
  streaks: { currentStreak: number; longestStreak: number; lastRecordedDate: string };
  digests: unknown[];
  [extra: string]: unknown;
}

const COOKIE_NAME = 'riff-auth';
export const COOKIE_MAX_AGE = 30 * 24 * 60 * 60; // 30 days
const METADATA_KEY = 'metadata.json';

// Audio object names we serve or accept, e.g. 2026-04-05_1712345678.m4a or week-2026-04-07.m4a.
// Rejecting anything else keeps keys inside their prefix (no "..", no slashes).
export const AUDIO_FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.m4a$/;
export const RIFF_FILENAME_RE = /^\d{4}-\d{2}-\d{2}_\d+\.m4a$/;

// ---------- Auth ----------

const encoder = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256(value: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', encoder.encode(value));
}

/** Constant-time comparison. Both sides are hashed first so lengths never leak. */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256(a), sha256(b)]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

/**
 * The cookie holds an HMAC derived from the password instead of the password itself.
 * Changing AUTH_PASSWORD invalidates every existing session.
 */
export async function sessionToken(env: Env): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(env.AUTH_PASSWORD),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode('riff-journal-session-v1')));
}

export async function isAuthenticated(request: Request, env: Env): Promise<boolean> {
  if (!env.AUTH_PASSWORD) return false;
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  if (!match) return false;
  return safeEqual(match[1], await sessionToken(env));
}

export function unauthorizedResponse(): Response {
  return jsonResponse({ error: 'Unauthorized' }, 401);
}

// ---------- S3 ----------

export function getS3Client(env: Env): AwsClient {
  return new AwsClient({
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    region: env.AWS_REGION,
    service: 's3',
    // aws4fetch retries 5xx/429 up to 10 times by default (can take ~1 min).
    // A few quick retries keep requests well inside the app's timeouts.
    retries: 3,
    initRetryMs: 100,
  });
}

export function getS3Url(env: Env, key: string): string {
  if (!env.S3_BUCKET_NAME) throw new Error('S3_BUCKET_NAME is not set on the API (see SETUP-INFRA.md)');
  if (!env.AWS_REGION && !env.S3_ENDPOINT) throw new Error('AWS_REGION is not set on the API (see SETUP-INFRA.md)');
  const path = key.split('/').map(encodeURIComponent).join('/');
  if (env.S3_ENDPOINT) {
    return `${env.S3_ENDPOINT.replace(/\/+$/, '')}/${env.S3_BUCKET_NAME}/${path}`;
  }
  return `https://${env.S3_BUCKET_NAME}.s3.${env.AWS_REGION}.amazonaws.com/${path}`;
}

export async function generatePresignedUrl(env: Env, key: string): Promise<string> {
  const client = getS3Client(env);
  const url = new URL(getS3Url(env, key));
  url.searchParams.set('X-Amz-Expires', '3600');
  const signed = await client.sign(url.toString(), { method: 'GET', aws: { signQuery: true } });
  return signed.url;
}

export function emptyMetadata(): Metadata {
  return {
    riffs: [],
    streaks: { currentStreak: 0, longestStreak: 0, lastRecordedDate: '' },
    digests: [],
  };
}

export class S3Error extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/**
 * Reads metadata.json. Returns etag = null only when the object genuinely does not exist (404).
 * Any other failure throws, so callers never mistake an outage for "no riffs yet".
 */
export async function readMetadata(env: Env): Promise<{ metadata: Metadata; etag: string | null }> {
  const res = await getS3Client(env).fetch(getS3Url(env, METADATA_KEY));
  if (res.status === 404) {
    return { metadata: emptyMetadata(), etag: null };
  }
  if (!res.ok) {
    throw new S3Error(`S3 read failed: ${res.status}`, res.status);
  }
  const etag = res.headers.get('ETag');
  const raw = (await res.json()) as Partial<Metadata>;
  return { metadata: normalizeMetadata(raw), etag };
}

/**
 * Writes metadata.json with an S3 conditional write.
 * etag = string: only succeeds if nobody changed the file since it was read (If-Match).
 * etag = null: only succeeds if the file still does not exist (If-None-Match: *).
 * Returns false when the condition failed and the caller should re-read and retry.
 */
export async function writeMetadata(env: Env, metadata: Metadata, etag: string | null): Promise<boolean> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (etag) headers['If-Match'] = etag;
  else headers['If-None-Match'] = '*';

  const res = await getS3Client(env).fetch(getS3Url(env, METADATA_KEY), {
    method: 'PUT',
    headers,
    body: JSON.stringify(metadata, null, 2),
  });
  // 412: precondition failed. 409: a concurrent conditional write won the race.
  if (res.status === 412 || res.status === 409) return false;
  if (!res.ok) {
    throw new S3Error(`S3 write failed: ${res.status} ${await res.text()}`, res.status);
  }
  return true;
}

export function normalizeMetadata(raw: Partial<Metadata> | null | undefined): Metadata {
  const base = emptyMetadata();
  const metadata: Metadata = {
    ...base,
    ...(raw ?? {}),
    riffs: Array.isArray(raw?.riffs) ? raw!.riffs : [],
    digests: Array.isArray(raw?.digests) ? raw!.digests : [],
    streaks: { ...base.streaks, ...(raw?.streaks ?? {}) },
  };
  metadata.riffs = metadata.riffs.map((r) => ({ ...r, tags: Array.isArray(r.tags) ? r.tags : [], note: r.note ?? '' }));
  // The timezone is a setting of the API, added to responses only. Never store a copy of it.
  delete metadata.timeZone;
  return metadata;
}

/**
 * Makes the TIMEZONE setting the journal's timezone for this request. Returns an error message
 * if the setting isn't a timezone this runtime knows, else null.
 * (Module state, but every request of a deployment has the same setting, so requests can't clash.)
 */
export function applyTimeZone(env: Env): string | null {
  const zone = env.TIMEZONE?.trim() || DEFAULT_TIME_ZONE;
  return setTimeZone(zone) ? null : `TIMEZONE "${zone}" is not an IANA timezone name, such as Europe/London`;
}

/** Metadata as the app and the web listener receive it: with the journal's timezone. */
export function forClient(metadata: Metadata): Metadata & { timeZone: string } {
  return { ...metadata, timeZone: getTimeZone() };
}

/** Returns metadata with riffs newest-first and streaks recomputed for "now". */
export function withLiveStreaks(metadata: Metadata): Metadata {
  const riffs = [...metadata.riffs].sort(
    (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
  );
  return { ...metadata, riffs, streaks: computeStreaks(riffs, metadata.streaks?.longestStreak ?? 0) };
}

// ---------- Responses ----------

export function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

export function errorResponse(message: string, status = 500): Response {
  return jsonResponse({ error: message }, status);
}

export { COOKIE_NAME };
