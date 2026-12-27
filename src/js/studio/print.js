import { isBackCamera } from '../call/media.js';
import { isLive } from '../call/peer.js';
import { FILTERS, FRAMES, LAYOUTS } from '../config/studio.js';
import { $ } from '../core/dom.js';
import { formatStamp } from '../core/format.js';
import { myName, mySprite, youSprite } from '../core/profile.js';
import { state } from '../core/state.js';
import { TONES, drawAvatar, drawHeart } from '../pixel/avatar.js';
import { drawCover } from '../pixel/canvas.js';
import { glyphCells } from '../pixel/glyphs.js';
import { paintBackground } from './background.js';
import { drawCutouts, sceneLive } from './segmenter.js';

const slotCanvas = document.createElement('canvas');
const tinyCanvas = document.createElement('canvas');

export function frameSpec(layout) {
  const [, W, H, pad, hh, fh, cols, rows, gap] = LAYOUTS[layout];
  const iw = W - pad * 2;
  const ih = H - pad * 2 - hh - fh;
  const cw = Math.floor((iw - gap * (cols - 1)) / cols);
  const ch = Math.floor((ih - gap * (rows - 1)) / rows);
  const slots = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({ x: pad + c * (cw + gap), y: pad + hh + r * (ch + gap), w: cw, h: ch });
    }
  }
  return { W, H, pad, fy: H - pad - fh + (slots.length === 1 ? 14 : 0), slots };
}

export function persons() {
  const me = {
    k: 0,
    v: $('selfv'),
    on: !!state.myCam,
    mirror: state.mirrored && !isBackCamera(),
    sprite: mySprite(),
    name: myName() || 'You',
  };
  const you = {
    k: 1,
    v: $('pcam'),
    on: isLive(state.pc) && state.partner.cam,
    mirror: false,
    sprite: youSprite(),
    name: state.partner.name || 'Partner',
  };
  const order = state.role === 'view' ? [you, me] : [me, you];
  return { ps: [me, you], order: state.booth.swapped ? order.reverse() : order };
}

export function drawSlot(ctx, r, order, t, idx) {
  const sc = slotCanvas;
  if (sc.width !== r.w || sc.height !== r.h) {
    sc.width = r.w;
    sc.height = r.h;
  }
  const slotCtx = sc.getContext('2d');
  if (sceneLive()) {
    paintBackground(slotCtx, r.w, r.h);
    drawCutouts(slotCtx, r.w, r.h, order);
  } else {
    const hw = Math.floor(r.w / 2);
    order.forEach((p, k) => {
      const x = k ? hw : 0;
      const w = k ? r.w - hw : hw;
      if (p.on && p.v.videoWidth) {
        drawCover(slotCtx, p.v, x, 0, w, r.h, p.mirror);
      } else {
        drawAvatar(
          slotCtx,
          x,
          0,
          w,
          r.h,
          p.sprite,
          t + idx,
          TONES[p.sprite === 'b' ? 0 : 1],
          false,
        );
      }
    });
  }
  ctx.save();
  if (state.booth.filter === 'pixel8') {
    const tw = Math.max(36, Math.round(r.w / 9));
    const th = Math.max(36, Math.round(r.h / 9));
    if (tinyCanvas.width !== tw || tinyCanvas.height !== th) {
      tinyCanvas.width = tw;
      tinyCanvas.height = th;
    }
    tinyCanvas.getContext('2d').drawImage(sc, 0, 0, tw, th);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tinyCanvas, 0, 0, tw, th, r.x, r.y, r.w, r.h);
  } else {
    ctx.filter = FILTERS[state.booth.filter][1];
    ctx.drawImage(sc, r.x, r.y);
  }
  ctx.restore();
  if (state.booth.filter === 'softpink') {
    ctx.fillStyle = 'rgba(243,172,240,.16)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
}

export function renderPrint(canvas, frozen) {
  const sp = frameSpec(state.booth.layout);
  const [, bgc, fg, border, accent, slotBg] = FRAMES[state.booth.frame];
  const { W, H, pad } = sp;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d');
  const t = performance.now() / 1000;
  const { order } = persons();
  const multi = sp.slots.length > 1;
  ctx.fillStyle = bgc;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, W - 4, H - 4);
  ctx.fillStyle = fg;
  for (const [x, y] of glyphCells('KINO/DUET').cells) {
    ctx.fillRect(pad + x * 3, pad + 8 + y * 3, 3, 3);
  }
  ctx.font = '600 17px "JetBrains Mono",monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(formatStamp(new Date()), W - pad, pad + 22);
  ctx.textAlign = 'left';
  sp.slots.forEach((r, i) => {
    ctx.fillStyle = slotBg;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    if (frozen && frozen[i]) {
      ctx.drawImage(frozen[i], r.x, r.y, r.w, r.h);
    } else {
      drawSlot(ctx, r, order, t, i);
    }
    const rim = ctx.createLinearGradient(0, r.y, 0, r.y + 64);
    rim.addColorStop(0, 'rgba(255,255,255,.14)');
    rim.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rim;
    ctx.fillRect(r.x, r.y, r.w, 64);
    ctx.strokeStyle = border;
    ctx.lineWidth = 3;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    if (!sceneLive()) {
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(r.x + Math.floor(r.w / 2), r.y);
      ctx.lineTo(r.x + Math.floor(r.w / 2), r.y + r.h);
      ctx.stroke();
    }
    if (multi) {
      ctx.fillStyle = '#0A0A0A';
      ctx.fillRect(r.x + r.w - 38, r.y + 8, 30, 22);
      ctx.fillStyle = '#F3ACF0';
      ctx.font = '600 12px "JetBrains Mono",monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${i + 1}`, r.x + r.w - 31, r.y + 19);
    }
  });
  ctx.fillStyle = fg;
  ctx.textBaseline = 'top';
  ctx.font = '600 24px "Inter Tight",sans-serif';
  ctx.fillText(
    (state.booth.caption.trim() || 'Kino Duet Studio').slice(0, 44),
    pad,
    sp.fy + 8,
    W - pad * 2 - 40,
  );
  ctx.font = '500 15px "JetBrains Mono",monospace';
  ctx.fillText(
    `${order[0].name} & ${order[1].name} · STUDIO 1 FRAME`.toUpperCase(),
    pad,
    sp.fy + 42,
    W - pad * 2 - 40,
  );
  drawHeart(ctx, W - pad - 24, sp.fy + 14, 3, accent);
}
