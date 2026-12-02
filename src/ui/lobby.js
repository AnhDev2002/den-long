import { TEXT } from './text.js';

/** @param {HTMLElement} notice */
export function createComingSoon(notice) {
  let timer;
  function hide() {
    clearTimeout(timer);
    notice.hidden = true;
    notice.textContent = '';
  }
  function show(button) {
    clearTimeout(timer);
    button.after(notice);
    notice.hidden = false;
    notice.textContent = TEXT.lobby.soon;
    timer = setTimeout(hide, 1500);
  }
  return { show, hide };
}

/** @param {HTMLDialogElement} dialog @param {ReturnType<typeof import('../audio/audio.js').createAudio>} audio */
export function createAudioSettings(dialog, audio) {
  const sliders = dialog.querySelectorAll('input[type="range"]');
  const mute = dialog.querySelector('#mute');
  function syncMute() {
    mute.setAttribute('aria-pressed', String(audio.isMuted()));
  }
  for (const slider of sliders) {
    slider.addEventListener('input', () => audio.setVolume(slider.name, slider.valueAsNumber));
  }
  mute.addEventListener('click', () => {
    audio.toggleMute();
    syncMute();
  });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  return {
    syncMute,
    open() {
      const values = audio.getSettings();
      for (const slider of sliders) slider.value = values[slider.name];
      syncMute();
      dialog.showModal();
    },
  };
}
