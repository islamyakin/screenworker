import { badCodecs } from './codecs.js';
import { sendToPeer } from './data-channel.js';
import { getTransceiver, isLive, retry } from './peer.js';
import { autoQuality, receiveTier, sendTier } from './quality.js';
import { LAG_KINDS, PRESETS, SCREEN_SLOT, TIERS, TIER_LABEL } from '../config/media.js';
import { $ } from '../core/dom.js';
import { formatKbps } from '../core/format.js';
import { state } from '../core/state.js';
import { store } from '../core/storage.js';
import { showBar } from '../room/fullscreen.js';
import { setState } from '../room/status.js';

const STATS_INTERVAL_MS = 2000;
const HISTORY_SIZE = 60;

const isActivePair = (r) => r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded';

function classify(v, h) {
  const slow = (0.8 * 1000) / ((h && h.tfps) || 30);
  if (v.stall) {
    return {
      st: 'terima',
      why: 'Lag at receiver: video froze on the watching device, recovering automatically',
    };
  }
  if (h && (h.lim === 'cpu' || h.enc > slow)) {
    return { st: 'kirim', why: "Lag at sender: the sharing laptop can't keep up encoding video" };
  }
  if (v.dec > slow) {
    return { st: 'terima', why: 'Lag at receiver: the watching device is slow decoding video' };
  }
  if (v.loss > 3 || v.jit > 60 || v.frz) {
    return { st: 'jaringan', why: "Network is choppy, can't tell which side" };
  }
  if (h && h.lim === 'bandwidth') {
    return { st: 'ok', why: 'Smooth, quality lowered automatically to fit bandwidth' };
  }
  return { st: 'ok', why: 'Smooth' };
}

export function pushHistory(x) {
  state.lagHistory.push(x);
  if (state.lagHistory.length > HISTORY_SIZE) {
    state.lagHistory.shift();
  }
}

function drawHistory() {
  const canvas = $('vhist');
  if (!canvas.clientWidth || $('qinfo').hidden) {
    return;
  }
  const dpr = devicePixelRatio || 1;
  const W = (canvas.width = Math.round(canvas.clientWidth * dpr));
  const H = (canvas.height = Math.round(canvas.clientHeight * dpr));
  const ctx = canvas.getContext('2d');
  const bw = W / HISTORY_SIZE;
  const max = Math.max(1, ...state.lagHistory.map((x) => x.kbps));
  state.lagHistory.forEach((x, i) => {
    const h = Math.max(2 * dpr, (x.kbps / max) * H);
    ctx.fillStyle = (LAG_KINDS[x.st] || LAG_KINDS.jaringan).color;
    ctx.fillRect(W - (state.lagHistory.length - i) * bw, H - h, Math.max(1, bw - dpr), h);
  });
}

const lagColor = (st) => (st === 'ok' ? '' : LAG_KINDS[st].color);

async function senderStats(st) {
  let enc = null;
  let bwe = 0;
  const mid = getTransceiver(SCREEN_SLOT).mid;
  st.forEach((r) => {
    if (r.type === 'outbound-rtp' && r.kind === 'video' && r.mid === mid) {
      enc = r;
    } else if (isActivePair(r)) {
      bwe = r.availableOutgoingBitrate || 0;
    }
  });
  const prev = senderStats.prev;
  const frames = enc ? enc.framesEncoded : null;
  const encMs =
    prev && prev.frames != null && frames > prev.frames
      ? ((enc.totalEncodeTime - prev.encTime) * 1000) / (frames - prev.frames)
      : 0;
  senderStats.prev = { frames, encTime: enc ? enc.totalEncodeTime : 0 };
  sendToPeer({
    hs: {
      lim: (enc && enc.qualityLimitationReason) || 'none',
      efps: Math.round((enc && enc.framesPerSecond) || 0),
      enc: +encMs.toFixed(1),
      bwe: Math.round(bwe / 1000),
      q: sendTier(),
      tfps: PRESETS[sendTier()].fps,
    },
  });
  if (!state.lagHistory.length) {
    $('stat').textContent =
      `${TIER_LABEL[sendTier()]} ▾ · sending ${Math.round((enc && enc.framesPerSecond) || 0)} fps`;
  }
}

export function showSenderStats(rx) {
  const asked =
    state.partner.q &&
    state.partner.q !== state.sendLimit &&
    TIERS.indexOf(state.partner.q) < TIERS.indexOf(state.sendLimit)
      ? `, ${state.partner.auto ? "your partner's network asks for" : 'your partner chose'} ${TIER_LABEL[state.partner.q]}`
      : '';
  $('stat').textContent =
    `${TIER_LABEL[sendTier()]} ▾ · partner gets ${formatKbps(rx.kbps)} · ${rx.h}p · ${rx.fps} fps`;
  $('stat').style.color = lagColor(rx.st);
  $('vnow').textContent =
    `Sending ${TIER_LABEL[sendTier()]} (your max is ${TIER_LABEL[state.sendLimit]}${asked})`;
  $('vwhy').textContent = rx.why;
  $('vwhy').style.color = lagColor(rx.st);
  $('vnum').textContent =
    `loss ${rx.loss.toFixed(1)}% · jitter ${rx.jit} ms · RTT ${rx.rtt} ms · decode ${rx.dec.toFixed(1)} ms`;
  drawHistory();
}

