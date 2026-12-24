import { $ } from '../core/dom.js';
import { ROOM_RE, newRoomId, parseCode } from '../core/ids.js';
import { go } from '../core/router.js';
import { store } from '../core/storage.js';
import { DEMO, demo, setDemo } from './demo.js';

function joinFromHome(v) {
  const code = parseCode($('code').value);
  store.set('name', $('name').value.trim());
  $('homeErr').hidden = ROOM_RE.test(code);
  $('homeErr').textContent = 'The room code should be 4 to 40 letters, numbers or dashes.';
  if (ROOM_RE.test(code)) {
    go(v, code);
  }
}

let roomPick = 'time';

export function setRoomPick(v) {
  roomPick = v;
  for (const button of document.querySelectorAll('[data-room]')) {
    button.setAttribute('aria-checked', button.dataset.room === v);
  }
  $('goLbl').textContent = 'Start ' + DEMO[v].name;
}

export function initJoinForm() {
  $('name').value = store.get('name', '');
  $('name').onchange = () => store.set('name', $('name').value.trim());
  $('code').value = newRoomId();
  $('rnd').onclick = () => {
    $('code').value = newRoomId();
    $('homeErr').hidden = true;
  };
  for (const button of document.querySelectorAll('[data-room]')) {
    button.onclick = () => {
      setRoomPick(button.dataset.room);
      if (demo.scene !== button.dataset.room) {
        setDemo(button.dataset.room);
      }
    };
  }
  $('joinForm').onsubmit = (event) => {
    event.preventDefault();
    joinFromHome(roomPick);
  };
}
