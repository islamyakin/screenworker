import { sendToPeer } from '../call/data-channel.js';
import { state } from '../core/state.js';
import { REELS } from './cinema.js';
import { stopShare } from './screen-share.js';
import { renderStage } from './stage.js';
import { ytApply, ytPosition } from './youtube.js';

export function watchMsg(pick) {
  const y = state.watch.yt;
  return {
    src: state.watch.src,
    reel: state.watch.reel,
    playing: state.watch.playing,
    yt: y && { id: y.id, playing: y.playing, t: ytPosition(y) },
    pick,
  };
}

export function setWatch(w) {
  state.watch = w;
  if (state.screenStream) {
    stopShare();
  }
  renderStage();
  ytApply();
  sendToPeer({ watch: watchMsg(true) });
}

export function takeWatch(w) {
  const yt = w.src === 'yt' && w.yt && typeof w.yt.id === 'string' && /^[\w-]{11}$/.test(w.yt.id);
  const reel = Number.isInteger(w.reel) ? Math.abs(w.reel) % REELS.length : 0;
  if (reel !== state.watch.reel) {
    state.reelTime = 0;
  }
  state.watch = {
    src: yt ? 'yt' : 'cinema',
    reel,
    playing: w.playing !== false,
    yt: yt
      ? {
          id: w.yt.id,
          playing: !!w.yt.playing,
          t: Math.max(0, Number(w.yt.t) || 0),
          at: Date.now(),
        }
      : null,
  };
  if (w.pick === true && state.screenStream) {
    stopShare();
  }
  renderStage();
  ytApply();
}
