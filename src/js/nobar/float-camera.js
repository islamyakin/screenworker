import { isLive } from '../call/peer.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';

const isSupported = !!document.pictureInPictureEnabled;
const NO_PICTURE_MS = 15000;
let openedByBrowser = false;
let closeTimer = 0;

const isFloating = () => document.pictureInPictureElement === $('ptile');

const canFloat = () => isLive(state.pc) && state.partner.cam;

export function paintFloat() {
  const button = $('floatBtn');
  button.disabled = !canFloat() && !isFloating();
  button.title = button.disabled
    ? "Available when your partner's camera is on"
    : "Keep your partner's camera on top of other tabs and apps";
  button.setAttribute('aria-pressed', isFloating());
  if (canFloat() || !isFloating()) {
    clearTimeout(closeTimer);
    closeTimer = 0;
  } else {
    closeTimer = closeTimer || setTimeout(closeFloat, NO_PICTURE_MS);
  }
}

export function closeFloat() {
  if (isFloating()) {
    document.exitPictureInPicture().catch(() => {});
  }
}

async function openFloat(byBrowser) {
  if (!canFloat() || isFloating()) {
    return;
  }
  openedByBrowser = byBrowser;
  await $('ptile')
    .requestPictureInPicture()
    .catch(() => {});
}

export function initFloatCamera() {
  $('floatBtn').hidden = !isSupported;
  $('floatBtn').setAttribute('aria-label', 'Float partner');
  if (!isSupported) {
    return;
  }
  $('floatBtn').onclick = () => (isFloating() ? closeFloat() : openFloat(false));
  $('ptile').addEventListener('enterpictureinpicture', paintFloat);
  $('ptile').addEventListener('leavepictureinpicture', () => {
    paintFloat();
    $('ptile')
      .play()
      .catch(() => {});
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && openedByBrowser) {
      closeFloat();
    }
  });
  try {
    navigator.mediaSession.setActionHandler('enterpictureinpicture', () => openFloat(true));
  } catch {}
}
