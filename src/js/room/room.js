import { resumeMedia, showSelf, showUnmute, stopMedia, toggleMedia } from '../call/media.js';
import { closePeer } from '../call/peer.js';
import { claimRoom, closeSocket, configReady, connect, send } from '../call/signaling.js';
import { ROOM_TABS } from '../config/tabs.js';
import { $ } from '../core/dom.js';
import { go } from '../core/router.js';
import { blankPartner, state } from '../core/state.js';
import { clearChat } from '../nobar/chat.js';
import { resumeReel, saveReel } from '../nobar/cinema.js';
import { unloadFile } from '../nobar/local-video.js';
import { renderStage } from '../nobar/stage.js';
import { applyBackground } from '../studio/background.js';
import { paintBooth, startBooth } from '../studio/booth.js';
import { setScene } from '../studio/segmenter.js';
import { paintTime } from '../time/duet-time.js';
import { startAvatars } from '../time/virtual-camera.js';
import { placeTiles } from './fullscreen.js';
import { paintTitle, setState, setWaiting, waitPartner } from './status.js';

const SLOW_JOIN_MS = 2000;

async function startMedia() {
  if (!state.myCam) {
    await toggleMedia('video', true);
  }
  if (!state.myMic) {
    await toggleMedia('audio', true);
  }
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
    startMedia();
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
  state.role = null;
  state.peerId = state.peerKey = null;
  state.mediaTouched = false;
  $('rcode').textContent = code;
  $('sceneOn').checked = state.sceneOn;
  applyBackground(state.background);
  showSelf();
  resumeReel();
  waitPartner();
  setState('Connecting…', 'wait');
  setTimeout(() => {
    if (state.roomCode === code && !state.role) {
      setWaiting('Connecting to the room…');
    }
  }, SLOW_JOIN_MS);
  configReady.then(() => {
    if (state.roomCode === code) {
      connect(claimRoom);
    }
  });
}

export function leaveRoom() {
  if (state.role === 'host') {
    send({ t: 'end' });
  }
  if ($('invite').open) {
    $('invite').close();
  }
  state.active = false;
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
  state.roomCode = state.signalRoom = state.role = state.peerId = state.peerKey = null;
  state.partner = blankPartner();
  state.waitText = '';
  showUnmute(false);
  for (const id of ['sound', 'filmSound', 'ptile', 'pcam', 'screenv', 'tyou', 'tscreen']) {
    $(id).srcObject = null;
  }
  state.callStart = 0;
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
    saveReel();
    if (state.role === 'host') {
      send({ t: 'end' });
    }
  });
}
