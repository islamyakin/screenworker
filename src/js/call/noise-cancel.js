import { mixMic } from './mixer.js';
import { attach } from './peer.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';

const NOISE_CDN = 'https://cdn.jsdelivr.net/npm/@sapphi-red/web-noise-suppressor@0.4.2/dist';
const SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15,
  253, 98, 11,
]);
let noiseCancel = store.get('nc', '1') === '1';
let noiseContext = null;
let denoiserReady = null;

function loadDenoiser() {
  if (denoiserReady) {
    return denoiserReady;
  }
  denoiserReady = (async () => {
    const ctx = new AudioContext({ sampleRate: 48000 });
    const [wasm] = await Promise.all([
      fetch(
        `${NOISE_CDN}/${WebAssembly.validate(SIMD_PROBE) ? 'rnnoise_simd' : 'rnnoise'}.wasm`,
      ).then((r) => {
        if (!r.ok) {
          throw new Error('wasm');
        }
        return r.arrayBuffer();
      }),
      ctx.audioWorklet.addModule(`${NOISE_CDN}/rnnoise/workletProcessor.js`),
    ]);
    noiseContext = ctx;
    return wasm;
  })();
  denoiserReady.catch(() => {
    denoiserReady = null;
  });
  return denoiserReady;
}

export async function cleanMic(track) {
  dropNoiseChain();
  if (!track || !noiseCancel || !window.AudioWorkletNode) {
    return track;
  }
  try {
    const wasm = await loadDenoiser();
    if (noiseContext.state !== 'running') {
      await Promise.race([noiseContext.resume(), new Promise((r) => setTimeout(r, 500))]);
    }
    if (noiseContext.state !== 'running' || state.myMic !== track) {
      return track;
    }
    const src = noiseContext.createMediaStreamSource(new MediaStream([track]));
    const node = new AudioWorkletNode(noiseContext, '@sapphi-red/web-noise-suppressor/rnnoise', {
      processorOptions: { maxChannels: 1, wasmBinary: wasm },
    });
    const dst = noiseContext.createMediaStreamDestination();
    src.connect(node).connect(dst);
    state.noiseChain = { src, node, dst };
    return dst.stream.getAudioTracks()[0];
  } catch {
    return track;
  }
}

export function dropNoiseChain() {
  if (!state.noiseChain) {
    return;
  }
  const { src, node, dst } = state.noiseChain;
  state.noiseChain = null;
  src.disconnect();
  node.disconnect();
  node.port.postMessage('destroy');
  dst.stream.getTracks().forEach((t) => t.stop());
}

async function setNoiseCancel(on) {
  noiseCancel = on;
  store.set('nc', on ? '1' : '0');
  for (const button of document.querySelectorAll('.nc')) {
    button.setAttribute('aria-pressed', on);
  }
  if (!state.myMic) {
    return;
  }
  const t = state.myMic;
  state.outgoingMic = await mixMic(await cleanMic(t));
  if (state.myMic === t && state.pc) {
    await attach(state.pc);
  }
}

export function initNoiseCancel() {
  for (const button of document.querySelectorAll('.nc')) {
    button.setAttribute('aria-pressed', noiseCancel);
    button.hidden = !window.AudioWorkletNode;
    button.onclick = () => setNoiseCancel(!noiseCancel);
  }
}
