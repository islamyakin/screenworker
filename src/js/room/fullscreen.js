import { ROOM_TABS } from '../config/tabs.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { isTyping, openChat } from '../nobar/fullscreen-chat.js';

const TILE_MARGIN = 10;
let barTimer = 0;

let tilePosition = (() => {
  try {
    return JSON.parse(store.get('tp', '')) || { x: 1, y: 0 };
  } catch {
    return { x: 1, y: 0 };
  }
})();

const activeElement = () => $(state.activeTab.root);

const isImmersive = () => activeElement().classList.contains('immersive');

const captionHeight = () => {
  const c = activeElement().querySelector('.cap');
  return c ? c.offsetHeight : 0;
};

function tileRoom(box) {
  const r = activeElement();
  return {
    w: Math.max(0, r.clientWidth - box.offsetWidth - 2 * TILE_MARGIN),
    h: Math.max(
      0,
      r.clientHeight -
        box.offsetHeight -
        captionHeight() -
        TILE_MARGIN -
        $(state.activeTab.bar).offsetHeight,
    ),
  };
}

export function placeTiles() {
  if (!state.activeTab.tiles) {
    return;
  }
  const box = $(state.activeTab.tiles);
  if (!isImmersive()) {
    box.style.left = box.style.top = '';
    return;
  }
  const r = tileRoom(box);
  box.style.left = TILE_MARGIN + tilePosition.x * r.w + 'px';
  box.style.top = captionHeight() + TILE_MARGIN + tilePosition.y * r.h + 'px';
}

function enableTileDrag(box) {
  const clamp = (v) => Math.min(1, Math.max(0, v));
  let grab = null;
  box.addEventListener('pointerdown', (event) => {
    if (!isImmersive()) {
      return;
    }
    grab = { x: event.clientX - box.offsetLeft, y: event.clientY - box.offsetTop };
    box.setPointerCapture(event.pointerId);
    box.style.cursor = 'grabbing';
  });
  box.addEventListener('pointermove', (event) => {
    if (!grab) {
      return;
    }
    const r = tileRoom(box);
    tilePosition = {
      x: r.w ? clamp((event.clientX - grab.x - TILE_MARGIN) / r.w) : 0,
      y: r.h ? clamp((event.clientY - grab.y - captionHeight() - TILE_MARGIN) / r.h) : 0,
    };
    placeTiles();
  });
  const drop = () => {
    if (!grab) {
      return;
    }
    grab = null;
    box.style.cursor = '';
    store.set('tp', JSON.stringify(tilePosition));
  };
  box.addEventListener('pointerup', drop);
  box.addEventListener('pointercancel', drop);
}

const isBusy = () =>
  isTyping() ||
  (state.activeTab.msg && !$(state.activeTab.msg).hidden) ||
  (state.activeTab.info && !$(state.activeTab.info).hidden);

export function showBar() {
  activeElement().classList.remove('idle');
  clearTimeout(barTimer);
  barTimer = setTimeout(() => {
    if (!isBusy()) {
      activeElement().classList.add('idle');
    }
  }, 3000);
}

function onViewTap(event) {
  if (!isImmersive()) {
    return;
  }
  if (
    event.target.closest(
      `#${state.activeTab.bar}, #${state.activeTab.info}, .tiles, .cap, .pipctl, .rxbox, .chat`,
    )
  ) {
    return showBar();
  }
  if (
    !activeElement().classList.contains('idle') &&
    !(state.activeTab.msg && !$(state.activeTab.msg).hidden)
  ) {
    clearTimeout(barTimer);
    openChat(false);
    if (state.activeTab.info && state.activeTab.info !== 'reacts') {
      $(state.activeTab.info).hidden = true;
    }
    activeElement().classList.add('idle');
  } else {
    showBar();
  }
}

export function initFullscreen() {
  for (const button of document.querySelectorAll('.fs')) {
    button.onclick = () => {
      const r = activeElement();
      const v = state.activeTab.video && $(state.activeTab.video);
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else if (r.requestFullscreen) {
        r.requestFullscreen().catch(() => {});
      } else if (v && v.webkitEnterFullscreen) {
        v.webkitEnterFullscreen();
      }
    };
  }
  document.addEventListener('fullscreenchange', () => {
    for (const id of Object.keys(ROOM_TABS)) {
      const on = document.fullscreenElement === $(id);
      $(id).classList.toggle('immersive', on);
      $(id).querySelector('.fs').textContent = on ? 'Exit full screen' : 'Full screen';
    }
    openChat(false);
    placeTiles();
    showBar();
  });
  for (const id of Object.keys(ROOM_TABS)) {
    $(id).addEventListener('click', onViewTap);
    $(id).addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse' && isImmersive()) {
        showBar();
      }
    });
  }
  enableTileDrag($('ntiles'));
  addEventListener('resize', placeTiles);
  addEventListener('keydown', () => {
    if (state.roomCode) {
      showBar();
    }
  });
}
