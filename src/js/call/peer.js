import { preferCodecs, setRemote } from './codecs.js';
import { bindDataChannel } from './data-channel.js';
import { playSound } from './media.js';
import { myStatus } from './partner.js';
import { sendTier } from './quality.js';
import { freshIce, iceServers, reclaimRoom, signalPartner } from './signaling.js';
import {
  CAMERA_BPS,
  CAMERA_SHARING_BPS,
  CAMERA_SLOT,
  CAPTURE_MAX_HEIGHT,
  MIC_BPS,
  MIC_SLOT,
  PRESETS,
  SCREEN_AUDIO_BPS,
  SCREEN_AUDIO_SLOT,
  SCREEN_SLOT,
} from '../config/media.js';
import { $ } from '../core/dom.js';
import { blankPartner, state } from '../core/state.js';
import { greetHost } from '../room/knock.js';
import { setState, setWaiting, waitPartner } from '../room/status.js';

export const isLive = (peer) => !!peer && peer.connectionState === 'connected';

export const getTransceiver = (slot) => (state.pc ? state.pc.getTransceivers()[slot] : undefined);

export function closePeer() {
  if (state.pc) {
    state.pc.onconnectionstatechange = null;
    state.pc.close();
  }
  state.pc = null;
  state.dc = null;
  state.iceQueue = [];
  state.partnerStats = null;
  state.lastInbound = null;
  state.lagHistory = [];
  state.stallCount = 0;
}

function createPeer() {
  closePeer();
  const peer = (state.pc = new RTCPeerConnection({ iceServers }));
  peer.onicecandidate = (event) => {
    if (event.candidate) {
      signalPartner({ ice: event.candidate });
    }
  };
  peer.ontrack = () => bindRemote(peer);
  peer.ondatachannel = (event) => {
    if (state.pc === peer) {
      bindDataChannel(event.channel);
    }
  };
  peer.onconnectionstatechange = () => {
    if (state.pc !== peer) {
      return;
    }
    const status = peer.connectionState;
    if (status === 'connected') {
      setWaiting('');
      setState('Together', 'on');
    } else if (status === 'failed') {
      retry();
    } else if (status === 'disconnected') {
      setState('Connection unstable…', 'wait');
      setTimeout(() => {
        if (state.pc === peer && peer.connectionState === 'disconnected') {
          retry();
        }
      }, 4000);
    }
  };
  return peer;
}

export function partnerGone() {
  closePeer();
  state.partner = blankPartner();
  waitPartner();
}

export function retry() {
  if (state.role === 'host' && state.peerId) {
    call(state.peerId);
  } else if (state.role === 'view' && state.hostGone) {
    partnerGone();
    reclaimRoom();
  } else if (state.role === 'view' && state.trustedPeer) {
    signalPartner({ again: true });
  } else if (state.role === 'view') {
    partnerGone();
    greetHost();
  }
}

function bindRemote(peer) {
  if (peer !== state.pc || peer.bound || peer.getTransceivers().length < 4) {
    return;
  }
  peer.bound = true;
  const transceivers = peer.getTransceivers();
  const cam = new MediaStream([transceivers[CAMERA_SLOT].receiver.track]);
  $('ptile').srcObject = cam;
  $('pcam').srcObject = cam;
  $('tyou').srcObject = cam;
  $('sound').srcObject = new MediaStream([transceivers[MIC_SLOT].receiver.track]);
  $('filmSound').srcObject = new MediaStream([transceivers[SCREEN_AUDIO_SLOT].receiver.track]);
  playSound();
}

export async function attach(peer) {
  const tracks = [
    state.outgoingMic,
    state.myCam,
    state.screenStream && state.screenStream.getVideoTracks()[0],
    state.screenStream && (state.outgoingFilm || state.screenStream.getAudioTracks()[0]),
  ];
  await Promise.all(
    peer
      .getTransceivers()
      .map((transceiver, slot) =>
        transceiver.sender.replaceTrack(tracks[slot] || null).catch(() => {}),
      ),
  );
  await applyParams(peer);
}

function tuneEncoding(params, slot, track) {
  const encoding = params.encodings[0];
  const preset = PRESETS[sendTier()];
  const sharing = !!state.screenStream || state.partner.share;
  const priority =
    slot === SCREEN_SLOT ? 'medium' : slot === CAMERA_SLOT && sharing ? 'very-low' : 'high';
  encoding.priority = priority;
  encoding.networkPriority = priority;
  if (slot === SCREEN_SLOT) {
    const fileHeight = state.sharingFile && $('filev').videoHeight;
    const height = track.getSettings().height || fileHeight || 1080;
    encoding.maxBitrate = preset.bitrate;
    encoding.maxFramerate = preset.fps;
    encoding.scaleResolutionDownBy = Math.max(1, height / preset.maxH);
    params.degradationPreference = state.partner.auto
      ? 'maintain-framerate'
      : 'maintain-resolution';
  } else if (slot === CAMERA_SLOT) {
    encoding.maxBitrate = sharing ? CAMERA_SHARING_BPS : CAMERA_BPS;
    encoding.maxFramerate = sharing ? 15 : 24;
    encoding.scaleResolutionDownBy = sharing ? 2 : 1;
  } else {
    encoding.maxBitrate = slot === MIC_SLOT ? MIC_BPS : SCREEN_AUDIO_BPS;
  }
}

async function setSenderParams(sender, params) {
  try {
    await sender.setParameters(params);
  } catch {
    try {
      const fallback = sender.getParameters();
      fallback.encodings = params.encodings;
      await sender.setParameters(fallback);
    } catch (error) {
      console.warn('setParameters', error);
    }
  }
}

export async function applyParams(peer = state.pc) {
  if (!peer) {
    return;
  }
  const screenTrack = state.screenStream && state.screenStream.getVideoTracks()[0];
  if (screenTrack) {
    const max = PRESETS[sendTier()].fps;
    screenTrack
      .applyConstraints({ frameRate: { max }, height: { max: CAPTURE_MAX_HEIGHT } })
      .catch(() => {});
  }
  for (const [slot, { sender }] of peer.getTransceivers().entries()) {
    const params = sender.track && sender.getParameters();
    if (!params || !params.encodings || !params.encodings.length) {
      continue;
    }
    tuneEncoding(params, slot, sender.track);
    await setSenderParams(sender, params);
  }
}

export async function flushIce() {
  for (const candidate of state.iceQueue.splice(0)) {
    await state.pc.addIceCandidate(candidate).catch(() => {});
  }
}

export async function call(peerId) {
  state.peerId = peerId;
  await freshIce();
  if (state.peerId !== peerId) {
    return;
  }
  const peer = createPeer();
  for (const kind of ['audio', 'video', 'video', 'audio']) {
    peer.addTransceiver(kind, { direction: 'sendrecv' });
  }
  bindDataChannel(peer.createDataChannel('st'));
  await preferCodecs(peer);
  await attach(peer);
  await peer.setLocalDescription(await peer.createOffer());
  signalPartner({ sdp: peer.localDescription, bg: state.background, me: myStatus() });
  setState('Connecting to your partner…', 'wait');
}

export async function answer(offer) {
  await freshIce();
  const peer = createPeer();
  await setRemote(peer, offer.sdp);
  for (const transceiver of peer.getTransceivers()) {
    transceiver.direction = 'sendrecv';
  }
  await preferCodecs(peer);
  await attach(peer);
  await peer.setLocalDescription(await peer.createAnswer());
  await flushIce();
  signalPartner({ sdp: peer.localDescription, me: myStatus() });
}
