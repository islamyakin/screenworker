import { sendToPeer } from '../call/data-channel.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';

export const REACTS = ['♥', '★', 'HAHA', 'MISS YOU'];

export function showReact(sym, theirs) {
  const el = document.createElement('div');
  el.className = 'rx' + (theirs ? ' them' : '');
  el.textContent = sym;
  el.style.left = 10 + Math.random() * 70 + '%';
  el.addEventListener('animationend', () => el.remove());
  $(state.view === 'nobar' ? 'nfx' : 'tfx').append(el);
}

function sendReact(sym) {
  showReact(sym, false);
  sendToPeer({ react: sym });
}

export function initReactions() {
  for (const button of document.querySelectorAll('[data-react]')) {
    button.onclick = () => sendReact(button.dataset.react);
  }
}
