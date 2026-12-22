'use strict';
const PRESETS = {
  hemat: { label: 'Saver · 480p · ~500 kbps', bitrate: 500e3, fps: 24, maxH: 480 },
  normal: { label: 'Normal · 720p · ~1.2 Mbps', bitrate: 1.2e6, fps: 30, maxH: 720 },
  jernih: { label: 'Sharp · 1080p · ~2.5 Mbps', bitrate: 2.5e6, fps: 30, maxH: 1080 },
  mulus: { label: 'Smooth · 1080p60 · ~4 Mbps', bitrate: 4e6, fps: 60, maxH: 1080 },
};
const TIERS = Object.keys(PRESETS);
const TIER_LABEL = { hemat: 'Saver', normal: 'Normal', jernih: 'Sharp', mulus: 'Smooth' };
const MIC_BPS = 48000, CAM_BPS = 600e3, SCREEN_AUDIO_BPS = 64000, START_KBPS_MAX = 1500;
const T_MIC = 0, T_CAM = 1, T_SCR = 2, T_SCA = 3;
const STAT_MS = 2000, HIST_N = 60, TILE_M = 10;
const LAG = {
  ok: { color: '#22C98A', label: 'Smooth playback' },
  kirim: { color: '#F5A524', label: 'Lag at sender' },
  terima: { color: '#FF5A5A', label: 'Lag at receiver' },
  jaringan: { color: '#8a8a8a', label: 'Network, side unknown' },
};
const MIC = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
const CAM = { video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { max: 24 }, facingMode: 'user' } };
const DEC_ORDER = ['video/AV1', 'video/VP9', 'video/H264', 'video/VP8'];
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
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const SEG_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite';
const SCENE_FPS = 24, SCENE_MAX_W = 960;
const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const validBg = (v) => typeof v === 'string' && (v in BGS || (v.length < 250e3 && IMG_RE.test(v)));

const fmtKbps = (k) => (k >= 1000 ? (k / 1000).toFixed(1) + ' Mbps' : Math.round(k) + ' kbps');
const isLive = (p) => !!p && p.connectionState === 'connected';
const isActivePair = (r) => r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded';
const canShare = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
const myName = () => store.get('name', '').trim().slice(0, 28);
const blankPartner = () => ({ cam: false, mic: false, share: false, q: null, name: '' });

let roomCode = null, room = null, role = null, active = false;
let ws = null, wsRetry = 0, msgQ = Promise.resolve();
let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
const cfgReady = fetch('/config').then((r) => r.json()).then((c) => { iceServers = c.iceServers; }).catch(() => {});
let pc = null, peerId = null, peerKey = null, iceQ = [], dc = null;
let myMic = null, myCam = null, screen = null, touched = false, waitText = '';
let partner = blankPartner();
let bg = store.get('dbg', 'night');
if (!validBg(bg)) bg = 'night';
let quality = TIERS.includes(store.get('q')) ? store.get('q') : 'normal';
let vq = TIERS.includes(store.get('vq')) ? store.get('vq') : 'auto';
let autoTier = TIERS.length - 1, bad = 0, good = 0, hist = [], prevIn = null, partnerHs = null, stallN = 0;
const badCodecs = new Set((() => { try { return JSON.parse(store.get('badc', '[]')); } catch { return []; } })());

function connect(onOpen) {
  const sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws = sock;
  sock.onopen = () => { wsRetry = 0; onOpen(); };
  sock.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    msgQ = msgQ.then(() => (ws === sock ? onRoomMsg(m) : null)).catch((err) => console.warn(err));
  };
  sock.onclose = () => {
    if (!active || ws !== sock) return;
    if (!isLive(pc)) setState('Reconnecting…', 'wait');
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
function toPartner(data) {
  if (role === 'host' && peerId) signal(peerId, data);
  else if (role === 'view') signal('host', data);
}
function hostKey() {
  let k = store.get('dk:' + roomCode);
  if (!k) { k = rand(20); store.set('dk:' + roomCode, k); }
  return k;
}

function setState(text, dot) {
  $('rstate').textContent = text;
  $('rdot').className = 'dot ' + dot;
}
function setWaiting(text) {
  waitText = text;
  $('dmsg').textContent = $('tmsg').textContent = text;
  $('dmsg').hidden = $('tmsg').hidden = !text;
  if (text) setState(text.split('\n')[0], 'wait');
  renderStage();
  paintPartner();
  showBar();
}
const waitPartner = () => setWaiting('Waiting for your partner.\nSend them the link or the room code.');

const tr = (i) => (pc ? pc.getTransceivers()[i] : undefined);
const mine = () => ({ cam: !!myCam, mic: !!myMic, share: !!screen, q: recvTier(), name: myName() });
const recvTier = () => (vq === 'auto' ? TIERS[autoTier] : vq);
const sendTier = () => TIERS[Math.min(TIERS.indexOf(quality), TIERS.includes(partner.q) ? TIERS.indexOf(partner.q) : TIERS.length - 1)];

function closePc() {
  if (pc) { pc.onconnectionstatechange = null; pc.close(); }
  pc = null; dc = null; iceQ = [];
  partnerHs = null; prevIn = null; hist = []; stallN = 0;
}
function newPc() {
  closePc();
  const p = pc = new RTCPeerConnection({ iceServers });
  p.onicecandidate = (e) => { if (e.candidate) toPartner({ ice: e.candidate }); };
  p.ontrack = () => bindRemote(p);
  p.ondatachannel = (e) => { if (pc === p) bindDc(e.channel); };
  p.onconnectionstatechange = () => {
    if (pc !== p) return;
    const s = p.connectionState;
    if (s === 'connected') { setWaiting(''); setState('Together', 'on'); }
    else if (s === 'failed') retry();
    else if (s === 'disconnected') {
      setState('Connection unstable…', 'wait');
      setTimeout(() => { if (pc === p && p.connectionState === 'disconnected') retry(); }, 4000);
    }
  };
  return p;
}
function partnerGone() {
  closePc();
  partner = blankPartner();
  waitPartner();
}
function retry() {
  if (role === 'host' && peerId) call(peerId);
  else if (role === 'view') toPartner({ again: true });
}
function bindDc(ch) {
  dc = ch;
  ch.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.hs) partnerHs = { ...m.hs, at: Date.now() };
    if (m.rx && screen) { pushHist(m.rx); showSenderStats(m.rx); }
    if (typeof m.react === 'string' && REACTS.includes(m.react)) showReact(m.react, true);
  };
}
const dcSend = (o) => { if (dc && dc.readyState === 'open') dc.send(JSON.stringify(o)); };
function bindRemote(p) {
  if (p !== pc || p.bound || p.getTransceivers().length < 4) return;
  p.bound = true;
  const t = p.getTransceivers(), cam = new MediaStream([t[T_CAM].receiver.track]);
  $('ptile').srcObject = cam;
  $('pcam').srcObject = cam;
  $('tyou').srcObject = cam;
  $('sound').srcObject = new MediaStream([t[T_MIC].receiver.track, t[T_SCA].receiver.track]);
  playSound();
}
function playSound() {
  const a = $('sound');
  if (!a.srcObject) return;
  a.muted = false;
  a.play().then(() => showUnmute(false), (e) => { if (e.name === 'NotAllowedError') showUnmute(true); });
}
function showUnmute(on) { for (const b of document.querySelectorAll('.unmute')) b.hidden = !on; }

