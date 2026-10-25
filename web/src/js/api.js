const API_BASE = '/api';

export async function fetchMetadata() {
  const res = await fetch(`${API_BASE}/metadata`, { credentials: 'include' });
  if (res.status === 401) {
    showAuthGate();
    return null;
  }
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

export async function getRiffUrl(filename) {
  const res = await fetch(`${API_BASE}/riff/${encodeURIComponent(filename)}`, { credentials: 'include' });
  if (res.status === 401) {
    showAuthGate();
    return null;
  }
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const data = await res.json();
  return data.url;
}

export async function getDigestUrl(filename) {
  const res = await fetch(`${API_BASE}/digest/${encodeURIComponent(filename)}`, { credentials: 'include' });
  if (res.status === 401) {
    showAuthGate();
    return null;
  }
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const data = await res.json();
  return data.url;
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

function showAuthGate() {
  document.getElementById('auth-gate').style.display = 'flex';
  document.getElementById('app').style.display = 'none';
}
