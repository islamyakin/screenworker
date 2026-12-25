import { LAYOUTS } from '../config/studio.js';
import { $ } from '../core/dom.js';
import { go } from '../core/router.js';
import { state } from '../core/state.js';
import { idbResult, listPhotos, openPhotoStore } from './photo-store.js';

export async function savePhoto(blob, kind, caption, couple) {
  const id = Date.now();
  try {
    await idbResult((await openPhotoStore('readwrite')).add({ id, blob, kind, caption, couple }));
  } catch {
    return 0;
  }
  if (state.view === 'home') {
    paintWall();
  }
  if (state.view === 'gallery') {
    paintGallery();
  }
  return id;
}

let objectUrls = [];
let galleryFilter = 'all';
let latestSwap = 0;

async function swapPhotos(container, cards) {
  const swap = ++latestSwap;
  const current = container.querySelectorAll('img');
  const pending = cards.map((card, i) => {
    const img = card.querySelector('img');
    return current[i]?.naturalWidth ? img.decode().catch(() => {}) : null;
  });
  await Promise.all(pending);
  if (swap === latestSwap) {
    container.replaceChildren(...cards);
  }
}

function photoUrl(p) {
  const u = URL.createObjectURL(p.blob);
  objectUrls.push(u);
  return u;
}

function dropUrls() {
  objectUrls.forEach(URL.revokeObjectURL);
  objectUrls = [];
}

const kindName = (k) => (k === 'live' ? 'Live Photo' : LAYOUTS[k]?.[0] || 'Photo');

const photoMeta = (p) =>
  `${p.couple} · ${kindName(p.kind)} · ${new Date(p.id).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`;

export const photoFile = (p) =>
  `kino-${p.kind}-${new Date(p.id).toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;

const TRASH =
  '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v5M9.2 6.5v5"/></svg>';

export async function paintWall() {
  const all = await listPhotos().catch(() => []);
  if (state.view !== 'home') {
    return;
  }
  dropUrls();
  $('wallN').textContent = all.length
    ? `${all.length} photo${all.length > 1 ? 's' : ''} saved on this device.`
    : 'No photos yet. Take one in Duet Studio or press Live Photo in Duet Time.';
  await swapPhotos(
    $('wall'),
    all.slice(0, 4).map((p) => {
      const button = document.createElement('button');
      button.className = 'wpic';
      button.innerHTML =
        '<span class="ph"><img alt=""></span><span class="wcap"><b></b><span></span></span>';
      button.querySelector('img').src = photoUrl(p);
      button.querySelector('img').alt = p.caption;
      button.querySelector('b').textContent = p.caption;
      button.querySelector('.wcap span').textContent = p.couple;
      button.onclick = () => go('gallery');
      return button;
    }),
  );
}

export async function paintGallery() {
  if (!$('gtabs').childElementCount) {
    for (const k of ['all', ...Object.keys(LAYOUTS), 'live']) {
      const button = document.createElement('button');
      button.className = 'btn sm';
      button.dataset.k = k;
      button.textContent = k === 'all' ? 'All' : kindName(k);
      button.onclick = () => {
        galleryFilter = k;
        paintGallery();
      };
      $('gtabs').append(button);
    }
  }
  for (const button of $('gtabs').children) {
    button.setAttribute('aria-pressed', button.dataset.k === galleryFilter);
  }
  const all = await listPhotos().catch(() => []);
  if (state.view !== 'gallery') {
    return;
  }
  const shown = galleryFilter === 'all' ? all : all.filter((p) => p.kind === galleryFilter);
  $('gcount').textContent = `${shown.length} / ${all.length} photos`;
  $('gempty').hidden = shown.length > 0;
  $('gemptyT').textContent = all.length
    ? `No ${kindName(galleryFilter)} photos yet`
    : 'No photos yet';
  dropUrls();
  await swapPhotos($('ggrid'), shown.map(photoCard));
}

function photoCard(p) {
  const a = document.createElement('article');
  const url = photoUrl(p);
  a.className = 'gcard';
  a.innerHTML = `<button class="gshot"><img alt=""></button><div class="gtext"><div><h2></h2><p class="note"></p></div><div class="row"><a class="pri" download><span>Download PNG</span></a><button class="btn sq" aria-label="Delete photo">${TRASH}</button></div></div>`;
  a.querySelector('img').src = url;
  a.querySelector('img').alt = p.caption;
  a.querySelector('.gshot').ariaLabel = 'View full size: ' + p.caption;
  a.querySelector('h2').textContent = p.caption;
  a.querySelector('.note').textContent = photoMeta(p);
  Object.assign(a.querySelector('a'), { href: url, download: photoFile(p) });
  a.querySelector('.gshot').onclick = () => {
    $('lbImg').src = url;
    $('lbImg').alt = p.caption;
    $('lbCap').textContent = p.caption;
    $('lbMeta').textContent = photoMeta(p);
    Object.assign($('lbDl'), { href: url, download: photoFile(p) });
    $('lightbox').showModal();
  };
  a.querySelector('.btn.sq').onclick = async () => {
    if (!confirm('Delete this photo from this device?')) {
      return;
    }
    await idbResult((await openPhotoStore('readwrite')).delete(p.id)).catch(() => {});
    paintGallery();
  };
  return a;
}

export function initGallery() {
  $('lbX').onclick = () => $('lightbox').close();
  $('lightbox').onclick = (event) => {
    if (event.target === $('lightbox')) {
      $('lightbox').close();
    }
  };
}
