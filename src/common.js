'use strict';
const ROOM_RE = /^[a-z0-9-]{4,40}$/;
const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
function rand(n, abc = 'abcdefghjkmnpqrstuvwxyz23456789') {
  return [...crypto.getRandomValues(new Uint8Array(n))].map((x) => abc[x % abc.length]).join('');
}
const newRoomId = () => rand(3) + '-' + rand(4);

const GLYPHS = {"0":[7,62,65,67,69,73,81,97,65,62],"2":[7,62,65,1,2,12,16,32,64,127],"K":[7,65,66,68,72,112,72,68,66,65],"I":[7,62,8,8,8,8,8,8,8,62],"N":[7,65,97,81,73,69,67,65,65,65],"O":[7,62,65,65,65,65,65,65,65,62],"/":[6,3,2,2,4,4,8,8,16,48],"B":[7,126,65,65,65,126,65,65,65,126],"A":[7,28,34,65,65,65,127,65,65,65],"R":[7,126,65,65,65,126,68,66,65,65],"D":[7,124,66,65,65,65,65,65,66,124],"U":[7,65,65,65,65,65,65,65,65,62],"E":[7,127,64,64,64,126,64,64,64,127],"T":[7,127,8,8,8,8,8,8,8,8],"M":[7,65,99,85,73,65,65,65,65,65]," ":[3,0,0,0,0,0,0,0,0,0]};
const MOTIFS = {"nobar":[0,511,257,353,369,377,369,353,257,511,40,124,0,198,297,198,0],"duetTime":[0,511,257,313,381,341,381,313,257,271,267,271,511,0,214,0,0],"duet":[0,495,297,297,495,0,198,495,511,511,254,124,56,16,257,130,68]};

function glyphCells(text) {
  const cells = [];
  let x0 = 0;
  [...text.toUpperCase()].forEach((ch, i, all) => {
    const [w, ...rows] = GLYPHS[ch] || GLYPHS[' '];
    rows.forEach((bits, y) => { for (let x = 0; x < w; x++) if (bits & (1 << (w - 1 - x))) cells.push([x0 + x, y]); });
    x0 += w + (i < all.length - 1 ? 1 : 0);
  });
  return { cells, w: x0, h: 9 };
}
const pixelPath = (cells, fill) => `<path fill="${fill}" d="${cells.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('')}"/>`;
function wordmark(text) {
  const { cells, w, h } = glyphCells(text);
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${pixelPath(cells, 'currentColor')}</svg>`;
}
function motifSvg(rows, fg) {
  const cells = [];
  rows.forEach((bits, y) => { for (let x = 0; x < 9; x++) if (bits & (1 << (8 - x))) cells.push([x, y]); });
  return `<svg viewBox="0 0 9 ${rows.length}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${pixelPath(cells, fg)}</svg>`;
}
for (const el of document.querySelectorAll('.wm')) el.innerHTML = wordmark(el.dataset.text || 'KINO');

const CARDS = [
  { no: '01 · Video call', title: 'Duet Time', desc: 'Full screen like FaceTime, with a PiP camera, Split 50/50, quick reactions and Live Photo.', act: 'Open Duet Time', bg: '#0A0A0A', fg: '#22C98A', motif: 'duetTime', go: 'time' },
  { no: '02 · One frame', title: 'Duet Studio', desc: 'Two cameras in one frame on a background you pick, or cut out into the same scene.', act: 'Open Duet Studio', bg: '#2370E8', fg: '#22C98A', motif: 'duet', go: 'studio' },
  { no: '03 · Watch together', title: 'Nobar', desc: 'Share a screen and watch a film together while camera and mic stay on.', act: 'Open Nobar', bg: '#D873B3', fg: '#2370E8', motif: 'nobar', go: 'nobar' },
];
for (const c of CARDS) {
  const b = document.createElement('a');
  b.className = 'mcard'; b.href = '#' + c.go; b.dataset.go = c.go;
  b.innerHTML = `<div class="art" style="background:${c.bg}">${motifSvg(MOTIFS[c.motif], c.fg)}</div><div class="txt"><div><span class="no"></span><h3></h3><p></p></div><div class="act"><span></span><span aria-hidden="true">→</span></div></div>`;
  b.querySelector('.no').textContent = c.no;
  b.querySelector('h3').textContent = c.title;
  b.querySelector('p').textContent = c.desc;
  b.querySelector('.act span').textContent = c.act;
  $('cards').append(b);
}

