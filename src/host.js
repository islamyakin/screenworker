'use strict';
let stream = null, vtrack = null, atrack = null, hostKey = null;
let quality = TIERS.includes(store.get('q')) ? store.get('q') : 'hemat';
let content = store.get('c') === 'motion' ? 'motion' : 'text';
const peers = new Map();
const labels = new Map();
let nextNo = 1;

const preset = () => PRESETS[content][quality];

const tierOf = (p) => TIERS[Math.min(TIERS.indexOf(quality), TIERS.includes(p.vq) ? TIERS.indexOf(p.vq) : TIERS.length - 1)];
const presetFor = (p) => PRESETS[content][tierOf(p)];
const scaleFor = (pr) => Math.max(1, ((vtrack && vtrack.getSettings().height) || 1080) / pr.maxH);

function fillQuality() {
  const sel = $('q1');
  sel.length = 0;
  for (const [k, p] of Object.entries(PRESETS[content])) sel.add(new Option(p.label, k));
  sel.value = quality;
  $('aud').checked = content === 'motion';
  $('tip').hidden = content !== 'motion';
  updateNote();
}
function updateNote() {
  const per = (preset().bitrate + (atrack || content === 'motion' ? AUDIO_BPS[content] : 0)) / 1e6;
  const n = content === 'motion' ? 3 : 10;
  $('note').textContent = `Each viewer uses your own upload. This setting with ${n} viewer${n === 1 ? '' : 's'} ≈ ${fmtNum(per * n, 1)} Mbps upload.`;
}
function setQuality(q) {
  quality = q; store.set('q', q);
  $('q1').value = q;
  if (vtrack) vtrack.applyConstraints({ frameRate: { max: preset().fps } }).catch(() => {});
  for (const p of peers.values()) applyParams(p);
  updateNote();
}
function setContent(c) {
  const changed = content !== c;
  content = c; store.set('c', c);
  $('c1').value = c;
  if (changed || !vtrack) fillQuality();
  if (vtrack) {
    if ('contentHint' in vtrack) vtrack.contentHint = c === 'text' ? 'text' : 'motion';
    vtrack.applyConstraints({ frameRate: { max: preset().fps } }).catch(() => {});
  }
  if (atrack && 'contentHint' in atrack) atrack.contentHint = c === 'motion' ? 'music' : 'speech';
  for (const [id, p] of peers) {
    applyParams(p);
    if (changed) signal(id, { mode: c });
  }
}

function preferCodecs(tr) {
  try {
    if (!tr.setCodecPreferences || !RTCRtpReceiver.getCapabilities) return;
    const order = ['video/AV1', 'video/VP9', 'video/VP8', 'video/H264'];
    const rank = (c) => { const i = order.indexOf(c.mimeType); return i < 0 ? 99 : i; };
    tr.setCodecPreferences([...RTCRtpReceiver.getCapabilities('video').codecs].sort((a, b) => rank(a) - rank(b)));
  } catch (e) { console.warn('codec pref', e); }
}

function configureEncoding(p, track, prm) {
  const e = prm.encodings[0];
  if (track === vtrack) {
    const pr = presetFor(p);
    Object.assign(e, { active: !p.paused, maxBitrate: pr.bitrate, maxFramerate: pr.fps, scaleResolutionDownBy: scaleFor(pr) });

    prm.degradationPreference = content === 'text' ? 'maintain-resolution' : 'maintain-framerate';
  } else if (track === atrack) {
    Object.assign(e, { active: !p.paused, maxBitrate: AUDIO_BPS[content] });
  } else {
    const isMic = track.kind === 'audio';
    Object.assign(e, { active: isMic || !p.paused, maxBitrate: isMic ? MIC_BPS : CAM_BPS });
  }
}
async function applyParams(p) {
  for (const s of p.pc.getSenders()) {
    if (!s.track) continue;
    const prm = s.getParameters();
    if (!prm.encodings || !prm.encodings.length) prm.encodings = [{}];
    configureEncoding(p, s.track, prm);
    try { await s.setParameters(prm); }
    catch {
      try { const p2 = s.getParameters(); p2.encodings = prm.encodings; delete p2.degradationPreference; await s.setParameters(p2); }
      catch (err) { console.warn('setParameters', err); }
    }
  }
}

function newPeer(id, pc) {
  return {
    id, pc,
    pending: [],
    paused: false,
    vq: null,
    cam: false, mic: false,
    scr: [],
    up: null,
    slots: new Map(),
    free: [],
    neg: false, again: false,
    dc: null, hist: [],
    hs: null, prev: null,
  };
}

