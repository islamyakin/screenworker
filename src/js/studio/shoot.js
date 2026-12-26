import { sendToPeer } from '../call/data-channel.js';
import { $ } from '../core/dom.js';
import { wait } from '../core/format.js';
import { coupleName } from '../core/profile.js';
import { state } from '../core/state.js';
import { thumbnail } from '../core/thumbnail.js';
import { photoFile, savePhoto } from '../gallery/gallery.js';
import { getPhoto } from '../gallery/photo-store.js';
import { paintBooth } from './booth.js';
import { drawSlot, frameSpec, persons, renderPrint } from './print.js';
import { beep, flashIn, shutter } from '../ui/effects.js';

let printId = 0;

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
  c.toBlob(async (blob) => {
    linkPrint(blob, { id: now.getTime(), kind });
    showPrint('Duet Studio print: ' + cap, now.toTimeString().slice(0, 5));
    printId = await savePhoto(blob, kind, cap, couple);
    $('printSaved').hidden = !printId;
  }, 'image/png');
}

function linkPrint(blob, photo) {
  URL.revokeObjectURL($('printDl').href);
  const url = URL.createObjectURL(blob);
  $('printImg').src = url;
  $('printDl').href = url;
  $('printDl').download = photoFile(photo);
}

function showPrint(alt, when) {
  $('printImg').alt = alt;
  $('printImg').hidden = $('printDl').hidden = false;
  $('printEmpty').hidden = true;
  $('printWhen').textContent = when;
}

export const savePrint = () =>
  printId && {
    id: printId,
    alt: $('printImg').alt,
    when: $('printWhen').textContent,
    image: thumbnail($('printImg')),
    width: $('printImg').offsetWidth,
    height: $('printImg').offsetHeight,
  };

export async function resumePrint(print) {
  if (!print) {
    return;
  }
  printId = print.id;
  $('printImg').decoding = 'sync';
  $('printImg').src = print.image;
  if (print.height) {
    $('printImg').style.width = print.width + 'px';
    $('printImg').style.height = print.height + 'px';
  }
  $('printSaved').hidden = false;
  showPrint(print.alt, print.when);
  await $('printImg')
    .decode()
    .catch(() => {});
  $('printImg').style.width = $('printImg').style.height = '';
  const photo = await getPhoto(print.id).catch(() => null);
  if (photo && printId === print.id) {
    linkPrint(photo.blob, photo);
  }
}

export function initShoot() {
  $('shootBtn').onclick = () => shoot(false);
  $('snapBtn').onclick = quickSnap;
}
