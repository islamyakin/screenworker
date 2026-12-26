import { listenPartner } from '../call/mixer.js';
import { getTransceiver, isLive } from '../call/peer.js';
import { SCREEN_SLOT } from '../config/media.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { startCinema } from './cinema.js';
import { paintVolume } from './volume.js';
import { ytLoad, ytUnload } from './youtube.js';
import { paintTime } from '../time/duet-time.js';

export function renderStage() {
  const live = isLive(state.pc);
  const v = $('screenv');
  const t = getTransceiver(SCREEN_SLOT);
  let src = null;
  let label = 'Pixel Cinema';
  let dot = '';
  if (state.screenStream) {
    src = state.sharingFile ? null : state.screenStream;
    label = state.sharingFile ? "You're playing a local video" : "You're sharing";
    dot = 'live';
  } else if (live && state.partner.share && t) {
    src = new MediaStream([t.receiver.track]);
    label = `${state.partner.name || 'Partner'} is sharing`;
    dot = 'live';
  } else if (state.watch.src === 'yt') {
    label = 'YouTube together';
  }
  state.stageMode = state.screenStream
    ? state.sharingFile
      ? 'file'
      : 'screen'
    : src
      ? 'screen'
      : state.watch.src === 'yt'
        ? 'yt'
        : 'cinema';
  const cur = v.srcObject && v.srcObject.getVideoTracks()[0];
  const next = src && src.getVideoTracks()[0];
  if (cur !== next) {
    v.srcObject = src;
    if (src) {
      v.play().catch(() => {});
    }
  }
  v.hidden = state.stageMode !== 'screen';
  $('filev').hidden = state.stageMode !== 'file';
  $('cinema').hidden = state.stageMode !== 'cinema';
  $('ytf').hidden = state.stageMode !== 'yt';
  if (state.stageMode === 'yt') {
    ytLoad(state.watch.yt.id);
  } else {
    ytUnload();
  }
  $('reelPlay').hidden = state.stageMode !== 'cinema';
  $('reelPlay').lastChild.textContent = state.watch.playing ? 'Pause' : 'Play';
  startCinema();
  listenPartner();
  paintVolume();
  $('sstate').textContent = label;
  $('sdot').className = 'dot ' + dot;
  $('smsg').textContent = state.waitText;
  $('smsg').hidden = !state.waitText;
  const button = $('shareBtn');
  button.classList.toggle('coral', !!state.screenStream);
  button.classList.toggle('blue', !state.screenStream);
  button.lastChild.textContent = state.screenStream
    ? 'Stop sharing'
    : state.wasSharing
      ? 'Share again'
      : 'Share screen';
  paintTime();
  if (!state.screenStream && !(live && state.partner.share)) {
    $('stat').textContent = 'Quality ▾';
    $('stat').style.color = '';
    $('vnow').textContent = 'Nobody is sharing right now.';
    $('vwhy').textContent = $('vnum').textContent = '';
  }
}
