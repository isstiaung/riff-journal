import { Env, COOKIE_NAME, COOKIE_MAX_AGE, jsonResponse, errorResponse } from './_shared';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const body = await request.json() as { password?: string };

  if (body.password === env.AUTH_PASSWORD) {
    return jsonResponse({ ok: true }, 200, {
      'Set-Cookie': `${COOKIE_NAME}=${env.AUTH_PASSWORD}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${COOKIE_MAX_AGE}`,
    });
  }

  return errorResponse('Invalid password', 403);
};
