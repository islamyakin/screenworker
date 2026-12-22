'use strict';
let vpc = null, vpending = [], lastAgain = 0, vmode = 'text';
let vscr = [], vup = {}, vwho = [];
let vdc = null, vhs = null;
let vhist = [], vprev = null;
let vq = TIERS.includes(store.get('vq')) ? store.get('vq') : 'auto';
let autoTier = TIERS.length - 1, bad = 0, good = 0;
const vTier = () => (vq === 'auto' ? TIERS[autoTier] : vq);
const isScreenMid = (mid) => !mid || !vscr.length || vscr.includes(mid);

function setMsg(t) { $('msg').textContent = t; $('msg').hidden = !t; if (t) showBar(); }
function setVDot(cls) { $('vdot').className = 'dot ' + cls; }

function newViewerPc() {
  const pc = new RTCPeerConnection({ iceServers });
  pc.ontrack = (e) => {
    if (!isScreenMid(e.transceiver.mid)) return;
    const v = $('remote');
    const s = e.streams[0] || (v.srcObject instanceof MediaStream ? v.srcObject : new MediaStream());
    if (!e.streams[0]) s.addTrack(e.track);
    if (v.srcObject !== s) v.srcObject = s;
    if (e.track.kind === 'audio' && !soundOn) $('unmute').hidden = false;
    v.muted = !soundOn;
    v.play().catch(() => {});
  };
  pc.onicecandidate = (e) => { if (e.candidate) signal('host', { ice: e.candidate }); };
  pc.ondatachannel = (e) => {
    if (pc !== vpc) return;
    vdc = e.channel;
    vdc.onmessage = (ev) => { try { vhs = { ...JSON.parse(ev.data), at: Date.now() }; } catch {} };
  };
  pc.onconnectionstatechange = () => {
    if (pc !== vpc) return;
    const s = pc.connectionState;
    if (s === 'connected') { setVDot('on'); setMsg(''); return; }
    if (s !== 'failed' && s !== 'disconnected') return;
    setVDot('wait');
    setTimeout(() => {
      if (pc !== vpc || !['failed', 'disconnected'].includes(pc.connectionState)) return;
      setMsg('Connection is choppy, retrying…');
      askAgain();
    }, s === 'failed' ? 0 : 4000);
  };
  return pc;
}

function closeV() {
  if (vpc) { try { vpc.close(); } catch {} vpc = null; }
  $('remote').srcObject = null;
  $('unmute').hidden = true;
  vwho = []; vdc = null; vhs = null; vhist = []; vprev = null;
  renderViewTiles();
  setVDot('wait');
}

function askAgain() {
  if (Date.now() - lastAgain < 5000) return;
  lastAgain = Date.now();
  signal('host', { again: true });
}

async function onOffer(d) {
  if (d.re && vpc && vpc.signalingState === 'stable') {
    try {
      vscr = d.scr || vscr;
      await vpc.setRemoteDescription(d.sdp);
      await answer(vpc, d);
    } catch (e) { console.warn('re-offer', e); askAgain(); }
    return;
  }
  closeV();
  const pc = vpc = newViewerPc();
  vpending = [];
  vscr = d.scr || [];
  try {
    await pc.setRemoteDescription(d.sdp);
    applyMode(d.mode || vmode);
    await preferHwDecode(pc);
    await answer(pc, d);
    for (const c of vpending) pc.addIceCandidate(c).catch(() => {});
    vpending = [];
    if (document.hidden && !document.pictureInPictureElement) signal('host', { pause: true });
  } catch (e) { console.warn('offer', e); askAgain(); }
}

async function answer(pc, d) {
  vup = d.up || {};
  for (const t of pc.getTransceivers()) if (t.mid === vup.a || t.mid === vup.v) t.direction = 'sendonly';
  await pc.setLocalDescription(await pc.createAnswer());
  signal('host', { sdp: pc.localDescription });
  vwho = d.who || [];
  sendMe();
}

function applyMode(m) {
  vmode = m === 'motion' ? 'motion' : 'text';
  if (!vpc) return;
  for (const t of vpc.getTransceivers()) {
    try { if (vscr.includes(t.mid) && 'jitterBufferTarget' in t.receiver) t.receiver.jitterBufferTarget = vmode === 'motion' ? 600 : null; } catch {}
  }
}

