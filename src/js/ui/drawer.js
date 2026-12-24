import { $ } from '../core/dom.js';

export function closeDrawer() {
  $('drawer').hidden = true;
  $('burger').setAttribute('aria-expanded', 'false');
}

export function initDrawer() {
  $('burger').onclick = () => {
    $('drawer').hidden = false;
    $('burger').setAttribute('aria-expanded', 'true');
  };
  $('drawerX').onclick = closeDrawer;
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeDrawer();
    }
  });
}
