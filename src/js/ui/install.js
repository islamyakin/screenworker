import { $ } from '../core/dom.js';

let installEvent = null;
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIos =
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function initInstall() {
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event;
    $('installRow').hidden = false;
  });
  addEventListener('appinstalled', () => {
    $('installRow').hidden = true;
  });
  $('installBtn').onclick = async () => {
    installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null;
    $('installRow').hidden = true;
  };
  $('iosInstall').hidden = !isIos || isStandalone;
  if ('serviceWorker' in navigator) {
    addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
}