function stallKind(dBytes, dDecoded, dShown, loss) {
  if (dBytes > 20000 && dDecoded === 0 && loss < 3) {
    return 'decode';
  }
  if (dShown === 0 && dDecoded >= 5) {
    return 'render';
  }
  return null;
}

function recoverStall(kind, codec) {
  state.stallCount = 0;
  if (kind === 'render') {
    const el = $('screenv');
    const s = el.srcObject;
    el.srcObject = null;
    el.srcObject = s;
    el.play().catch(() => {});
    return;
  }
  if (codec) {
    badCodecs.add('video/' + codec);
    store.set('badc', JSON.stringify([...badCodecs]));
  }
  setState('Video froze, reconnecting with another codec…', 'wait');
  retry();
}

async function receiverStats(st) {
  const mid = getTransceiver(SCREEN_SLOT).mid;
  const codecs = {};
  const now = performance.now();
  let cur = null;
  let rtt = 0;
  st.forEach((r) => {
    if (r.type === 'codec') {
      codecs[r.id] = r.mimeType;
    } else if (r.type === 'inbound-rtp' && r.kind === 'video' && r.mid === mid) {
      cur = r;
    } else if (isActivePair(r)) {
      rtt = (r.currentRoundTripTime || 0) * 1000;
    }
  });
  const el = $('screenv');
  const q = el.getVideoPlaybackQuality ? el.getVideoPlaybackQuality() : null;
  const prev = state.lastInbound && state.lastInbound.pc === state.pc ? state.lastInbound : null;
  state.lastInbound = { pc: state.pc, t: now, video: cur, shown: q ? q.totalVideoFrames : null };
  const d = (k) => (cur && prev && prev.video ? (cur[k] || 0) - (prev.video[k] || 0) : 0);
  const lost = Math.max(0, d('packetsLost'));
  const got = d('packetsReceived');
  const x = {
    kbps: prev ? Math.round(Math.max(0, (d('bytesReceived') * 8) / (now - prev.t))) : 0,
    fps: Math.round((cur && cur.framesPerSecond) || 0),
    h: (cur && cur.frameHeight) || 0,
    loss: lost + got > 0 ? +((lost * 100) / (lost + got)).toFixed(1) : 0,
    jit: Math.round(((cur && cur.jitter) || 0) * 1000),
    dec:
      d('framesDecoded') > 0 ? +((d('totalDecodeTime') * 1000) / d('framesDecoded')).toFixed(1) : 0,
    frz: d('freezeCount') > 0,
    rtt: Math.round(rtt),
  };
  const dShown =
    prev && prev.shown > 0 && state.lastInbound.shown != null
      ? state.lastInbound.shown - prev.shown
      : null;
  const stall = document.hidden
    ? null
    : stallKind(d('bytesReceived'), d('framesDecoded'), dShown, x.loss);
  state.stallCount = stall ? state.stallCount + 1 : 0;
  x.stall = !!stall;
  const hs =
    state.partnerStats && Date.now() - state.partnerStats.at < 3 * STATS_INTERVAL_MS
      ? state.partnerStats
      : null;
  Object.assign(x, classify(x, hs));
  autoQuality(x, hs);
  pushHistory(x);
  sendToPeer({ rx: x });
  const codec = cur ? (codecs[cur.codecId] || '').replace('video/', '') : '';
  const tier = hs
    ? TIERS[Math.min(TIERS.indexOf(receiveTier()), TIERS.indexOf(hs.q))]
    : receiveTier();
  $('stat').textContent =
    `${TIER_LABEL[tier]} ▾ · ${formatKbps(x.kbps)} · ${x.h}p · ${x.fps} fps${codec ? ' · ' + codec : ''}`;
  $('stat').style.color = lagColor(x.st);
  $('vnow').textContent =
    `Receiving ${TIER_LABEL[tier]} · ${(cur && cur.frameWidth) || 0}×${x.h} · ${x.fps} fps` +
    (state.receiveChoice === 'auto'
      ? ' · adapting to your network'
      : ' · fixed, resolution is kept');
  $('vwhy').textContent = x.why;
  $('vwhy').style.color = lagColor(x.st);
  $('vnum').textContent =
    `${formatKbps(x.kbps)} · loss ${x.loss.toFixed(1)}% · jitter ${x.jit} ms · RTT ${x.rtt} ms · decode ${x.dec.toFixed(1)} ms` +
    (hs ? ` · encode ${Math.round(hs.enc)} ms` : '');
  drawHistory();
  if (state.stallCount >= 2) {
    recoverStall(stall, codec);
  }
}

export function initLagStats() {
  setInterval(async () => {
    if (!isLive(state.pc) || getTransceiver(SCREEN_SLOT) === undefined) {
      return;
    }
    try {
      const st = await state.pc.getStats();
      if (state.screenStream) {
        await senderStats(st);
      } else if (state.partner.share) {
        await receiverStats(st);
      }
    } catch (error) {
      console.warn('stats', error);
    }
  }, STATS_INTERVAL_MS);
  for (const { color, label } of Object.values(LAG_KINDS)) {
    const sp = document.createElement('span');
    const i = document.createElement('i');
    i.style.background = color;
    sp.append(i, label);
    document.querySelector('.legend').append(sp);
  }
  $('stat').onclick = () => {
    $('qinfo').hidden = !$('qinfo').hidden;
    drawHistory();
    showBar();
  };
}
