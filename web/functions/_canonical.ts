// Optional: serve the journal on one address only. With CANONICAL_HOST set (a Pages secret or
// variable, e.g. riffs.example.com), a request for any other hostname, such as
// <project>.pages.dev or a preview deployment's <hash>.<project>.pages.dev, is sent there with a
// permanent 308 redirect (308 keeps POST as POST). Local development is never redirected.

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '10.0.2.2']);

/** The URL to redirect to, or null to serve the request as it is. */
export function canonicalRedirect(requestUrl: string, canonicalHost: string | undefined): string | null {
  const host = canonicalHost?.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!host) return null;
  const url = new URL(requestUrl);
  if (url.hostname === host || LOCAL_HOSTS.has(url.hostname)) return null;
  url.protocol = 'https:';
  url.host = host;
  return url.toString();
}
