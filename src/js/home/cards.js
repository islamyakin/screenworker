import { $ } from '../core/dom.js';
import { MOTIFS, motifSvg } from '../pixel/glyphs.js';

const CARDS = [
  {
    no: '01 · Video call',
    title: 'Duet Time',
    desc: 'Full screen like FaceTime, with a PiP camera, Split 50/50, quick reactions and Live Photo.',
    act: 'Open Duet Time',
    bg: '#0A0A0A',
    fg: '#22C98A',
    motif: 'duetTime',
    go: 'time',
  },
  {
    no: '02 · One frame',
    title: 'Duet Studio',
    desc: 'Two cameras in one frame on a background you pick, or cut out into the same scene.',
    act: 'Open Duet Studio',
    bg: '#2370E8',
    fg: '#22C98A',
    motif: 'duet',
    go: 'studio',
  },
  {
    no: '03 · Watch together',
    title: 'Nobar',
    desc: 'Share a screen and watch a film together while camera and mic stay on.',
    act: 'Open Nobar',
    bg: '#D873B3',
    fg: '#2370E8',
    motif: 'nobar',
    go: 'nobar',
  },
];

export function initCards() {
  for (const c of CARDS) {
    const button = document.createElement('a');
    button.className = 'mcard';
    button.href = '#' + c.go;
    button.dataset.go = c.go;
    button.innerHTML = `<div class="art" style="background:${c.bg}">${motifSvg(MOTIFS[c.motif], c.fg)}</div><div class="txt"><div><span class="no"></span><h3></h3><p></p></div><div class="act"><span></span><span aria-hidden="true">→</span></div></div>`;
    button.querySelector('.no').textContent = c.no;
    button.querySelector('h3').textContent = c.title;
    button.querySelector('p').textContent = c.desc;
    button.querySelector('.act span').textContent = c.act;
    $('cards').append(button);
  }
}
