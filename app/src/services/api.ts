import { API_URL, API_PASSWORD } from '../utils/env';
import { API_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from '../constants/config';
import type { Riff } from './metadata';

/** The API answered with an error status (as opposed to a network failure or timeout). */
export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

let authCookie: string | null = null;

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = API_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function requireApiUrl(): string {
  if (!API_URL) throw new Error('EXPO_PUBLIC_API_URL is not set');
  return API_URL;
}

async function authenticate(): Promise<void> {
  const res = await fetchWithTimeout(`${requireApiUrl()}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: API_PASSWORD }),
  });
  if (!res.ok) throw new ApiError('Authentication failed', res.status);
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    authCookie = setCookie.split(';')[0];
  }
}

async function authFetch(path: string, init: RequestInit = {}, timeoutMs = API_TIMEOUT_MS): Promise<Response> {
  const url = `${requireApiUrl()}${path}`;
  const send = () => {
    const headers: Record<string, string> = { ...((init.headers as Record<string, string>) ?? {}) };
    if (authCookie) headers['Cookie'] = authCookie;
    return fetchWithTimeout(url, { ...init, headers }, timeoutMs);
  };

  let res = await send();
  // If unauthorized, re-auth and retry once
  if (res.status === 401) {
    await authenticate();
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
  // React Native's FormData accepts a {uri, name, type} object directly
  formData.append('file', {
    uri: localUri,
    name: filename,
    type: 'audio/mp4',
  } as any);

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