const motionOn = () => document.documentElement.classList.contains('motion-on');
const SPRITES = {
  b: ['000000000000000000000000', '000000002222222200000000', '000000222222222222000000', '000002222222222222200000', '000002222222222222200000', '000002221111111122200000', '000002211111111112200000', '000002111111111111200000', '000002113311113311200000', '000001112211112211100000', '000001111111111111100000', '000000111111111111000000', '000000111122221111000000', '000000011111111110000000', '000000001111111100000000', '000000000111111000000000', '000000444411114444000000', '000044444444444444440000', '000444444433334444444000', '004444444444444444444400', '004444444444444444444400', '004444444444444444444400', '004444444444444444444400'],
  a: ['000000000000000000000000', '000000022222222220000000', '000002222222222222200000', '000022222222222222220000', '000222222222222222222000', '000222211111111112222000', '000222111111111111222000', '000221111111111111122000', '000221112211112211122000', '000221113311113311122000', '000221155111111551122000', '000220111111111111022000', '000220111122221111022000', '000220011111111110022000', '000220001111111100022000', '000220000111111000022000', '000220444411114444022000', '000044444433334444440000', '000444444444444444444000', '004444444444444444444400', '004444444444444444444400', '004444444444444444444400', '004444444444444444444400'],
};
const SKIN = { b: ['#FFE0C8', '#22C98A'], a: ['#FFE5D2', '#F3ACF0'] };
const TONES = [['#2370E8', '#1B5AC0', '#164AA1'], ['#D873B3', '#C25B9C', '#A94986'], ['#2BA676', '#238F64', '#1B7A54'], ['#A98BF7', '#9575EA', '#7E5FD8'], ['#FF5A5A', '#E84B4B', '#C93C3C']];
const HEART = [0, 54, 127, 127, 127, 62, 28, 8, 0];
function drawHeart(g, x, y, k, color) {
  g.fillStyle = color;
  HEART.forEach((bits, r) => { for (let c = 0; c < 7; c++) if (bits & (1 << (6 - c))) g.fillRect(x + c * k, y + r * k, k, k); });
}
function drawAvatar(g, x, y, w, h, who, t, tone, smile) {
  const [main, band, floor] = tone, step = Math.max(8, Math.floor(Math.min(w, h) / 10)), fh = Math.floor(h * 0.18);
  g.fillStyle = main; g.fillRect(x, y, w, h);
  g.fillStyle = band;
  for (let gx = x; gx < x + w; gx += step * 2) g.fillRect(gx, y, step, h);
  g.fillStyle = '#0A0A0A'; g.fillRect(x, y + h - fh, w, 2);
  g.fillStyle = floor; g.fillRect(x, y + h - fh + 2, w, fh - 2);
  g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x + w * 0.02, y + h * 0.04, w * 0.22, h * 0.08);
  const sp = SPRITES[who], cell = Math.max(2, Math.floor(Math.min(w, h) * 0.78 / 24));
  const sway = Math.round(Math.sin(t * 1.4 + (who === 'a' ? 1.8 : 0))) * cell * 0.3;
  const ox = Math.floor(x + (w - cell * 24) / 2 + sway), oy = Math.floor(y + h - cell * sp.length - fh * 0.15);
  const blink = (t + (who === 'a' ? 2.1 : 0.5)) % 3.4 > 3.22;
  const pal = { 1: SKIN[who][0], 2: '#0A0A0A', 3: '#FFFFFF', 4: SKIN[who][1], 5: '#FF5A5A' };
  sp.forEach((row, r) => {
    for (let c = 0; c < 24; c++) {
      const ch = row[c];
      if (ch === '0') continue;
      let fill = pal[ch];
      if (blink && (r === 8 || r === 9) && (ch === '3' || ch === '2') && c >= 7 && c <= 16) fill = '#0A0A0A';
      if (smile && r === 12 && c >= 10 && c <= 13) fill = '#FFFFFF';
      g.fillStyle = fill;
      g.fillRect(ox + c * cell, oy + r * cell, cell, cell);
    }
  });
  const hk = Math.max(2, Math.floor(Math.min(w, h) / 96));
  drawHeart(g, x + w - hk * 7 - Math.max(8, w * 0.03), y + Math.max(8, h * 0.07) + Math.round(Math.sin(t * 2.8) * 3), hk, who === 'b' ? '#F3ACF0' : '#FFFFFF');
}
function tag(g, text, x, y, k) {
  g.font = `600 ${Math.round(13 * k)}px "Inter Tight",system-ui,sans-serif`;
  const w = g.measureText(text).width + 20 * k, h = 26 * k;
  g.fillStyle = '#0A0A0A'; g.fillRect(x, y, w, h);
  g.strokeStyle = '#FFFFFF'; g.lineWidth = Math.max(1, k); g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  g.fillStyle = '#FFFFFF'; g.textBaseline = 'middle'; g.fillText(text, x + 10 * k, y + h / 2 + 1);
}
const DEMO = {
  nobar: { name: 'Nobar', cap: 'Share a screen and watch together, with camera and mic.' },
  time: { name: 'Duet Time', cap: 'Full screen video call like FaceTime, with PiP and Live Photo.' },
  studio: { name: 'Duet Studio', cap: 'Two cameras in one frame on a background you pick.' },
};
const demo = { scene: 'time', tone: 0, smileUntil: 0, raf: 0, last: 0 };
function drawCity(g, W, H, t, k) {
  g.fillStyle = '#0A0A0A'; g.fillRect(0, 0, W, H);
  const u = Math.max(4, Math.round(W / 120));
  for (let i = 0; i < 26; i++) {
    const sx = ((i * 97) % 113) / 113 * W, sy = ((i * 53) % 37) / 37 * H * 0.45;
    if ((Math.floor(t * 2) + i) % 5) { g.fillStyle = i % 3 ? '#FFFFFF' : '#F3ACF0'; g.fillRect(Math.round(sx), Math.round(sy), u / 2, u / 2); }
  }
  g.fillStyle = '#F3ACF0';
  const mx = W * 0.72, my = H * 0.24, mr = Math.round(H * 0.09 / u) * u;
  for (let yy = -mr; yy <= mr; yy += u) for (let xx = -mr; xx <= mr; xx += u) if (xx * xx + yy * yy <= mr * mr) g.fillRect(mx + xx, my + yy, u, u);
  const ground = H * 0.66;
  [[0.02, 0.38, 0.1], [0.12, 0.3, 0.1], [0.22, 0.5, 0.09], [0.33, 0.58, 0.11], [0.46, 0.36, 0.08], [0.56, 0.44, 0.1], [0.68, 0.3, 0.09], [0.79, 0.52, 0.1], [0.9, 0.34, 0.1]].forEach(([bx, bh, bw], i) => {
    const x = Math.round(bx * W), w = Math.round(bw * W), h = Math.round(bh * H), y = Math.round(ground - h);
    g.fillStyle = i % 2 ? '#161616' : '#1F1F1F'; g.fillRect(x, y, w, h);
    g.fillStyle = i % 3 === 1 ? '#FFFFFF' : '#F3ACF0';
    for (let wy = y + u * 2; wy < ground - u * 2; wy += u * 4) for (let wx = x + u * 2; wx < x + w - u * 2; wx += u * 3) if ((wx + wy + i) % 7) g.fillRect(wx, wy, u * 1.4, u * 1.4);
  });
  g.fillStyle = '#2370E8'; g.fillRect(0, ground, W, u / 2);
  g.fillStyle = '#0d1b33'; g.fillRect(0, ground + u / 2, W, H - ground);
  const tw = W * 0.2, th = tw * 0.8, ty = H - th - H * 0.05;
  drawAvatar(g, W - tw * 2 - W * 0.05, ty, tw, th, 'b', t, TONES[demo.tone % TONES.length]);
  drawAvatar(g, W - tw - W * 0.03, ty, tw, th, 'a', t, TONES[(demo.tone + 1) % TONES.length]);
  tag(g, 'Rooftop night · 01', W * 0.03, H - 26 * k - H * 0.06, k);
}
function drawStudio(g, W, H, t, k, smile) {
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H);
  const fw = W * 0.62, fh = H * 0.86, fx = (W - fw) / 2, fy = (H - fh) / 2;
  g.fillStyle = '#F3ACF0'; g.fillRect(fx, fy, fw, fh);
  g.strokeStyle = '#0A0A0A'; g.lineWidth = 2; g.strokeRect(fx + 1, fy + 1, fw - 2, fh - 2);
  const L = glyphCells('KINO/DUET'), cell = Math.max(2, Math.floor(fw * 0.5 / L.w));
  g.fillStyle = '#0A0A0A';
  for (const [x, y] of L.cells) g.fillRect(fx + (fw - L.w * cell) / 2 + x * cell, fy + fh * 0.05 + y * cell, cell, cell);
  const pw = (fw - fw * 0.1) / 2, ph = fh * 0.62, py = fy + fh * 0.2;
  drawAvatar(g, fx + fw * 0.04, py, pw - fw * 0.01, ph, 'b', t, TONES[demo.tone % TONES.length], smile);
  drawAvatar(g, fx + fw * 0.05 + pw, py, pw - fw * 0.01, ph, 'a', t, TONES[(demo.tone + 1) % TONES.length], smile);
  g.fillStyle = '#0A0A0A';
  g.font = `600 ${Math.round(12 * k)}px "JetBrains Mono",ui-monospace,monospace`;
  g.textBaseline = 'alphabetic';
  g.fillText(new Date().toISOString().slice(0, 10).replace(/-/g, '.') + '  ALICE & BOB', fx + fw * 0.05, fy + fh * 0.95);
}
function drawDemo(now) {
  demo.raf = 0;
  const cv = $('demoCv'), W0 = cv.clientWidth;
  if (!W0 || $('home').hidden) return;
  const dpr = Math.min(devicePixelRatio || 1, 2), W = Math.round(W0 * dpr), H = Math.round(cv.clientHeight * dpr), k = W / 700;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext('2d'), t = (now || performance.now()) / 1000, smile = performance.now() < demo.smileUntil;
  g.imageSmoothingEnabled = false;
  if (demo.scene === 'nobar') drawCity(g, W, H, t, k);
  else if (demo.scene === 'studio') drawStudio(g, W, H, t, k, smile);
  else {
    drawAvatar(g, 0, 0, W, H, 'b', t, TONES[demo.tone % TONES.length], smile);
    const pw = W * 0.25, ph = H * 0.33, px = W - pw - W * 0.025, py = H - ph - H * 0.05;
    g.fillStyle = '#F3ACF0'; g.fillRect(px - 3 * dpr, py - 3 * dpr, pw + 6 * dpr, ph + 6 * dpr);
    drawAvatar(g, px, py, pw, ph, 'a', t, TONES[(demo.tone + 1) % TONES.length], smile);
    tag(g, 'Bob', W * 0.02, H * 0.04, k);
    tag(g, 'Alice', px + 6 * dpr, py + ph - 32 * k, k);
  }
  if (motionOn()) demo.raf = requestAnimationFrame(tickDemo);
}
function tickDemo(now) {
  demo.raf = 0;
  if (now - demo.last < 1000 / 12) { demo.raf = requestAnimationFrame(tickDemo); return; }
  demo.last = now;
  drawDemo(now);
}
function setDemo(scene) {
  demo.scene = scene;
  for (const b of document.querySelectorAll('[data-scene]')) b.setAttribute('aria-selected', b.dataset.scene === scene);
  $('demoName').textContent = DEMO[scene].name;
  $('demoCap').textContent = DEMO[scene].cap;
  $('dstage').classList.toggle('time', scene === 'time');
  setRoomPick(scene);
  redrawDemo();
}
function redrawDemo() { cancelAnimationFrame(demo.raf); demo.raf = 0; drawDemo(); }
function burst(x, y, n = 1) {
  const box = $('dfx'), colors = ['#F3ACF0', '#FF5A5A', '#FFFFFF', '#22C98A'];
  for (let i = 0; i < n; i++) {
    const el = document.createElement('i'), c = colors[(Math.random() * colors.length) | 0];
    el.className = 'ht';
    el.style.left = Math.min(95, Math.max(5, x + (i ? (Math.random() - 0.5) * 30 : 0))) + '%';
    el.style.top = Math.min(92, Math.max(15, y + (i ? (Math.random() - 0.5) * 20 : 0))) + '%';
    el.style.animationDelay = i * 90 + 'ms';
    el.innerHTML = `<svg viewBox="0 0 7 9" aria-hidden="true">${pixelPath(HEART.flatMap((bits, r) => [...Array(7).keys()].filter((c2) => bits & (1 << (6 - c2))).map((c2) => [c2, r])), c)}</svg>`;
    el.addEventListener('animationend', () => el.remove());
    box.append(el);
  }
}
function snap() {
  const f = document.createElement('i');
  f.className = 'flash';
  f.addEventListener('animationend', () => f.remove());
  $('dfx').append(f);
  demo.smileUntil = performance.now() + 1600;
  redrawDemo();
  setTimeout(redrawDemo, 1650);
}
for (const b of document.querySelectorAll('[data-scene]')) b.onclick = () => setDemo(b.dataset.scene);
$('dstage').onclick = (e) => {
  const r = $('dstage').getBoundingClientRect();
  burst(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100, 3);
};
$('dLove').onclick = () => burst(30 + Math.random() * 40, 70, 6);
$('dSnap').onclick = snap;
$('dScene').onclick = () => { demo.tone++; redrawDemo(); };
new ResizeObserver(() => redrawDemo()).observe($('demoCv'));
for (let i = 0; i < 14; i++) {
  const el = document.createElement('i');
  el.className = 'tw';
  el.style.left = ((i * 37) % 97) + '%';
  el.style.top = ((i * 61) % 89) + '%';
  el.style.animationDelay = (i % 7) * 0.35 + 's';
  $('hwrap').prepend(el);
}

