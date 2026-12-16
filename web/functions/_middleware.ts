// Runs before every request (pages and API). See _canonical.ts.
import { canonicalRedirect } from './_canonical';

interface Env {
  CANONICAL_HOST?: string;
}

export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  const target = canonicalRedirect(request.url, env.CANONICAL_HOST);
  if (target) return Response.redirect(target, 308);
  return next();
};
