const SPRITES = {
  b: [
    '000000000000000000000000',
    '000000002222222200000000',
    '000000222222222222000000',
    '000002222222222222200000',
    '000002222222222222200000',
    '000002221111111122200000',
    '000002211111111112200000',
    '000002111111111111200000',
    '000002113311113311200000',
    '000001112211112211100000',
    '000001111111111111100000',
    '000000111111111111000000',
    '000000111122221111000000',
    '000000011111111110000000',
    '000000001111111100000000',
    '000000000111111000000000',
    '000000444411114444000000',
    '000044444444444444440000',
    '000444444433334444444000',
    '004444444444444444444400',
    '004444444444444444444400',
    '004444444444444444444400',
    '004444444444444444444400',
  ],
  a: [
    '000000000000000000000000',
    '000000022222222220000000',
    '000002222222222222200000',
    '000022222222222222220000',
    '000222222222222222222000',
    '000222211111111112222000',
    '000222111111111111222000',
    '000221111111111111122000',
    '000221112211112211122000',
    '000221113311113311122000',
    '000221155111111551122000',
    '000220111111111111022000',
    '000220111122221111022000',
    '000220011111111110022000',
    '000220001111111100022000',
    '000220000111111000022000',
    '000220444411114444022000',
    '000044444433334444440000',
    '000444444444444444444000',
    '004444444444444444444400',
    '004444444444444444444400',
    '004444444444444444444400',
    '004444444444444444444400',
  ],
};

const SKIN = { b: ['#FFE0C8', '#22C98A'], a: ['#FFE5D2', '#F3ACF0'] };
export const TONES = [
  ['#2370E8', '#1B5AC0', '#164AA1'],
  ['#D873B3', '#C25B9C', '#A94986'],
  ['#2BA676', '#238F64', '#1B7A54'],
  ['#A98BF7', '#9575EA', '#7E5FD8'],
  ['#FF5A5A', '#E84B4B', '#C93C3C'],
];
export const HEART = [0, 54, 127, 127, 127, 62, 28, 8, 0];

export function drawHeart(ctx, x, y, k, color) {
  ctx.fillStyle = color;
  HEART.forEach((bits, r) => {
    for (let c = 0; c < 7; c++) {
      if (bits & (1 << (6 - c))) {
        ctx.fillRect(x + c * k, y + r * k, k, k);
      }
    }
  });
}

export function drawAvatar(ctx, x, y, w, h, who, t, tone, smile) {
  const [main, band, floor] = tone;
  const step = Math.max(8, Math.floor(Math.min(w, h) / 10));
  const fh = Math.floor(h * 0.18);
  ctx.fillStyle = main;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = band;
  for (let gx = x; gx < x + w; gx += step * 2) {
    ctx.fillRect(gx, y, step, h);
  }
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(x, y + h - fh, w, 2);
  ctx.fillStyle = floor;
  ctx.fillRect(x, y + h - fh + 2, w, fh - 2);
  ctx.fillStyle = 'rgba(255,255,255,.22)';
  ctx.fillRect(x + w * 0.02, y + h * 0.04, w * 0.22, h * 0.08);
  const sp = SPRITES[who];
  const cell = Math.max(2, Math.floor((Math.min(w, h) * 0.78) / 24));
  const sway = Math.round(Math.sin(t * 1.4 + (who === 'a' ? 1.8 : 0))) * cell * 0.3;
  const ox = Math.floor(x + (w - cell * 24) / 2 + sway);
  const oy = Math.floor(y + h - cell * sp.length - fh * 0.15);
  const blink = (t + (who === 'a' ? 2.1 : 0.5)) % 3.4 > 3.22;
  const pal = { 1: SKIN[who][0], 2: '#0A0A0A', 3: '#FFFFFF', 4: SKIN[who][1], 5: '#FF5A5A' };
  sp.forEach((row, r) => {
    for (let c = 0; c < 24; c++) {
      const ch = row[c];
      if (ch === '0') {
        continue;
      }
      let fill = pal[ch];
      if (blink && (r === 8 || r === 9) && (ch === '3' || ch === '2') && c >= 7 && c <= 16) {
        fill = '#0A0A0A';
      }
      if (smile && r === 12 && c >= 10 && c <= 13) {
        fill = '#FFFFFF';
      }
      ctx.fillStyle = fill;
      ctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
    }
  });
  const hk = Math.max(2, Math.floor(Math.min(w, h) / 96));
  drawHeart(
    ctx,
    x + w - hk * 7 - Math.max(8, w * 0.03),
    y + Math.max(8, h * 0.07) + Math.round(Math.sin(t * 2.8) * 3),
    hk,
    who === 'b' ? '#F3ACF0' : '#FFFFFF',
  );
}
