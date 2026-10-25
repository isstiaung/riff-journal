import { authenticate, fetchMetadata } from './api.js';

function showLoadError(app) {
  app.style.display = 'block';
  const target = app.querySelector('.loading') || app;
  target.outerHTML = '<div class="empty">Couldn\'t load your riffs right now. Refresh to try again.</div>';
}

export async function initAuth(onReady) {
  const gate = document.getElementById('auth-gate');
  const app = document.getElementById('app');
  const form = document.getElementById('auth-form');
  const errorEl = document.getElementById('auth-error');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.style.display = 'none';
    const password = document.getElementById('password-input').value;

    try {
      const ok = await authenticate(password);
      if (!ok) {
        errorEl.textContent = 'Wrong password. Try again.';
        errorEl.style.display = 'block';
        return;
      }
      gate.style.display = 'none';
      app.style.display = 'block';
      const data = await fetchMetadata();
      if (data) onReady(data);
    } catch {
      gate.style.display = 'none';
      showLoadError(app);
    }
  });

  // Try fetching metadata to see if already authed
  try {
    const data = await fetchMetadata();
    if (data) {
      gate.style.display = 'none';
      app.style.display = 'block';
      onReady(data);
      return;
    }
  } catch {
    gate.style.display = 'none';
    showLoadError(app);
    return;
  }

  // Show auth gate
  gate.style.display = 'flex';
  app.style.display = 'none';
}
