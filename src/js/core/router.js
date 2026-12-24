import { $ } from './dom.js';
import { ROOM_RE, newRoomId } from './ids.js';
import { state } from './state.js';
import { paintGallery, paintWall } from '../gallery/gallery.js';
import { redrawDemo } from '../home/demo.js';
import { openInvite } from '../room/invite.js';
import { enterRoom, leaveRoom, onRoomView } from '../room/room.js';
import { closeDrawer } from '../ui/drawer.js';
import { paintTheme } from '../ui/theme.js';

const VIEWS = ['home', 'nobar', 'time', 'studio', 'gallery'];
const PAGES = ['home', 'gallery'];

const urlCode = () => {
  const q = new URLSearchParams(location.search);
  return (q.get('d') || q.get('r') || '').toLowerCase();
};

export function go(v, code = state.roomCode) {
  if (!PAGES.includes(v) && !code) {
    code = newRoomId();
  }
  const url = code ? `/?d=${code}#${v}` : v === 'gallery' ? '/#gallery' : '/';
  if (location.pathname + location.search + location.hash !== url) {
    history.pushState(null, '', url);
  }
  route();
}

export function route() {
  let code = urlCode();
  if (code && !ROOM_RE.test(code)) {
    code = '';
  }
  const q = new URLSearchParams(location.search);
  if (q.has('r') || (q.has('d') && !code)) {
    history.replaceState(null, '', code ? `/?d=${code}${location.hash}` : '/');
  }
  if (code !== (state.roomCode || '')) {
    if (state.roomCode) {
      leaveRoom();
    }
    if (code) {
      enterRoom(code);
    }
  }
  let v = location.hash.slice(1);
  if (!VIEWS.includes(v) || (!code && !PAGES.includes(v))) {
    v = code ? 'nobar' : 'home';
  }
  showView(v);
}

function showView(v) {
  const changed = v !== state.view;
  state.view = v;
  $('home').hidden = v !== 'home';
  $('room').hidden = PAGES.includes(v);
  $('gallery').hidden = v !== 'gallery';
  if (v !== 'gallery' && $('lightbox').open) {
    $('lightbox').close();
  }
  for (const a of document.querySelectorAll('.nav a, #drawer a')) {
    if (a.dataset.go === v) {
      a.setAttribute('aria-current', 'page');
    } else {
      a.removeAttribute('aria-current');
    }
  }
  $('roomBtn').firstChild.textContent = state.roomCode
    ? 'Room ' + state.roomCode.toUpperCase()
    : 'Join room';
  closeDrawer();
  paintTheme();
  onRoomView(v);
  if (v === 'home') {
    redrawDemo();
    paintWall();
  }
  if (v === 'gallery') {
    paintGallery();
  }
  if (changed) {
    scrollTo(0, 0);
  }
}

export function initRouter() {
  for (const a of document.querySelectorAll('[data-go]')) {
    a.addEventListener('click', (event) => {
      event.preventDefault();
      go(a.dataset.go);
    });
  }
  addEventListener('popstate', route);
  $('roomBtn').onclick = () => {
    if (state.roomCode) {
      return PAGES.includes(state.view) ? go('nobar') : openInvite();
    }
    go('home');
    $('code').focus();
  };
}
