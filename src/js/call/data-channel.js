import { pushHistory, showSenderStats } from './lag-stats.js';
import { state } from '../core/state.js';
import { isReceiverStats, isSecret, isSenderStats } from '../core/validate.js';
import { addChat } from '../nobar/chat.js';
import { CUES, runCue } from '../nobar/cues.js';
import { takeWatch, watchMsg } from '../nobar/watch.js';
import { sendPlan, takePlan } from '../plan/plan.js';
import { saveSecret, secretToShare } from '../room/knock.js';
import { takeBooth } from '../studio/booth.js';
import { shoot } from '../studio/shoot.js';
import { REACTS, showReact } from '../time/reactions.js';

export function bindDataChannel(ch) {
  state.dc = ch;
  ch.onmessage = (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (isSenderStats(message.hs)) {
      state.partnerStats = { ...message.hs, at: Date.now() };
    }
    if (state.screenStream && isReceiverStats(message.rx)) {
      pushHistory(message.rx);
      showSenderStats(message.rx);
    }
    if (typeof message.react === 'string' && REACTS.includes(message.react)) {
      showReact(message.react, true);
    }
    if (typeof message.chat === 'string' && message.chat.trim()) {
      addChat(message.chat.trim().slice(0, 240), false);
    }
    if (message.watch && typeof message.watch === 'object') {
      takeWatch(message.watch);
    }
    if (CUES.includes(message.cue)) {
      runCue(message.cue, true);
    }
    if (message.plan && typeof message.plan === 'object') {
      takePlan(message.plan);
    }
    if (message.booth && typeof message.booth === 'object') {
      takeBooth(message.booth);
    }
    if (state.role === 'view' && isSecret(message.pair)) {
      saveSecret(message.pair);
    }
    if (message.shutter === 1 && state.view === 'studio') {
      shoot(true);
    }
  };
  ch.onopen = () => {
    sendPlan();
    if (state.role === 'host') {
      sendToPeer({ pair: secretToShare() });
      sendToPeer({ watch: watchMsg(false) });
      sendToPeer({ booth: state.booth });
    }
  };
}

export const sendToPeer = (o) => {
  if (state.dc && state.dc.readyState === 'open') {
    state.dc.send(JSON.stringify(o));
  }
};
