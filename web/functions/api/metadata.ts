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
} from './_shared';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (!(await isAuthenticated(request, env))) {
    return unauthorizedResponse();
  }

  try {
    const { metadata } = await readMetadata(env);
    return jsonResponse(withLiveStreaks(metadata));
  } catch (err: any) {
    return errorResponse(err.message, 502);
  }
};

/**
 * Replaces metadata.json wholesale. The app no longer uses this (it calls POST /api/riffs),
 * but it is kept for manual fixes. Send If-Match with the ETag you read to avoid
 * overwriting someone else's change.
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
    let etag = request.headers.get('If-Match');
    if (!etag) {
      // No precondition supplied: overwrite whatever is there now.
      etag = (await readMetadata(env)).etag;
    }
    const ok = await writeMetadata(env, normalizeMetadata(body), etag);
    if (!ok) return errorResponse('metadata.json changed since it was read', 412);
    return jsonResponse({ ok: true });
  } catch (err: any) {
    return errorResponse(err.message, 502);
  }
};
