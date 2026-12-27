import { sendToPeer } from '../call/data-channel.js';
import { $ } from '../core/dom.js';
import { myName } from '../core/profile.js';
import { state } from '../core/state.js';
import { showBubble } from './fullscreen-chat.js';

let chatCount = 0;

export function addChat(text, mine, sys, saved = {}) {
  const el = document.createElement('div');
  const p = document.createElement('p');
  const name = saved.name || (mine ? myName() || 'You' : state.partner.name || 'Partner');
  el.className = 'cmsg' + (mine ? ' mine' : '') + (sys ? ' sys' : '');
  if (!sys) {
    const h = document.createElement('div');
    const n = document.createElement('b');
    const t = document.createElement('span');
    h.className = 'cm';
    n.textContent = name;
    t.textContent = saved.time || new Date().toTimeString().slice(0, 5);
    h.append(n, t);
    el.append(h);
    chatCount++;
  }
  if (!saved.time) {
    showBubble(text, sys ? '' : name, mine);
  }
  p.textContent = text;
  el.append(p);
  const list = $('clist');
  list.querySelector('.cempty').hidden = true;
  list.append(el);
  while (list.children.length > 201) {
    list.children[1].remove();
  }
  list.scrollTop = list.scrollHeight;
  $('chatN').textContent = chatCount + (chatCount === 1 ? ' message' : ' messages');
}

export const listChat = () =>
  [...$('clist').querySelectorAll('.cmsg:not(.sys)')].map((el) => ({
    text: el.querySelector('p').textContent,
    mine: el.classList.contains('mine'),
    name: el.querySelector('b').textContent,
    time: el.querySelector('span').textContent,
  }));

export function restoreChat(messages) {
  for (const message of messages) {
    addChat(message.text, message.mine, false, message);
  }
}

export function clearChat() {
  const list = $('clist');
  while (list.children.length > 1) {
    list.lastChild.remove();
  }
  list.firstElementChild.hidden = false;
  chatCount = 0;
  $('chatN').textContent = '0 messages';
}

export function initChat() {
  $('chatForm').onsubmit = (event) => {
    event.preventDefault();
    const text = $('chatIn').value.trim();
    if (!text) {
      return;
    }
    if (!state.dc || state.dc.readyState !== 'open') {
      return addChat(
        "Your partner isn't here yet. Messages send once you're together.",
        false,
        true,
      );
    }
    sendToPeer({ chat: text });
    addChat(text, true);
    $('chatIn').value = '';
  };
}
