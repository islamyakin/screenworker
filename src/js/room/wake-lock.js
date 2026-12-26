import { state } from '../core/state.js';

let lock = null;
let requesting = false;

export async function syncWakeLock() {
  if (!state.roomCode) {
    if (lock) {
      lock.release().catch(() => {});
    }
    lock = null;
    return;
  }
  if (!navigator.wakeLock || document.hidden || requesting || (lock && !lock.released)) {
    return;
  }
  requesting = true;
  lock = await navigator.wakeLock.request('screen').catch(() => null);
  requesting = false;
  if (!state.roomCode) {
    syncWakeLock();
  }
}

export function initWakeLock() {
  document.addEventListener('visibilitychange', syncWakeLock);
  addEventListener('pointerdown', syncWakeLock);
}