const trail = { dots: [], raf: 0, last: 0 };
function drawTrail(now) {
  const cv = $('trail'), g = cv.getContext('2d');
  trail.raf = 0;
  g.clearRect(0, 0, cv.width, cv.height);
  trail.dots = trail.dots.filter((d) => now - d.t < 420);
  for (const d of trail.dots) {
    g.globalAlpha = 1 - Math.floor(((now - d.t) / 420) * 4) / 4;
    g.fillStyle = d.c;
    g.fillRect(d.x, d.y, 10, 10);
  }
  g.globalAlpha = 1;
  if (trail.dots.length) trail.raf = requestAnimationFrame(drawTrail);
}
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || !motionOn() || document.fullscreenElement) return;
  const now = performance.now();
  if (now - trail.last < 32) return;
  trail.last = now;
  const cv = $('trail');
  if (cv.width !== innerWidth || cv.height !== innerHeight) { cv.width = innerWidth; cv.height = innerHeight; }
  const colors = ['#2370E8', '#D873B3', '#2BA676', '#A98BF7', '#FF5A5A', '#22C98A'];
  trail.dots.push({ x: Math.floor(e.clientX / 10) * 10, y: Math.floor(e.clientY / 10) * 10, c: colors[trail.dots.length % colors.length], t: now });
  if (trail.dots.length > 18) trail.dots.shift();
  if (!trail.raf) trail.raf = requestAnimationFrame(drawTrail);
}, { passive: true });

