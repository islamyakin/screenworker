import { TIERS } from '../config/media.js';
import { ROOM_TABS } from '../config/tabs.js';
import { store } from './storage.js';
import { cleanBooth, cleanDevices, cleanMix, isBackground } from './validate.js';

const savedJson = (key) => {
  try {
    return JSON.parse(store.get(key, ''));
  } catch {
    return null;
  }
};

export const blankPartner = () => ({
  cam: false,
  mic: false,
  share: false,
  q: null,
  auto: true,
  name: '',
});

export const state = {
  view: 'home',
  roomCode: null,
  signalRoom: null,
  role: null,
  hostGone: false,
  active: false,
  pc: null,
  peerId: null,
  trustedPeer: null,
  iceQueue: [],
  dc: null,
  myMic: null,
  myCam: null,
  screenStream: null,
  mediaTouched: false,
  mediaPending: [],
  wasSharing: false,
  waitText: '',
  outgoingMic: null,
  outgoingFilm: null,
  noiseChain: null,
  talking: false,
  partner: blankPartner(),
  background: isBackground(store.get('dbg')) ? store.get('dbg') : 'night',
  sendLimit: TIERS.includes(store.get('q')) ? store.get('q') : 'normal',
  receiveChoice: TIERS.includes(store.get('vq')) ? store.get('vq') : 'auto',
  autoTier: TIERS.length - 1,
  badSamples: 0,
  goodSamples: 0,
  lagHistory: [],
  lastInbound: null,
  partnerStats: null,
  stallCount: 0,
  watch: { src: 'cinema', reel: 0, playing: true, yt: null },
  stageMode: 'cinema',
  sharingFile: false,
  reelTime: 0,
  sceneOn: store.get('dscene', '1') === '1',
  sceneRequested: false,
  sceneFrames: 0,
  shots: null,
  shooting: false,
  mirrored: true,
  booth: cleanBooth(savedJson('booth')),
  mix: cleanMix(savedJson('mix')),
  devices: cleanDevices(savedJson('devices')),
  activeTab: ROOM_TABS.nobar,
  callStart: 0,
  lastCall: null,
  chimes: 0,
};
