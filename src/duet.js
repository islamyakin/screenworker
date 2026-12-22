'use strict';
const DUET_CAM = { video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { max: 24 }, facingMode: 'user' } };
const DUET_VIDEO_BPS = 600e3, DUET_MIC_BPS = 48000;
const BGS = {
  night: 'radial-gradient(circle at 30% 20%,#3a3d7a,#0b0b1e 70%)',
  dusk: 'linear-gradient(135deg,#ff9a8b,#ff6a88 55%,#ff99ac)',
  blush: 'linear-gradient(135deg,#fbc2eb,#a6c1ee)',
  gold: 'linear-gradient(135deg,#f6d365,#fda085)',
  ocean: 'linear-gradient(135deg,#2e3192,#1bffff)',
  forest: 'linear-gradient(160deg,#134e5e,#71b280)',
  paper: '#f7f3f2',
  ink: '#0e0e0e',
};
const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const validBg = (v) => typeof v === 'string' && (v in BGS || (v.length < 250e3 && IMG_RE.test(v)));

const code = new URLSearchParams(location.search).get('d');
let pc = null, peerId = null, peerKey = null, iceQ = [], bg = store.get('dbg', 'night');
if (!validBg(bg)) bg = 'night';

function hostKey() {
  let k = store.get('dk:' + code);
  if (!k) { k = rand(20); store.set('dk:' + code, k); }
  return k;
}
function setState(text, dot) {
  $('dstate').textContent = text;
  $('ddot').className = 'dot ' + dot;
}
function setWaiting(text) {
  $('dmsg').innerHTML = '';
  $('dmsg').append(...text.split('\n').flatMap((t, i) => (i ? [document.createElement('br'), t] : [t])));
  $('dmsg').hidden = false;
  $('youBox').classList.add('off');
  $('youBox').dataset.off = '';
  $('remote').srcObject = null;
  setState(text.split('\n')[0], 'wait');
  showBar();
}
const waitPartner = () => setWaiting('Waiting for your partner.\nSend them the link.');

function toPartner(data) {
  if (role === 'host' && peerId) signal(peerId, data);
  else if (role === 'view') signal('host', data);
}
const mine = () => ({ cam: !!myCam, mic: !!myMic });

function closePc() {
  if (pc) { pc.onconnectionstatechange = null; pc.close(); }
  pc = null; iceQ = [];
}
function newPc() {
  closePc();
  const p = pc = new RTCPeerConnection({ iceServers });
  p.onicecandidate = (e) => { if (e.candidate) toPartner({ ice: e.candidate }); };
  p.ontrack = showPartner;
  p.onconnectionstatechange = () => {
    if (pc !== p) return;
    const s = p.connectionState;
    if (s === 'connected') { $('dmsg').hidden = true; setState('Together', 'on'); }
    else if (s === 'failed') retry();
    else if (s === 'disconnected') {
      setState('Connection unstable…', 'wait');
      setTimeout(() => { if (pc === p && p.connectionState === 'disconnected') retry(); }, 4000);
    }
  };
  return p;
}
function retry() {
  if (role === 'host' && peerId) call(peerId);
  else if (role === 'view') toPartner({ again: true });
}
async function attach(p) {
  for (const t of p.getTransceivers()) {
    const audio = t.receiver.track.kind === 'audio';
    await t.sender.replaceTrack(audio ? myMic : myCam).catch(() => {});
    const params = t.sender.getParameters();
    if (!params.encodings || !params.encodings.length) continue;
    params.encodings[0].maxBitrate = audio ? DUET_MIC_BPS : DUET_VIDEO_BPS;
    await t.sender.setParameters(params).catch(() => {});
  }
}
async function flushIce() {
  for (const c of iceQ.splice(0)) await pc.addIceCandidate(c).catch(() => {});
}

async function call(id) {
  peerId = id;
  const p = newPc();
  for (const kind of ['audio', 'video']) p.addTransceiver(kind, { direction: 'sendrecv' });
  await attach(p);
  await p.setLocalDescription(await p.createOffer());
  toPartner({ sdp: p.localDescription, bg, me: mine() });
  setState('Connecting to your partner…', 'wait');
}
async function answer(d) {
  const p = newPc();
  await p.setRemoteDescription(d.sdp);
  for (const t of p.getTransceivers()) t.direction = 'sendrecv';
  await attach(p);
  await p.setLocalDescription(await p.createAnswer());
  await flushIce();
  toPartner({ sdp: p.localDescription, me: mine() });
}

function showPartner() {
  if (!pc) return;
  const v = $('remote');
  v.srcObject = new MediaStream(pc.getReceivers().map((r) => r.track));
  v.muted = false;
  v.play().catch((e) => {
    if (e.name !== 'NotAllowedError') return;
    v.muted = true; v.play().catch(() => {}); $('unmute').hidden = false;
  });
}
function partnerState(me) {
  $('youBox').classList.toggle('off', !me.cam);
  $('youBox').dataset.off = 'Camera off';
  $('youLabel').textContent = 'Partner' + (me.mic ? '' : ' · mic off');
}
function showSelf() {
  $('selfv').srcObject = myCam ? new MediaStream([myCam]) : null;
  $('meBox').classList.toggle('off', !myCam);
  $('meBox').querySelector('span').textContent = 'You' + (myMic ? '' : ' · mic off');
  updateMediaButtons();
}
function placeBoxes() {
  $('meBox').style.order = role === 'view' ? 1 : 0;
}

