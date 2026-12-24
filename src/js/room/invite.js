import { showSelf } from '../call/media.js';
import { myStatus } from '../call/partner.js';
import { isLive } from '../call/peer.js';
import { signalPartner } from '../call/signaling.js';
import { $ } from '../core/dom.js';
import { ROOM_RE, newRoomId, parseCode } from '../core/ids.js';
import { myName } from '../core/profile.js';
import { go } from '../core/router.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { paintTitle } from './status.js';
import { copyText } from '../ui/clipboard.js';

export function paintInvite() {
  $('ivCode').textContent = state.roomCode.toUpperCase();
  $('ivState').textContent =
    `${$('rstate').textContent.replace(/\.$/, '')} · ${isLive(state.pc) ? 2 : 1}/2 people`;
}

export function openInvite() {
  paintInvite();
  $('ivName').value = myName();
  $('ivNew').value = state.roomCode;
  $('ivErr').hidden = true;
  $('invite').showModal();
}

export function initInvite() {
  $('inviteBtn').onclick = openInvite;
  $('ivX').onclick = $('ivCancel').onclick = () => $('invite').close();
  $('invite').onclick = (event) => {
    if (event.target === $('invite')) {
      $('invite').close();
    }
  };
  $('ivCopyCode').onclick = () => copyText($('ivCopyCode'), state.roomCode, 'Copied');
  $('ivCopyLink').onclick = () =>
    copyText($('ivCopyLink'), location.origin + '/?d=' + state.roomCode, 'Link copied');
  $('ivRnd').onclick = () => {
    $('ivNew').value = newRoomId();
    $('ivErr').hidden = true;
  };
  $('ivForm').onsubmit = (event) => {
    event.preventDefault();
    const code = parseCode($('ivNew').value);
    const name = $('ivName').value.trim().slice(0, 28);
    if (!ROOM_RE.test(code)) {
      $('ivErr').textContent = 'The room code should be 4 to 40 letters, numbers or dashes.';
      $('ivErr').hidden = false;
      return;
    }
    $('invite').close();
    if (name !== myName()) {
      store.set('name', name);
      $('name').value = name;
      showSelf();
      paintTitle();
      signalPartner({ me: myStatus() });
    }
    if (code !== state.roomCode) {
      go(state.view, code);
    }
  };
}
