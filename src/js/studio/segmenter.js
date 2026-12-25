import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { startBooth } from './booth.js';
import { segmenterWorkerMain } from './segmenter-worker.js';

const MEDIAPIPE_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const SEGMENTER_MODEL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';
let segmenterReady = null;
let segmenter = null;
let segmenterBusy = false;
let segmenterTurn = 0;

const cutouts = [0, 1].map(() => ({ c: document.createElement('canvas'), mask: null, box: null }));

function loadSegmenter() {
  if (segmenterReady) {
    return segmenterReady;
  }
  segmenterReady = new Promise((resolve, reject) => {
    const w = (segmenter = new Worker(
      URL.createObjectURL(new Blob([`(${segmenterWorkerMain})()`], { type: 'text/javascript' })),
      { type: 'module' },
    ));
    w.onerror = reject;
    w.onmessage = (event) => {
      const message = event.data;
      if (message.ready) {
        return resolve();
      }
      if (message.failed) {
        return reject(new Error(message.failed));
      }
      segmenterBusy = false;
      const o = cutouts[message.i];
      if (o.mask) {
        o.mask.close();
      }
      o.mask = message.mask;
      const nb = message.box;
      const ob = o.box;
      o.box = !nb
        ? null
        : ob
          ? {
              x0: ob.x0 + (nb.x0 - ob.x0) * 0.4,
              x1: ob.x1 + (nb.x1 - ob.x1) * 0.4,
              y0: ob.y0 + (nb.y0 - ob.y0) * 0.4,
            }
          : nb;
    };
    w.postMessage({ init: true, mp: MEDIAPIPE_CDN, model: SEGMENTER_MODEL });
  });
  segmenterReady.catch(() => {
    if (segmenter) {
      segmenter.terminate();
    }
    segmenter = null;
    segmenterReady = null;
  });
  return segmenterReady;
}

export function setScene(on) {
  state.sceneOn = on;
  store.set('dscene', on ? '1' : '0');
  $('sceneOn').checked = on;
  if (!on) {
    $('sceneNote').textContent = '';
    return;
  }
  const slowNote = setTimeout(() => {
    $('sceneNote').textContent = 'Loading (about 4 MB, first time only)…';
  }, 1500);
  loadSegmenter()
    .finally(() => clearTimeout(slowNote))
    .then(() => {
      $('sceneNote').textContent = '';
      startBooth();
    })
    .catch(() => {
      $('sceneNote').textContent = "Same scene isn't available on this device.";
      setSceneOff();
    });
}

function setSceneOff() {
  state.sceneOn = false;
  $('sceneOn').checked = false;
}

export function requestMask(ps) {
  if (segmenterBusy) {
    return;
  }
  for (let n = 0; n < 2; n++) {
    const i = (segmenterTurn = 1 - segmenterTurn);
    const v = ps[i].v;
    if (!ps[i].on || !v.videoWidth || v.readyState < 2) {
      continue;
    }
    segmenterBusy = true;
    createImageBitmap(v, {
      resizeWidth: 256,
      resizeHeight: Math.round((256 * v.videoHeight) / v.videoWidth),
      resizeQuality: 'low',
    })
      .then((bmp) => segmenter.postMessage({ i, bmp }, [bmp]))
      .catch(() => {
        segmenterBusy = false;
      });
    return;
  }
}

export function drawCutouts(ctx, W, H, order) {
  order.forEach((p, pos) => {
    const o = cutouts[p.k];
    const b = o.box;
    const v = p.v;
    if (!p.on || !o.mask || !b || !v.videoWidth) {
      return;
    }
    const vw = v.videoWidth;
    const vh = v.videoHeight;
    if (o.c.width !== vw || o.c.height !== vh) {
      o.c.width = vw;
      o.c.height = vh;
    }
    const cutoutCtx = o.c.getContext('2d');
    cutoutCtx.globalCompositeOperation = 'copy';
    cutoutCtx.drawImage(v, 0, 0, vw, vh);
    cutoutCtx.globalCompositeOperation = 'destination-in';
    cutoutCtx.drawImage(o.mask, 0, 0, vw, vh);
    const pad = 0.04;
    const bx0 = Math.max(0, b.x0 - pad);
    const bx1 = Math.min(1, b.x1 + pad);
    const by0 = Math.max(0, b.y0 - pad);
    const sx = bx0 * vw;
    const sw = (bx1 - bx0) * vw;
    const sy = by0 * vh;
    const sh = vh - sy;
    const sc = Math.min((H * 0.9) / sh, (W * 0.6) / sw);
    const dw = sw * sc;
    const dh = sh * sc;
    const x = (pos ? 0.7 : 0.3) * W - dw / 2;
    const y = H - dh;
    ctx.save();
    if (p.mirror) {
      ctx.translate(x + dw, y);
      ctx.scale(-1, 1);
      ctx.drawImage(o.c, sx, sy, sw, sh, 0, 0, dw, dh);
    } else {
      ctx.drawImage(o.c, sx, sy, sw, sh, x, y, dw, dh);
    }
    ctx.restore();
  });
}

export const sceneLive = () => state.sceneOn && !!segmenter;

export function initSegmenter() {
  $('sceneOn').onchange = () => setScene($('sceneOn').checked);
}
