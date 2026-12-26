import { applyMix, reviveMixer } from '../call/mixer.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { placeTiles, showBar } from '../room/fullscreen.js';

const SLIDERS = { film: 'mixFilm', mic: 'mixMic', partner: 'mixPartner' };

export function paintVolume() {
  const partnerShares = state.partner.share && !state.screenStream;
  $('mixFilm').disabled = $('mixDuck').disabled = partnerShares;
  $('mixNote').textContent = partnerShares
    ? `${state.partner.name || 'Your partner'} is sharing, so they set the film volume.`
    : 'When you share, this sets the film volume for both of you.';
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
  applyMix();
  $('mixPartner').disabled = Math.abs($('sound').volume - state.mix.partner) > 0.01;
}
