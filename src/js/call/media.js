import { mixMic } from './mixer.js';
import { cleanMic, dropNoiseChain } from './noise-cancel.js';
import { myStatus } from './partner.js';
import { attach } from './peer.js';
import { signalPartner } from './signaling.js';
import { CAMERA_CONSTRAINTS, MIC_CONSTRAINTS } from '../config/media.js';
import { $ } from '../core/dom.js';
import { myName } from '../core/profile.js';
import { state } from '../core/state.js';
import { startAvatars } from '../time/virtual-camera.js';

export function playSound() {
  const players = [$('sound'), $('filmSound')].filter((el) => el.srcObject);
  if (!players.length) {
    return;
  }
  Promise.all(players.map((el) => el.play())).then(
    () => showUnmute(false),
    (error) => {
      if (error.name === 'NotAllowedError') {
        showUnmute(true);
      }
    },
  );
}

export function showUnmute(on) {
  for (const button of document.querySelectorAll('.unmute')) {
    button.hidden = !on;
  }
}

let resuming = [];

export const mediaKinds = () =>
  ['video', 'audio'].filter(
    (kind) => (kind === 'audio' ? state.myMic : state.myCam) || state.mediaPending.includes(kind),
  );

export function resumeMedia(kinds) {
  resuming = kinds;
  showSelf();
}

export async function toggleMedia(kind, auto) {
  if (!auto) {
    state.mediaTouched = true;
  }
  const isMic = kind === 'audio';
  const cur = isMic ? state.myMic : state.myCam;
  let track = null;
  if (cur) {
    cur.stop();
  } else {
    try {
      track = (
        await navigator.mediaDevices.getUserMedia(isMic ? MIC_CONSTRAINTS : CAMERA_CONSTRAINTS)
      ).getTracks()[0];
    } catch {
      if (!auto) {
        alert(
          `Can't use the ${isMic ? 'mic' : 'camera'}. Check the ${isMic ? 'mic' : 'camera'} permission in your browser.`,
        );
      }
      return;
    }
    if (!state.roomCode) {
      track.stop();
      return;
    }
    playSound();
  }
  if (isMic) {
    state.myMic = track;
    state.outgoingMic = await mixMic(await cleanMic(track));
    if (state.myMic !== track) {
      return;
    }
  } else {
    state.myCam = track;
  }
  mediaChanged();
}

async function mediaChanged() {
  showSelf();
  if (state.pc) {
    await attach(state.pc);
  }
  signalPartner({ me: myStatus() });
}

export function stopMedia() {
  for (const t of [state.myMic, state.myCam]) {
    if (t) {
      t.stop();
    }
  }
  state.myMic = state.myCam = state.outgoingMic = null;
  mixMic(null);
  dropNoiseChain();
  showSelf();
}

export function showSelf() {
  const s = state.myCam ? new MediaStream([state.myCam]) : null;
  const name = myName();
  $('selfv').srcObject = s;
  $('mytile').srcObject = s;
  $('tme').srcObject = s;
  for (const el of document.querySelectorAll('.myname')) {
    el.textContent = name || 'You';
  }
  $('nMe').classList.toggle('off', !state.myCam);
  startAvatars();
  document.querySelector('.tile.me .who').textContent =
    (name ? name + ' · You' : 'You') + (state.myMic ? '' : ' · mic off');
  for (const button of document.querySelectorAll('.media')) {
    button.setAttribute(
      'aria-pressed',
      !!(button.dataset.k === 'audio' ? state.myMic : state.myCam) ||
        resuming.includes(button.dataset.k),
    );
  }
}

const hasMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

export function initMedia() {
  for (const button of document.querySelectorAll('.media')) {
    button.hidden = !hasMedia;
    button.onclick = () => toggleMedia(button.dataset.k);
  }
  for (const button of document.querySelectorAll('.unmute')) {
    button.onclick = playSound;
  }
}
