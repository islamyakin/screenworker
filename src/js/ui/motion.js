import { $ } from '../core/dom.js';
import { store } from '../core/storage.js';
import { redrawDemo } from '../home/demo.js';

export const motionOn = () => document.documentElement.classList.contains('motion-on');

function paintMotion() {
  $('motionBtn').textContent = `(Pixel animation: ${motionOn() ? 'On' : 'Off'})`;
  $('motionBtn').setAttribute('aria-pressed', motionOn());
}

export function initMotion() {
  $('motionBtn').onclick = () => {
    document.documentElement.classList.toggle('motion-on');
    store.set('motion', motionOn() ? '1' : '0');
    paintMotion();
    redrawDemo();
  };
  paintMotion();
}
