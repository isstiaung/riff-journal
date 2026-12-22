import type { Riff } from '../services/metadata';

// Limits enforced by POST /api/riffs (web/functions/api/riffs.ts). Riffs are trimmed to fit
// before upload, so a long custom tag from an older build can't get a riff rejected forever.
export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 40;
export const MAX_NOTE_LENGTH = 500;
export const MAX_DURATION_SECONDS = 600;

export function fitRiffToLimits(riff: Riff): Riff {
  const tags: string[] = [];
  for (const raw of Array.isArray(riff.tags) ? riff.tags : []) {
    const tag = String(raw).trim().slice(0, MAX_TAG_LENGTH);
    if (tag && !tags.includes(tag)) tags.push(tag);
    if (tags.length === MAX_TAGS) break;
  }
  return {
    ...riff,
    tags,
    note: String(riff.note ?? '').slice(0, MAX_NOTE_LENGTH),
    durationSeconds: Math.min(MAX_DURATION_SECONDS, Math.max(0, Math.round(Number(riff.durationSeconds) || 0))),
    // Optional practice fields: drop anything the API would refuse rather than lose the riff
    bpm: Number.isInteger(riff.bpm) && riff.bpm! >= 20 && riff.bpm! <= 300 ? riff.bpm : undefined,
    promptId: typeof riff.promptId === 'string' && /^[a-z0-9-]{1,40}$/.test(riff.promptId) ? riff.promptId : undefined,
    clean: typeof riff.clean === 'boolean' ? riff.clean : undefined,
  };
}
