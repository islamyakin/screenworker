import { $ } from '../core/dom.js';
import { setRoomPick } from './join-form.js';
import { drawCity, drawStudio, drawTag } from './scenes.js';
import { HEART, TONES, drawAvatar } from '../pixel/avatar.js';
import { pixelPath } from '../pixel/glyphs.js';
import { motionOn } from '../ui/motion.js';

export const DEMO = {
  nobar: { name: 'Nobar', cap: 'The same film on both screens.' },
  time: {
    name: 'Duet Time',
    cap: 'Face to face, full screen.',
  },
  studio: { name: 'Duet Studio', cap: 'Two cameras, one picture.' },
};

export const demo = { scene: 'nobar', smileUntil: 0, raf: 0, last: 0 };

function drawDemo(now) {
  demo.raf = 0;
  const canvas = $('demoCv');
  const W0 = canvas.clientWidth;
  if (!W0 || $('home').hidden) {
    return;
  }
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const W = Math.round(W0 * dpr);
  const H = Math.round(canvas.clientHeight * dpr);
  const k = W / 700;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext('2d');
  const t = (now || performance.now()) / 1000;
  const smiling = performance.now() < demo.smileUntil;
  ctx.imageSmoothingEnabled = false;
  if (demo.scene === 'nobar') {
    drawCity(ctx, W, H, t, k);
  } else if (demo.scene === 'studio') {
    drawStudio(ctx, W, H, t, k, smiling);
  } else {
    drawAvatar(ctx, 0, 0, W, H, 'b', t, TONES[0], smiling);
    const pw = W * 0.25;
    const ph = H * 0.33;
    const px = W - pw - W * 0.025;
    const py = H - ph - H * 0.05;
    ctx.fillStyle = '#F3ACF0';
    ctx.fillRect(px - 3 * dpr, py - 3 * dpr, pw + 6 * dpr, ph + 6 * dpr);
    drawAvatar(ctx, px, py, pw, ph, 'a', t, TONES[1], smiling);
    drawTag(ctx, 'Bob', W * 0.02, H * 0.04, k);
    drawTag(ctx, 'Alice', px + 6 * dpr, py + ph - 32 * k, k);
  }
  if (motionOn()) {
    demo.raf = requestAnimationFrame(tickDemo);
  }
}

function tickDemo(now) {
  demo.raf = 0;
  if (now - demo.last < 1000 / 12) {
    demo.raf = requestAnimationFrame(tickDemo);
    return;
  }
  demo.last = now;
  drawDemo(now);
}

export function setDemo(scene) {
  demo.scene = scene;
  $('demoName').textContent = DEMO[scene].name;
  $('demoCap').textContent = DEMO[scene].cap;
  $('dstage').classList.toggle('time', scene === 'time');
  setRoomPick(scene);
  redrawDemo();
}

export function redrawDemo() {
  cancelAnimationFrame(demo.raf);
  demo.raf = 0;
  drawDemo();
}

function burst(x, y, n = 1) {
  const box = $('dfx');
  const colors = ['#F3ACF0', '#FF5A5A', '#FFFFFF', '#22C98A'];
  for (let i = 0; i < n; i++) {
    const el = document.createElement('i');
    const c = colors[(Math.random() * colors.length) | 0];
    el.className = 'ht';
    el.style.left = Math.min(95, Math.max(5, x + (i ? (Math.random() - 0.5) * 30 : 0))) + '%';
    el.style.top = Math.min(92, Math.max(15, y + (i ? (Math.random() - 0.5) * 20 : 0))) + '%';
    el.style.animationDelay = i * 90 + 'ms';
    el.innerHTML = `<svg viewBox="0 0 7 9" aria-hidden="true">${pixelPath(
      HEART.flatMap((bits, r) =>
        [...Array(7).keys()].filter((c2) => bits & (1 << (6 - c2))).map((c2) => [c2, r]),
      ),
      c,
    )}</svg>`;
    el.addEventListener('animationend', () => el.remove());
    box.append(el);
  }
}

function smile() {
  demo.smileUntil = performance.now() + 1600;
  redrawDemo();
  setTimeout(redrawDemo, 1650);
}

export function initDemo() {
  $('dstage').onclick = (event) => {
    const r = $('dstage').getBoundingClientRect();
    burst(
      ((event.clientX - r.left) / r.width) * 100,
      ((event.clientY - r.top) / r.height) * 100,
      3,
    );
    smile();
  };
  new ResizeObserver(() => redrawDemo()).observe($('demoCv'));
  setDemo('nobar');
}
