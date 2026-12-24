import { getTransceiver, isLive } from '../call/peer.js';
import { SCREEN_SLOT } from '../config/media.js';
import { $ } from '../core/dom.js';
import { formatDuration } from '../core/format.js';
import { state } from '../core/state.js';
import { canShare } from '../nobar/screen-share.js';
import { showBar } from '../room/fullscreen.js';
import { startAvatars } from './virtual-camera.js';

const CORNERS = ['br', 'bl', 'tl', 'tr'];
let timeMode = 'pip';

export function paintTime() {
  if (!state.roomCode) {
    return;
  }
  const live = isLive(state.pc);
  const ft = $('ft');
  const t = getTransceiver(SCREEN_SLOT);
  const share =
    state.screenStream ||
    (live && state.partner.share && t ? new MediaStream([t.receiver.track]) : null);
  ft.dataset.mode = share ? 'screen' : timeMode;
  const v = $('tscreen');
  const cur = v.srcObject && v.srcObject.getVideoTracks()[0];
  const next = share && share.getVideoTracks()[0];
  if (cur !== next) {
    v.srcObject = share;
    if (share) {
      v.play().catch(() => {});
    }
  }
  const youCam = live && state.partner.cam;
  $('fMe').classList.toggle('novid', !state.myCam);
  $('fYou').classList.toggle('novid', !youCam);
  $('fMe').querySelector('em').textContent = state.myCam ? 'Live' : 'Virtual';
  $('fYou').querySelector('em').textContent = youCam ? 'Live' : 'Preview';
  for (const button of document.querySelectorAll('.share2')) {
    button.classList.toggle('on', !!state.screenStream);
    button.lastChild.textContent = state.screenStream ? 'Stop screen' : 'Share screen';
    button.hidden = !canShare;
  }
  $('modeBtn').lastChild.textContent = timeMode === 'pip' ? 'Split 50/50' : 'PiP mode';
  $('modeBtn').setAttribute('aria-pressed', timeMode === 'split');
  startAvatars();
}

export function toast(text) {
  const t = $('ttoast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    t.hidden = true;
  }, 2200);
}

export function initDuetTime() {
  setInterval(() => {
    $('rtimer').textContent = state.callStart
      ? formatDuration(Date.now() - state.callStart)
      : '00:00';
  }, 1000);
  $('modeBtn').onclick = () => {
    timeMode = timeMode === 'pip' ? 'split' : 'pip';
    paintTime();
  };
  $('mirrorBtn').onclick = () =>
    $('mirrorBtn').setAttribute('aria-pressed', $('ft').classList.toggle('mirror'));
  $('ft').classList.add('mirror');
  $('reactBtn').onclick = () => {
    const r = $('reacts');
    r.hidden = !r.hidden;
    $('reactBtn').setAttribute('aria-pressed', !r.hidden);
    showBar();
  };
  for (const button of document.querySelectorAll('.pc')) {
    button.onclick = (event) => {
      event.stopPropagation();
      const ft = $('ft');
      if (button.dataset.act === 'swap') {
        ft.dataset.main = ft.dataset.main === 'you' ? 'me' : 'you';
      } else {
        ft.dataset.corner = CORNERS[(CORNERS.indexOf(ft.dataset.corner) + 1) % CORNERS.length];
      }
    };
  }
}