const hwDecoders = (async () => {
  const hw = new Set();
  if (!navigator.mediaCapabilities) return hw;
  await Promise.all(DEC_ORDER.map(async (m) => {
    try {
      const r = await navigator.mediaCapabilities.decodingInfo({ type: 'webrtc', video: { contentType: m, width: 1920, height: 1080, bitrate: 2.5e6, framerate: 30 } });
      if (r.supported && r.powerEfficient) hw.add(m);
    } catch {}
  }));
  return hw;
})();
async function preferCodecs(p) {
  try {
    const hw = await hwDecoders;
    const rank = (c) => (badCodecs.has(c.mimeType) ? 100 : 0) + (hw.has(c.mimeType) ? 0 : 10) + (DEC_ORDER.indexOf(c.mimeType) + 1 || 9);
    const codecs = [...RTCRtpReceiver.getCapabilities('video').codecs].sort((a, b) => rank(a) - rank(b));
    for (const t of p.getTransceivers()) if (t.receiver.track.kind === 'video' && t.setCodecPreferences) t.setCodecPreferences(codecs);
  } catch (e) { console.warn('codec pref', e); }
}
function withStartBitrate(sdp) {
  const kbps = Math.min(START_KBPS_MAX, Math.round(PRESETS[sendTier()].bitrate * 0.8 / 1000));
  return sdp.split('\r\nm=').map((sec) => (sec.startsWith('video')
    ? sec.replace(/a=fmtp:(\d+) (?!apt=)([^\r\n]+)/g, `a=fmtp:$1 $2;x-google-start-bitrate=${kbps}`)
    : sec)).join('\r\nm=');
}
async function setRemote(p, sdp) {
  try { await p.setRemoteDescription({ type: sdp.type, sdp: withStartBitrate(sdp.sdp) }); }
  catch { await p.setRemoteDescription(sdp); }
}

async function attach(p) {
  const tracks = [myMic, myCam, screen && screen.getVideoTracks()[0], screen && screen.getAudioTracks()[0]];
  await Promise.all(p.getTransceivers().map((t, i) => t.sender.replaceTrack(tracks[i] || null).catch(() => {})));
  await applyParams(p);
}
async function applyParams(p = pc) {
  if (!p) return;
  const pr = PRESETS[sendTier()], v = screen && screen.getVideoTracks()[0];
  if (v) v.applyConstraints({ frameRate: { max: pr.fps } }).catch(() => {});
  for (const [i, t] of p.getTransceivers().entries()) {
    const s = t.sender;
    if (!s.track) continue;
    const prm = s.getParameters();
    if (!prm.encodings || !prm.encodings.length) continue;
    if (i === T_SCR) {
      Object.assign(prm.encodings[0], { maxBitrate: pr.bitrate, maxFramerate: pr.fps, scaleResolutionDownBy: Math.max(1, (s.track.getSettings().height || 1080) / pr.maxH) });
      prm.degradationPreference = 'maintain-framerate';
    } else prm.encodings[0].maxBitrate = [MIC_BPS, CAM_BPS, 0, SCREEN_AUDIO_BPS][i];
    try { await s.setParameters(prm); }
    catch {
      try { const p2 = s.getParameters(); p2.encodings = prm.encodings; await s.setParameters(p2); }
      catch (err) { console.warn('setParameters', err); }
    }
  }
}
async function flushIce() {
  for (const c of iceQ.splice(0)) await pc.addIceCandidate(c).catch(() => {});
}
async function call(id) {
  peerId = id;
  const p = newPc();
  for (const kind of ['audio', 'video', 'video', 'audio']) p.addTransceiver(kind, { direction: 'sendrecv' });
  bindDc(p.createDataChannel('st'));
  await preferCodecs(p);
  await attach(p);
  await p.setLocalDescription(await p.createOffer());
  toPartner({ sdp: p.localDescription, bg, me: mine() });
  setState('Connecting to your partner…', 'wait');
}
async function answer(d) {
  const p = newPc();
  await setRemote(p, d.sdp);
  for (const t of p.getTransceivers()) t.direction = 'sendrecv';
  await preferCodecs(p);
  await attach(p);
  await p.setLocalDescription(await p.createAnswer());
  await flushIce();
  toPartner({ sdp: p.localDescription, me: mine() });
}

