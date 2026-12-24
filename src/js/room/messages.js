import { setRemote } from '../call/codecs.js';
import { partnerState } from '../call/partner.js';
import { answer, applyParams, call, flushIce, isLive, partnerGone } from '../call/peer.js';
import {
  claimRoom,
  closeSocket,
  connect,
  hostKey,
  send,
  signal,
  signalPartner,
} from '../call/signaling.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { has, isBackground } from '../core/validate.js';
import { applyBackground } from '../studio/background.js';
import { setWaiting, waitPartner } from './status.js';

const greetHost = () => signalPartner({ hello: hostKey() });

const waitUnlessLive = () => {
  if (!isLive(state.pc)) {
    waitPartner();
  }
};

function onHello(from, key) {
  if (state.role !== 'host') {
    return;
  }
  const live = isLive(state.pc);
  if (state.peerKey && key !== state.peerKey && live) {
    signal(from, { full: true });
    return;
  }
  state.peerKey = key;
  if (from !== state.peerId || !live) {
    return call(from);
  }
}

function onRoomFull() {
  state.active = false;
  closeSocket();
  setWaiting('This room already has two people.');
}

async function onDescription(data) {
  if (data.sdp.type === 'offer' && state.role === 'view') {
    await answer(data);
  } else if (data.sdp.type === 'answer' && state.role === 'host' && state.pc) {
    await setRemote(state.pc, data.sdp).catch(() => {});
    await flushIce();
    await applyParams();
  }
}

async function onIceCandidate(candidate) {
  if (!state.pc) {
    return;
  }
  if (state.pc.remoteDescription) {
    await state.pc.addIceCandidate(candidate).catch(() => {});
  } else {
    state.iceQueue.push(candidate);
  }
}

async function onSignal({ from, data }) {
  const signalData = data || {};
  if (signalData.full && state.role === 'view') {
    return onRoomFull();
  }
  if (signalData.hello) {
    return onHello(from, signalData.hello);
  }
  if (state.role === 'host' && from !== state.peerId) {
    return;
  }
  if (signalData.bg && isBackground(signalData.bg)) {
    applyBackground(signalData.bg);
    store.set('dbg', signalData.bg);
  }
  if (signalData.me) {
    partnerState(signalData.me);
  }
  if (signalData.again && state.role === 'host') {
    return call(from);
  }
  if (signalData.sdp) {
    return onDescription(signalData);
  }
  if (signalData.ice) {
    return onIceCandidate(signalData.ice);
  }
}

const handlers = {
  error({ msg }) {
    if (state.role === null && /in use/.test(msg)) {
      send({ t: 'join', room: state.signalRoom });
    } else {
      setWaiting(msg);
    }
  },
  hosted() {
    state.role = 'host';
    waitUnlessLive();
  },
  joined({ host }) {
    state.role = 'view';
    if (host) {
      greetHost();
    } else {
      waitUnlessLive();
    }
  },
  'host-here': greetHost,
  'viewer-left'({ id }) {
    if (id === state.peerId) {
      state.peerId = null;
      partnerGone();
    }
  },
  'host-left'({ ended }) {
    if (ended) {
      closeSocket();
      partnerGone();
      connect(claimRoom);
    } else if (!isLive(state.pc)) {
      setWaiting('Your partner is reconnecting…');
    }
  },
  signal: onSignal,
};

export async function onServerMessage(message) {
  if (has(handlers, message.t)) {
    await handlers[message.t](message);
  }
}