async function createPeer(id) {
  closePeer(id);
  const pc = new RTCPeerConnection({ iceServers });
  const p = newPeer(id, pc);
  peers.set(id, p);
  if (!labels.has(id)) labels.set(id, 'Viewer ' + nextNo++);

  p.dc = pc.createDataChannel('st');
  p.dc.onmessage = (e) => {
    try { pushHist(p.hist, JSON.parse(e.data)); } catch { return; }
    renderVList();
  };

  const pr = presetFor(p);
  const vt = pc.addTransceiver(vtrack, {
    direction: 'sendonly', streams: [stream],
    sendEncodings: [{ maxBitrate: pr.bitrate, maxFramerate: pr.fps, scaleResolutionDownBy: scaleFor(pr) }],
  });
  preferCodecs(vt);
  const at = atrack && pc.addTransceiver(atrack, { direction: 'sendonly', streams: [stream], sendEncodings: [{ maxBitrate: AUDIO_BPS[content] }] });
  p.scr = [vt, at].filter(Boolean);

  p.up = { a: pc.addTransceiver('audio', { direction: 'recvonly' }), v: pc.addTransceiver('video', { direction: 'recvonly' }) };
  updateSlots(p);

  pc.onicecandidate = (e) => { if (e.candidate) signal(id, { ice: e.candidate }); };
  pc.onconnectionstatechange = () => { updateCount(); if (isLive(pc)) renderHostTiles(); };
  await offer(p, false);
  updateCount();
}

function closePeer(id) {
  const p = peers.get(id);
  if (p) { try { p.pc.close(); } catch {} peers.delete(id); }
  updateCount();
  renderHostTiles();
  renderVList();
}

function sources() {
  const list = [];
  if (myCam || myMic) list.push({ key: 'host', label: 'Host', a: myMic, v: myCam });
  for (const [id, p] of peers) {
    if (!p.cam && !p.mic) continue;
    list.push({ key: id, label: labels.get(id), a: p.mic ? p.up.a.receiver.track : null, v: p.cam ? p.up.v.receiver.track : null });
  }
  return list;
}

function updateSlots(p) {
  const want = sources().filter((s) => s.key !== p.id);
  let added = false;
  for (const [key, sl] of p.slots) {
    if (want.some((s) => s.key === key)) continue;
    setSlot(sl, null, null);
    p.slots.delete(key);
    p.free.push(sl);
  }
  for (const s of want) {
    let sl = p.slots.get(s.key);
    if (!sl) {
      sl = p.free.pop();
      if (!sl) {
        sl = {
          a: p.pc.addTransceiver('audio', { direction: 'sendonly', sendEncodings: [{ maxBitrate: MIC_BPS }] }),
          v: p.pc.addTransceiver('video', { direction: 'sendonly', sendEncodings: [{ maxBitrate: CAM_BPS }] }),
        };
        added = true;
      }
      p.slots.set(s.key, sl);
    }
    setSlot(sl, s.a, s.v);
  }
  return added;
}
function setSlot(sl, a, v) {
  sl.a.sender.replaceTrack(a).catch(() => {});
  sl.v.sender.replaceTrack(v).catch(() => {});
}

function whoFor(p) {
  const src = sources();
  return [...p.slots].map(([key, sl]) => {
    const s = src.find((x) => x.key === key);
    return { key, label: s.label, a: sl.a.mid, v: sl.v.mid, cam: !!s.v, mic: !!s.a };
  });
}

function syncAll() {
  for (const p of peers.values()) {
    if (updateSlots(p) || p.neg) offer(p, true);
    else signal(p.id, { who: whoFor(p) });
    applyParams(p);
  }
  renderHostTiles();
}

async function offer(p, re) {
  if (re && (p.neg || !p.pc.remoteDescription)) { p.again = true; return; }
  p.neg = true; p.again = false;
  try {
    await p.pc.setLocalDescription(await p.pc.createOffer());
    signal(p.id, {
      sdp: p.pc.localDescription, mode: content, re,
      scr: p.scr.map((t) => t.mid), up: { a: p.up.a.mid, v: p.up.v.mid }, who: whoFor(p),
    });
    await applyParams(p);
  } catch (e) { console.warn('offer', e); p.neg = false; }
}

async function onAnswer(p, sdp) {
  try {
    try { await p.pc.setRemoteDescription({ type: 'answer', sdp: withStartBitrate(sdp.sdp, p) }); }
    catch { await p.pc.setRemoteDescription(sdp); }
    await applyParams(p);
    for (const c of p.pending) p.pc.addIceCandidate(c).catch(() => {});
    p.pending = [];
  } catch (e) { console.warn('answer', e); }
  p.neg = false;
  if (p.again) offer(p, true);
}