const DEC_ORDER = ['video/AV1', 'video/VP9', 'video/H264', 'video/VP8'];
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

const badCodecs = new Set((() => { try { return JSON.parse(store.get('badc', '[]')); } catch { return []; } })());

async function preferHwDecode(pc) {
  try {
    const hw = await hwDecoders;
    if (!hw.size && !badCodecs.size) return;
    const rank = (c) => (badCodecs.has(c.mimeType) ? 100 : 0) + (hw.has(c.mimeType) ? 0 : 10) + (DEC_ORDER.indexOf(c.mimeType) + 1 || 9);
    const codecs = [...RTCRtpReceiver.getCapabilities('video').codecs].sort((a, b) => rank(a) - rank(b));
    for (const tr of pc.getTransceivers()) {
      if (tr.receiver.track.kind === 'video' && tr.setCodecPreferences) tr.setCodecPreferences(codecs);
    }
  } catch (e) { console.warn('codec pref', e); }
}

async function onViewMsg(m) {
  if (m.t === 'joined') {
    setMsg(m.host ? 'Connecting to the sharer…' : 'Waiting for the sharer to start…');
  } else if (m.t === 'host-here') {
    if (!isLive(vpc)) setMsg('Connecting to the sharer…');
  } else if (m.t === 'host-left') {
    if (!m.ended && isLive(vpc)) return;
    closeV();
    setMsg(m.ended ? 'The sharer stopped. This page will come back automatically if they start again.' : 'The sharer disconnected, waiting…');
  } else if (m.t === 'signal') {
    const d = m.data || {};
    if (d.sdp && d.sdp.type === 'offer') await onOffer(d);
    else if (d.who) { vwho = d.who; renderViewTiles(); }
    else if (d.mode) applyMode(d.mode);
    else if (d.ice) {
      if (vpc && vpc.remoteDescription) vpc.addIceCandidate(d.ice).catch(() => {});
      else vpending.push(d.ice);
    }
  } else if (m.t === 'error') {
    setMsg(m.msg);
    active = false;
    closeWs();
  }
}

function sendMe() {
  attachUplink();
  renderViewTiles();
  if (vpc) signal('host', { me: { cam: !!myCam, mic: !!myMic, q: vTier() } });
}
function attachUplink() {
  for (const [k, track] of [['a', myMic], ['v', myCam]]) {
    const tr = transceiverByMid(vpc, vup[k]);
    if (!tr) continue;
    tr.sender.replaceTrack(track).catch(() => {});
    const prm = tr.sender.getParameters();
    if (!prm.encodings || !prm.encodings[0]) continue;
    prm.encodings[0].maxBitrate = k === 'a' ? MIC_BPS : CAM_BPS;
    tr.sender.setParameters(prm).catch(() => {});
  }
}
function renderViewTiles() {
  const track = (mid) => { const t = transceiverByMid(vpc, mid); return t ? t.receiver.track : null; };
  const list = vwho.map((w) => ({ key: w.key, label: w.label, a: w.mic ? track(w.a) : null, v: w.cam ? track(w.v) : null }));
  renderTiles($('vtiles'), [...selfTile(), ...list]);
  placeTiles();
  if (!soundOn && list.some((w) => w.a)) $('unmute').hidden = false;
}

function setViewerQuality(q) {
  vq = q; store.set('vq', q);
  autoTier = TIERS.length - 1; bad = good = 0;
  sendMe();
}

function autoQuality(x, hs) {
  if (vq !== 'auto') return;
  if (x.st === 'ok') {
    bad = 0; good++;
    const next = autoTier < TIERS.length - 1 && PRESETS[vmode][TIERS[autoTier + 1]];
    const roomy = next && hs && hs.bwe * 1000 > 1.2 * next.bitrate;
    if (next && (good >= 15 || (good >= 5 && roomy))) { good = 0; autoTier++; sendMe(); }
    return;
  }
  good = 0;
  if (++bad < 2) return;
  bad = 0;
  const cur = Math.min(autoTier, hs ? TIERS.indexOf(hs.q) : TIERS.length - 1);
  if (cur > 0) { autoTier = cur - 1; sendMe(); }
}

