import { currentTrack, reopenMedia } from './media.js';
import { setMixerSpeaker } from './mixer.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';

const PICKERS = {
  audio: { id: 'devMic', kind: 'audioinput', label: 'Microphone' },
  video: { id: 'devCam', kind: 'videoinput', label: 'Camera' },
  speaker: { id: 'devOut', kind: 'audiooutput', label: 'Speaker' },
};
const ALIASES = ['', 'default', 'communications'];
const canPickSpeaker = 'setSinkId' in HTMLMediaElement.prototype;
let found = [];

async function findDevices() {
  const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  found = all.filter((device) => !ALIASES.includes(device.deviceId));
}

const isConnected = (id) => found.some((device) => device.deviceId === id);

function applySpeaker() {
  const id = isConnected(state.devices.speaker) ? state.devices.speaker : '';
  if (canPickSpeaker) {
    for (const player of [$('sound'), $('filmSound'), $('filev')]) {
      player.setSinkId(id).catch(() => {});
    }
  }
  setMixerSpeaker(id);
}

function paintDevices() {
  for (const [key, { id, kind, label }] of Object.entries(PICKERS)) {
    const devices = found.filter((device) => device.kind === kind);
    $(id).replaceChildren(
      new Option('Default', ''),
      ...devices.map(
        (device, i) => new Option(device.label || `${label} ${i + 1}`, device.deviceId),
      ),
    );
    $(id).value = isConnected(state.devices[key]) ? state.devices[key] : '';
  }
  $('devNote').hidden = found.some((device) => device.label);
}

async function returnToChosen() {
  await refreshDevices();
  for (const kind of ['audio', 'video']) {
    const track = currentTrack(kind);
    const chosen = state.devices[kind];
    if (track && isConnected(chosen) && track.getSettings().deviceId !== chosen) {
      reopenMedia(kind);
    }
  }
}

export async function refreshDevices() {
  await findDevices();
  paintDevices();
  applySpeaker();
}

function pickDevice(key, id) {
  state.devices = { ...state.devices, [key]: id };
  store.set('devices', JSON.stringify(state.devices));
  if (key === 'speaker') {
    applySpeaker();
  } else {
    reopenMedia(key);
  }
}

export function initDevices() {
  const dialog = $('devices');
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
    $('devBtn').hidden = true;
    return;
  }
  $('devOutRow').hidden = !canPickSpeaker;
  $('devBtn').onclick = () => {
    refreshDevices();
    dialog.showModal();
  };
  $('devX').onclick = () => dialog.close();
  dialog.onclick = (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  };
  for (const [key, { id }] of Object.entries(PICKERS)) {
    $(id).onchange = () => pickDevice(key, $(id).value);
  }
  navigator.mediaDevices.addEventListener('devicechange', returnToChosen);
  refreshDevices();
}