function withStartBitrate(sdp, p) {
  const kbps = Math.min(START_KBPS_MAX, Math.round(presetFor(p).bitrate * 0.8 / 1000));
  return sdp.split('\r\nm=').map((sec) => (sec.startsWith('video')
    ? sec.replace(/a=fmtp:(\d+) (?!apt=)([^\r\n]+)/g, `a=fmtp:$1 $2;x-google-start-bitrate=${kbps}`)
    : sec)).join('\r\nm=');
}

async function onHostMsg(m) {
  if (m.t === 'hosted') {
    setHostState('Sharing', 'on');
    const ids = new Set(m.viewers);
    for (const id of [...peers.keys()]) if (!ids.has(id)) closePeer(id);
    for (const id of ids) if (!isLive(peers.get(id) && peers.get(id).pc)) createPeer(id);
  } else if (m.t === 'viewer') {
    createPeer(m.id);
  } else if (m.t === 'viewer-left') {
    closePeer(m.id);
    labels.delete(m.id);
    syncAll();
  } else if (m.t === 'signal') {
    await onViewerSignal(m.from, m.data || {});
  } else if (m.t === 'error') {
    alert(m.msg);
    stopShare();
  }
}

async function onViewerSignal(id, d) {
  if (d.again) return createPeer(id);
  const p = peers.get(id);
  if (!p) return;
  if (typeof d.pause === 'boolean') { p.paused = d.pause; return applyParams(p); }
  if (d.me) { Object.assign(p, { cam: !!d.me.cam, mic: !!d.me.mic, vq: d.me.q }); return syncAll(); }
  if (d.sdp && d.sdp.type === 'answer') return onAnswer(p, d.sdp);
  if (d.ice) {
    if (p.pc.remoteDescription) p.pc.addIceCandidate(d.ice).catch(() => {});
    else p.pending.push(d.ice);
  }
}

async function hostStats() {
  const now = performance.now(), live = [...peers.values()].filter((p) => isLive(p.pc));
  let total = 0;
  for (const p of live) {
    let bytes = 0, enc = null, bwe = 0;
    (await p.pc.getStats()).forEach((r) => {
      if (r.type === 'outbound-rtp') {
        bytes += r.bytesSent || 0;
        if (r.kind === 'video' && r.mid === p.scr[0].mid) enc = r;
      } else if (isActivePair(r)) bwe = r.availableOutgoingBitrate || 0;
    });
    const prev = p.prev;
    if (prev) total += Math.max(0, (bytes - prev.bytes) * 8 / (now - prev.t));
    const frames = enc ? enc.framesEncoded : null;
    const encMs = prev && prev.frames != null && frames > prev.frames ? (enc.totalEncodeTime - prev.encTime) * 1000 / (frames - prev.frames) : 0;
    p.prev = { bytes, t: now, frames, encTime: enc ? enc.totalEncodeTime : 0 };
    p.hs = {
      lim: (enc && enc.qualityLimitationReason) || 'none',
      efps: Math.round((enc && enc.framesPerSecond) || 0),
      enc: +encMs.toFixed(1),
      bwe: Math.round(bwe / 1000),
    };
  }
  $('up').textContent = `Upload ${Math.round(total)} kbps`;

  const crowd = live.filter((p) => p.hs.lim === 'bandwidth').length / (live.length || 1);
  for (const p of live) {
    if (p.dc && p.dc.readyState === 'open') p.dc.send(JSON.stringify({ ...p.hs, crowd, n: live.length, q: quality, tfps: presetFor(p).fps }));
  }
}

function setHostState(text, cls) { $('hstate').textContent = text; $('hdot').className = 'dot ' + cls; }

function updateCount() {
  let ok = 0, wait = 0;
  for (const p of peers.values()) {
    if (isLive(p.pc)) ok++;
    else if (!['failed', 'closed'].includes(p.pc.connectionState)) wait++;
  }
  $('count').textContent = `${ok} viewer${ok === 1 ? '' : 's'}` + (wait ? ` (+${wait} connecting)` : '');
}

function renderHostTiles() {
  renderTiles($('htiles'), [...selfTile(), ...sources().filter((s) => s.key !== 'host')]);
  placeTiles();
}

function renderVList() {
  const box = $('vlist');
  for (const el of [...box.children]) if (!peers.has(el.dataset.k)) el.remove();
  for (const [id, p] of peers) {
    const last = p.hist[p.hist.length - 1];
    if (!last) continue;
    const el = childByKey(box, id) || box.appendChild(newVRow(id));
    const [name, num, cv, why] = el.children;
    name.textContent = labels.get(id) || 'Viewer';
    num.textContent = `${TIER_LABEL[tierOf(p)]}${last.auto ? ' (auto)' : ''} · ${fmtKbps(last.kbps)} · ${last.fps} fps`;
    drawHist(cv, p.hist);
    why.textContent = last.why;
    why.style.color = lagColor(last.st) || 'var(--mut)';
  }
  $('legendH').hidden = !box.children.length;
}
function newVRow(id) {
  const el = document.createElement('div');
  el.className = 'vrow'; el.dataset.k = id;
  el.innerHTML = '<b></b><span class="mut"></span><canvas class="hist"></canvas><span class="why"></span>';
  return el;
}

