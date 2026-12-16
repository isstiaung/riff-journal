import { setTimeZone } from './shared.js';

const API_BASE = '/api';

/** The API answered 401: the visitor needs to enter the password. */
export class AuthRequiredError extends Error {}

async function getJson(path) {
  const res = await fetch(`${API_BASE}${path}`, { credentials: 'include' });
  if (res.status === 401) throw new AuthRequiredError('Password required');
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

/** The journal, and its timezone (from the API's TIMEZONE setting) made the one every page uses. */
export async function fetchMetadata() {
  const metadata = await getJson('/metadata');
  setTimeZone(metadata.timeZone);
  return metadata;
}

export async function getRiffUrl(filename) {
  return (await getJson(`/riff/${encodeURIComponent(filename)}`)).url;
}

export async function getDigestUrl(filename) {
  return (await getJson(`/digest/${encodeURIComponent(filename)}`)).url;
}

export async function authenticate(password) {
  const res = await fetch(`${API_BASE}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ password }),
  });
  return res.ok;
}
