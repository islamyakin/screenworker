import { applyParams, isLive } from './peer.js';
import { receiveTier } from './quality.js';
import { TIERS } from '../config/media.js';
import { $ } from '../core/dom.js';
import { myName } from '../core/profile.js';
import { state } from '../core/state.js';
import { stopShare } from '../nobar/screen-share.js';
import { paintFloat } from '../nobar/float-camera.js';
import { renderStage } from '../nobar/stage.js';
import { paintTitle } from '../room/status.js';
import { paintTime } from '../time/duet-time.js';
import { chime } from '../ui/effects.js';

const CALL_GAP_MS = 60e3;

export const myStatus = () => ({
  cam: !!state.myCam,
  mic: !!state.myMic,
  share: !!state.screenStream,
  q: receiveTier(),
  auto: state.receiveChoice === 'auto',
  name: myName(),
});

export function partnerState(me) {
  const was = state.partner.share;
  state.partner = {
    cam: !!me.cam,
    mic: !!me.mic,
    share: !!me.share,
    q: TIERS.includes(me.q) ? me.q : null,
    auto: me.auto !== false,
    name: typeof me.name === 'string' ? me.name.trim().slice(0, 28) : '',
  };
  if (state.partner.share !== was) {
    state.lagHistory = [];
    state.lastInbound = null;
    state.partnerStats = null;
    state.stallCount = 0;
  }
  if (state.partner.share && state.screenStream) {
    stopShare();
  }
  applyParams();
  renderStage();
  paintPartner();
}

export function paintPartner() {
  const live = isLive(state.pc);
  const name = state.partner.name || 'Partner';
  for (const el of document.querySelectorAll('.pname')) {
    el.textContent = name + (live && !state.partner.mic ? ' · mic off' : '');
  }
  $('nYou').classList.toggle('off', !(live && state.partner.cam));
  if (live && !state.callStart) {
    const { start, at } = state.lastCall || {};
    const isReturning = Date.now() - at < CALL_GAP_MS;
    state.callStart = isReturning ? start : Date.now();
    if (!isReturning && state.role === 'host') {
      chime();
    }
  }
  if (!live && state.callStart) {
    state.lastCall = { start: state.callStart, at: Date.now() };
    state.callStart = 0;
  }
  paintTitle();
  paintTime();
  paintFloat();
}
