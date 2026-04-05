import { Env, isAuthenticated, unauthorizedResponse, generatePresignedUrl, jsonResponse, errorResponse } from '../_shared';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { request, env, params } = context;

  if (!isAuthenticated(request, env)) {
    return unauthorizedResponse();
  }

  try {
    const key = params.key as string;
    const url = await generatePresignedUrl(env, `riffs/${key}`);
    return jsonResponse({ url });
  } catch (err: any) {
    return errorResponse(err.message);
  }
};
