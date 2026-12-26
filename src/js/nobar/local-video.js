import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { shareChanged, stopShare } from './screen-share.js';
import { renderStage } from './stage.js';

let fileUrl = '';
const canShareFile = !!HTMLMediaElement.prototype.captureStream;

export async function shareFile(f) {
  if (!f || !state.roomCode) {
    return;
  }
  if (state.screenStream) {
    stopShare();
  }
  const v = $('filev');
  fileUrl = URL.createObjectURL(f);
  v.src = fileUrl;
  state.sharingFile = true;
  try {
    await v.play();
  } catch {}
  const s = v.captureStream();
  if (!s.getVideoTracks().length) {
    await new Promise((r) => {
      s.addEventListener('addtrack', r, { once: true });
      setTimeout(r, 3000);
    });
  }
  const vt = s.getVideoTracks()[0];
  if (!vt || v.src !== fileUrl) {
    unloadFile();
    renderStage();
    return;
  }
  if ('contentHint' in vt) {
    vt.contentHint = 'motion';
  }
  state.screenStream = s;
  state.wasSharing = false;
  state.lagHistory = [];
  shareChanged();
}

export function unloadFile() {
  const v = $('filev');
  state.sharingFile = false;
  v.pause();
  v.removeAttribute('src');
  v.load();
  if (fileUrl) {
    URL.revokeObjectURL(fileUrl);
  }
  fileUrl = '';
}

export function initLocalVideo() {
  $('fileBtn').hidden = !canShareFile;
  $('fileBtn').onclick = () => $('fileIn').click();
  $('fileIn').onchange = () => {
    const f = $('fileIn').files[0];
    $('fileIn').value = '';
    shareFile(f);
  };
}
