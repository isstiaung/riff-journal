let currentAudio = null;
let currentButton = null;

export function stopCurrent() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.src = '';
    currentAudio = null;
  }
  if (currentButton) {
    currentButton.classList.remove('playing');
    currentButton.textContent = currentButton.dataset.label || '▶ Play';
    currentButton = null;
  }
}

export async function playUrl(url, button) {
  // If same button clicked, toggle off
  if (currentButton === button && currentAudio) {
    stopCurrent();
    return;
  }

  stopCurrent();

  const audio = new Audio(url);
  currentAudio = audio;
  currentButton = button;

  button.classList.add('playing');
  button.textContent = '⏹ Stop';

  audio.addEventListener('ended', () => {
    stopCurrent();
  });

  audio.addEventListener('error', () => {
    stopCurrent();
  });

  await audio.play();
}
