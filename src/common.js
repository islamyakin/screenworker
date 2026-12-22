'use strict';
const PRESETS = {
  text: {
    hemat:  { label: 'Saver · ~150 kbps', bitrate: 150e3, fps: 5,  maxH: 720 },
    normal: { label: 'Normal · ~400 kbps', bitrate: 400e3, fps: 10, maxH: 1080 },
    jernih: { label: 'Sharp · ~1 Mbps',  bitrate: 1e6,   fps: 15, maxH: 1080 },
    mulus:  { label: 'Smooth · 30 fps · ~1.5 Mbps', bitrate: 1.5e6, fps: 30, maxH: 1080 },
  },
  motion: {
    hemat:  { label: 'Saver · 480p · ~500 kbps',  bitrate: 500e3, fps: 24, maxH: 480 },
    normal: { label: 'Normal · 720p · ~1.2 Mbps', bitrate: 1.2e6, fps: 30, maxH: 720 },
    jernih: { label: 'Sharp · 1080p · ~2.5 Mbps', bitrate: 2.5e6, fps: 30, maxH: 1080 },
    mulus:  { label: 'Smooth · 1080p60 · ~4 Mbps',  bitrate: 4e6,   fps: 60, maxH: 1080 },
  },
};
const TIERS = ['hemat', 'normal', 'jernih', 'mulus'];
const TIER_LABEL = { hemat: 'Saver', normal: 'Normal', jernih: 'Sharp', mulus: 'Smooth' };
const AUDIO_BPS = { text: 32000, motion: 64000 };
const CAM_BPS = 150e3, MIC_BPS = 32000;
const MIC_CONSTRAINTS = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
const CAM_CONSTRAINTS = { video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { max: 15 }, facingMode: 'user' } };

const START_KBPS_MAX = 1500;
const STAT_MS = 2000;
const HIST_N = 60;
const LAG = {
  ok:       { color: '#12b76a', label: 'Smooth playback' },
  kirim:    { color: '#fa8900', label: 'Lag at sender' },
  terima:   { color: '#e5484d', label: 'Lag at receiver' },
  jaringan: { color: '#8a8a8a', label: 'Network, side unknown' },
};

const ROOM_RE = /^[a-z0-9-]{4,40}$/;
const TILE_M = 10;

const $ = (id) => document.getElementById(id);
const show = (id) => { for (const s of ['home', 'host', 'view']) if ($(s)) $(s).hidden = s !== id; };
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
function rand(n, abc = 'abcdefghjkmnpqrstuvwxyz23456789') {
  return [...crypto.getRandomValues(new Uint8Array(n))].map((x) => abc[x % abc.length]).join('');
}
const newRoomId = () => rand(3) + '-' + rand(4);
const fmtNum = (n, digits = 0) => n.toFixed(digits);
const fmtKbps = (k) => (k >= 1000 ? fmtNum(k / 1000, 1) + ' Mbps' : Math.round(k) + ' kbps');
const lagColor = (st) => (st === 'ok' ? '' : LAG[st].color);
const isLive = (pc) => !!pc && pc.connectionState === 'connected';
const isActivePair = (r) => r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded';
const childByKey = (box, key) => [...box.children].find((e) => e.dataset.k === key);
const transceiverByMid = (pc, mid) => (pc ? pc.getTransceivers().find((t) => t.mid === mid) : undefined);

const page = { onMessage() {}, onReconnecting() {}, onMediaChange() {}, cam: CAM_CONSTRAINTS };

let ws = null, wsRetry = 0, active = false, role = null, room = null;
let msgQ = Promise.resolve();
let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
const cfgReady = fetch('/config').then((r) => r.json()).then((c) => { iceServers = c.iceServers; }).catch(() => {});

function connect(onOpen) {
  const sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws = sock;
  sock.onopen = () => { wsRetry = 0; onOpen(); };
  sock.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    msgQ = msgQ.then(() => page.onMessage(m)).catch((err) => console.warn(err));
  };
  sock.onclose = () => {
    if (!active || ws !== sock) return;
    page.onReconnecting();
    setTimeout(() => { if (active && ws === sock) connect(onOpen); }, Math.min(8000, 500 * 2 ** wsRetry++));
  };
}
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
const signal = (to, data) => send({ t: 'signal', to, data });
function closeWs() {
  if (!ws) return;
  const s = ws;
  ws = null; s.onclose = null;
  try { s.close(); } catch {}
}

let myMic = null, myCam = null, soundOn = false;

