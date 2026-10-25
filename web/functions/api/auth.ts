import { Env, COOKIE_NAME, COOKIE_MAX_AGE, jsonResponse, errorResponse, safeEqual, sessionToken } from './_shared';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  let password: unknown;
  try {
    ({ password } = (await request.json()) as { password?: unknown });
  } catch {
    return errorResponse('Invalid request body', 400);
  }

  if (typeof password !== 'string' || !env.AUTH_PASSWORD || !(await safeEqual(password, env.AUTH_PASSWORD))) {
    return errorResponse('Invalid password', 403);
  }

  const token = await sessionToken(env);
  return jsonResponse({ ok: true }, 200, {
    'Set-Cookie': `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${COOKIE_MAX_AGE}`,
  });
};
