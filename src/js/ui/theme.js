import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';

const isLight = () => document.documentElement.dataset.theme === 'light';

export function paintTheme() {
  const b = document.querySelector('.theme');
  const light = isLight() && state.view === 'home';
  b.ariaLabel = isLight() ? 'Switch to dark mode' : 'Switch to light mode';
  $('home').dataset.surface = isLight() ? 'sodium' : 'ink';
  $('top').dataset.surface = light ? 'sodium' : 'ink';
  document.querySelector('meta[name=theme-color]').content = light ? '#F3ACF0' : '#0A0A0A';
}

export function initTheme() {
  document.querySelector('.theme').onclick = () => {
    document.documentElement.dataset.theme = isLight() ? 'dark' : 'light';
    store.set('theme', document.documentElement.dataset.theme);
    paintTheme();
  };
}
