import { sendToPeer } from '../call/data-channel.js';
import { $ } from '../core/dom.js';
import { wait } from '../core/format.js';
import { state } from '../core/state.js';
import { beep, chime } from '../ui/effects.js';
import { playTogether } from './watch.js';

export const CUES = ['pause', 'count'];
const NOTE_MS = 6000;
let counting = false;
let noteTimer = 0;

function showNote(text) {
  clearTimeout(noteTimer);
  $('cueNote').textContent = text;
  $('cueNote').hidden = !text;
  noteTimer = setTimeout(() => ($('cueNote').hidden = true), NOTE_MS);
}

function pause(theirs) {
  const paused = playTogether(false, !theirs);
  if (theirs) {
    showNote(`${state.partner.name || 'Your partner'} asks for a pause`);
    chime();
  } else {
    showNote(paused ? 'Paused for both of you' : 'You asked for a pause');
  }
}

async function countDown(theirs) {
  const code = state.roomCode;
  counting = true;
  showNote('');
  playTogether(false, !theirs);
  $('cueCount').hidden = false;
  for (let left = 3; left > 0 && state.roomCode === code; left--) {
    $('cueCountN').textContent = left;
    beep(false);
    await wait(1000);
  }
  if (state.roomCode === code) {
    $('cueCountN').textContent = 'Play';
    beep(true);
    playTogether(true, !theirs);
    await wait(900);
  }
  $('cueCount').hidden = true;
  counting = false;
}

export function runCue(cue, theirs) {
  if (counting || !state.roomCode) {
    return;
  }
  if (!theirs) {
    sendToPeer({ cue });
  }
  if (cue === 'pause') {
    pause(theirs);
  } else {
    countDown(theirs);
  }
}

export function initCues() {
  for (const button of document.querySelectorAll('[data-cue]')) {
    button.onclick = () => runCue(button.dataset.cue, false);
  }
}
