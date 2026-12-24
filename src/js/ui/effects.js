import { $ } from '../core/dom.js';

export function beep(hi) {
  try {
    const ac = shutter.ac || (shutter.ac = new AudioContext());
    const o = ac.createOscillator();
    const gain = ac.createGain();
    o.type = 'square';
    o.frequency.value = hi ? 1320 : 880;
    gain.gain.setValueAtTime(0.06, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.12);
    o.connect(gain).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + 0.13);
  } catch {}
}

export function flashIn(id) {
  const f = document.createElement('i');
  f.className = 'flash';
  f.addEventListener('animationend', () => f.remove());
  $(id).append(f);
}

export function shutter() {
  try {
    const ac = shutter.ac || (shutter.ac = new AudioContext());
    const n = ac.sampleRate * 0.08;
    const buf = ac.createBuffer(1, n, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
    }
    const src = ac.createBufferSource();
    const gain = ac.createGain();
    gain.gain.value = 0.35;
    src.buffer = buf;
    src.connect(gain).connect(ac.destination);
    src.start();
  } catch {}
}
