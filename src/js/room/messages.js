import { setRemote } from '../call/codecs.js';
import { partnerState } from '../call/partner.js';
import { answer, applyParams, call, flushIce, isLive, partnerGone } from '../call/peer.js';
import {
  closeSocket,
  joinRoom,
  reclaimRoom,
  resetFullRetries,
  retryFullRoom,
} from '../call/signaling.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { has, isBackground } from '../core/validate.js';
import { applyBackground } from '../studio/background.js';
import { endMeeting, greetHost, onMeetingSignal, onViewerLeft } from './knock.js';
import { setWaiting, waitPartner } from './status.js';

const waitUnlessLive = () => {
  if (!isLive(state.pc)) {
    waitPartner();
  }
};

function onRoomFull() {
  retryFullRoom();
  if (!isLive(state.pc)) {
    setWaiting('This room already has two people.');
  }
}

function stopHere(text) {
  state.active = false;
  endMeeting();
  closeSocket();
  partnerGone();
  setWaiting(text);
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
  await onMeetingSignal(from, signalData);
  if (from !== (state.role === 'host' ? state.peerId : state.trustedPeer)) {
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
      joinRoom();
    } else if (/two people/.test(msg)) {
      onRoomFull();
    } else if (/another tab|let you in/.test(msg)) {
      stopHere(msg);
    } else {
      setWaiting(msg);
    }
  },
  hosted() {
    state.role = 'host';
    resetFullRetries();
    waitUnlessLive();
  },
  joined({ host }) {
    state.role = 'view';
    resetFullRetries();
    if (host) {
      greetHost();
    } else {
      waitUnlessLive();
    }
  },
  'host-here': greetHost,
  'viewer-left'({ id }) {
    onViewerLeft(id);
    if (id === state.peerId) {
      state.peerId = null;
      partnerGone();
    }
  },
  'host-left'({ ended }) {
    state.hostGone = true;
    if (ended || !isLive(state.pc)) {
      partnerGone();
      reclaimRoom();
    }
  },
  signal: onSignal,
};

export async function onServerMessage(message) {
  if (has(handlers, message.t)) {
    await handlers[message.t](message);
  }
}