async function toggleMedia(kind) {
  const isMic = kind === 'audio', cur = isMic ? myMic : myCam;
  let track = null;
  if (cur) cur.stop();
  else {
    try { track = (await navigator.mediaDevices.getUserMedia(isMic ? MIC_CONSTRAINTS : page.cam)).getTracks()[0]; }
    catch { alert(`Can't use the ${isMic ? 'mic' : 'camera'}. Check the ${isMic ? 'mic' : 'camera'} permission in your browser.`); return; }
    if (isMic) unmuteAll();
  }
  if (isMic) myMic = track; else myCam = track;
  page.onMediaChange();
}
function stopMedia() {
  for (const t of [myMic, myCam]) if (t) t.stop();
  myMic = myCam = null;
}
function unmuteAll() {
  soundOn = true;
  for (const v of document.querySelectorAll('#remote, .tile:not(.self) video')) { v.muted = false; v.play().catch(() => {}); }
  if ($('unmute')) $('unmute').hidden = true;
}
function updateMediaButtons() {
  for (const b of document.querySelectorAll('button.media')) b.classList.toggle('primary', !!(b.dataset.k === 'audio' ? myMic : myCam));
}

function renderTiles(box, list) {
  updateMediaButtons();
  const shown = list.filter((it) => it.a || it.v);
  for (const it of shown) updateTile(childByKey(box, it.key) || box.appendChild(newTile(it.key)), it);
  for (const el of [...box.children]) {
    if (!shown.some((it) => it.key === el.dataset.k)) { el.firstChild.srcObject = null; el.remove(); }
  }
}
function newTile(key) {
  const el = document.createElement('div'), v = document.createElement('video');
  el.className = 'tile'; el.dataset.k = key;
  v.playsInline = true; v.autoplay = true;
  el.append(v, document.createElement('span'));
  return el;
}
function updateTile(el, it) {
  const v = el.firstChild, tracks = [it.a, it.v].filter(Boolean);
  const cur = v.srcObject ? v.srcObject.getTracks() : [];
  v.muted = !!it.self || !soundOn;
  if (tracks.length !== cur.length || tracks.some((t) => !cur.includes(t))) { v.srcObject = new MediaStream(tracks); v.play().catch(() => {}); }
  el.classList.toggle('nocam', !it.v);
  el.classList.toggle('self', !!it.self);
  el.lastChild.textContent = it.label + (it.a || it.self ? '' : ' · mic off');
}
const selfTile = () => (myCam ? [{ key: 'me', label: 'You', v: myCam, self: true }] : []);

function classify(v, h) {
  const slow = 0.8 * 1000 / ((h && h.tfps) || 30);
  if (v.stall) return { st: 'terima', why: 'Lag at receiver: video froze on this device, recovering automatically' };
  if (h && (h.lim === 'cpu' || h.enc > slow)) return { st: 'kirim', why: 'Lag at sender: the host\'s laptop can\'t keep up encoding video' };
  if (v.dec > slow) return { st: 'terima', why: 'Lag at receiver: this device is slow decoding video' };
  if (v.loss > 3 || v.jit > 60 || v.frz) {
    if (h && h.n >= 2 && h.crowd >= 0.5) return { st: 'kirim', why: 'Lag at sender: the host\'s upload isn\'t enough for all viewers' };
    if (h && h.n >= 2) return { st: 'terima', why: 'Lag at receiver: this viewer\'s network is weak, other viewers are fine' };
    return { st: 'jaringan', why: 'Network is choppy. With 1 viewer we can\'t tell which side' };
  }
  if (h && h.lim === 'bandwidth') return { st: 'ok', why: 'Smooth, quality lowered automatically to fit bandwidth' };
  return { st: 'ok', why: 'Smooth' };
}

function drawHist(cv, hist) {
  if (!cv.clientWidth) return;
  const dpr = devicePixelRatio || 1;
  const W = cv.width = Math.round(cv.clientWidth * dpr), H = cv.height = Math.round(cv.clientHeight * dpr);
  const g = cv.getContext('2d'), bw = W / HIST_N, max = Math.max(1, ...hist.map((x) => x.kbps));
  hist.forEach((x, i) => {
    const h = Math.max(2 * dpr, (x.kbps / max) * H);
    g.fillStyle = (LAG[x.st] || LAG.jaringan).color;
    g.fillRect(W - (hist.length - i) * bw, H - h, Math.max(1, bw - dpr), h);
  });
}
function pushHist(hist, x) {
  hist.push(x);
  if (hist.length > HIST_N) hist.shift();
}
function fillLegends() {
  for (const el of document.querySelectorAll('.legend')) {
    for (const { color, label } of Object.values(LAG)) {
      const sp = document.createElement('span'), i = document.createElement('i');
      i.style.background = color;
      sp.append(i, label);
      el.append(sp);
    }
  }
}