function applyBg(v) {
  bg = v;
  $('dframe').style.background = BGS[v] || `center/cover no-repeat url("${v}")`;
  for (const b of $('swatches').children) b.classList.toggle('on', b.dataset.bg === v);
}
function setBg(v) {
  applyBg(v);
  store.set('dbg', v);
  toPartner({ bg: v });
}
async function uploadBg(file) {
  try {
    const img = await createImageBitmap(file);
    for (const [max, q] of [[1280, 0.75], [960, 0.6], [640, 0.5]]) {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/jpeg', q);
      if (url.length < 200e3 || max === 640) return setBg(url);
    }
  } catch { alert("Can't open that image."); }
}

function start() {
  active = true; role = null;
  connect(() => { role = null; send({ t: 'host', room, key: hostKey() }); });
}
function leave() {
  if (role === 'host') send({ t: 'end' });
  active = false;
  closeWs(); closePc(); stopMedia();
  location.href = '/';
}

async function onDuetMsg(m) {
  if (m.t === 'error') {
    if (role === null && /in use/.test(m.msg)) return send({ t: 'join', room });
    return setWaiting(m.msg);
  }
  if (m.t === 'hosted') {
    role = 'host'; placeBoxes();
    if (!isLive(pc)) waitPartner();
    return;
  }
  if (m.t === 'joined') {
    role = 'view'; placeBoxes();
    if (m.host) toPartner({ hello: hostKey() });
    else if (!isLive(pc)) waitPartner();
    return;
  }
  if (m.t === 'host-here') return toPartner({ hello: hostKey() });
  if (m.t === 'viewer-left') {
    if (m.id === peerId) { closePc(); peerId = null; waitPartner(); }
    return;
  }
  if (m.t === 'host-left') {
    if (m.ended) { closePc(); closeWs(); waitPartner(); return start(); }
    if (!isLive(pc)) setWaiting('Your partner is reconnecting…');
    return;
  }
  if (m.t !== 'signal') return;
  const d = m.data || {};
  if (d.full) { active = false; closeWs(); return setWaiting('This duet already has two people.'); }
  if (d.bg && validBg(d.bg)) { applyBg(d.bg); store.set('dbg', d.bg); }
  if (d.me) partnerState(d.me);
  if (d.hello && role === 'host') {
    if (peerKey && d.hello !== peerKey && isLive(pc)) return signal(m.from, { full: true });
    peerKey = d.hello;
    if (m.from === peerId && isLive(pc)) return;
    return call(m.from);
  }
  if (d.again && role === 'host' && m.from === peerId) return call(m.from);
  if (d.sdp && d.sdp.type === 'offer' && role === 'view') return answer(d);
  if (d.sdp && d.sdp.type === 'answer' && role === 'host' && pc && m.from === peerId) {
    await pc.setRemoteDescription(d.sdp).catch(() => {});
    return flushIce();
  }
  if (d.ice && pc) {
    if (pc.remoteDescription) await pc.addIceCandidate(d.ice).catch(() => {});
    else iceQ.push(d.ice);
  }
}

Object.assign(page, {
  cam: DUET_CAM,
  onMessage: onDuetMsg,
  onReconnecting: () => { if (!isLive(pc)) setState('Reconnecting…', 'wait'); },
  onMediaChange: async () => {
    showSelf();
    if (pc) await attach(pc);
    toPartner({ me: mine() });
  },
});

for (const [k, css] of Object.entries(BGS)) {
  const b = document.createElement('button');
  b.dataset.bg = k; b.style.background = css; b.ariaLabel = k;
  b.onclick = () => setBg(k);
  $('swatches').append(b);
}
$('bgBtn').onclick = () => { $('dpick').hidden = !$('dpick').hidden; showBar(); };
$('bgUp').onclick = () => $('bgFile').click();
$('bgFile').onchange = () => { const f = $('bgFile').files[0]; $('bgFile').value = ''; if (f) uploadBg(f); };
$('dcopy').onclick = async () => {
  try { await navigator.clipboard.writeText(location.href); } catch {}
  $('dcopy').textContent = 'Copied';
  setTimeout(() => { $('dcopy').textContent = 'Copy link'; }, 1500);
};
$('unmute').onclick = unmuteAll;
$('dleave').onclick = leave;
addEventListener('pagehide', () => { if (role === 'host') send({ t: 'end' }); });
initRoom({ root: 'duet', bar: 'dbar', tiles: 'dtiles', info: 'dpick', msg: 'dmsg', fs: 'dfs', video: 'remote' });

if (!code || !ROOM_RE.test(code)) location.replace('/');
else {
  room = 'd-' + code;
  $('droom').textContent = 'ROOM ' + code;
  applyBg(bg);
  showSelf();
  start();
  (async () => { await toggleMedia('video'); await toggleMedia('audio'); })();
}
