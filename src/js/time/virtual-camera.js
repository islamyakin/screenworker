import { $ } from '../core/dom.js';
import { formatDuration } from '../core/format.js';
import { mySprite, youSprite } from '../core/profile.js';
import { state } from '../core/state.js';
import { TONES, drawAvatar } from '../pixel/avatar.js';

let avatarFrame = 0;
let avatarDrawnAt = 0;

export const startAvatars = () => {
  if (!avatarFrame) {
    avatarFrame = requestAnimationFrame(drawAvatars);
  }
};

const AVATAR_FEEDS = {
  time: [
    ['fMe', 'novid', true],
    ['fYou', 'novid', false],
  ],
  nobar: [
    ['nMe', 'off', true],
    ['nYou', 'off', false],
  ],
};

function drawAvatars(now) {
  avatarFrame = 0;
  if (!state.roomCode || !AVATAR_FEEDS[state.view]) {
    return;
  }
  const feeds = AVATAR_FEEDS[state.view]
    .filter(([id, cls]) => $(id).classList.contains(cls))
    .map(([id, , me]) => [id, me ? mySprite() : youSprite()]);
  if (!feeds.length) {
    return;
  }
  avatarFrame = requestAnimationFrame(drawAvatars);
  if (avatarDrawnAt && now - avatarDrawnAt < 110) {
    return;
  }
  avatarDrawnAt = now;
  for (const [id, who] of feeds) {
    const canvas = $(id).querySelector('.ava');
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w) {
      continue;
    }
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    drawAvatar(
      canvas.getContext('2d'),
      0,
      0,
      w,
      h,
      who,
      now / 1000,
      TONES[who === 'b' ? 0 : 1],
      false,
    );
  }
  if (state.callStart) {
    $('rtimer').textContent = formatDuration(Date.now() - state.callStart);
  }
}
