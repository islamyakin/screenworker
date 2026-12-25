import { $ } from './dom.js';
import { thumbnail } from './thumbnail.js';
import { state } from './state.js';
import { mediaKinds, resumeMedia } from '../call/media.js';
import { resumeInstall } from '../ui/install.js';
import { resumePrint, savePrint } from '../studio/shoot.js';

const LATE_CONTENT = ['wall', 'wallN', 'ggrid', 'gcount', 'gemptyT'];

const isOnScreen = (element) => {
  const { top, bottom } = element.getBoundingClientRect();
  return bottom > 0 && top < innerHeight;
};

function snapshot(id) {
  const element = $(id);
  const copy = element.cloneNode(true);
  const originals = element.querySelectorAll('img');
  copy.querySelectorAll('img').forEach((img, i) => {
    img.decoding = 'sync';
    img.src = isOnScreen(originals[i]) ? thumbnail(originals[i]) : '';
  });
  return copy.innerHTML;
}

export function saveView() {
  try {
    sessionStorage.view = JSON.stringify({
      url: location.href,
      top: scrollY,
      emptyHidden: $('gempty').hidden,
      installShown: !$('installRow').hidden,
      media: mediaKinds(),
      print: savePrint(),
      html: LATE_CONTENT.map(snapshot),
    });
  } catch {
    sessionStorage.removeItem('view');
  }
}

export function restoreView() {
  try {
    const saved = JSON.parse(sessionStorage.view);
    sessionStorage.removeItem('view');
    const [navigation] = performance.getEntriesByType('navigation');
    if (saved.url !== location.href || navigation.type !== 'reload') {
      return;
    }
    LATE_CONTENT.forEach((id, i) => {
      $(id).innerHTML = saved.html[i];
    });
    $('gempty').hidden = saved.emptyHidden;
    resumeInstall(saved.installShown);
    if (state.roomCode && state.view !== 'nobar') {
      resumeMedia(saved.media);
    }
    resumePrint(saved.print);
    scrollTo(0, saved.top);
  } catch {}
}
