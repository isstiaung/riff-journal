import { Env, isAuthenticated, unauthorizedResponse, getS3Client, getS3Url, jsonResponse, errorResponse } from './_shared';

const EMPTY_METADATA = {
  riffs: [],
  streaks: { currentStreak: 0, longestStreak: 0, lastRecordedDate: '' },
  digests: [],
};

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (!isAuthenticated(request, env)) {
    return unauthorizedResponse();
  }

  try {
    const client = getS3Client(env);
    const url = getS3Url(env, 'metadata.json');
    const s3Response = await client.fetch(url);

    if (!s3Response.ok) {
      if (s3Response.status === 404 || s3Response.status === 403) {
        return jsonResponse(EMPTY_METADATA);
      }
      throw new Error(`S3 error: ${s3Response.status}`);
    }

    const data = await s3Response.text();
    return new Response(data, {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return errorResponse(err.message);
  }
};

export const onRequestPut: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (!isAuthenticated(request, env)) {
    return unauthorizedResponse();
  }

  try {
    const body = await request.text();
    const client = getS3Client(env);
    const url = getS3Url(env, 'metadata.json');

    const s3Response = await client.fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    if (!s3Response.ok) {
      throw new Error(`S3 error: ${s3Response.status}`);
    }

    return jsonResponse({ ok: true });
  } catch (err: any) {
    return errorResponse(err.message);
  }
};
