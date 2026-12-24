import { myStatus } from './partner.js';
import { applyParams } from './peer.js';
import { signalPartner } from './signaling.js';
import { PRESETS, TIERS } from '../config/media.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';

export const receiveTier = () =>
  state.receiveChoice === 'auto' ? TIERS[state.autoTier] : state.receiveChoice;

export const sendTier = () =>
  TIERS[
    Math.min(
      TIERS.indexOf(state.sendLimit),
      TIERS.includes(state.partner.q) ? TIERS.indexOf(state.partner.q) : TIERS.length - 1,
    )
  ];

export function autoQuality(x, hs) {
  if (state.receiveChoice !== 'auto') {
    return;
  }
  if (x.st === 'ok') {
    state.badSamples = 0;
    state.goodSamples++;
    const next = state.autoTier < TIERS.length - 1 && PRESETS[TIERS[state.autoTier + 1]];
    const roomy = next && hs && hs.bwe * 1000 > 1.2 * next.bitrate;
    if (next && (state.goodSamples >= 15 || (state.goodSamples >= 5 && roomy))) {
      state.goodSamples = 0;
      state.autoTier++;
      signalPartner({ me: myStatus() });
    }
    return;
  }
  state.goodSamples = 0;
  if (++state.badSamples < 2) {
    return;
  }
  state.badSamples = 0;
  const cur = Math.min(state.autoTier, hs ? TIERS.indexOf(hs.q) : TIERS.length - 1);
  if (cur > 0) {
    state.autoTier = cur - 1;
    signalPartner({ me: myStatus() });
  }
}

export function initQuality() {
  for (const [k, p] of Object.entries(PRESETS)) {
    $('q1').add(new Option(p.label, k));
  }
  for (const [k, p] of Object.entries(PRESETS)) {
    $('vq').add(new Option(p.label, k));
  }
  $('q1').value = state.sendLimit;
  $('q1').onchange = () => {
    state.sendLimit = $('q1').value;
    store.set('q', state.sendLimit);
    applyParams();
  };
  $('vq').value = state.receiveChoice;
  $('vq').onchange = () => {
    state.receiveChoice = $('vq').value;
    store.set('vq', state.receiveChoice);
    state.autoTier = TIERS.length - 1;
    state.badSamples = state.goodSamples = 0;
    signalPartner({ me: myStatus() });
  };
}
