import { isLive } from './peer.js';
import { randomText } from '../core/ids.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { onServerMessage } from '../room/messages.js';
import { setState } from '../room/status.js';

let socket = null;
let socketRetries = 0;
let messageQueue = Promise.resolve();
export let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];

export const configReady = fetch('/config')
  .then((response) => response.json())
  .then((config) => {
    iceServers = config.iceServers;
  })
  .catch(() => {});

export function connect(onOpen) {
  const current = new WebSocket(
    (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws',
  );
  socket = current;
  current.onopen = () => {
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
    messageQueue = messageQueue
      .then(() => (socket === current ? onServerMessage(message) : null))
      .catch((err) => console.warn(err));
  };
  current.onclose = () => {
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
  } else if (state.role === 'view') {
    signal('host', data);
  }
}

export function hostKey() {
  let key = store.get('dk:' + state.roomCode);
  if (!key) {
    key = randomText(20);
    store.set('dk:' + state.roomCode, key);
  }
  return key;
}

export function claimRoom() {
  state.role = null;
  send({ t: 'host', room: state.signalRoom, key: hostKey() });
}
