import { File } from 'expo-file-system';
import { API_URL, API_PASSWORD } from '../utils/env';

let authCookie: string | null = null;

async function authenticate(): Promise<void> {
  const res = await fetch(`${API_URL}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: API_PASSWORD }),
  });
  if (!res.ok) throw new Error('Authentication failed');
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    authCookie = setCookie.split(';')[0];
  }
}

async function authFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> ?? {}),
  };
  if (authCookie) {
    headers['Cookie'] = authCookie;
  }

  let res = await fetch(`${API_URL}${path}`, { ...init, headers });

  // If unauthorized, re-auth and retry once
  if (res.status === 401) {
    await authenticate();
    if (authCookie) {
      headers['Cookie'] = authCookie;
    }
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  }

  return res;
}

export async function fetchMetadataFromApi<T>(): Promise<T | null> {
  const res = await authFetch('/api/metadata');
  if (!res.ok) return null;
  return res.json();
}

export async function saveMetadataToApi(metadata: unknown): Promise<void> {
  const res = await authFetch('/api/metadata', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  if (!res.ok) throw new Error(`Save metadata failed: ${res.status}`);
}

export async function uploadRiff(localUri: string, filename: string): Promise<void> {
  const file = new File(localUri);
  const arrayBuffer = await file.arrayBuffer();
  const blob = new Blob([arrayBuffer], { type: 'audio/mp4' });

  const formData = new FormData();
  formData.append('file', blob, filename);

  const res = await authFetch('/api/upload', {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
}

export async function checkApiConnection(): Promise<boolean> {
  try {
    if (!API_URL) return false;
    const res = await authFetch('/api/metadata');
    return res.ok;
  } catch {
    return false;
  }
}

export async function getRiffUrl(filename: string): Promise<string | null> {
  const res = await authFetch(`/api/riff/${filename}`);
  if (!res.ok) return null;
  const data = await res.json();
  return data.url;
}

export async function getDigestUrl(filename: string): Promise<string | null> {
  const res = await authFetch(`/api/digest/${filename}`);
  if (!res.ok) return null;
  const data = await res.json();
  return data.url;
}
