import { call, isLive } from '../call/peer.js';
import { freshIce, send, signal } from '../call/signaling.js';
import { $ } from '../core/dom.js';
import { randomText } from '../core/ids.js';
import { myName } from '../core/profile.js';
import { go } from '../core/router.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { isSecret } from '../core/validate.js';
import { beep } from '../ui/effects.js';
import { leaveRoom } from './room.js';
import { setWaiting, waitPartner } from './status.js';

const SECRET_LENGTH = 32;
let meeting = null;

const secretName = () => 'pair:' + state.roomCode;

const savedSecret = () => {
  const secret = store.get(secretName(), '');
  return isSecret(secret) ? secret : '';
};

export const saveSecret = (secret) => store.set(secretName(), secret);

export function secretToShare() {
  if (!savedSecret() || (meeting && !meeting.known)) {
    saveSecret(randomText(SECRET_LENGTH));
  }
  if (meeting) {
    meeting.known = true;
  }
  return savedSecret();
}

async function proofFor(role) {
  const secret = savedSecret();
  if (!secret) {
    return '';
  }
  const nonces =
    state.role === 'host' ? [meeting.mine, meeting.theirs] : [meeting.theirs, meeting.mine];
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode([role, ...nonces].join(':')));
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

const otherRole = () => (state.role === 'host' ? 'view' : 'host');

const isProof = async (proof) => !!proof && proof === (await proofFor(otherRole()));

function closeKnock() {
  if ($('knock').open) {
    $('knock').close();
  }
}

function openKnock() {
  const name = meeting.name || 'Someone';
  $('knockTitle').textContent =
    state.role === 'host' ? `${name} wants to join` : `${name} is in this room`;
  $('knockYes').firstChild.textContent = state.role === 'host' ? 'Let in' : 'Connect';
  meeting.asking = true;
  $('knock').showModal();
  $('knockTitle').focus();
  beep(880);
}

function startCall() {
  const { from, accepted, ready } = meeting;
  if (accepted && ready && (from !== state.peerId || !isLive(state.pc))) {
    return call(from);
  }
}

function accept() {
  meeting.accepted = true;
  state.trustedPeer = meeting.from;
  if (state.role === 'view') {
    signal('host', { ready: true });
  }
  return startCall();
}

function decide(known) {
  meeting.known = known;
  if (known) {
    return accept();
  }
  if (!isLive(state.pc)) {
    openKnock();
  } else if (state.role === 'host') {
    send({ t: 'kick', id: meeting.from, full: true });
  }
}

const newMeeting = (from, hello) => ({
  from,
  mine: randomText(SECRET_LENGTH),
  theirs: hello.nonce,
  name: typeof hello.name === 'string' ? hello.name.trim().slice(0, 28) : '',
  known: false,
  asking: false,
  decided: false,
  accepted: false,
  ready: false,
});

export function endMeeting() {
  meeting = null;
  state.trustedPeer = null;
  closeKnock();
}

export function greetHost() {
  endMeeting();
  state.hostGone = false;
  meeting = newMeeting(null, {});
  signal('host', { hello: { nonce: meeting.mine, name: myName() } });
}

async function onHello(from, hello) {
  if (!isSecret(hello.nonce)) {
    return;
  }
  freshIce();
  if (state.role === 'host') {
    endMeeting();
    meeting = newMeeting(from, hello);
    signal(from, {
      hello: { nonce: meeting.mine, name: myName(), proof: await proofFor('host') },
    });
  } else if (meeting && !meeting.from) {
    meeting = { ...newMeeting(from, hello), mine: meeting.mine };
    signal('host', { proof: await proofFor('view') });
    decide(await isProof(hello.proof));
  }
}

export async function onMeetingSignal(from, data) {
  if (data.hello && typeof data.hello === 'object') {
    await onHello(from, data.hello);
  } else if (state.role === 'host' && meeting && meeting.from === from) {
    if (typeof data.proof === 'string' && !meeting.decided) {
      meeting.decided = true;
      await decide(await isProof(data.proof));
    } else if (data.ready && !meeting.ready) {
      meeting.ready = true;
      await startCall();
    }
  }
}

export function onViewerLeft(id) {
  if (meeting && meeting.from === id) {
    endMeeting();
    if (!state.pc) {
      waitPartner();
    }
  }
}

function refuse() {
  if (state.role === 'host') {
    send({ t: 'kick', id: meeting.from });
    endMeeting();
    waitPartner();
  } else {
    leaveRoom();
    go('home', null);
  }
}

export function initKnock() {
  $('knockYes').onclick = () => {
    meeting.asking = false;
    $('knock').close();
    setWaiting('Waiting for your partner to let you in.');
    accept();
  };
  $('knockNo').onclick = () => {
    meeting.asking = false;
    $('knock').close();
    refuse();
  };
  $('knock').oncancel = (event) => event.preventDefault();
  $('knock').onclose = () => {
    if (meeting && meeting.asking && !$('knock').open) {
      openKnock();
    }
  };
}
