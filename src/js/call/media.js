import { refreshDevices } from './devices.js';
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

export const isBackCamera = () =>
  !!state.myCam && state.myCam.getSettings().facingMode === 'environment';

let resuming = [];

export const mediaKinds = () =>
  ['video', 'audio'].filter(
    (kind) => (kind === 'audio' ? state.myMic : state.myCam) || state.mediaPending.includes(kind),
  );

export function resumeMedia(kinds) {
  resuming = kinds;
  showSelf();
}

const opening = { audio: 0, video: 0 };

export const currentTrack = (kind) => (kind === 'audio' ? state.myMic : state.myCam);

async function openDevice(kind) {
  const base = kind === 'audio' ? MIC_CONSTRAINTS : CAMERA_CONSTRAINTS;
  const exact = state.devices[kind];
  if (exact) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        [kind]: { ...base[kind], facingMode: undefined, deviceId: { exact } },
      });
    } catch (error) {
      if (error.name === 'NotAllowedError') {
        throw error;
      }
    }
  }
  return navigator.mediaDevices.getUserMedia(base);
}

async function openTrack(kind) {
  const attempt = ++opening[kind];
  const stream = await openDevice(kind);
  const track = stream.getTracks()[0];
  if (attempt !== opening[kind] || !state.roomCode) {
    track.stop();
    return undefined;
  }
  track.addEventListener('ended', () => {
    if (currentTrack(kind) === track) {
      reopenMedia(kind);
    }
  });
  return track;
}

async function setTrack(kind, track) {
  if (kind === 'audio') {
    state.myMic = track;
    const mixed = await mixMic(await cleanMic(track));
    if (state.myMic !== track) {
      return;
    }
    state.outgoingMic = mixed;
  } else {
    state.myCam = track;
  }
  await mediaChanged();
}

export async function toggleMedia(kind, auto) {
  if (!auto) {
    state.mediaTouched = true;
  }
  const current = currentTrack(kind);
  if (current) {
    opening[kind]++;
    current.stop();
    return setTrack(kind, null);
  }
  let track;
  try {
    track = await openTrack(kind);
  } catch {
    if (!auto) {
      const name = kind === 'audio' ? 'mic' : 'camera';
      alert(`Can't use the ${name}. Check the ${name} permission in your browser.`);
    }
    return;
  }
  if (track) {
    playSound();
    refreshDevices();
    await setTrack(kind, track);
  }
}

export async function reopenMedia(kind) {
  const current = currentTrack(kind);
  if (!current) {
    return;
  }
  current.stop();
  const attempt = opening[kind] + 1;
  const track = await openTrack(kind).catch(() => null);
  if (track || (track === null && attempt === opening[kind])) {
    await setTrack(kind, track);
  }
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
  $('room').classList.toggle('backcam', isBackCamera());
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
