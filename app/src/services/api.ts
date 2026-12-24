import { File } from 'expo-file-system';
import { getConnection, type Connection } from './connection';
import type { ConnectProblem } from '../state/connectMachine';
import { API_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from '../constants/config';
import type { Riff } from './metadata';

/** The API answered with an error status (as opposed to a network failure or timeout). */
export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

/** No journal is set up on this phone yet (first launch, or after Change journal). */
export class NotConnectedError extends Error {
  constructor() {
    super('No journal connected');
    this.name = 'NotConnectedError';
  }
}

// The session cookie, and the journal it belongs to.
let authCookie: string | null = null;
let authFor: string | null = null;

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = API_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // The session cookie is kept and sent here (authCookie), so the native cookie store stays out of it.
    return await fetch(url, { credentials: 'omit', ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function requireConnection(): Connection {
  const connection = getConnection();
  if (!connection) throw new NotConnectedError();
  if (authFor !== `${connection.url}\n${connection.password}`) {
    authCookie = null;
    authFor = `${connection.url}\n${connection.password}`;
  }
  return connection;
}

async function signIn(url: string, password: string): Promise<Response> {
  return fetchWithTimeout(`${url}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
}

async function authenticate(connection: Connection): Promise<void> {
  const res = await signIn(connection.url, connection.password);
  if (!res.ok) throw new ApiError('Authentication failed', res.status);
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    authCookie = setCookie.split(';')[0];
  }
}

/**
 * Checks an address and password before they're saved: signs in, then reads the journal.
 * Returns null when both work, or what went wrong.
 */
export async function testJournal(url: string, password: string): Promise<ConnectProblem | null> {
  let res: Response;
  try {
    res = await signIn(url, password);
  } catch {
    return 'unreachable';
  }
  if (res.status === 401 || res.status === 403) return 'wrong-password';
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    // not JSON: some other site
  }
  if (!res.ok || body?.ok !== true) return 'not-a-journal';
  const cookie = res.headers.get('set-cookie')?.split(';')[0];
  try {
    const meta = await fetchWithTimeout(`${url}/api/metadata`, { headers: cookie ? { Cookie: cookie } : {} });
    const data = meta.ok ? await meta.json() : null;
    return Array.isArray(data?.riffs) ? null : 'not-a-journal';
  } catch {
    return 'unreachable';
  }
}

async function authFetch(path: string, init: RequestInit = {}, timeoutMs = API_TIMEOUT_MS): Promise<Response> {
  const connection = requireConnection();
  const url = `${connection.url}${path}`;
  const send = () => {
    const headers: Record<string, string> = { ...((init.headers as Record<string, string>) ?? {}) };
    if (authCookie) headers['Cookie'] = authCookie;
    return fetchWithTimeout(url, { ...init, headers }, timeoutMs);
  };

  let res = await send();
  // If unauthorized, re-auth and retry once
  if (res.status === 401) {
    await authenticate(connection);
    res = await send();
  }
  return res;
}

async function ensureOk(res: Response, action: string): Promise<Response> {
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {
      // ignore
    }
    throw new ApiError(`${action} failed: ${res.status} ${detail}`.trim(), res.status);
  }
  return res;
}

/** Loads metadata.json. Throws on any failure; never returns an empty journal by mistake. */
export async function fetchMetadataFromApi(): Promise<unknown> {
  const res = await ensureOk(await authFetch('/api/metadata'), 'Load metadata');
  return res.json();
}

/**
 * Registers a riff in metadata.json. The server merges it into the latest copy,
 * so this can never overwrite riffs saved elsewhere. Safe to retry.
 * Returns the updated metadata.
 */
export async function addRiffToApi(riff: Riff): Promise<unknown> {
  const res = await ensureOk(
    await authFetch('/api/riffs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(riff),
    }),
    'Save riff'
  );
  return res.json();
}

export async function uploadRiff(localUri: string, filename: string): Promise<void> {
  const formData = new FormData();
  // The recording goes in as a file object (expo-file-system's File is a Blob). Expo's fetch, the
  // default since SDK 56, doesn't take React Native's older { uri, name, type } form.
  formData.append('file', new File(localUri), filename);

  await ensureOk(
    await authFetch('/api/upload', { method: 'POST', body: formData }, UPLOAD_TIMEOUT_MS),
    'Upload'
  );
}

export async function checkApiConnection(): Promise<boolean> {
  try {
    const res = await authFetch('/api/metadata');
    return res.ok;
  } catch {
    return false;
  }
}

export async function getRiffUrl(filename: string): Promise<string | null> {
  const res = await authFetch(`/api/riff/${encodeURIComponent(filename)}`);
  if (!res.ok) return null;
  const data = await res.json();
  return data.url ?? null;
}

export async function getDigestUrl(filename: string): Promise<string | null> {
  const res = await authFetch(`/api/digest/${encodeURIComponent(filename)}`);
  if (!res.ok) return null;
  const data = await res.json();
  return data.url ?? null;
}