function paintMotion() {
  $('motionBtn').textContent = `(Pixel animation: ${motionOn() ? 'On' : 'Off'})`;
  $('motionBtn').setAttribute('aria-pressed', motionOn());
}
$('motionBtn').onclick = () => {
  document.documentElement.classList.toggle('motion-on');
  store.set('motion', motionOn() ? '1' : '0');
  paintMotion();
  redrawDemo();
};

const isLight = () => document.documentElement.dataset.theme === 'light';
let view = 'home';
function paintTheme() {
  const b = document.querySelector('.theme'), light = isLight() && view === 'home';
  b.ariaLabel = isLight() ? 'Switch to dark mode' : 'Switch to light mode';
  $('home').dataset.surface = isLight() ? 'sodium' : 'ink';
  $('top').dataset.surface = light ? 'sodium' : 'ink';
  document.querySelector('meta[name=theme-color]').content = light ? '#F3ACF0' : '#0A0A0A';
}
document.querySelector('.theme').onclick = () => {
  document.documentElement.dataset.theme = isLight() ? 'dark' : 'light';
  store.set('theme', document.documentElement.dataset.theme);
  paintTheme();
};

const VIEWS = ['home', 'nobar', 'time', 'studio', 'gallery'];
const PAGES = ['home', 'gallery'];
const urlCode = () => { const q = new URLSearchParams(location.search); return (q.get('d') || q.get('r') || '').toLowerCase(); };
function go(v, code = roomCode) {
  if (!PAGES.includes(v) && !code) code = newRoomId();
  const url = code ? `/?d=${code}#${v}` : v === 'gallery' ? '/#gallery' : '/';
  if (location.pathname + location.search + location.hash !== url) history.pushState(null, '', url);
  route();
}
function route() {
  let code = urlCode();
  if (code && !ROOM_RE.test(code)) code = '';
  const q = new URLSearchParams(location.search);
  if (q.has('r') || (q.has('d') && !code)) history.replaceState(null, '', code ? `/?d=${code}${location.hash}` : '/');
  if (code !== (roomCode || '')) {
    if (roomCode) leaveRoom();
    if (code) enterRoom(code);
  }
  let v = location.hash.slice(1);
  if (!VIEWS.includes(v) || (!code && !PAGES.includes(v))) v = code ? 'nobar' : 'home';
  showView(v);
}
function showView(v) {
  const changed = v !== view;
  view = v;
  $('home').hidden = v !== 'home';
  $('room').hidden = PAGES.includes(v);
  $('gallery').hidden = v !== 'gallery';
  if (v !== 'gallery' && $('lightbox').open) $('lightbox').close();
  for (const a of document.querySelectorAll('.nav a, #drawer a')) {
    if (a.dataset.go === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  $('roomBtn').firstChild.textContent = roomCode ? 'Room ' + roomCode.toUpperCase() : 'Join room';
  closeDrawer();
  paintTheme();
  onRoomView(v);
  if (v === 'home') { redrawDemo(); paintWall(); }
  if (v === 'gallery') paintGallery();
  if (changed) scrollTo(0, 0);
}
for (const a of document.querySelectorAll('[data-go]')) {
  a.addEventListener('click', (e) => { e.preventDefault(); go(a.dataset.go); });
}
addEventListener('popstate', route);
$('roomBtn').onclick = () => {
  if (roomCode) return PAGES.includes(view) ? go('nobar') : openInvite();
  go('home');
  $('code').focus();
};
async function copyText(el, text, done) {
  el.dataset.label ||= el.textContent;
  try { await navigator.clipboard.writeText(text); } catch { prompt('Copy this', text); return; }
  el.textContent = done;
  clearTimeout(el.timer);
  el.timer = setTimeout(() => { el.textContent = el.dataset.label; }, 1500);
}

let photoDb = null;
const idbDone = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function photos(mode) {
  if (!photoDb) {
    const r = indexedDB.open('kino', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' });
    photoDb = idbDone(r);
  }
  return (await photoDb).transaction('photos', mode).objectStore('photos');
}
async function savePhoto(blob, kind, caption, couple) {
  try { await idbDone((await photos('readwrite')).add({ id: Date.now(), blob, kind, caption, couple })); } catch { return false; }
  if (view === 'home') paintWall();
  if (view === 'gallery') paintGallery();
  return true;
}
const listPhotos = async () => (await idbDone((await photos('readonly')).getAll())).reverse();
let urls = [], gFilter = 'all';
function photoUrl(p) { const u = URL.createObjectURL(p.blob); urls.push(u); return u; }
function dropUrls() { urls.forEach(URL.revokeObjectURL); urls = []; }
const kindName = (k) => (k === 'live' ? 'Live Photo' : LAYOUTS[k]?.[0] || 'Photo');
const photoMeta = (p) => `${p.couple} · ${kindName(p.kind)} · ${new Date(p.id).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
const photoFile = (p) => `kino-${p.kind}-${new Date(p.id).toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
const TRASH = '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v5M9.2 6.5v5"/></svg>';
async function paintWall() {
  const all = await listPhotos().catch(() => []);
  if (view !== 'home') return;
  dropUrls();
  $('wallN').textContent = all.length ? `${all.length} photo${all.length > 1 ? 's' : ''} saved on this device.` : 'No photos yet. Take one in Duet Studio or press Live Photo in Duet Time.';
  $('wall').replaceChildren(...all.slice(0, 4).map((p) => {
    const b = document.createElement('button');
    b.className = 'wpic';
    b.innerHTML = '<span class="ph"><img alt=""></span><span class="wcap"><b></b><span></span></span>';
    b.querySelector('img').src = photoUrl(p);
    b.querySelector('img').alt = p.caption;
    b.querySelector('b').textContent = p.caption;
    b.querySelector('.wcap span').textContent = p.couple;
    b.onclick = () => go('gallery');
    return b;
  }));
}
async function paintGallery() {
  const all = await listPhotos().catch(() => []);
  if (view !== 'gallery') return;
  if (!$('gtabs').childElementCount) {
    for (const k of ['all', ...Object.keys(LAYOUTS), 'live']) {
      const b = document.createElement('button');
      b.className = 'btn sm';
      b.dataset.k = k;
      b.textContent = k === 'all' ? 'All' : kindName(k);
      b.onclick = () => { gFilter = k; paintGallery(); };
      $('gtabs').append(b);
    }
  }
  for (const b of $('gtabs').children) b.setAttribute('aria-pressed', b.dataset.k === gFilter);
  const shown = gFilter === 'all' ? all : all.filter((p) => p.kind === gFilter);
  $('gcount').textContent = `${shown.length} / ${all.length} photos`;
  $('gempty').hidden = shown.length > 0;
  $('gemptyT').textContent = all.length ? `No ${kindName(gFilter)} photos yet` : 'No photos yet';
  dropUrls();
  $('ggrid').replaceChildren(...shown.map(photoCard));
}
function photoCard(p) {
  const a = document.createElement('article'), url = photoUrl(p);
  a.className = 'gcard';
  a.innerHTML = `<button class="gshot"><img alt=""></button><div class="gtext"><div><h2></h2><p class="note"></p></div><div class="row"><a class="pri" download><span>Download PNG</span></a><button class="btn sq" aria-label="Delete photo">${TRASH}</button></div></div>`;
  a.querySelector('img').src = url;
  a.querySelector('img').alt = p.caption;
  a.querySelector('.gshot').ariaLabel = 'View full size: ' + p.caption;
  a.querySelector('h2').textContent = p.caption;
  a.querySelector('.note').textContent = photoMeta(p);
  Object.assign(a.querySelector('a'), { href: url, download: photoFile(p) });
  a.querySelector('.gshot').onclick = () => {
    $('lbImg').src = url; $('lbImg').alt = p.caption;
    $('lbCap').textContent = p.caption; $('lbMeta').textContent = photoMeta(p);
    Object.assign($('lbDl'), { href: url, download: photoFile(p) });
    $('lightbox').showModal();
  };
  a.querySelector('.btn.sq').onclick = async () => {
    if (!confirm('Delete this photo from this device?')) return;
    await idbDone((await photos('readwrite')).delete(p.id)).catch(() => {});
    paintGallery();
  };
  return a;
}
$('lbX').onclick = () => $('lightbox').close();
$('lightbox').onclick = (e) => { if (e.target === $('lightbox')) $('lightbox').close(); };

function closeDrawer() { $('drawer').hidden = true; $('burger').setAttribute('aria-expanded', 'false'); }
$('burger').onclick = () => { $('drawer').hidden = false; $('burger').setAttribute('aria-expanded', 'true'); };
$('drawerX').onclick = closeDrawer;
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

function parseCode(input) {
  let v = input.trim();
  try { const q = new URL(v).searchParams; v = q.get('d') || q.get('r') || v; } catch {}
  return v.toLowerCase();
}
$('name').value = store.get('name', '');
$('name').onchange = () => store.set('name', $('name').value.trim());
$('code').value = newRoomId();
$('rnd').onclick = () => { $('code').value = newRoomId(); $('homeErr').hidden = true; };
function joinFromHome(v) {
  const code = parseCode($('code').value);
  store.set('name', $('name').value.trim());
  $('homeErr').hidden = ROOM_RE.test(code);
  $('homeErr').textContent = 'The room code should be 4 to 40 letters, numbers or dashes.';
  if (ROOM_RE.test(code)) go(v, code);
}
let roomPick = 'time';
function setRoomPick(v) {
  roomPick = v;
  for (const b of document.querySelectorAll('[data-room]')) b.setAttribute('aria-checked', b.dataset.room === v);
  $('goLbl').textContent = 'Start ' + DEMO[v].name;
}
for (const b of document.querySelectorAll('[data-room]')) b.onclick = () => { setRoomPick(b.dataset.room); if (demo.scene !== b.dataset.room) setDemo(b.dataset.room); };
$('joinForm').onsubmit = (e) => { e.preventDefault(); joinFromHome(roomPick); };

let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; $('installRow').hidden = false; });
addEventListener('appinstalled', () => { $('installRow').hidden = true; });
$('installBtn').onclick = async () => {
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  $('installRow').hidden = true;
};
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIos = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
$('iosInstall').hidden = !isIos || isStandalone;

paintMotion();
setDemo('time');
addEventListener('DOMContentLoaded', route);
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
