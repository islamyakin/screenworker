import { demo } from './demo.js';
import { TONES, drawAvatar } from '../pixel/avatar.js';
import { glyphCells } from '../pixel/glyphs.js';

export function drawTag(ctx, text, x, y, k) {
  ctx.font = `600 ${Math.round(13 * k)}px "Inter Tight",system-ui,sans-serif`;
  const w = ctx.measureText(text).width + 20 * k;
  const h = 26 * k;
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1, k);
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 10 * k, y + h / 2 + 1);
}

export function drawCity(ctx, W, H, t, k) {
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, W, H);
  const u = Math.max(4, Math.round(W / 120));
  for (let i = 0; i < 26; i++) {
    const sx = (((i * 97) % 113) / 113) * W;
    const sy = (((i * 53) % 37) / 37) * H * 0.45;
    if ((Math.floor(t * 2) + i) % 5) {
      ctx.fillStyle = i % 3 ? '#FFFFFF' : '#F3ACF0';
      ctx.fillRect(Math.round(sx), Math.round(sy), u / 2, u / 2);
    }
  }
  ctx.fillStyle = '#F3ACF0';
  const mx = W * 0.72;
  const my = H * 0.24;
  const mr = Math.round((H * 0.09) / u) * u;
  for (let yy = -mr; yy <= mr; yy += u) {
    for (let xx = -mr; xx <= mr; xx += u) {
      if (xx * xx + yy * yy <= mr * mr) {
        ctx.fillRect(mx + xx, my + yy, u, u);
      }
    }
  }
  const ground = H * 0.66;
  [
    [0.02, 0.38, 0.1],
    [0.12, 0.3, 0.1],
    [0.22, 0.5, 0.09],
    [0.33, 0.58, 0.11],
    [0.46, 0.36, 0.08],
    [0.56, 0.44, 0.1],
    [0.68, 0.3, 0.09],
    [0.79, 0.52, 0.1],
    [0.9, 0.34, 0.1],
  ].forEach(([bx, bh, bw], i) => {
    const x = Math.round(bx * W);
    const w = Math.round(bw * W);
    const h = Math.round(bh * H);
    const y = Math.round(ground - h);
    ctx.fillStyle = i % 2 ? '#161616' : '#1F1F1F';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = i % 3 === 1 ? '#FFFFFF' : '#F3ACF0';
    for (let wy = y + u * 2; wy < ground - u * 2; wy += u * 4) {
      for (let wx = x + u * 2; wx < x + w - u * 2; wx += u * 3) {
        if ((wx + wy + i) % 7) {
          ctx.fillRect(wx, wy, u * 1.4, u * 1.4);
        }
      }
    }
  });
  ctx.fillStyle = '#2370E8';
  ctx.fillRect(0, ground, W, u / 2);
  ctx.fillStyle = '#0d1b33';
  ctx.fillRect(0, ground + u / 2, W, H - ground);
  const tw = W * 0.2;
  const th = tw * 0.8;
  const ty = H - th - H * 0.05;
  drawAvatar(ctx, W - tw * 2 - W * 0.05, ty, tw, th, 'b', t, TONES[demo.tone % TONES.length]);
  drawAvatar(ctx, W - tw - W * 0.03, ty, tw, th, 'a', t, TONES[(demo.tone + 1) % TONES.length]);
  drawTag(ctx, 'Rooftop night · 01', W * 0.03, H - 26 * k - H * 0.06, k);
}

export function drawStudio(ctx, W, H, t, k, smile) {
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  const fw = W * 0.62;
  const fh = H * 0.86;
  const fx = (W - fw) / 2;
  const fy = (H - fh) / 2;
  ctx.fillStyle = '#F3ACF0';
  ctx.fillRect(fx, fy, fw, fh);
  ctx.strokeStyle = '#0A0A0A';
  ctx.lineWidth = 2;
  ctx.strokeRect(fx + 1, fy + 1, fw - 2, fh - 2);
  const L = glyphCells('KINO/DUET');
  const cell = Math.max(2, Math.floor((fw * 0.5) / L.w));
  ctx.fillStyle = '#0A0A0A';
  for (const [x, y] of L.cells) {
    ctx.fillRect(fx + (fw - L.w * cell) / 2 + x * cell, fy + fh * 0.05 + y * cell, cell, cell);
  }
  const pw = (fw - fw * 0.1) / 2;
  const ph = fh * 0.62;
  const py = fy + fh * 0.2;
  drawAvatar(
    ctx,
    fx + fw * 0.04,
    py,
    pw - fw * 0.01,
    ph,
    'b',
    t,
    TONES[demo.tone % TONES.length],
    smile,
  );
  drawAvatar(
    ctx,
    fx + fw * 0.05 + pw,
    py,
    pw - fw * 0.01,
    ph,
    'a',
    t,
    TONES[(demo.tone + 1) % TONES.length],
    smile,
  );
  ctx.fillStyle = '#0A0A0A';
  ctx.font = `600 ${Math.round(12 * k)}px "JetBrains Mono",ui-monospace,monospace`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(
    new Date().toISOString().slice(0, 10).replace(/-/g, '.') + '  ALICE & BOB',
    fx + fw * 0.05,
    fy + fh * 0.95,
  );
}