for (const b of document.querySelectorAll('button.media')) {
  b.hidden = !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia;
  b.onclick = () => toggleMedia(b.dataset.k);
}
const R = {};
let tilePos = (() => { try { return JSON.parse(store.get('tp', '')) || { x: 1, y: 0 }; } catch { return { x: 1, y: 0 }; } })();

const capHeight = () => $(R.root).querySelector('.cap').offsetHeight;
function tileRoom(box) {
  return {
    w: Math.max(0, $(R.root).clientWidth - box.offsetWidth - 2 * TILE_M),
    h: Math.max(0, $(R.root).clientHeight - box.offsetHeight - capHeight() - TILE_M - $(R.bar).offsetHeight),
  };
}
function placeTiles() {
  const box = $(R.tiles), r = tileRoom(box);
  box.style.left = TILE_M + tilePos.x * r.w + 'px';
  box.style.top = capHeight() + TILE_M + tilePos.y * r.h + 'px';
}
function enableTileDrag() {
  const box = $(R.tiles), clamp = (v) => Math.min(1, Math.max(0, v));
  let grab = null;
  box.addEventListener('pointerdown', (e) => {
    if (!isImmersive()) return;
    grab = { x: e.clientX - box.offsetLeft, y: e.clientY - box.offsetTop };
    box.setPointerCapture(e.pointerId);
    box.style.cursor = 'grabbing';
  });
  box.addEventListener('pointermove', (e) => {
    if (!grab) return;
    const r = tileRoom(box);
    tilePos = { x: r.w ? clamp((e.clientX - grab.x - TILE_M) / r.w) : 0, y: r.h ? clamp((e.clientY - grab.y - capHeight() - TILE_M) / r.h) : 0 };
    placeTiles();
  });
  const drop = () => {
    if (!grab) return;
    grab = null;
    box.style.cursor = '';
    store.set('tp', JSON.stringify(tilePos));
  };
  box.addEventListener('pointerup', drop);
  box.addEventListener('pointercancel', drop);
  addEventListener('resize', placeTiles);
}

let barTimer = 0;
const msgShown = () => R.msg && !$(R.msg).hidden;
const busy = () => msgShown() || !$(R.info).hidden;
const isImmersive = () => $(R.root).classList.contains('immersive');
function showBar() {
  $(R.root).classList.remove('idle');
  clearTimeout(barTimer);
  barTimer = setTimeout(() => { if (!busy()) $(R.root).classList.add('idle'); }, 3000);
}
function onViewTap(e) {
  if (!isImmersive()) return;
  if (e.target.closest(`#${R.bar}, #${R.info}, #${R.tiles}, .cap`)) return showBar();
  if (!$(R.root).classList.contains('idle') && !msgShown()) {
    clearTimeout(barTimer); $(R.info).hidden = true; $(R.root).classList.add('idle');
  } else showBar();
}

function initRoom(ids) {
  Object.assign(R, ids);
  enableTileDrag();
  $(R.fs).onclick = () => {
    const v = $(R.video);
    if (document.fullscreenElement) document.exitFullscreen();
    else if ($(R.root).requestFullscreen) $(R.root).requestFullscreen().catch(() => {});
    else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
  };
  document.addEventListener('fullscreenchange', () => {
    const on = document.fullscreenElement === $(R.root);
    $(R.root).classList.toggle('immersive', on);
    $(R.fs).textContent = on ? 'Exit full screen' : 'Full screen';
    placeTiles();
    showBar();
  });
  $(R.root).addEventListener('click', onViewTap);
  $(R.root).addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') showBar(); });
  addEventListener('keydown', showBar);
}
fillLegends();
const isDark = () => (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
function paintTheme() {
  for (const m of document.querySelectorAll('meta[name=theme-color]')) m.content = isDark() ? '#141313' : '#ffffff';
  for (const b of document.querySelectorAll('.theme')) b.ariaLabel = isDark() ? 'Switch to light mode' : 'Switch to dark mode';
}
for (const b of document.querySelectorAll('.theme')) b.onclick = () => { localStorage.theme = document.documentElement.dataset.theme = isDark() ? 'light' : 'dark'; paintTheme(); };
paintTheme();
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
