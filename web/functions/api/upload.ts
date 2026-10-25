import {
  Env,
  AUDIO_FILENAME_RE,
  isAuthenticated,
  unauthorizedResponse,
  getS3Client,
  getS3Url,
  jsonResponse,
  errorResponse,
} from './_shared';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // a 30s AAC riff is well under 1 MB

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (!(await isAuthenticated(request, env))) {
    return unauthorizedResponse();
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file') as globalThis.File | null;
    if (!file || typeof file === 'string') {
      return errorResponse('No file provided', 400);
    }
    if (!AUDIO_FILENAME_RE.test(file.name)) {
      return errorResponse('Invalid filename', 400);
    }
    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      return errorResponse('File is empty or too large', 400);
    }

    const s3Key = `riffs/${file.name}`;
    const s3Response = await getS3Client(env).fetch(getS3Url(env, s3Key), {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mp4' },
      body: await file.arrayBuffer(),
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
