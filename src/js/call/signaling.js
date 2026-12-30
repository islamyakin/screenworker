import { isLive } from './peer.js';
import { randomText } from '../core/ids.js';
import { state } from '../core/state.js';
import { tabStore } from '../core/storage.js';
import { onServerMessage } from '../room/messages.js';
import { setState } from '../room/status.js';

let socket = null;
let socketRetries = 0;
let messageQueue = Promise.resolve();
let fullRetries = 0;
let fullTimer = 0;
export let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];

const ICE_WAIT_MS = 3000;
const ICE_FRESH_MS = 3600e3;
const SOCKET_WAIT_MS = 6000;
const SERVER_SILENCE_MS = 50e3;
const FULL_RETRY_MS = 3000;
const MAX_FULL_RETRIES = 16;

let iceExpires = 0;
let iceWaiting = null;
let iceArrived = () => {};

function takeIce(list) {
  if (Array.isArray(list)) {
    iceServers = list;
    iceExpires = Date.now() + ICE_FRESH_MS;
  }
  iceArrived();
}

export async function freshIce() {
  if (Date.now() < iceExpires) {
    return;
  }
  if (!iceWaiting) {
    iceWaiting = Promise.race([
      new Promise((resolve) => {
        iceArrived = resolve;
      }),
      new Promise((resolve) => setTimeout(resolve, ICE_WAIT_MS)),
    ]);
    send({ t: 'ice' });
  }
  await iceWaiting;
  iceWaiting = null;
}

export function connect(onOpen) {
  const current = new WebSocket(
    (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws',
  );
  socket = current;
  messageQueue = Promise.resolve();
  let silence = 0;
  const giveUp = setTimeout(() => current.close(), SOCKET_WAIT_MS);
  current.onopen = () => {
    clearTimeout(giveUp);
    socketRetries = 0;
    onOpen();
  };
  current.onmessage = (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (message.t === 'ping') {
      current.send('{"t":"pong"}');
      clearTimeout(silence);
      silence = setTimeout(() => {
        current.onclose();
        current.onclose = null;
        current.close();
      }, SERVER_SILENCE_MS);
      return;
    }
    if (message.t === 'ice') {
      takeIce(message.list);
      return;
    }
    messageQueue = messageQueue
      .then(() => (socket === current ? onServerMessage(message) : null))
      .catch((err) => console.warn(err));
  };
  current.onclose = () => {
    clearTimeout(silence);
    if (!state.active || socket !== current) {
      return;
    }
    if (!isLive(state.pc)) {
      setState('Reconnecting…', 'wait');
    }
    setTimeout(
      () => {
        if (state.active && socket === current) {
          connect(onOpen);
        }
      },
      Math.min(8000, 500 * 2 ** socketRetries++),
    );
  };
}

export function send(message) {
  if (socket && socket.readyState === 1) {
    socket.send(JSON.stringify(message));
  }
}

export const signal = (to, data) => send({ t: 'signal', to, data });

export function closeSocket() {
  clearTimeout(fullTimer);
  if (!socket) {
    return;
  }
  const old = socket;
  socket = null;
  old.onclose = null;
  try {
    old.close();
  } catch {}
}

export function signalPartner(data) {
  if (state.role === 'host' && state.peerId) {
    signal(state.peerId, data);
  } else if (state.role === 'view' && state.trustedPeer) {
    signal('host', data);
  }
}

function savedKey(prefix) {
  let key = tabStore.get(prefix + state.roomCode);
  if (!key) {
    key = randomText(20);
    tabStore.set(prefix + state.roomCode, key);
  }
  return key;
}

const hostKey = () => savedKey('dk:');

const memberKey = () => savedKey('hk:');

export function claimRoom() {
  state.role = null;
  state.hostGone = false;
  send({ t: 'host', room: state.signalRoom, key: hostKey(), member: memberKey(), beat: true });
}

export const joinRoom = () =>
  send({ t: 'join', room: state.signalRoom, member: memberKey(), beat: true });

export const resetFullRetries = () => {
  fullRetries = 0;
};

export function retryFullRoom() {
  closeSocket();
  if (fullRetries++ < MAX_FULL_RETRIES) {
    fullTimer = setTimeout(reclaimRoom, FULL_RETRY_MS);
  } else {
    state.active = false;
  }
}

export function reclaimRoom() {
  closeSocket();
  connect(claimRoom);
}