function readInbound(st) {
  const codecs = {};
  let bytes = 0, video = null, rtt = 0;
  st.forEach((r) => { if (r.type === 'codec') codecs[r.id] = r.mimeType; });
  st.forEach((r) => {
    if (r.type === 'inbound-rtp') {
      bytes += r.bytesReceived || 0;
      if (r.kind === 'video' && isScreenMid(r.mid)) video = r;
    } else if (isActivePair(r)) rtt = (r.currentRoundTripTime || 0) * 1000;
  });
  return { bytes, video, rtt, codec: video ? (codecs[video.codecId] || '').replace('video/', '') : '' };
}

function stallKind(dBytes, dDecoded, dShown, loss) {
  if (dBytes > 20000 && dDecoded === 0 && loss < 3) return 'decode';
  if (dShown === 0 && dDecoded >= 5) return 'render';
  return null;
}
let stallN = 0;

function recoverStall(kind, codec) {
  stallN = 0;
  if (kind === 'render') {
    const el = $('remote'), s = el.srcObject;
    el.srcObject = null; el.srcObject = s;
    el.play().catch(() => {});
    return;
  }
  if (codec) { badCodecs.add('video/' + codec); store.set('badc', JSON.stringify([...badCodecs])); }
  setMsg('Video froze, reconnecting with another codec…');
  lastAgain = 0;
  askAgain();
}

async function viewerStats() {
  if (!isLive(vpc)) return;
  const now = performance.now(), { bytes, video: cur, rtt, codec } = readInbound(await vpc.getStats());
  const el = $('remote'), q = el.getVideoPlaybackQuality ? el.getVideoPlaybackQuality() : null;
  const prev = vprev && vprev.pc === vpc ? vprev : null;
  vprev = { pc: vpc, bytes, t: now, video: cur, shown: q ? q.totalVideoFrames : null };

  const d = (k) => (cur && prev && prev.video ? (cur[k] || 0) - (prev.video[k] || 0) : 0);
  const lost = Math.max(0, d('packetsLost')), got = d('packetsReceived');
  const kbps = prev ? Math.max(0, (bytes - prev.bytes) * 8 / (now - prev.t)) : 0;
  const x = {
    kbps: Math.round(kbps),
    fps: Math.round((cur && cur.framesPerSecond) || 0),
    loss: lost + got > 0 ? +(lost * 100 / (lost + got)).toFixed(1) : 0,
    jit: Math.round(((cur && cur.jitter) || 0) * 1000),
    dec: d('framesDecoded') > 0 ? +(d('totalDecodeTime') * 1000 / d('framesDecoded')).toFixed(1) : 0,
    frz: vmode === 'motion' && d('freezeCount') > 0,
    rtt: Math.round(rtt),
  };

  const dShown = prev && prev.shown > 0 && vprev.shown != null ? vprev.shown - prev.shown : null;
  const stall = document.hidden ? null : stallKind(d('bytesReceived'), d('framesDecoded'), dShown, x.loss);
  stallN = stall ? stallN + 1 : 0;
  x.stall = !!stall;
  const hs = vhs && Date.now() - vhs.at < 3 * STAT_MS ? vhs : null;
  Object.assign(x, classify(x, hs));
  autoQuality(x, hs);
  x.auto = vq === 'auto';
  pushHist(vhist, x);
  if (vdc && vdc.readyState === 'open') vdc.send(JSON.stringify(x));
  showViewerStats(x, hs, cur, codec);
  if (stallN >= 2) recoverStall(stall, codec);
}