async function toggleMedia(kind, auto) {
  if (!auto) touched = true;
  const isMic = kind === 'audio', cur = isMic ? myMic : myCam;
  let track = null;
  if (cur) cur.stop();
  else {
    try { track = (await navigator.mediaDevices.getUserMedia(isMic ? MIC : CAM)).getTracks()[0]; }
    catch { if (!auto) alert(`Can't use the ${isMic ? 'mic' : 'camera'}. Check the ${isMic ? 'mic' : 'camera'} permission in your browser.`); return; }
    if (!roomCode) { track.stop(); return; }
    playSound();
  }
  if (isMic) myMic = track; else myCam = track;
  mediaChanged();
}
async function mediaChanged() {
  showSelf();
  if (pc) await attach(pc);
  toPartner({ me: mine() });
}
function stopMedia() {
  for (const t of [myMic, myCam]) if (t) t.stop();
  myMic = myCam = null;
  showSelf();
}
function showSelf() {
  const s = myCam ? new MediaStream([myCam]) : null, name = myName();
  $('selfv').srcObject = s;
  $('mytile').srcObject = s;
  $('tme').srcObject = s;
  for (const el of document.querySelectorAll('.myname')) el.textContent = name || 'You';
  $('meBox').classList.toggle('off', !myCam);
  document.querySelector('.tile.me').classList.toggle('off', !myCam);
  $('meBox').querySelector('span').textContent = document.querySelector('.tile.me .who').textContent = (name ? name + ' · You' : 'You') + (myMic ? '' : ' · mic off');
  for (const b of document.querySelectorAll('.media')) b.setAttribute('aria-pressed', !!(b.dataset.k === 'audio' ? myMic : myCam));
}
function partnerState(me) {
  const was = partner.share;
  partner = { cam: !!me.cam, mic: !!me.mic, share: !!me.share, q: TIERS.includes(me.q) ? me.q : null, name: typeof me.name === 'string' ? me.name.trim().slice(0, 28) : '' };
  if (partner.share !== was) { hist = []; prevIn = null; partnerHs = null; stallN = 0; }
  if (partner.share && screen) stopShare();
  applyParams();
  renderStage();
  paintPartner();
}
function paintPartner() {
  const live = isLive(pc), name = partner.name || 'Partner';
  for (const el of document.querySelectorAll('.pname')) el.textContent = name + (live && !partner.mic ? ' · mic off' : '');
  const tile = document.querySelector('.tile.you');
  tile.classList.toggle('off', !(live && partner.cam));
  tile.dataset.off = live ? 'Camera off' : 'Waiting…';
  $('youBox').classList.toggle('off', !(live && partner.cam));
  $('youBox').dataset.off = live ? 'Camera off' : '';
  if (live && !callStart) callStart = Date.now();
  if (!live) callStart = 0;
  paintTitle();
  paintTime();
}
const TITLES = { nobar: ['Nobar', '(Couple watch room)'], time: ['Duet Time', '(FaceTime for two)'], studio: ['Duet Studio', '(Two cameras, one frame)'] };
function paintTitle() {
  if (!roomCode || !TITLES[view]) return;
  $('rkick').textContent = TITLES[view][1];
  $('rtitle').textContent = `${TITLES[view][0]} · ${myName() || 'You'} & ${partner.name || 'Partner'}`;
}

function renderStage() {
  const live = isLive(pc), v = $('screenv'), t = tr(T_SCR);
  let src = null, state = 'Nothing on screen', dot = '', msg = '';
  if (screen) { src = screen; state = "You're sharing"; dot = 'live'; }
  else if (live && partner.share && t) { src = new MediaStream([t.receiver.track]); state = `${partner.name || 'Partner'} is sharing`; dot = 'live'; }
  else msg = waitText || (canShare ? 'Nothing on screen yet.\nShare a tab or window to watch together.' : 'Nothing on screen yet.\nYour partner can share from a laptop.');
  const cur = v.srcObject && v.srcObject.getVideoTracks()[0], next = src && src.getVideoTracks()[0];
  if (cur !== next) { v.srcObject = src; if (src) v.play().catch(() => {}); }
  $('sstate').textContent = state;
  $('sdot').className = 'dot ' + dot;
  $('smsg').textContent = msg;
  $('smsg').hidden = !msg;
  const b = $('shareBtn');
  b.classList.toggle('coral', !!screen);
  b.classList.toggle('blue', !screen);
  b.lastChild.textContent = screen ? 'Stop sharing' : 'Share screen';
  paintTime();
  if (!screen && !(live && partner.share)) { $('stat').textContent = 'Quality ▾'; $('stat').style.color = ''; $('vnow').textContent = 'Nobody is sharing right now.'; $('vwhy').textContent = $('vnum').textContent = ''; }
}
async function startShare() {
  let s;
  try {
    s = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { max: 60 }, height: { max: 1080 }, displaySurface: 'browser' },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 },
      selfBrowserSurface: 'exclude', surfaceSwitching: 'include', systemAudio: 'include',
    });
  } catch { return; }
  if (!roomCode) { s.getTracks().forEach((t) => t.stop()); return; }
  const v = s.getVideoTracks()[0], a = s.getAudioTracks()[0];
  if ('contentHint' in v) v.contentHint = 'motion';
  if (a && 'contentHint' in a) a.contentHint = 'music';
  v.addEventListener('ended', () => { if (screen === s) stopShare(); });
  screen = s; hist = [];
  shareChanged();
}
function stopShare() {
  if (!screen) return;
  screen.getTracks().forEach((t) => t.stop());
  screen = null; hist = [];
  shareChanged();
}
async function shareChanged() {
  renderStage();
  if (pc) await attach(pc);
  toPartner({ me: mine() });
}

function classify(v, h) {
  const slow = 0.8 * 1000 / ((h && h.tfps) || 30);
  if (v.stall) return { st: 'terima', why: 'Lag at receiver: video froze on the watching device, recovering automatically' };
  if (h && (h.lim === 'cpu' || h.enc > slow)) return { st: 'kirim', why: "Lag at sender: the sharing laptop can't keep up encoding video" };
  if (v.dec > slow) return { st: 'terima', why: 'Lag at receiver: the watching device is slow decoding video' };
  if (v.loss > 3 || v.jit > 60 || v.frz) return { st: 'jaringan', why: "Network is choppy, can't tell which side" };
  if (h && h.lim === 'bandwidth') return { st: 'ok', why: 'Smooth, quality lowered automatically to fit bandwidth' };
  return { st: 'ok', why: 'Smooth' };
}
function pushHist(x) {
  hist.push(x);
  if (hist.length > HIST_N) hist.shift();
}
function drawHist() {
  const cv = $('vhist');
  if (!cv.clientWidth || $('qinfo').hidden) return;
  const dpr = devicePixelRatio || 1;
  const W = cv.width = Math.round(cv.clientWidth * dpr), H = cv.height = Math.round(cv.clientHeight * dpr);
  const g = cv.getContext('2d'), bw = W / HIST_N, max = Math.max(1, ...hist.map((x) => x.kbps));
  hist.forEach((x, i) => {
    const h = Math.max(2 * dpr, (x.kbps / max) * H);
    g.fillStyle = (LAG[x.st] || LAG.jaringan).color;
    g.fillRect(W - (hist.length - i) * bw, H - h, Math.max(1, bw - dpr), h);
  });
}
const lagColor = (st) => (st === 'ok' ? '' : LAG[st].color);

