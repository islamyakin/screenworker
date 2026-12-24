import { sendToPeer } from '../call/data-channel.js';
import { $ } from '../core/dom.js';
import { wait } from '../core/format.js';
import { coupleName } from '../core/profile.js';
import { state } from '../core/state.js';
import { savePhoto } from '../gallery/gallery.js';
import { paintBooth } from './booth.js';
import { drawSlot, frameSpec, persons, renderPrint } from './print.js';
import { beep, flashIn, shutter } from '../ui/effects.js';

function showCount(n, pose) {
  $('count').hidden = !n;
  $('countN').textContent = n;
  $('countPose').textContent = pose || '';
}

export async function shoot(remote) {
  if (state.shooting || !state.roomCode) {
    return;
  }
  if (!remote) {
    sendToPeer({ shutter: 1 });
  }
  const code = state.roomCode;
  const n = frameSpec(state.booth.layout).slots.length;
  state.shooting = true;
  state.shots = [];
  paintBooth();
  for (let i = 0; i < n && state.roomCode === code; i++) {
    for (let c = 3; c > 0 && state.roomCode === code; c--) {
      showCount(c, n > 1 ? `POSE 0${i + 1} · SMILE TOGETHER` : '');
      beep(false);
      await wait(720);
    }
    showCount(0);
    beep(true);
    shutter();
    flashIn('sfx');
    if (n > 1) {
      const r = frameSpec(state.booth.layout).slots[i];
      const c = document.createElement('canvas');
      c.width = r.w;
      c.height = r.h;
      drawSlot(
        c.getContext('2d'),
        { x: 0, y: 0, w: r.w, h: r.h },
        persons().order,
        performance.now() / 1000,
        i,
      );
      state.shots.push(c);
      if (i + 1 < n) {
        await wait(650);
      }
    }
  }
  if (state.roomCode === code) {
    finishPrint(n > 1 ? state.shots : null);
  }
  state.shooting = false;
  paintBooth();
  setTimeout(() => {
    if (!state.shooting) {
      state.shots = null;
    }
  }, 1400);
}

function quickSnap() {
  if (state.shooting || !state.roomCode) {
    return;
  }
  shutter();
  flashIn('sfx');
  finishPrint(null);
}

function finishPrint(frozen) {
  const c = document.createElement('canvas');
  const now = new Date();
  const cap = state.booth.caption.trim() || 'Kino Duet Studio';
  const kind = state.booth.layout;
  const couple = coupleName();
  renderPrint(c, frozen);
  c.toBlob(async (b) => {
    URL.revokeObjectURL($('printDl').href);
    const url = URL.createObjectURL(b);
    $('printImg').src = url;
    $('printImg').alt = 'Duet Studio print: ' + cap;
    $('printImg').hidden = $('printDl').hidden = false;
    $('printEmpty').hidden = true;
    $('printDl').href = url;
    $('printDl').download =
      `kino-duet-${kind}-${now.toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
    $('printWhen').textContent = now.toTimeString().slice(0, 5);
    $('printSaved').hidden = !(await savePhoto(b, kind, cap, couple));
  }, 'image/png');
}

export function initShoot() {
  $('shootBtn').onclick = () => shoot(false);
  $('snapBtn').onclick = quickSnap;
}
