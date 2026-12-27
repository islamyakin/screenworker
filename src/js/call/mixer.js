import { cleanMic } from './noise-cancel.js';
import { attach, getTransceiver, isLive } from './peer.js';
import { voiceMeterMain } from './voice-meter.js';
import { MIC_SLOT } from '../config/media.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { ytVolume } from '../nobar/youtube.js';

const DUCK_LEVEL = 0.35;
const sources = {};
let graph = null;
let graphReady = null;
let micTrack = null;
let partnerTrack = null;
let speaker = '';

async function buildGraph() {
  const context = new AudioContext({ sampleRate: 48000 });
  const script = new Blob([`(${voiceMeterMain})(${DUCK_LEVEL})`], { type: 'text/javascript' });
  await context.audioWorklet.addModule(URL.createObjectURL(script));
  const gain = (value) => new GainNode(context, { gain: value });
  const voices = new GainNode(context, { channelCount: 1, channelCountMode: 'explicit' });
  const meter = new AudioWorkletNode(context, 'voice-meter', { outputChannelCount: [1] });
  const film = gain(1);
  const duck = gain(0);
  const speakers = gain(0);
  const mic = gain(1);
  const filmOut = context.createMediaStreamDestination();
  const micOut = context.createMediaStreamDestination();
  meter.port.onmessage = (event) => {
    state.talking = event.data;
    applyPlayers();
  };
  voices.connect(meter).connect(duck.gain);
  meter.connect(gain(0)).connect(context.destination);
  film.connect(duck).connect(filmOut);
  duck.connect(speakers).connect(context.destination);
  mic.connect(micOut);
  filmOut.stream.getAudioTracks()[0].contentHint = 'music';
  graph = { context, voices, film, speakers, mic, filmOut, micOut };
  applyMix();
  setMixerSpeaker(speaker);
}

export function setMixerSpeaker(id) {
  speaker = id;
  if (graph && graph.context.setSinkId) {
    graph.context.setSinkId(id).catch(() => {});
  }
}

const isRunning = () => !!graph && graph.context.state === 'running';

export async function startMixer() {
  graphReady = graphReady || buildGraph().catch(() => {});
  await graphReady;
  if (graph && !isRunning()) {
    await Promise.race([
      graph.context.resume().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 500)),
    ]);
  }
  return isRunning();
}

function plug(name, track, ...targets) {
  if (sources[name]) {
    sources[name].disconnect();
  }
  sources[name] = track && graph.context.createMediaStreamSource(new MediaStream([track]));
  for (const target of track ? targets : []) {
    sources[name].connect(target);
  }
}

export async function mixMic(track) {
  micTrack = track;
  if (!track) {
    plug('mic', null);
    return null;
  }
  if (!(await startMixer()) || micTrack !== track) {
    return track;
  }
  plug('mic', track, graph.mic, graph.voices);
  return graph.micOut.stream.getAudioTracks()[0];
}

export async function mixFilm(stream) {
  const track = stream && stream.getAudioTracks()[0];
  if (!track) {
    plug('film', null);
    return null;
  }
  if (!(await startMixer()) || state.screenStream !== stream) {
    return track;
  }
  plug('film', track, graph.film);
  graph.speakers.gain.value = track.getSettings().suppressLocalAudioPlayback === true ? 1 : 0;
  return graph.filmOut.stream.getAudioTracks()[0];
}

export async function listenPartner() {
  const wanted = isLive(state.pc) && (state.screenStream || state.stageMode === 'yt');
  const track = wanted ? getTransceiver(MIC_SLOT).receiver.track : null;
  if (track === partnerTrack) {
    return;
  }
  partnerTrack = track;
  if (!track) {
    plug('partner', null);
    return;
  }
  await startMixer();
  if (graph && partnerTrack === track) {
    plug('partner', track, graph.voices);
  }
}

function applyPlayers() {
  const volume = state.mix.film * (state.talking ? DUCK_LEVEL : 1);
  $('filev').volume = volume;
  ytVolume(volume);
}

export function applyMix() {
  $('sound').volume = state.mix.partner;
  $('filmSound').volume = state.mix.film;
  applyPlayers();
  if (!graph) {
    return;
  }
  graph.film.gain.value = state.mix.film;
  graph.mic.gain.value = state.mix.mic;
  graph.voices.gain.value = state.mix.duck ? 1 : 0;
}

export async function reviveMixer() {
  if (!graph || isRunning() || !(await startMixer())) {
    return;
  }
  const track = state.myMic;
  const mixed = await mixMic(await cleanMic(track));
  if (state.myMic === track) {
    state.outgoingMic = mixed;
  }
  state.outgoingFilm = await mixFilm(state.screenStream);
  if (state.pc) {
    await attach(state.pc);
  }
}
