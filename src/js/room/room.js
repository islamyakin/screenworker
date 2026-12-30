import { resumeMedia, showSelf, showUnmute, stopMedia, toggleMedia } from '../call/media.js';
import { closePeer } from '../call/peer.js';
import { claimRoom, closeSocket, connect, resetFullRetries, send } from '../call/signaling.js';
import { ROOM_TABS } from '../config/tabs.js';
import { $ } from '../core/dom.js';
import { go } from '../core/router.js';
import { blankPartner, state } from '../core/state.js';
import { clearChat } from '../nobar/chat.js';
import { unloadFile } from '../nobar/local-video.js';
import { closeFloat } from '../nobar/float-camera.js';
import { renderStage } from '../nobar/stage.js';
import { applyBackground } from '../studio/background.js';
import { paintBooth, startBooth } from '../studio/booth.js';
import { setScene } from '../studio/segmenter.js';
import { paintTime } from '../time/duet-time.js';
import { startAvatars } from '../time/virtual-camera.js';
import { placeTiles } from './fullscreen.js';
import { endMeeting } from './knock.js';
import { resumeSession, saveSession } from './session.js';
import { syncWakeLock } from './wake-lock.js';
import { paintTitle, setState, setWaiting, waitPartner } from './status.js';

const SLOW_JOIN_MS = 2000;

async function startMedia(kinds) {
  state.mediaPending = kinds;
  for (const kind of kinds) {
    if (!(kind === 'audio' ? state.myMic : state.myCam)) {
      await toggleMedia(kind, true);
    }
  }
  state.mediaPending = [];
  resumeMedia([]);
}

export function onRoomView(v) {
  if (!state.roomCode || !ROOM_TABS[v]) {
    return;
  }
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  state.activeTab = ROOM_TABS[v];
  for (const id of Object.keys(ROOM_TABS)) {
    $(id).hidden = v !== id;
  }
  $('rtimer').hidden = $('toStudio').hidden = v !== 'time';
  paintTitle();
  if (v === 'studio') {
    if (!state.sceneRequested) {
      state.sceneRequested = true;
      setScene(state.sceneOn);
    }
    paintBooth();
    startBooth();
  }
  if (v !== 'nobar' && !state.mediaTouched) {
    state.mediaTouched = true;
    startMedia(['video', 'audio']);
  }
  if (v === 'time') {
    paintTime();
  }
  startAvatars();
  renderStage();
  placeTiles();
}

export function enterRoom(code) {
  state.roomCode = code;
  state.signalRoom = 'd-' + code;
  state.active = true;
  resetFullRetries();
  syncWakeLock();
  state.role = null;
  state.peerId = state.trustedPeer = null;
  state.mediaTouched = false;
  $('rcode').textContent = code;
  $('sceneOn').checked = state.sceneOn;
  applyBackground(state.background);
  showSelf();
  state.reelTime = 0;
  const kinds = resumeSession();
  resumeMedia(kinds);
  waitPartner();
  if (kinds.length) {
    startMedia(kinds);
  }
  setState('Connecting…', 'wait');
  setTimeout(() => {
    if (state.roomCode === code && !state.role) {
      setWaiting('Connecting to the room…');
    }
  }, SLOW_JOIN_MS);
  connect(claimRoom);
}

export function leaveRoom() {
  if (state.role === 'host') {
    send({ t: 'end' });
  }
  if ($('invite').open) {
    $('invite').close();
  }
  state.active = false;
  endMeeting();
  closeSocket();
  closePeer();
  if (state.screenStream) {
    state.screenStream.getTracks().forEach((t) => t.stop());
    state.screenStream = state.outgoingFilm = null;
  }
  if (state.sharingFile) {
    unloadFile();
  }
  state.watch = { src: 'cinema', reel: 0, playing: true, yt: null };
  clearChat();
  stopMedia();
  state.roomCode = state.signalRoom = state.role = state.peerId = state.trustedPeer = null;
  state.partner = blankPartner();
  state.waitText = '';
  showUnmute(false);
  for (const id of ['sound', 'filmSound', 'ptile', 'pcam', 'screenv', 'tyou', 'tscreen']) {
    $(id).srcObject = null;
  }
  state.callStart = 0;
  state.lastCall = null;
  syncWakeLock();
  closeFloat();
  state.wasSharing = false;
  state.mediaPending = [];
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
}

export function initRoom() {
  for (const button of document.querySelectorAll('.leave')) {
    button.onclick = () => {
      leaveRoom();
      go('home', null);
    };
  }
  addEventListener('pagehide', () => {
    saveSession();
    if (state.role === 'host') {
      send({ t: 'end' });
    }
  });
}
