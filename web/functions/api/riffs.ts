import {
  Env,
  Riff,
  RIFF_FILENAME_RE,
  isAuthenticated,
  unauthorizedResponse,
  jsonResponse,
  errorResponse,
  readMetadata,
  writeMetadata,
  withLiveStreaks,
  applyTimeZone,
  forClient,
} from './_shared';

const MAX_ATTEMPTS = 5;
// e.g. 2026-04-05T16:00:00.000Z or 2026-04-05T21:30:00+05:30. The app parses these with date-fns parseISO.
const ISO_DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

function parseRiff(body: any): Riff | string {
  if (!body || typeof body !== 'object') return 'Body must be a riff object';
  const { id, filename, s3Key, recordedAt, durationSeconds, tags, note, bpm, promptId, clean } = body;

  if (typeof id !== 'string' || id.length === 0 || id.length > 64) return 'Invalid id';
  if (typeof filename !== 'string' || !RIFF_FILENAME_RE.test(filename)) return 'Invalid filename';
  if (s3Key !== `riffs/${filename}`) return 's3Key must be riffs/<filename>';
  if (typeof recordedAt !== 'string' || !ISO_DATE_TIME_RE.test(recordedAt) || Number.isNaN(new Date(recordedAt).getTime())) {
    return 'recordedAt must be an ISO 8601 date-time with a timezone';
  }
  if (typeof durationSeconds !== 'number' || !Number.isFinite(durationSeconds) || durationSeconds < 0 || durationSeconds > 600) {
    return 'Invalid durationSeconds';
  }
  if (!Array.isArray(tags) || tags.length > 20 || tags.some((t) => typeof t !== 'string' || t.length === 0 || t.length > 40)) {
    return 'Invalid tags';
  }
  if (note !== undefined && (typeof note !== 'string' || note.length > 500)) return 'Invalid note';
  // Optional, added for the practice plan. Older app builds simply don't send them.
  if (bpm !== undefined && (typeof bpm !== 'number' || !Number.isInteger(bpm) || bpm < 20 || bpm > 300)) return 'Invalid bpm';
  if (promptId !== undefined && (typeof promptId !== 'string' || !/^[a-z0-9-]{1,40}$/.test(promptId))) return 'Invalid promptId';
  if (clean !== undefined && typeof clean !== 'boolean') return 'Invalid clean';

  const riff: Riff = { id, filename, s3Key, recordedAt, durationSeconds, tags, note: note ?? '' };
  if (bpm !== undefined) riff.bpm = bpm;
  if (promptId !== undefined) riff.promptId = promptId;
  if (clean !== undefined) riff.clean = clean;
  return riff;
}

/**
 * POST /api/riffs: appends one riff to metadata.json.
 * The read-modify-write happens here with an S3 conditional write, so concurrent saves
 * (phone + offline sync + digest script) can't overwrite each other, and a failed read
 * can never turn into "replace everything with just this riff".
 * Idempotent: re-sending a riff whose id is already present is a no-op.
 */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (!(await isAuthenticated(request, env))) {
    return unauthorizedResponse();
  }

  let riff: Riff | string;
  try {
    riff = parseRiff(await request.json());
  } catch {
    return errorResponse('Body must be JSON', 400);
  }
  if (typeof riff === 'string') {
    return errorResponse(riff, 400);
  }

  const zoneError = applyTimeZone(env);
  if (zoneError) return errorResponse(zoneError, 500);

  try {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const { metadata, etag } = await readMetadata(env);

      if (metadata.riffs.some((r) => r.id === riff.id)) {
        return jsonResponse(forClient(withLiveStreaks(metadata)));
      }

      const updated = withLiveStreaks({ ...metadata, riffs: [riff, ...metadata.riffs] });
      if (await writeMetadata(env, updated, etag)) {
        return jsonResponse(forClient(updated), 201);
      }
      // Someone else wrote in between; back off briefly and retry on fresh data.
      await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1) + Math.random() * 100));
    }
    return errorResponse('metadata.json is busy, try again', 409);
  } catch (err: any) {
    return errorResponse(err.message, 502);
  }
};