async function senderStats(st) {
  let enc = null, bwe = 0;
  const mid = tr(T_SCR).mid;
  st.forEach((r) => {
    if (r.type === 'outbound-rtp' && r.kind === 'video' && r.mid === mid) enc = r;
    else if (isActivePair(r)) bwe = r.availableOutgoingBitrate || 0;
  });
  const prev = senderStats.prev, frames = enc ? enc.framesEncoded : null;
  const encMs = prev && prev.frames != null && frames > prev.frames ? (enc.totalEncodeTime - prev.encTime) * 1000 / (frames - prev.frames) : 0;
  senderStats.prev = { frames, encTime: enc ? enc.totalEncodeTime : 0 };
  dcSend({ hs: { lim: (enc && enc.qualityLimitationReason) || 'none', efps: Math.round((enc && enc.framesPerSecond) || 0), enc: +encMs.toFixed(1), bwe: Math.round(bwe / 1000), q: sendTier(), tfps: PRESETS[sendTier()].fps } });
  if (!hist.length) $('stat').textContent = `${TIER_LABEL[sendTier()]} ▾ · sending ${Math.round((enc && enc.framesPerSecond) || 0)} fps`;
}
function showSenderStats(rx) {
  const asked = partner.q && partner.q !== quality && TIERS.indexOf(partner.q) < TIERS.indexOf(quality) ? `, your partner's network asks for ${TIER_LABEL[partner.q]}` : '';
  $('stat').textContent = `${TIER_LABEL[sendTier()]} ▾ · partner gets ${fmtKbps(rx.kbps)} · ${rx.h}p · ${rx.fps} fps`;
  $('stat').style.color = lagColor(rx.st);
  $('vnow').textContent = `Sending ${TIER_LABEL[sendTier()]} (your max is ${TIER_LABEL[quality]}${asked})`;
  $('vwhy').textContent = rx.why;
  $('vwhy').style.color = lagColor(rx.st);
  $('vnum').textContent = `loss ${rx.loss.toFixed(1)}% · jitter ${rx.jit} ms · RTT ${rx.rtt} ms · decode ${rx.dec.toFixed(1)} ms`;
  drawHist();
}

function autoQuality(x, hs) {
  if (vq !== 'auto') return;
  if (x.st === 'ok') {
    bad = 0; good++;
    const next = autoTier < TIERS.length - 1 && PRESETS[TIERS[autoTier + 1]];
    const roomy = next && hs && hs.bwe * 1000 > 1.2 * next.bitrate;
    if (next && (good >= 15 || (good >= 5 && roomy))) { good = 0; autoTier++; toPartner({ me: mine() }); }
    return;
  }
  good = 0;
  if (++bad < 2) return;
  bad = 0;
  const cur = Math.min(autoTier, hs ? TIERS.indexOf(hs.q) : TIERS.length - 1);
  if (cur > 0) { autoTier = cur - 1; toPartner({ me: mine() }); }
}
function stallKind(dBytes, dDecoded, dShown, loss) {
  if (dBytes > 20000 && dDecoded === 0 && loss < 3) return 'decode';
  if (dShown === 0 && dDecoded >= 5) return 'render';
  return null;
}
function recoverStall(kind, codec) {
  stallN = 0;
  if (kind === 'render') {
    const el = $('screenv'), s = el.srcObject;
    el.srcObject = null; el.srcObject = s;
    el.play().catch(() => {});
    return;
  }
  if (codec) { badCodecs.add('video/' + codec); store.set('badc', JSON.stringify([...badCodecs])); }
  setState('Video froze, reconnecting with another codec…', 'wait');
  retry();
}
async function receiverStats(st) {
  const mid = tr(T_SCR).mid, codecs = {}, now = performance.now();
  let cur = null, rtt = 0;
  st.forEach((r) => {
    if (r.type === 'codec') codecs[r.id] = r.mimeType;
    else if (r.type === 'inbound-rtp' && r.kind === 'video' && r.mid === mid) cur = r;
    else if (isActivePair(r)) rtt = (r.currentRoundTripTime || 0) * 1000;
  });
  const el = $('screenv'), q = el.getVideoPlaybackQuality ? el.getVideoPlaybackQuality() : null;
  const prev = prevIn && prevIn.pc === pc ? prevIn : null;
  prevIn = { pc, t: now, video: cur, shown: q ? q.totalVideoFrames : null };
  const d = (k) => (cur && prev && prev.video ? (cur[k] || 0) - (prev.video[k] || 0) : 0);
  const lost = Math.max(0, d('packetsLost')), got = d('packetsReceived');
  const x = {
    kbps: prev ? Math.round(Math.max(0, d('bytesReceived') * 8 / (now - prev.t))) : 0,
    fps: Math.round((cur && cur.framesPerSecond) || 0),
    h: (cur && cur.frameHeight) || 0,
    loss: lost + got > 0 ? +(lost * 100 / (lost + got)).toFixed(1) : 0,
    jit: Math.round(((cur && cur.jitter) || 0) * 1000),
    dec: d('framesDecoded') > 0 ? +(d('totalDecodeTime') * 1000 / d('framesDecoded')).toFixed(1) : 0,
    frz: d('freezeCount') > 0,
    rtt: Math.round(rtt),
  };
  const dShown = prev && prev.shown > 0 && prevIn.shown != null ? prevIn.shown - prev.shown : null;
  const stall = document.hidden ? null : stallKind(d('bytesReceived'), d('framesDecoded'), dShown, x.loss);
  stallN = stall ? stallN + 1 : 0;
  x.stall = !!stall;
  const hs = partnerHs && Date.now() - partnerHs.at < 3 * STAT_MS ? partnerHs : null;
  Object.assign(x, classify(x, hs));
  autoQuality(x, hs);
  pushHist(x);
  dcSend({ rx: x });
  const codec = cur ? (codecs[cur.codecId] || '').replace('video/', '') : '';
  const tier = hs ? TIERS[Math.min(TIERS.indexOf(recvTier()), TIERS.indexOf(hs.q))] : recvTier();
  $('stat').textContent = `${TIER_LABEL[tier]} ▾ · ${fmtKbps(x.kbps)} · ${x.h}p · ${x.fps} fps${codec ? ' · ' + codec : ''}`;
  $('stat').style.color = lagColor(x.st);
  $('vnow').textContent = `Receiving ${TIER_LABEL[tier]} · ${(cur && cur.frameWidth) || 0}×${x.h} · ${x.fps} fps` + (vq === 'auto' ? ' · adapting to your network' : '');
  $('vwhy').textContent = x.why;
  $('vwhy').style.color = lagColor(x.st);
  $('vnum').textContent = `${fmtKbps(x.kbps)} · loss ${x.loss.toFixed(1)}% · jitter ${x.jit} ms · RTT ${x.rtt} ms · decode ${x.dec.toFixed(1)} ms` + (hs ? ` · encode ${Math.round(hs.enc)} ms` : '');
  drawHist();
  if (stallN >= 2) recoverStall(stall, codec);
}
setInterval(async () => {
  if (!isLive(pc) || tr(T_SCR) === undefined) return;
  try {
    const st = await pc.getStats();
    if (screen) await senderStats(st);
    else if (partner.share) await receiverStats(st);
  } catch (e) { console.warn('stats', e); }
}, STAT_MS);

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

