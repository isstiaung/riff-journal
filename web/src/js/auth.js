import { authenticate, fetchMetadata } from './api.js';

export async function initAuth(onReady) {
  const gate = document.getElementById('auth-gate');
  const app = document.getElementById('app');
  const form = document.getElementById('auth-form');
  const errorEl = document.getElementById('auth-error');

  // Try fetching metadata to see if already authed
  const data = await fetchMetadata();
  if (data) {
    gate.style.display = 'none';
    app.style.display = 'block';
    onReady(data);
    return;
  }

  // Show auth gate
  gate.style.display = 'flex';
  app.style.display = 'none';

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.style.display = 'none';
    const password = document.getElementById('password-input').value;

    const ok = await authenticate(password);
    if (ok) {
      gate.style.display = 'none';
      app.style.display = 'block';
      const data = await fetchMetadata();
      if (data) onReady(data);
    } else {
      errorEl.textContent = 'Wrong password. Try again.';
      errorEl.style.display = 'block';
    }
  });
}
