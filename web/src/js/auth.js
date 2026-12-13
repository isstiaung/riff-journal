import { authenticate, fetchMetadata, AuthRequiredError } from './api.js';

// The page's auth state lives on <body data-auth>, and CSS shows the right screen for it:
//
//   checking ──metadata loaded──▶ ready
//      │  └────401────▶ locked ──right password──▶ checking …
//      └──other error──▶ error
//
// Pages start in `checking` with the app's layout and placeholders visible, so a signed-in visit
// (nearly all of them) never flashes the password screen.

export function setAuthState(state) {
  document.body.dataset.auth = state;
}

async function load(onReady) {
  setAuthState('checking');
  try {
    const data = await fetchMetadata();
    setAuthState('ready');
    onReady(data);
  } catch (err) {
    if (err instanceof AuthRequiredError) {
      setAuthState('locked');
      document.getElementById('password-input').focus();
    } else {
      setAuthState('error');
    }
  }
}

export function initAuth(onReady) {
  const form = document.getElementById('auth-form');
  const errorEl = document.getElementById('auth-error');
  const submit = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.textContent = '';
    submit.disabled = true;
    try {
      const ok = await authenticate(document.getElementById('password-input').value);
      if (!ok) {
        errorEl.textContent = 'Wrong password. Try again.';
        return;
      }
      await load(onReady);
    } catch {
      errorEl.textContent = "Couldn't reach the server. Try again.";
    } finally {
      submit.disabled = false;
    }
  });

  return load(onReady);
}
