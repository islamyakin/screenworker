import { signalPartner } from '../call/signaling.js';
import { BACKGROUNDS } from '../config/studio.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { drawCover } from '../pixel/canvas.js';

const backgroundCss = (b) =>
  b.s.length === 1
    ? b.s[0][0]
    : `${b.r ? 'radial-gradient(circle at 30% 20%' : `linear-gradient(${b.a}deg`},${b.s.map(([c, p]) => `${c} ${p * 100}%`).join(',')})`;

export function applyBackground(v) {
  state.background = v;
  for (const button of $('swatches').children) {
    button.classList.toggle('on', button.dataset.bg === v);
  }
}

function setBackground(v) {
  applyBackground(v);
  store.set('dbg', v);
  signalPartner({ bg: v });
}

export async function uploadBackground(file) {
  try {
    const img = await createImageBitmap(file);
    for (const [max, q] of [
      [1280, 0.75],
      [960, 0.6],
      [640, 0.5],
    ]) {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/jpeg', q);
      if (url.length < 200e3 || max === 640) {
        return setBackground(url);
      }
    }
  } catch {
    alert("Can't open that image.");
  }
}

let uploadedImage = null;

const uploadedBackground = () => {
  if (!uploadedImage || uploadedImage.dataset.src !== state.background) {
    uploadedImage = new Image();
    uploadedImage.dataset.src = state.background;
    uploadedImage.src = state.background;
  }
  return uploadedImage;
};

export function paintBackground(ctx, w, h) {
  const b = BACKGROUNDS[state.background];
  ctx.fillStyle = b ? b.s[0][0] : '#0e0e0e';
  ctx.fillRect(0, 0, w, h);
  if (!b) {
    const im = uploadedBackground();
    if (im.complete && im.naturalWidth) {
      drawCover(ctx, im, 0, 0, w, h, false);
    }
    return;
  }
  if (b.s.length === 1) {
    return;
  }
  let gr;
  if (b.r) {
    gr = ctx.createRadialGradient(
      w * 0.3,
      h * 0.2,
      0,
      w * 0.3,
      h * 0.2,
      Math.hypot(w * 0.7, h * 0.8),
    );
  } else {
    const a = (b.a * Math.PI) / 180;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const len = Math.abs(w * dx) + Math.abs(h * dy);
    gr = ctx.createLinearGradient(
      w / 2 - (dx * len) / 2,
      h / 2 - (dy * len) / 2,
      w / 2 + (dx * len) / 2,
      h / 2 + (dy * len) / 2,
    );
  }
  for (const [c, p] of b.s) {
    gr.addColorStop(p, c);
  }
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, w, h);
}

export function initBackground() {
  for (const [k, def] of Object.entries(BACKGROUNDS)) {
    const button = document.createElement('button');
    button.dataset.bg = k;
    button.style.background = backgroundCss(def);
    button.ariaLabel = k;
    button.onclick = () => setBackground(k);
    $('swatches').append(button);
  }
  $('bgUp').onclick = () => $('bgFile').click();
  $('bgFile').onchange = () => {
    const f = $('bgFile').files[0];
    $('bgFile').value = '';
    if (f) {
      uploadBackground(f);
    }
  };
}
