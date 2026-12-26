import { sendToPeer } from '../call/data-channel.js';
import { applyMix } from '../call/mixer.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { takeFilmVolume } from './volume.js';
import { setWatch, watchMsg } from './watch.js';

let ytReady = false;
let ytQuietUntil = 0;
let ytVolumeQuietUntil = 0;
let ytHelloTimer = 0;
let ytPlayer = { state: -1, t: 0 };
const YOUTUBE_ORIGIN = 'https://www.youtube.com';

const ytId = (raw) => {
  try {
    const u = new URL(raw.trim());
    const h = u.hostname.replace(/^(www|m)\./, '');
    const id =
      h === 'youtu.be'
        ? u.pathname.split('/')[1]
        : h === 'youtube.com'
          ? u.pathname === '/watch'
            ? u.searchParams.get('v')
            : /^\/(embed|shorts|live)\//.test(u.pathname)
              ? u.pathname.split('/')[2]
              : ''
          : '';
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  } catch {
    return null;
  }
};

export const ytPosition = (y) => y.t + (y.playing ? (Date.now() - y.at) / 1000 : 0);

export function ytLoad(id) {
  const f = $('ytf');
  if (f.dataset.id === id) {
    return;
  }
  f.dataset.id = id;
  ytReady = false;
  ytPlayer = { state: -1, t: 0 };
  f.src = `${YOUTUBE_ORIGIN}/embed/${id}?enablejsapi=1&fs=0&playsinline=1&rel=0&origin=${encodeURIComponent(location.origin)}`;
}

export function ytUnload() {
  const f = $('ytf');
  if (!f.dataset.id) {
    return;
  }
  delete f.dataset.id;
  ytReady = false;
  f.removeAttribute('src');
}

const ytCommand = (func, args = []) => {
  const w = $('ytf').contentWindow;
  if (w) {
    w.postMessage(JSON.stringify({ event: 'command', func, args }), YOUTUBE_ORIGIN);
  }
};

export function ytVolume(volume) {
  if (ytReady) {
    ytVolumeQuietUntil = Date.now() + 1000;
    ytCommand('setVolume', [Math.round(volume * 100)]);
  }
}

export function ytApply() {
  if (!ytReady || state.stageMode !== 'yt' || !state.watch.yt) {
    return;
  }
  const y = state.watch.yt;
  const t = ytPosition(y);
  ytQuietUntil = Date.now() + 1500;
  if (Math.abs(ytPlayer.t - t) > 2) {
    ytCommand('seekTo', [t, true]);
  }
  ytCommand(y.playing ? 'playVideo' : 'pauseVideo');
}

function onYtState(st) {
  if (st === ytPlayer.state) {
    return;
  }
  ytPlayer.state = st;
  if ((st !== 1 && st !== 2) || Date.now() < ytQuietUntil || !state.watch.yt) {
    return;
  }
  state.watch.yt = { id: state.watch.yt.id, playing: st === 1, t: ytPlayer.t, at: Date.now() };
  sendToPeer({ watch: watchMsg(false) });
}

function onYtTime() {
  const y = state.watch.yt;
  if (
    !y ||
    Date.now() < ytQuietUntil ||
    ytPlayer.state < 1 ||
    Math.abs(ytPlayer.t - ytPosition(y)) <= 3
  ) {
    return;
  }
  state.watch.yt = { id: y.id, playing: ytPlayer.state !== 2, t: ytPlayer.t, at: Date.now() };
  sendToPeer({ watch: watchMsg(false) });
}

export function initYoutube() {
  $('ytf').addEventListener('load', () => {
    clearInterval(ytHelloTimer);
    let n = 0;
    const hello = () => {
      const w = $('ytf').contentWindow;
      if (ytReady || ++n > 20 || !w) {
        return clearInterval(ytHelloTimer);
      }
      w.postMessage(
        JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
        YOUTUBE_ORIGIN,
      );
    };
    hello();
    ytHelloTimer = setInterval(hello, 500);
  });
  addEventListener('message', (event) => {
    if (
      event.origin !== YOUTUBE_ORIGIN ||
      event.source !== $('ytf').contentWindow ||
      typeof event.data !== 'string'
    ) {
      return;
    }
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (message.event === 'onReady' && !ytReady) {
      ytReady = true;
      applyMix();
      ytApply();
    }
    const info = message.info;
    if (message.event === 'infoDelivery' && info && typeof info === 'object') {
      if (!ytReady) {
        ytReady = true;
        applyMix();
        ytApply();
      }
      if (typeof info.playerState === 'number') {
        onYtState(info.playerState);
      }
      if (typeof info.volume === 'number' && Date.now() > ytVolumeQuietUntil) {
        takeFilmVolume(info.volume / 100);
      }
      if (typeof info.currentTime === 'number') {
        ytPlayer.t = info.currentTime;
        onYtTime();
      }
    }
    if (message.event === 'onStateChange' && typeof info === 'number') {
      onYtState(info);
    }
  });
  $('ytBtn').onclick = () => {
    const f = $('ytForm');
    f.hidden = !f.hidden;
    $('ytBtn').setAttribute('aria-expanded', !f.hidden);
    if (!f.hidden) {
      $('ytUrl').focus();
    }
  };
  $('ytForm').onsubmit = (event) => {
    event.preventDefault();
    const id = ytId($('ytUrl').value);
    $('ytErr').hidden = !!id;
    if (!id) {
      $('ytErr').textContent = 'Paste a valid YouTube link (youtube.com/watch?v=… or youtu.be/…).';
      return;
    }
    $('ytForm').hidden = true;
    $('ytBtn').setAttribute('aria-expanded', 'false');
    $('ytUrl').value = '';
    setWatch({ ...state.watch, src: 'yt', yt: { id, playing: true, t: 0, at: Date.now() } });
  };
}
