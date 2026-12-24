import { sendToPeer } from '../call/data-channel.js';
import { FILTERS, FRAMES, LAYOUTS } from '../config/studio.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { cleanBooth } from '../core/validate.js';
import { frameSpec, persons, renderPrint } from './print.js';
import { requestMask, sceneLive } from './segmenter.js';

const BOOTH_FPS = 20;
let boothFrame = 0;
let boothDrawnAt = 0;

export const startBooth = () => {
  if (!boothFrame) {
    boothFrame = requestAnimationFrame(boothTick);
  }
};

function boothTick(now) {
  boothFrame = 0;
  if (!state.roomCode || state.view !== 'studio') {
    return;
  }
  boothFrame = requestAnimationFrame(boothTick);
  if (boothDrawnAt && now - boothDrawnAt < 1000 / BOOTH_FPS) {
    return;
  }
  boothDrawnAt = now;
  if (sceneLive()) {
    requestMask(persons().ps);
  }
  renderPrint($('booth'), state.shots);
  state.sceneFrames++;
}

export function paintBooth() {
  for (const [id, key] of [
    ['optLayout', 'layout'],
    ['optFrame', 'frame'],
    ['optFilter', 'filter'],
  ]) {
    for (const button of $(id).children) {
      button.setAttribute('aria-pressed', button.dataset.v === state.booth[key]);
    }
  }
  if (document.activeElement !== $('caption')) {
    $('caption').value = state.booth.caption;
  }
  $('shootBtn').lastChild.textContent = state.shooting
    ? 'Taking photos…'
    : frameSpec(state.booth.layout).slots.length > 1
      ? 'Start 4-pose timer (3-2-1)'
      : 'Take photo together (3-2-1)';
  $('shootBtn').disabled = $('snapBtn').disabled = state.shooting;
}

function setBooth(patch) {
  state.booth = cleanBooth({ ...state.booth, ...patch });
  store.set('booth', JSON.stringify(state.booth));
  paintBooth();
  sendToPeer({ booth: state.booth });
}

export function takeBooth(o) {
  state.booth = cleanBooth(o);
  store.set('booth', JSON.stringify(state.booth));
  paintBooth();
}

export function initBooth() {
  for (const [id, list, key] of [
    ['optLayout', LAYOUTS, 'layout'],
    ['optFrame', FRAMES, 'frame'],
    ['optFilter', FILTERS, 'filter'],
  ]) {
    for (const [k, v] of Object.entries(list)) {
      const button = document.createElement('button');
      button.className = id === 'optFrame' ? 'frame' : 'btn';
      button.dataset.v = k;
      button.textContent = v[0];
      if (id === 'optFrame') {
        button.style.background = v[1];
        button.style.color = v[2];
      }
      button.onclick = () => setBooth({ [key]: k });
      $(id).append(button);
    }
  }
  $('caption').oninput = () => setBooth({ caption: $('caption').value });
  $('swapBtn').onclick = () => setBooth({ swapped: !state.booth.swapped });
  $('smirror').onclick = () => {
    state.mirrored = !state.mirrored;
    $('smirror').setAttribute('aria-pressed', state.mirrored);
  };
  paintBooth();
}