function showViewerStats(x, hs, video, codec) {
  const w = (video && video.frameWidth) || 0, h = (video && video.frameHeight) || 0;
  const tier = hs ? TIERS[Math.min(TIERS.indexOf(vTier()), TIERS.indexOf(hs.q))] : vTier();
  $('stat').textContent = `${TIER_LABEL[tier]} ▾ · ${fmtKbps(x.kbps)} · ${h}p · ${x.fps} fps${codec ? ' · ' + codec : ''}`;
  $('vnow').textContent = `Now ${TIER_LABEL[tier]} · ${w}×${h} · ${x.fps} fps` + (vq === 'auto' ? ' · adapting to network' : '');
  $('stat').style.color = lagColor(x.st);
  $('vwhy').textContent = x.why;
  $('vwhy').style.color = lagColor(x.st);
  $('vnum').textContent = `${fmtKbps(x.kbps)} · loss ${fmtNum(x.loss, 1)}% · jitter ${x.jit} ms · RTT ${x.rtt} ms · decode ${fmtNum(x.dec, 1)} ms` +
    (hs ? ` · encode host ${Math.round(hs.enc)} ms` : '');
  if (!$('vinfo').hidden) drawHist($('vhist'), vhist);
}

function startView(code) {
  role = 'view'; room = code; active = true;
  history.replaceState(null, '', '?r=' + code);
  $('vroom').textContent = 'ROOM ' + code;
  show('view');
  setMsg('Connecting…');
  cfgReady.then(() => connect(() => send({ t: 'join', room: code })));
}

function leaveView() {
  active = false; role = null;
  closeWs(); closeV(); stopMedia(); renderViewTiles();
  location.href = '/';
}

let tilePos = (() => { try { return JSON.parse(store.get('tp', '')) || { x: 1, y: 0 }; } catch { return { x: 1, y: 0 }; } })();

const capHeight = () => $('view').querySelector('.cap').offsetHeight;
function tileRoom(box) {
  return {
    w: Math.max(0, $('view').clientWidth - box.offsetWidth - 2 * TILE_M),
    h: Math.max(0, $('view').clientHeight - box.offsetHeight - capHeight() - TILE_M - $('bar').offsetHeight),
  };
}
function placeTiles() {
  const box = $('vtiles'), r = tileRoom(box);
  box.style.left = TILE_M + tilePos.x * r.w + 'px';
  box.style.top = capHeight() + TILE_M + tilePos.y * r.h + 'px';
}
function enableTileDrag() {
  const box = $('vtiles'), clamp = (v) => Math.min(1, Math.max(0, v));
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
const isImmersive = () => $('view').classList.contains('immersive');
function showBar() {
  $('view').classList.remove('idle');
  clearTimeout(barTimer);
  barTimer = setTimeout(() => { if ($('msg').hidden && $('vinfo').hidden) $('view').classList.add('idle'); }, 3000);
}
function onViewTap(e) {
  if (!isImmersive()) return;
  if (e.target.closest('#bar, #vinfo, #vtiles, .cap')) return showBar();
  if (!$('view').classList.contains('idle') && $('msg').hidden) {
    clearTimeout(barTimer); $('vinfo').hidden = true; $('view').classList.add('idle');
  } else showBar();
}

$('vq').value = vq;
$('vq').onchange = () => setViewerQuality($('vq').value);
$('stat').onclick = () => {
  $('vinfo').hidden = !$('vinfo').hidden;
  drawHist($('vhist'), vhist);
  showBar();
};
$('unmute').onclick = unmuteAll;
$('leave').onclick = leaveView;
$('fs').onclick = () => {
  const el = $('view'), v = $('remote');
  if (document.fullscreenElement) document.exitFullscreen();
  else if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
};
document.addEventListener('fullscreenchange', () => {
  const on = document.fullscreenElement === $('view');
  $('view').classList.toggle('immersive', on);
  $('fs').textContent = on ? 'Exit full screen' : 'Full screen';
  placeTiles();
  showBar();
});
$('view').addEventListener('click', onViewTap);
$('view').addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') showBar(); });
addEventListener('keydown', showBar);
enableTileDrag();
document.addEventListener('visibilitychange', () => {
  if (vpc) signal('host', { pause: document.hidden && !document.pictureInPictureElement });
});
const initial = new URLSearchParams(location.search).get('r');
if (initial && ROOM_RE.test(initial)) startView(initial); else location.replace('/');

Object.assign(page, {
  onMessage: onViewMsg,
  onReconnecting: () => { if (!isLive(vpc)) setMsg('Lost connection to the server, reconnecting…'); },
  onMediaChange: sendMe,
});
setInterval(() => { if (role === 'view') viewerStats().catch((e) => console.warn('stats', e)); }, STAT_MS);
