import { $ } from '../core/dom.js';
import { motionOn } from './motion.js';

const trail = { dots: [], raf: 0, last: 0 };

function drawTrail(now) {
  const canvas = $('trail');
  const ctx = canvas.getContext('2d');
  trail.raf = 0;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  trail.dots = trail.dots.filter((d) => now - d.t < 420);
  for (const d of trail.dots) {
    ctx.globalAlpha = 1 - Math.floor(((now - d.t) / 420) * 4) / 4;
    ctx.fillStyle = d.c;
    ctx.fillRect(d.x, d.y, 10, 10);
  }
  ctx.globalAlpha = 1;
  if (trail.dots.length) {
    trail.raf = requestAnimationFrame(drawTrail);
  }
}

export function initTrail() {
  addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' || !motionOn() || document.fullscreenElement) {
        return;
      }
      const now = performance.now();
      if (now - trail.last < 32) {
        return;
      }
      trail.last = now;
      const canvas = $('trail');
      if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
        canvas.width = innerWidth;
        canvas.height = innerHeight;
      }
      const colors = ['#2370E8', '#D873B3', '#2BA676', '#A98BF7', '#FF5A5A', '#22C98A'];
      trail.dots.push({
        x: Math.floor(event.clientX / 10) * 10,
        y: Math.floor(event.clientY / 10) * 10,
        c: colors[trail.dots.length % colors.length],
        t: now,
      });
      if (trail.dots.length > 18) {
        trail.dots.shift();
      }
      if (!trail.raf) {
        trail.raf = requestAnimationFrame(drawTrail);
      }
    },
    { passive: true },
  );
}
