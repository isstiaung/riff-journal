import { Env, isAuthenticated, unauthorizedResponse, getS3Client, getS3Url, jsonResponse, errorResponse } from './_shared';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (!isAuthenticated(request, env)) {
    return unauthorizedResponse();
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file') as globalThis.File | null;
    if (!file) {
      return errorResponse('No file provided', 400);
    }

    const s3Key = `riffs/${file.name}`;
    const client = getS3Client(env);
    const url = getS3Url(env, s3Key);
    const body = await file.arrayBuffer();

    const s3Response = await client.fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mp4' },
      body,
    });

    if (!s3Response.ok) {
      const text = await s3Response.text();
      return errorResponse(`S3 upload failed: ${s3Response.status} ${text}`, 502);
    }

    return jsonResponse({ ok: true, s3Key });
  } catch (err: any) {
    return errorResponse(err.message);
  }
};
