import { $ } from '../core/dom.js';
import { MOTIFS, motifSvg } from '../pixel/glyphs.js';

const CARDS = [
  {
    title: 'Nobar',
    desc: 'Share a tab, a video file or a YouTube link, and watch it at the same time.',
    bg: '#D873B3',
    fg: '#0A0A0A',
    motif: 'nobar',
    go: 'nobar',
  },
  {
    title: 'Duet Time',
    desc: 'A full screen video call, with reactions and Live Photo.',
    bg: '#0A0A0A',
    fg: '#22C98A',
    motif: 'duetTime',
    go: 'time',
  },
  {
    title: 'Duet Studio',
    desc: 'A photobooth that puts you both in the same picture.',
    bg: '#2370E8',
    fg: '#FFFFFF',
    motif: 'duet',
    go: 'studio',
  },
];

export function initCards() {
  for (const card of CARDS) {
    const link = document.createElement('a');
    link.className = 'mcard';
    link.href = '#' + card.go;
    link.dataset.go = card.go;
    link.innerHTML = `${motifSvg(MOTIFS[card.motif], card.fg)}<h3></h3><p></p><span class="arrow" aria-hidden="true">→</span>`;
    link.querySelector('svg').style.background = card.bg;
    link.querySelector('h3').textContent = card.title;
    link.querySelector('p').textContent = card.desc;
    $('cards').append(link);
  }
}
