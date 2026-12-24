import { wordmark } from '../pixel/glyphs.js';

export function initWordmarks() {
  for (const el of document.querySelectorAll('.wm')) {
    el.innerHTML = wordmark(el.dataset.text || 'KINO');
  }
}
