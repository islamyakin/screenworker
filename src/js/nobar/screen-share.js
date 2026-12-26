import { mixFilm, startMixer } from '../call/mixer.js';
import { myStatus } from '../call/partner.js';
import { attach } from '../call/peer.js';
import { signalPartner } from '../call/signaling.js';
import { CAPTURE_MAX_HEIGHT } from '../config/media.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { unloadFile } from './local-video.js';
import { renderStage } from './stage.js';

export const canShare = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

export async function startShare() {
  let s;
  const suppressLocalAudioPlayback = await startMixer();
  try {
    s = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { max: 60 },
        height: { max: CAPTURE_MAX_HEIGHT },
        displaySurface: 'browser',
      },
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 2,
        suppressLocalAudioPlayback,
      },
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      systemAudio: 'include',
    });
  } catch {
    return;
  }
  if (!state.roomCode) {
    s.getTracks().forEach((t) => t.stop());
    return;
  }
  const v = s.getVideoTracks()[0];
  const a = s.getAudioTracks()[0];
  if ('contentHint' in v) {
    v.contentHint = 'motion';
  }
  if (a && 'contentHint' in a) {
    a.contentHint = 'music';
  }
  v.addEventListener('ended', () => {
    if (state.screenStream === s) {
      stopShare();
    }
  });
  state.screenStream = s;
  state.wasSharing = false;
  state.lagHistory = [];
  shareChanged();
}

export function stopShare() {
  if (!state.screenStream) {
    return;
  }
  state.screenStream.getTracks().forEach((t) => t.stop());
  state.screenStream = null;
  state.lagHistory = [];
  if (state.sharingFile) {
    unloadFile();
  }
  shareChanged();
}

export async function shareChanged() {
  renderStage();
  const stream = state.screenStream;
  state.outgoingFilm = null;
  const film = await mixFilm(stream);
  if (state.screenStream !== stream) {
    return;
  }
  state.outgoingFilm = film;
  if (state.pc) {
    await attach(state.pc);
  }
  signalPartner({ me: myStatus() });
}

export function initScreenShare() {
  $('shareBtn').hidden = !canShare;
  $('noShare').hidden = canShare;
  $('shareBtn').onclick = () => (state.screenStream ? stopShare() : startShare());
  for (const button of document.querySelectorAll('.share2')) {
    button.onclick = () => (state.screenStream ? stopShare() : startShare());
  }
}
