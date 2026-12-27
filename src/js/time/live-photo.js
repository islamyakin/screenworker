import { isBackCamera } from '../call/media.js';
import { isLive } from '../call/peer.js';
import { $ } from '../core/dom.js';
import { formatDuration } from '../core/format.js';
import { coupleName, mySprite, youSprite } from '../core/profile.js';
import { state } from '../core/state.js';
import { savePhoto } from '../gallery/gallery.js';
import { TONES, drawAvatar } from '../pixel/avatar.js';
import { drawCover } from '../pixel/canvas.js';
import { glyphCells } from '../pixel/glyphs.js';
import { toast } from './duet-time.js';
import { flashIn, shutter } from '../ui/effects.js';

function livePhoto() {
  shutter();
  flashIn('tfx');
  const W = 1200;
  const H = 820;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const now = new Date();
  c.width = W;
  c.height = H;
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#F3ACF0';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, W - 4, H - 4);
  const L = glyphCells('DUET TIME');
  ctx.fillStyle = '#F3ACF0';
  for (const [x, y] of L.cells) {
    ctx.fillRect(40 + x * 4, 40 + y * 4, 4, 4);
  }
  ctx.font = '600 17px "JetBrains Mono",monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    now
      .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      .toUpperCase() +
      ' · ' +
      now.toTimeString().slice(0, 5),
    W - 40,
    58,
  );
  ctx.textAlign = 'left';
  const top = 110;
  const sh = 560;
  const half = (W - 80) / 2;
  const live = isLive(state.pc);
  const halves = [
    [$('tme'), !!state.myCam, mySprite(), $('ft').classList.contains('mirror') && !isBackCamera()],
    [$('tyou'), live && state.partner.cam, youSprite(), false],
  ];
  halves.forEach(([v, on, who, mir], i) => {
    const x = 40 + i * half;
    if (on && v.videoWidth) {
      drawCover(ctx, v, x, top, half, sh, mir);
    } else {
      drawAvatar(
        ctx,
        x,
        top,
        half,
        sh,
        who,
        performance.now() / 1000,
        TONES[who === 'b' ? 0 : 1],
        true,
      );
    }
  });
  ctx.strokeStyle = '#F3ACF0';
  ctx.lineWidth = 3;
  ctx.strokeRect(40, top, W - 80, sh);
  ctx.beginPath();
  ctx.moveTo(40 + half, top);
  ctx.lineTo(40 + half, top + sh);
  ctx.stroke();
  ctx.fillStyle = '#F3ACF0';
  ctx.textBaseline = 'top';
  ctx.font = '600 24px "Inter Tight",sans-serif';
  const cap = 'Duet Time · ' + formatDuration(state.callStart ? Date.now() - state.callStart : 0);
  const couple = coupleName();
  ctx.fillText(cap, 40, top + sh + 24);
  ctx.font = '500 15px "JetBrains Mono",monospace';
  ctx.fillText(couple.toUpperCase(), 40, top + sh + 60);
  c.toBlob(async (b) => {
    if (await savePhoto(b, 'live', cap, couple)) {
      return toast('Live Photo saved to Gallery');
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = `kino-live-photo-${now.toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Live Photo saved to your downloads');
  }, 'image/png');
}

export function initLivePhoto() {
  $('liveBtn').onclick = livePhoto;
}
