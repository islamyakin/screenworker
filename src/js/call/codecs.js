import { sendTier } from './quality.js';
import { CODEC_ORDER, PRESETS, START_KBPS_MAX } from '../config/media.js';
import { store } from '../core/storage.js';

export const badCodecs = new Set(
  (() => {
    try {
      return JSON.parse(store.get('badc', '[]'));
    } catch {
      return [];
    }
  })(),
);

const hardwareDecoders = (async () => {
  const hw = new Set();
  if (!navigator.mediaCapabilities) {
    return hw;
  }
  await Promise.all(
    CODEC_ORDER.map(async (m) => {
      try {
        const r = await navigator.mediaCapabilities.decodingInfo({
          type: 'webrtc',
          video: { contentType: m, width: 1920, height: 1080, bitrate: 2.5e6, framerate: 30 },
        });
        if (r.supported && r.powerEfficient) {
          hw.add(m);
        }
      } catch {}
    }),
  );
  return hw;
})();

export async function preferCodecs(p) {
  try {
    const hw = await hardwareDecoders;
    const rank = (c) =>
      (badCodecs.has(c.mimeType) ? 100 : 0) +
      (hw.has(c.mimeType) ? 0 : 10) +
      (CODEC_ORDER.indexOf(c.mimeType) + 1 || 9);
    const codecs = [...RTCRtpReceiver.getCapabilities('video').codecs].sort(
      (a, b) => rank(a) - rank(b),
    );
    for (const t of p.getTransceivers()) {
      if (t.receiver.track.kind === 'video' && t.setCodecPreferences) {
        t.setCodecPreferences(codecs);
      }
    }
  } catch (error) {
    console.warn('codec pref', error);
  }
}

function withStartBitrate(sdp) {
  const kbps = Math.min(START_KBPS_MAX, Math.round((PRESETS[sendTier()].bitrate * 0.8) / 1000));
  return sdp
    .split('\r\nm=')
    .map((sec) =>
      sec.startsWith('video')
        ? sec.replace(
            /a=fmtp:(\d+) (?!apt=)([^\r\n]+)/g,
            `a=fmtp:$1 $2;x-google-start-bitrate=${kbps}`,
          )
        : sec,
    )
    .join('\r\nm=');
}

export async function setRemote(p, sdp) {
  try {
    await p.setRemoteDescription({ type: sdp.type, sdp: withStartBitrate(sdp.sdp) });
  } catch {
    await p.setRemoteDescription(sdp);
  }
}