let sceneOn = store.get('dscene', '1') === '1', sceneInit = false, sceneFrames = 0, sceneRaf = 0, lastDraw = 0;
let segReady = null, segWorker = null, segBusy = false, segTurn = 0;
const cuts = [0, 1].map(() => ({ c: document.createElement('canvas'), mask: null, box: null }));

function segWorkerMain() {
  let seg = null;
  self.onmessage = async (e) => {
    const m = e.data;
    if (m.init) {
      try {
        const { FilesetResolver, ImageSegmenter } = await import(m.mp + '/vision_bundle.mjs');
        const files = await FilesetResolver.forVisionTasks(m.mp + '/wasm', true);
        const make = (delegate) => ImageSegmenter.createFromOptions(files, {
          baseOptions: { modelAssetPath: m.model, delegate }, canvas: new OffscreenCanvas(1, 1),
          runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false,
        });
        seg = await make('GPU').catch(() => make('CPU'));
        self.postMessage({ ready: true });
      } catch (err) { self.postMessage({ failed: String(err) }); }
      return;
    }
    let img = null, box = null;
    try {
      seg.segment(m.bmp, (r) => {
        const masks = r.confidenceMasks;
        if (!masks || !masks.length) return;
        const mk = masks[masks.length - 1], w = mk.width, h = mk.height, f = mk.getAsFloat32Array();
        img = new ImageData(w, h);
        const d = img.data;
        let x0 = w, x1 = -1, y0 = h;
        for (let i = 0; i < f.length; i++) {
          const t = Math.min(1, Math.max(0, (f[i] - 0.3) / 0.4));
          d[i * 4 + 3] = t * t * (3 - 2 * t) * 255;
          if (f[i] > 0.5) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; }
        }
        if (x1 - x0 >= w * 0.05) box = { x0: x0 / w, x1: (x1 + 1) / w, y0: y0 / h };
      });
    } catch {}
    m.bmp.close();
    const mask = img && box ? await createImageBitmap(img) : null;
    self.postMessage({ i: m.i, mask, box }, mask ? [mask] : []);
  };
}
function loadSegmenter() {
  if (segReady) return segReady;
  segReady = new Promise((resolve, reject) => {
    const w = segWorker = new Worker(URL.createObjectURL(new Blob([`(${segWorkerMain})()`], { type: 'text/javascript' })), { type: 'module' });
    w.onerror = reject;
    w.onmessage = (e) => {
      const m = e.data;
      if (m.ready) return resolve();
      if (m.failed) return reject(new Error(m.failed));
      segBusy = false;
      const o = cuts[m.i];
      if (o.mask) o.mask.close();
      o.mask = m.mask;
      const nb = m.box, ob = o.box;
      o.box = !nb ? null : ob ? { x0: ob.x0 + (nb.x0 - ob.x0) * 0.4, x1: ob.x1 + (nb.x1 - ob.x1) * 0.4, y0: ob.y0 + (nb.y0 - ob.y0) * 0.4 } : nb;
    };
    w.postMessage({ init: true, mp: MP, model: SEG_MODEL });
  });
  segReady.catch(() => { if (segWorker) segWorker.terminate(); segWorker = null; segReady = null; });
  return segReady;
}
function setScene(on) {
  sceneOn = on;
  store.set('dscene', on ? '1' : '0');
  $('sceneOn').checked = on;
  if (!on) { $('dframe').classList.remove('scene'); $('sceneNote').textContent = ''; return; }
  $('sceneNote').textContent = 'Loading (about 4 MB, first time only)…';
  loadSegmenter().then(() => {
    $('sceneNote').textContent = '';
    if (sceneOn) { $('dframe').classList.add('scene'); kickScene(); }
  }).catch(() => { $('sceneNote').textContent = "Same scene isn't available on this device."; setSceneOff(); });
}
function setSceneOff() { sceneOn = false; $('sceneOn').checked = false; $('dframe').classList.remove('scene'); }
const kickScene = () => { if (!sceneRaf) sceneRaf = requestAnimationFrame(drawScene); };

