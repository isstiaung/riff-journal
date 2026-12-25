// Runs before every request (pages and API): the optional redirect (_canonical.ts), then noindex.
import { canonicalRedirect } from './_canonical';

interface Env {
  CANONICAL_HOST?: string;
}

export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  const target = canonicalRedirect(request.url, env.CANONICAL_HOST);
  if (target) return Response.redirect(target, 308);
  // A private journal behind a password: ask search engines not to list any of it. A header, so it
  // covers pages, the API and paths that fall back to the home page; robots.txt can't do this,
  // because a page has to be fetched for "noindex" to be seen.
  const response = await next();
  const out = new Response(response.body, response);
  out.headers.set('X-Robots-Tag', 'noindex');
  return out;
};
