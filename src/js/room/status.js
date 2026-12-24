import { paintPartner } from '../call/partner.js';
import { $ } from '../core/dom.js';
import { myName } from '../core/profile.js';
import { state } from '../core/state.js';
import { renderStage } from '../nobar/stage.js';
import { showBar } from './fullscreen.js';
import { paintInvite } from './invite.js';

export function setState(text, dot) {
  $('rstate').textContent = text;
  $('rdot').className = 'dot ' + dot;
  if ($('invite').open) {
    paintInvite();
  }
}

export function setWaiting(text) {
  state.waitText = text;
  $('dmsg').textContent = $('tmsg').textContent = text;
  $('dmsg').hidden = $('tmsg').hidden = !text;
  if (text) {
    setState(text.split('\n')[0], 'wait');
  }
  renderStage();
  paintPartner();
  showBar();
}

export const waitPartner = () =>
  setWaiting('Waiting for your partner.\nSend them the link or the room code.');

const TITLES = {
  nobar: ['Nobar'],
  time: ['Duet Time', '(FaceTime for two)'],
  studio: ['Duet Studio', '(Two cameras, one frame)'],
};

export function paintTitle() {
  if (!state.roomCode || !TITLES[state.view]) {
    return;
  }
  $('rkick').textContent = TITLES[state.view][1];
  $('rtitle').textContent =
    `${TITLES[state.view][0]} · ${myName() || 'You'} & ${state.partner.name || 'Partner'}`;
}