function requestMask(slots) {
  if (segBusy) return;
  for (let n = 0; n < 2; n++) {
    const i = segTurn = 1 - segTurn, v = slots[i].v;
    if (!slots[i].on || !v.videoWidth || v.readyState < 2) continue;
    segBusy = true;
    createImageBitmap(v, { resizeWidth: 256, resizeHeight: Math.round((256 * v.videoHeight) / v.videoWidth), resizeQuality: 'low' })
      .then((bmp) => segWorker.postMessage({ i, bmp }, [bmp]))
      .catch(() => { segBusy = false; });
    return;
  }
}
function drawScene(now) {
  sceneRaf = 0;
  if (!sceneOn || !segWorker || !roomCode || view !== 'studio') return;
  sceneRaf = requestAnimationFrame(drawScene);
  if (now - lastDraw < 1000 / SCENE_FPS) return;
  lastDraw = now;
  const me = { v: $('selfv'), on: !!myCam, mirror: true };
  const you = { v: $('pcam'), on: isLive(pc) && !$('youBox').classList.contains('off'), mirror: false };
  const slots = role === 'view' ? [you, me] : [me, you];
  requestMask(slots);
  const cv = $('scene'), f = $('dframe'), k = Math.min(devicePixelRatio || 1, 1.5, SCENE_MAX_W / f.clientWidth);
  const W = Math.round(f.clientWidth * k), H = Math.round(f.clientHeight * k);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext('2d');
  g.clearRect(0, 0, W, H);
  slots.forEach((s, i) => {
    const o = cuts[i], b = o.box, v = s.v;
    if (!s.on || !o.mask || !b || !v.videoWidth) return;
    const vw = v.videoWidth, vh = v.videoHeight;
    if (o.c.width !== vw || o.c.height !== vh) { o.c.width = vw; o.c.height = vh; }
    const cg = o.c.getContext('2d');
    cg.globalCompositeOperation = 'copy';
    cg.drawImage(v, 0, 0, vw, vh);
    cg.globalCompositeOperation = 'destination-in';
    cg.drawImage(o.mask, 0, 0, vw, vh);
    const pad = 0.04, bx0 = Math.max(0, b.x0 - pad), bx1 = Math.min(1, b.x1 + pad), by0 = Math.max(0, b.y0 - pad);
    const sx = bx0 * vw, sw = (bx1 - bx0) * vw, sy = by0 * vh, sh = vh - sy;
    const sc = Math.min((H * 0.9) / sh, (W * 0.6) / sw), dw = sw * sc, dh = sh * sc;
    const x = (i ? 0.7 : 0.3) * W - dw / 2, y = H - dh;
    g.save();
    if (s.mirror) { g.translate(x + dw, y); g.scale(-1, 1); g.drawImage(o.c, sx, sy, sw, sh, 0, 0, dw, dh); }
    else g.drawImage(o.c, sx, sy, sw, sh, x, y, dw, dh);
    g.restore();
  });
  sceneFrames++;
}

const ROOTS = {
  nobar: { root: 'nobar', bar: 'nbar', tiles: 'ntiles', info: 'qinfo', msg: 'smsg', video: 'screenv' },
  time: { root: 'time', bar: 'tbar', tiles: null, info: 'reacts', msg: 'tmsg', video: 'tscreen' },
  studio: { root: 'studio', bar: 'dbar', tiles: null, info: 'dpick', msg: 'dmsg', video: null },
};
let R = ROOTS.nobar, barTimer = 0;
let tilePos = (() => { try { return JSON.parse(store.get('tp', '')) || { x: 1, y: 0 }; } catch { return { x: 1, y: 0 }; } })();
const rootEl = () => $(R.root);
const isImmersive = () => rootEl().classList.contains('immersive');
const capH = () => { const c = rootEl().querySelector('.cap'); return c ? c.offsetHeight : 0; };
function tileRoom(box) {
  const r = rootEl();
  return { w: Math.max(0, r.clientWidth - box.offsetWidth - 2 * TILE_M), h: Math.max(0, r.clientHeight - box.offsetHeight - capH() - TILE_M - $(R.bar).offsetHeight) };
}
function placeTiles() {
  if (!R.tiles) return;
  const box = $(R.tiles);
  if (!isImmersive()) { box.style.left = box.style.top = ''; return; }
  const r = tileRoom(box);
  box.style.left = TILE_M + tilePos.x * r.w + 'px';
  box.style.top = capH() + TILE_M + tilePos.y * r.h + 'px';
}
function enableTileDrag(box) {
  const clamp = (v) => Math.min(1, Math.max(0, v));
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
    tilePos = { x: r.w ? clamp((e.clientX - grab.x - TILE_M) / r.w) : 0, y: r.h ? clamp((e.clientY - grab.y - capH() - TILE_M) / r.h) : 0 };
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
}
const busy = () => (R.msg && !$(R.msg).hidden) || (R.info && !$(R.info).hidden);
function showBar() {
  rootEl().classList.remove('idle');
  clearTimeout(barTimer);
  barTimer = setTimeout(() => { if (!busy()) rootEl().classList.add('idle'); }, 3000);
}
function onViewTap(e) {
  if (!isImmersive()) return;
  if (e.target.closest(`#${R.bar}, #${R.info}, .tiles, .cap, .pipctl`)) return showBar();
  if (!rootEl().classList.contains('idle') && !(R.msg && !$(R.msg).hidden)) {
    clearTimeout(barTimer); if (R.info && R.info !== 'reacts') $(R.info).hidden = true; rootEl().classList.add('idle');
  } else showBar();
}

