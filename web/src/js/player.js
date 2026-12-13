import { AuthRequiredError } from './api.js';
import { setAuthState } from './auth.js';

// One audio element at a time. Every play button carries its state in data-state:
//
//   idle ──tap──▶ loading ──audio starts──▶ playing ──ended──▶ next source (loading) … ▶ idle
//                    │                         │
//                    └──no URL / error──▶ failed (until the next tap)
//   tap on the active button, or on another one ──▶ idle
//
// CSS draws the icon for each state in a fixed-size slot, so the button never changes width.
// Each play bumps `seq`; anything that finishes for an older seq is ignored.

let current = null; // { button, audio, seq }
let seq = 0;

function setState(button, state) {
  button.dataset.state = state;
  button.setAttribute('aria-pressed', String(state === 'loading' || state === 'playing'));
  button.setAttribute('aria-busy', String(state === 'loading'));
}

export function stopCurrent() {
  seq++;
  if (!current) return;
  const { button, audio } = current;
  current = null;
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  setState(button, 'idle');
}

function fail(button) {
  stopCurrent();
  setState(button, 'failed');
}

/**
 * Plays `sources` (functions returning a URL, fetched only on tap) in order on `button`.
 * Tapping the button while it plays stops it.
 */
export async function play(button, sources) {
  if (current && current.button === button) {
    stopCurrent();
    return;
  }
  stopCurrent();
  const mine = seq;
  current = { button, audio: null, seq: mine };
  for (const getUrl of sources) {
    setState(button, 'loading');
    try {
      const url = await getUrl();
      if (seq !== mine) return;
      if (!url) throw new Error('No URL');
      const audio = new Audio(url);
      current.audio = audio;
      const finished = new Promise((resolve, reject) => {
        audio.addEventListener('ended', resolve, { once: true });
        audio.addEventListener('error', reject, { once: true });
      });
      await audio.play();
      if (seq !== mine) return;
      setState(button, 'playing');
      await finished;
      if (seq !== mine) return;
    } catch (err) {
      if (seq !== mine) return;
      fail(button);
      if (err instanceof AuthRequiredError) setAuthState('locked'); // cookie expired mid-visit
      return;
    }
  }
  if (seq === mine) stopCurrent();
}

/** A tap on any [data-play] button inside `root` calls play(button, resolve(button)). */
export function wirePlayButtons(root, resolve) {
  root.addEventListener('click', (e) => {
    const button = e.target.closest('[data-play]');
    if (button && root.contains(button)) play(button, resolve(button));
  });
}
