import { $ } from './dom.js';

const LATE_CONTENT = ['wall', 'wallN', 'ggrid', 'gcount', 'gemptyT'];

function thumbnail(img) {
  const { width, height, top, bottom } = img.getBoundingClientRect();
  if (!width || !img.naturalWidth || bottom < 0 || top > innerHeight) {
    return '';
  }
  const scale = Math.min(1, (2 * Math.max(img.offsetWidth, 1)) / img.naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return height ? canvas.toDataURL('image/jpeg', 0.85) : '';
}

function snapshot(id) {
  const element = $(id);
  const copy = element.cloneNode(true);
  const originals = element.querySelectorAll('img');
  copy.querySelectorAll('img').forEach((img, i) => {
    img.decoding = 'sync';
    img.src = thumbnail(originals[i]);
  });
  return copy.innerHTML;
}

export function saveView() {
  try {
    sessionStorage.view = JSON.stringify({
      url: location.href,
      top: scrollY,
      emptyHidden: $('gempty').hidden,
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
    scrollTo(0, saved.top);
  } catch {}
}