async function startShare() {
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({

      video: { frameRate: { max: 60 }, height: { max: 1080 }, ...(content === 'motion' ? { displaySurface: 'browser' } : {}) },

      audio: $('aud').checked && { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 },
      selfBrowserSurface: 'exclude', surfaceSwitching: 'include', systemAudio: 'include',
    });
  } catch { return; }
  vtrack = stream.getVideoTracks()[0];
  atrack = stream.getAudioTracks()[0] || null;
  vtrack.addEventListener('ended', stopShare);
  soundOn = true;
  setContent(content);

  role = 'host';
  room = room || newRoomId();
  hostKey = hostKey || rand(20);
  $('link').value = location.origin + location.pathname + '?r=' + room;
  $('roomId').textContent = room;
  $('preview').hidden = false;
  $('prevOff').hidden = true;
  $('preview').srcObject = stream;
  $('togglePrev').textContent = 'Hide preview';
  show('host');
  setHostState('Connecting…', 'wait');
  await cfgReady;
  active = true;
  connect(() => send({ t: 'host', room, key: hostKey }));
}

function stopShare() {
  if (role !== 'host') return;
  send({ t: 'end' });
  active = false; role = null;
  closeWs();
  for (const id of [...peers.keys()]) closePeer(id);
  stopMedia();
  labels.clear(); nextNo = 1;
  renderTiles($('htiles'), []);
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = vtrack = atrack = null;
  room = hostKey = null;
  $('preview').srcObject = null;
  show('home');
}

function parseRoom(input) {
  let v = input.trim();
  try { v = new URL(v).searchParams.get('r') || v; } catch {}
  return v.toLowerCase();
}

if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
  $('startBtn').disabled = true;
  $('noShare').hidden = false;
}
$('startBtn').onclick = startShare;
$('joinForm').onsubmit = (e) => {
  e.preventDefault();
  let duet = null;
  try { duet = new URL($('code').value.trim()).searchParams.get('d'); } catch {}
  if (duet && ROOM_RE.test(duet)) return void (location.href = '/?d=' + duet);
  const code = parseRoom($('code').value);
  const bad = !ROOM_RE.test(code);
  $('homeErr').textContent = 'Invalid code.';
  $('homeErr').hidden = !bad;
  if (!bad) location.href = '/?r=' + code;
};
$('q1').onchange = () => setQuality($('q1').value);
$('c1').value = content;
$('c1').onchange = () => setContent($('c1').value);
$('stopBtn').onclick = stopShare;
$('duetBtn').onclick = () => { location.href = '/?d=' + newRoomId(); };
async function copyLink(btn, label) {
  try { await navigator.clipboard.writeText($('link').value); }
  catch { $('link').select(); document.execCommand('copy'); }
  btn.textContent = 'Copied';
  setTimeout(() => { btn.textContent = label; }, 1500);
}
$('copy').onclick = () => copyLink($('copy'), 'Copy');
$('invite').onclick = () => copyLink($('invite'), 'Copy link');
$('hstat').onclick = () => { $('hinfo').hidden = !$('hinfo').hidden; renderVList(); showBar(); };
initRoom({ root: 'host', bar: 'hbar', tiles: 'htiles', info: 'hinfo', fs: 'hfs', video: 'preview' });
$('togglePrev').onclick = () => {
  const v = $('preview');
  v.hidden = !v.hidden;
  v.srcObject = v.hidden ? null : stream;
  $('togglePrev').textContent = v.hidden ? 'Show preview' : 'Hide preview';
  $('prevOff').hidden = !v.hidden;
};
fillQuality();

let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  $('installBtn').hidden = false;
});
addEventListener('appinstalled', () => { $('installBtn').hidden = true; });
$('installBtn').onclick = async () => {
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  $('installBtn').hidden = true;
};
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIos = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
$('iosInstall').hidden = !isIos || isStandalone;

Object.assign(page, {
  onMessage: onHostMsg,
  onReconnecting: () => setHostState('Reconnecting…', 'wait'),
  onMediaChange: syncAll,
});
setInterval(() => { if (role === 'host') hostStats().catch((e) => console.warn('stats', e)); }, STAT_MS);