function onRoomView(v) {
  if (!roomCode || v === 'home') return;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  R = ROOTS[v];
  for (const id of Object.keys(ROOTS)) $(id).hidden = v !== id;
  $('rtimer').hidden = $('toStudio').hidden = v !== 'time';
  paintTitle();
  if (v === 'studio') {
    if (!sceneInit) { sceneInit = true; setScene(sceneOn); }
    kickScene();
  }
  if (v !== 'nobar' && !touched) { touched = true; (async () => { if (!myCam) await toggleMedia('video', true); if (!myMic) await toggleMedia('audio', true); })(); }
  if (v === 'time') paintTime();
  placeTiles();
}
function enterRoom(code) {
  roomCode = code; room = 'd-' + code; active = true; role = null; peerId = peerKey = null;
  touched = false;
  $('rcode').textContent = code;
  $('sceneOn').checked = sceneOn;
  applyBg(bg);
  showSelf();
  setWaiting('Connecting…');
  cfgReady.then(() => { if (roomCode === code) connect(() => { role = null; send({ t: 'host', room, key: hostKey() }); }); });
}
function leaveRoom() {
  if (role === 'host') send({ t: 'end' });
  active = false;
  closeWs(); closePc();
  if (screen) { screen.getTracks().forEach((t) => t.stop()); screen = null; }
  stopMedia();
  roomCode = room = role = peerId = peerKey = null;
  partner = blankPartner();
  waitText = '';
  showUnmute(false);
  $('sound').srcObject = $('ptile').srcObject = $('pcam').srcObject = $('screenv').srcObject = $('tyou').srcObject = $('tscreen').srcObject = null;
  callStart = 0;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
function placeBoxes() { $('meBox').style.order = role === 'view' ? 1 : 0; }

async function onRoomMsg(m) {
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
    if (m.id === peerId) { peerId = null; partnerGone(); }
    return;
  }
  if (m.t === 'host-left') {
    if (m.ended) {
      closeWs(); partnerGone();
      return connect(() => { role = null; send({ t: 'host', room, key: hostKey() }); });
    }
    if (!isLive(pc)) setWaiting('Your partner is reconnecting…');
    return;
  }
  if (m.t !== 'signal') return;
  const d = m.data || {};
  if (d.full) { active = false; closeWs(); return setWaiting('This room already has two people.'); }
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
    await setRemote(pc, d.sdp).catch(() => {});
    await flushIce();
    return applyParams();
  }
  if (d.ice && pc) {
    if (pc.remoteDescription) await pc.addIceCandidate(d.ice).catch(() => {});
    else iceQ.push(d.ice);
  }
}

for (const [k, css] of Object.entries(BGS)) {
  const b = document.createElement('button');
  b.dataset.bg = k; b.style.background = css; b.ariaLabel = k;
  b.onclick = () => setBg(k);
  $('swatches').append(b);
}
for (const [k, p] of Object.entries(PRESETS)) $('q1').add(new Option(p.label, k));
for (const [k, p] of Object.entries(PRESETS)) $('vq').add(new Option(p.label, k));
$('q1').value = quality;
$('q1').onchange = () => { quality = $('q1').value; store.set('q', quality); applyParams(); };
$('vq').value = vq;
$('vq').onchange = () => { vq = $('vq').value; store.set('vq', vq); autoTier = TIERS.length - 1; bad = good = 0; toPartner({ me: mine() }); };
for (const { color, label } of Object.values(LAG)) {
  const sp = document.createElement('span'), i = document.createElement('i');
  i.style.background = color;
  sp.append(i, label);
  document.querySelector('.legend').append(sp);
}
const hasMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
for (const b of document.querySelectorAll('.media')) { b.hidden = !hasMedia; b.onclick = () => toggleMedia(b.dataset.k); }
$('shareBtn').hidden = !canShare;
$('noShare').hidden = canShare;
$('shareBtn').onclick = () => (screen ? stopShare() : startShare());
$('stat').onclick = () => { $('qinfo').hidden = !$('qinfo').hidden; drawHist(); showBar(); };
$('bgBtn').onclick = () => { $('dpick').hidden = !$('dpick').hidden; showBar(); };
$('bgUp').onclick = () => $('bgFile').click();
$('sceneOn').onchange = () => setScene($('sceneOn').checked);
$('bgFile').onchange = () => { const f = $('bgFile').files[0]; $('bgFile').value = ''; if (f) uploadBg(f); };
$('rcopy').onclick = () => copyLink($('rcopy'), 'Copy link');
for (const b of document.querySelectorAll('.unmute')) b.onclick = playSound;
for (const b of document.querySelectorAll('.leave')) b.onclick = () => { leaveRoom(); go('home', null); };
for (const b of document.querySelectorAll('.fs')) {
  b.onclick = () => {
    const r = rootEl(), v = R.video && $(R.video);
    if (document.fullscreenElement) document.exitFullscreen();
    else if (r.requestFullscreen) r.requestFullscreen().catch(() => {});
    else if (v && v.webkitEnterFullscreen) v.webkitEnterFullscreen();
  };
}
document.addEventListener('fullscreenchange', () => {
  for (const id of Object.keys(ROOTS)) {
    const on = document.fullscreenElement === $(id);
    $(id).classList.toggle('immersive', on);
    $(id).querySelector('.fs').textContent = on ? 'Exit full screen' : 'Full screen';
  }
  placeTiles();
  showBar();
});
for (const id of Object.keys(ROOTS)) {
  $(id).addEventListener('click', onViewTap);
  $(id).addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && isImmersive()) showBar(); });
}
enableTileDrag($('ntiles'));
addEventListener('resize', placeTiles);
addEventListener('keydown', () => { if (roomCode) showBar(); });
addEventListener('pagehide', () => { if (role === 'host') send({ t: 'end' }); });

const REACTS = ['♥', '★', 'HAHA', 'MISS YOU'];
const CORNERS = ['br', 'bl', 'tl', 'tr'];
let callStart = 0, timeMode = 'pip', avaRaf = 0, avaLast = 0;
const fmtDur = (ms) => { const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = String(Math.floor(t / 60) % 60).padStart(2, '0'), x = String(t % 60).padStart(2, '0'); return (h ? h + ':' : '') + m + ':' + x; };
const mySprite = () => (role === 'view' ? 'a' : 'b');
const youSprite = () => (role === 'view' ? 'b' : 'a');

