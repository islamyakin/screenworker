import { $ } from '../core/dom.js';

const MAX_BUBBLES = 3;
const BASE_MS = 5000;
const PER_LETTER_MS = 50;

export const isTyping = () => document.activeElement === $('chatIn');

export function showBubble(text, name, mine) {
  const bubble = document.createElement('p');
  bubble.className = 'bubble' + (mine ? ' mine' : '');
  if (name) {
    const who = document.createElement('b');
    who.textContent = name;
    bubble.append(who);
  }
  bubble.append(text);
  $('bubbles').append(bubble);
  while ($('bubbles').children.length > MAX_BUBBLES) {
    $('bubbles').firstChild.remove();
  }
  setTimeout(() => bubble.remove(), BASE_MS + text.length * PER_LETTER_MS);
}

export function openChat(isOpen) {
  $('nobar').classList.toggle('chatting', isOpen);
  $('chatBtn').setAttribute('aria-expanded', isOpen);
  if (isOpen) {
    $('chatIn').focus();
  } else {
    $('chatIn').blur();
  }
}

export function initFullscreenChat() {
  const room = $('nobar');
  $('chatBtn').onclick = () => openChat(!room.classList.contains('chatting'));
  $('chatForm').addEventListener('submit', () => {
    if (room.classList.contains('immersive')) {
      $('chatIn').blur();
    }
  });
  addEventListener('keydown', (event) => {
    if (
      event.key === 'Enter' &&
      room.classList.contains('immersive') &&
      document.activeElement === document.body
    ) {
      event.preventDefault();
      openChat(true);
    }
  });
  new ResizeObserver(() => room.style.setProperty('--nb', $('nbar').offsetHeight + 'px')).observe(
    $('nbar'),
  );
}
