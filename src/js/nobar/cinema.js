import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { setWatch } from './watch.js';

let cinemaFrame = 0;
let cinemaDrawnAt = 0;

export const REELS = [
  {
    title: 'Rooftop Night · 01',
    sub: 'Pixel city, sodium sky and two cinema seats',
    pal: ['#0A0A0A', '#2370E8', '#F3ACF0', '#FFFFFF'],
    speed: 3,
  },
  {
    title: 'Night Train · 02',
    sub: "Station lights drift toward your partner's city",
    pal: ['#0A0A0A', '#2BA676', '#A98BF7', '#F3ACF0'],
    speed: 12,
  },
  {
    title: 'Rain at the Corner Cafe · 03',
    sub: 'Pixel rain on the window, warm lamps inside',
    pal: ['#0A0A0A', '#D873B3', '#FF5A5A', '#22C98A'],
    speed: 3,
    rain: true,
  },
];

function drawCinema(ctx, w, h, reel, t, playing) {
  const [bg, mid, hi, white] = reel.pal;
  const px = Math.max(8, Math.floor(w / 80));
  const hz = Math.floor(h * 0.64);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = mid;
  for (let y = Math.ceil((hz * 0.45) / (px * 2)) * px * 2; y < hz; y += px * 2) {
    ctx.globalAlpha = ((y - hz * 0.45) / (hz * 0.55)) * 0.45;
    ctx.fillRect(0, y, w, px);
  }
  ctx.globalAlpha = 1;
  const mx = Math.floor(w * 0.74);
  const my = Math.floor(h * 0.24);
  const r = px * 4;
  ctx.fillStyle = hi;
  for (let dy = -r; dy <= r; dy += px) {
    for (let dx = -r; dx <= r; dx += px) {
      if (dx * dx + dy * dy <= r * r) {
        ctx.fillRect(mx + dx, my + dy, px, px);
      }
    }
  }
  for (let i = 0; i < 28; i++) {
    if (Math.floor(t * 2 + i) % 4) {
      ctx.fillStyle = i % 3 ? white : hi;
      ctx.fillRect(((i * 97 + 13) % 76) * px, ((i * 53 + 7) % 28) * px, px / 2, px / 2);
    }
  }
  const bw = px * 6;
  const loop = bw * 12;
  const scroll = Math.floor(t * reel.speed) * px;
  for (let i = 0; i < Math.ceil(w / bw) + 2; i++) {
    const bx = ((i * bw - (scroll % loop) + loop) % loop) - bw;
    const bh = px * (6 + ((i * 31 + REELS.indexOf(reel) * 17) % 11) * 2);
    const by = hz - bh;
    ctx.fillStyle = '#141414';
    ctx.fillRect(bx, by, bw - px / 2, bh);
    for (let wy = by + px; wy < hz - px; wy += px * 2) {
      for (let wx = bx + px; wx < bx + bw - px * 1.5; wx += px * 2) {
        if ((wx + wy + i) % 3 === 0) {
          ctx.fillStyle = (i + wy) % 2 ? white : hi;
          ctx.fillRect(wx, wy, px, px);
        }
      }
    }
  }
  if (reel.rain) {
    ctx.fillStyle = white;
    for (let i = 0; i < 40; i++) {
      ctx.fillRect(
        (i * 67 + Math.floor(t * 30)) % w,
        (i * 89 + Math.floor(t * 140)) % h,
        2,
        px * 2,
      );
    }
  }
  ctx.fillStyle = mid;
  ctx.fillRect(0, hz, w, 3);
  ctx.fillStyle = '#101010';
  ctx.fillRect(0, hz + 3, w, h - hz);
  const k = Math.min(2.4, Math.max(1, 560 / ($('cinema').clientWidth || 960)));
  const bx = 20 * k;
  const bh = 48 * k;
  const cw = Math.min(w - 2 * bx, 340 * k);
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(bx, h - bx - bh, cw, bh);
  ctx.strokeStyle = hi;
  ctx.lineWidth = k;
  ctx.strokeRect(bx, h - bx - bh, cw, bh);
  ctx.textBaseline = 'top';
  ctx.fillStyle = hi;
  ctx.font = `600 ${13 * k}px "Inter Tight",sans-serif`;
  ctx.fillText(reel.title, bx + 12 * k, h - bx - bh + 10 * k, cw - 24 * k);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `400 ${12 * k}px "Inter Tight",sans-serif`;
  ctx.fillText(
    playing ? reel.sub : 'Paused · press Play to continue',
    bx + 12 * k,
    h - bx - bh + 30 * k,
    cw - 24 * k,
  );
}

export const startCinema = () => {
  if (!cinemaFrame) {
    cinemaFrame = requestAnimationFrame(cinemaTick);
  }
};

function cinemaTick(now) {
  cinemaFrame = 0;
  if (!state.roomCode || state.view !== 'nobar' || state.stageMode !== 'cinema') {
    cinemaDrawnAt = 0;
    return;
  }
  cinemaFrame = requestAnimationFrame(cinemaTick);
  if (cinemaDrawnAt && now - cinemaDrawnAt < 100) {
    return;
  }
  if (state.watch.playing && cinemaDrawnAt) {
    state.reelTime += (now - cinemaDrawnAt) / 1000;
  }
  cinemaDrawnAt = now;
  const c = $('cinema');
  drawCinema(
    c.getContext('2d'),
    c.width,
    c.height,
    REELS[state.watch.reel],
    state.reelTime,
    state.watch.playing,
  );
}

export function saveReel() {
  try {
    sessionStorage.reel = JSON.stringify([state.roomCode, state.watch.reel, state.reelTime]);
  } catch {}
}

export function resumeReel() {
  state.reelTime = 0;
  try {
    const [code, reel, time] = JSON.parse(sessionStorage.reel);
    if (code === state.roomCode && REELS[reel] && Number.isFinite(time)) {
      state.watch.reel = reel;
      state.reelTime = time;
    }
  } catch {}
}

export function initCinema() {
  $('reelBtn').onclick = () => {
    state.reelTime = 0;
    setWatch({
      ...state.watch,
      src: 'cinema',
      reel: state.stageMode === 'cinema' ? (state.watch.reel + 1) % REELS.length : state.watch.reel,
      playing: true,
      yt: null,
    });
  };
  $('reelPlay').onclick = () => setWatch({ ...state.watch, playing: !state.watch.playing });
}
