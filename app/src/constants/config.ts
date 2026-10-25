export const MAX_RECORDING_SECONDS = 30;
export const MIN_RECORDING_SECONDS = 5;
export const IST_TIMEZONE = 'Asia/Kolkata';
export const S3_RIFFS_PREFIX = 'riffs/';
export const S3_DIGESTS_PREFIX = 'digests/';
export const METADATA_KEY = 'metadata.json';

// Network timeouts, so a flaky connection can't leave a spinner up forever.
export const API_TIMEOUT_MS = 15_000;
export const UPLOAD_TIMEOUT_MS = 60_000;

// Daily practice reminder default: 9:00 PM.
export const DEFAULT_REMINDER = { hour: 21, minute: 0 };
