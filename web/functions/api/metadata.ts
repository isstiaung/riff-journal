import {
  Env,
  Metadata,
  isAuthenticated,
  unauthorizedResponse,
  jsonResponse,
  errorResponse,
  readMetadata,
  writeMetadata,
  normalizeMetadata,
  withLiveStreaks,
  applyTimeZone,
  forClient,
} from './_shared';

// The S3 ETag of metadata.json is returned in this header (not the standard ETag header,
// which Cloudflare may weaken when compressing). Send it back as If-Match on PUT.
const VERSION_HEADER = 'X-Metadata-ETag';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (!(await isAuthenticated(request, env))) {
    return unauthorizedResponse();
  }

  const zoneError = applyTimeZone(env);
  if (zoneError) return errorResponse(zoneError, 500);

  try {
    const { metadata, etag } = await readMetadata(env);
    return jsonResponse(forClient(withLiveStreaks(metadata)), 200, etag ? { [VERSION_HEADER]: etag } : {});
  } catch (err: any) {
    return errorResponse(err.message, 502);
  }
};

/**
 * Replaces metadata.json wholesale. Current app builds use POST /api/riffs instead;
 * this stays for manual fixes and for older app builds.
 *
 * Safety rules:
 * - If-Match (the X-Metadata-ETag from GET) makes the write fail with 412 if anything changed.
 * - A body that is missing riffs which exist on the server is refused with 409, unless
 *   ?allowRemovals=true is passed. Older app builds replace the whole file after a failed
 *   read, and this stops that from wiping the journal.
 */
export const onRequestPut: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (!(await isAuthenticated(request, env))) {
    return unauthorizedResponse();
  }

  let body: Partial<Metadata>;
  try {
    body = (await request.json()) as Partial<Metadata>;
  } catch {
    return errorResponse('Body must be JSON', 400);
  }
  if (!body || typeof body !== 'object' || !Array.isArray(body.riffs)) {
    return errorResponse('Body must be a metadata object with a riffs array', 400);
  }

  try {
    const current = await readMetadata(env);
    const ifMatch = request.headers.get('If-Match')?.replace(/^W\//, '') ?? null;
    if (ifMatch && ifMatch !== current.etag) {
      return errorResponse('metadata.json changed since it was read', 412);
    }

    const incoming = normalizeMetadata(body);
    const incomingIds = new Set(incoming.riffs.map((r) => r?.id));
    const dropped = current.metadata.riffs.filter((r) => !incomingIds.has(r.id));
    const allowRemovals = new URL(request.url).searchParams.get('allowRemovals') === 'true';
    if (dropped.length > 0 && !allowRemovals) {
      return errorResponse(
        `Refusing to remove ${dropped.length} existing riff(s). Pass ?allowRemovals=true if this is intended.`,
        409
      );
    }

    // Conditional on the version we just checked, so a concurrent save can't be overwritten.
    const ok = await writeMetadata(env, incoming, current.etag);
    if (!ok) return errorResponse('metadata.json changed since it was read', 412);
    return jsonResponse({ ok: true });
  } catch (err: any) {
    return errorResponse(err.message, 502);
  }
};
