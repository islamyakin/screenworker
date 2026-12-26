import { applyMix, reviveMixer } from '../call/mixer.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { placeTiles, showBar } from '../room/fullscreen.js';

const SLIDERS = { film: 'mixFilm', mic: 'mixMic', partner: 'mixPartner' };

let canSetVolume = true;

export function paintVolume() {
  const partnerShares = state.partner.share && !state.screenStream;
  const name = state.partner.name || 'Your partner';
  $('mixFilm').disabled = partnerShares && !canSetVolume;
  $('mixDuck').disabled = partnerShares;
  $('mixNote').textContent = !partnerShares
    ? 'When you share, this sets the film volume for both of you.'
    : canSetVolume
      ? `Film changes the volume for you only. ${name} is sharing, so they choose if it lowers while you talk.`
      : 'Use the volume buttons on this device to change the film volume.';
}

function changeMix(change) {
  state.mix = { ...state.mix, ...change };
  store.set('mix', JSON.stringify(state.mix));
  applyMix();
  reviveMixer();
  showBar();
}

export function takeFilmVolume(volume) {
  if (state.talking || Math.abs(volume - state.mix.film) < 0.02) {
    return;
  }
  $('mixFilm').value = volume * 100;
  changeMix({ film: volume });
}

export function initVolume() {
  for (const [key, id] of Object.entries(SLIDERS)) {
    const slider = $(id);
    slider.value = state.mix[key] * 100;
    slider.oninput = () => changeMix({ [key]: slider.value / 100 });
  }
  $('mixDuck').checked = state.mix.duck;
  $('mixDuck').onchange = () => changeMix({ duck: $('mixDuck').checked });
  $('filev').onvolumechange = () => takeFilmVolume($('filev').volume);
  $('mixBtn').onclick = () => {
    $('mix').hidden = !$('mix').hidden;
    $('mixBtn').setAttribute('aria-expanded', !$('mix').hidden);
    placeTiles();
  };
  addEventListener('pointerdown', reviveMixer);
  addEventListener('keydown', reviveMixer);
  applyMix();
  const probe = new Audio();
  probe.volume = 0.5;
  canSetVolume = probe.volume === 0.5;
  $('mixPartner').disabled = !canSetVolume;
}