function paintTime() {
  if (!roomCode) return;
  const live = isLive(pc), ft = $('ft'), t = tr(T_SCR);
  const share = screen || (live && partner.share && t ? new MediaStream([t.receiver.track]) : null);
  ft.dataset.mode = share ? 'screen' : timeMode;
  const v = $('tscreen'), cur = v.srcObject && v.srcObject.getVideoTracks()[0], next = share && share.getVideoTracks()[0];
  if (cur !== next) { v.srcObject = share; if (share) v.play().catch(() => {}); }
  const youCam = live && partner.cam;
  $('fMe').classList.toggle('novid', !myCam);
  $('fYou').classList.toggle('novid', !youCam);
  $('fMe').querySelector('em').textContent = myCam ? 'Live' : 'Virtual';
  $('fYou').querySelector('em').textContent = youCam ? 'Live' : 'Preview';
  for (const b of document.querySelectorAll('.share2')) {
    b.classList.toggle('on', !!screen);
    b.lastChild.textContent = screen ? 'Stop screen' : 'Share screen';
    b.hidden = !canShare;
  }
  $('modeBtn').lastChild.textContent = timeMode === 'pip' ? 'Split 50/50' : 'PiP mode';
  $('modeBtn').setAttribute('aria-pressed', timeMode === 'split');
  if (!avaRaf) avaRaf = requestAnimationFrame(drawAvas);
}
function drawAvas(now) {
  avaRaf = 0;
  if (!roomCode || view !== 'time') return;
  const feeds = [['fMe', mySprite(), 0], ['fYou', youSprite(), 1]].filter(([id]) => $(id).classList.contains('novid'));
  if (!feeds.length) return;
  avaRaf = requestAnimationFrame(drawAvas);
  if (now - avaLast < 110) return;
  avaLast = now;
  for (const [id, who, k] of feeds) {
    const cv = $(id).querySelector('.ava'), w = cv.clientWidth, h = cv.clientHeight;
    if (!w) continue;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    drawAvatar(cv.getContext('2d'), 0, 0, w, h, who, now / 1000, TONES[(who === 'b' ? 0 : 1)], false);
  }
  if (callStart) $('rtimer').textContent = fmtDur(Date.now() - callStart);
}
setInterval(() => { $('rtimer').textContent = callStart ? fmtDur(Date.now() - callStart) : '00:00'; }, 1000);

function showReact(sym, theirs) {
  const el = document.createElement('div');
  el.className = 'rx' + (theirs ? ' them' : '');
  el.textContent = sym;
  el.style.left = 10 + Math.random() * 70 + '%';
  el.addEventListener('animationend', () => el.remove());
  $('tfx').append(el);
}
function sendReact(sym) {
  showReact(sym, false);
  dcSend({ react: sym });
}
function toast(text) {
  const t = $('ttoast');
  t.textContent = text; t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 2200);
}
function shutter() {
  try {
    const ac = shutter.ac || (shutter.ac = new AudioContext()), n = ac.sampleRate * 0.08, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
    const src = ac.createBufferSource(), g = ac.createGain();
    g.gain.value = 0.35; src.buffer = buf; src.connect(g).connect(ac.destination); src.start();
  } catch {}
}
function coverDraw(g, src, x, y, w, h, mirror) {
  const sw = src.videoWidth, sh = src.videoHeight, s = Math.max(w / sw, h / sh), cw = w / s, ch = h / s;
  g.save();
  if (mirror) { g.translate(x + w, y); g.scale(-1, 1); x = 0; y = 0; }
  g.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, x, y, w, h);
  g.restore();
}
function livePhoto() {
  shutter();
  const f = document.createElement('i');
  f.className = 'flash';
  f.addEventListener('animationend', () => f.remove());
  $('tfx').append(f);
  const W = 1200, H = 820, c = document.createElement('canvas'), g = c.getContext('2d'), now = new Date();
  c.width = W; c.height = H;
  g.fillStyle = '#0A0A0A'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#F3ACF0'; g.lineWidth = 4; g.strokeRect(2, 2, W - 4, H - 4);
  const L = glyphCells('DUET TIME');
  g.fillStyle = '#F3ACF0';
  for (const [x, y] of L.cells) g.fillRect(40 + x * 4, 40 + y * 4, 4, 4);
  g.font = '600 17px "JetBrains Mono",monospace'; g.textAlign = 'right'; g.textBaseline = 'middle';
  g.fillText(now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase() + ' · ' + now.toTimeString().slice(0, 5), W - 40, 58);
  g.textAlign = 'left';
  const top = 110, sh = 560, half = (W - 80) / 2, live = isLive(pc);
  const halves = [[$('tme'), !!myCam, mySprite(), $('ft').classList.contains('mirror')], [$('tyou'), live && partner.cam, youSprite(), false]];
  halves.forEach(([v, on, who, mir], i) => {
    const x = 40 + i * half;
    if (on && v.videoWidth) coverDraw(g, v, x, top, half, sh, mir);
    else drawAvatar(g, x, top, half, sh, who, performance.now() / 1000, TONES[who === 'b' ? 0 : 1], true);
  });
  g.strokeStyle = '#F3ACF0'; g.lineWidth = 3; g.strokeRect(40, top, W - 80, sh);
  g.beginPath(); g.moveTo(40 + half, top); g.lineTo(40 + half, top + sh); g.stroke();
  g.fillStyle = '#F3ACF0'; g.textBaseline = 'top';
  g.font = '600 24px "Inter Tight",sans-serif';
  g.fillText('Duet Time · ' + fmtDur(callStart ? Date.now() - callStart : 0), 40, top + sh + 24);
  g.font = '500 15px "JetBrains Mono",monospace';
  g.fillText(`${myName() || 'You'} & ${partner.name || 'Partner'}`.toUpperCase(), 40, top + sh + 60);
  c.toBlob((b) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = `kino-live-photo-${now.toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, 'image/png');
  toast('Live Photo saved to your downloads');
}

for (const b of document.querySelectorAll('[data-react]')) b.onclick = () => sendReact(b.dataset.react);
for (const b of document.querySelectorAll('.share2')) b.onclick = () => (screen ? stopShare() : startShare());
$('modeBtn').onclick = () => { timeMode = timeMode === 'pip' ? 'split' : 'pip'; paintTime(); };
$('mirrorBtn').onclick = () => $('mirrorBtn').setAttribute('aria-pressed', $('ft').classList.toggle('mirror'));
$('ft').classList.add('mirror');
$('reactBtn').onclick = () => { const r = $('reacts'); r.hidden = !r.hidden; $('reactBtn').setAttribute('aria-pressed', !r.hidden); showBar(); };
$('liveBtn').onclick = livePhoto;
for (const b of document.querySelectorAll('.pc')) {
  b.onclick = (e) => {
    e.stopPropagation();
    const ft = $('ft');
    if (b.dataset.act === 'swap') ft.dataset.main = ft.dataset.main === 'you' ? 'me' : 'you';
    else ft.dataset.corner = CORNERS[(CORNERS.indexOf(ft.dataset.corner) + 1) % CORNERS.length];
  };
}
