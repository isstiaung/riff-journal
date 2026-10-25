import {
  Env,
  AUDIO_FILENAME_RE,
  isAuthenticated,
  unauthorizedResponse,
  generatePresignedUrl,
  jsonResponse,
  errorResponse,
} from '../_shared';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env, params } = context;

  if (!(await isAuthenticated(request, env))) {
    return unauthorizedResponse();
  }

  const key = params.key as string;
  if (!AUDIO_FILENAME_RE.test(key)) {
    return errorResponse('Invalid key', 400);
  }

  try {
    const url = await generatePresignedUrl(env, `digests/${key}`);
    return jsonResponse({ url });
  } catch (err: any) {
    return errorResponse(err.message);
  }
};
