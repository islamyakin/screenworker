import { mediaKinds } from '../call/media.js';
import { $ } from '../core/dom.js';
import { state } from '../core/state.js';
import { tabStore } from '../core/storage.js';
import { listChat, restoreChat } from '../nobar/chat.js';
import { takeWatch, watchMsg } from '../nobar/watch.js';

const TOGGLES = ['mixBtn', 'stat', 'reactBtn', 'modeBtn', 'mirrorBtn', 'smirror'];

const isOn = {
  mixBtn: () => !$('mix').hidden,
  stat: () => !$('qinfo').hidden,
  reactBtn: () => !$('reacts').hidden,
  modeBtn: () => $('modeBtn').getAttribute('aria-pressed') === 'true',
  mirrorBtn: () => $('ft').classList.contains('mirror'),
  smirror: () => state.mirrored,
};

export function saveSession() {
  if (!state.roomCode) {
    return;
  }
  const { corner, main } = $('ft').dataset;
  tabStore.set(
    'session',
    JSON.stringify({
      code: state.roomCode,
      media: mediaKinds(),
      mediaTouched: state.mediaTouched,
      wasSharing: !!state.screenStream || state.wasSharing,
      lastCall: state.callStart ? { start: state.callStart, at: Date.now() } : state.lastCall,
      watch: watchMsg(false),
      reelTime: state.reelTime,
      chat: listChat(),
      toggles: TOGGLES.filter((id) => isOn[id]()),
      corner,
      main,
    }),
  );
}

export function resumeSession() {
  const [navigation] = performance.getEntriesByType('navigation');
  let saved = null;
  try {
    saved = JSON.parse(tabStore.get('session'));
  } catch {}
  tabStore.set('session', '');
  if (!saved || saved.code !== state.roomCode || navigation.type !== 'reload') {
    return [];
  }
  state.mediaTouched = saved.mediaTouched;
  state.wasSharing = saved.wasSharing;
  state.lastCall = saved.lastCall;
  takeWatch(saved.watch);
  state.reelTime = saved.reelTime;
  restoreChat(saved.chat);
  $('ft').dataset.corner = saved.corner;
  $('ft').dataset.main = saved.main;
  for (const id of TOGGLES) {
    if (isOn[id]() !== saved.toggles.includes(id)) {
      $(id).click();
    }
  }
  return saved.media;
}
