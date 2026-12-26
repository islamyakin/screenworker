export const PRESETS = {
  hemat: { label: 'Saver · 480p · ~500 kbps', bitrate: 500e3, fps: 24, maxH: 480 },
  normal: { label: 'Normal · 720p · ~1.2 Mbps', bitrate: 1.2e6, fps: 30, maxH: 720 },
  jernih: { label: 'Sharp · 1080p · ~2.5 Mbps', bitrate: 2.5e6, fps: 30, maxH: 1080 },
  mulus: { label: 'Smooth · 1080p60 · ~4 Mbps', bitrate: 4e6, fps: 60, maxH: 1080 },
};

export const TIERS = Object.keys(PRESETS);
export const TIER_LABEL = { hemat: 'Saver', normal: 'Normal', jernih: 'Sharp', mulus: 'Smooth' };
export const MIC_BPS = 48000;
export const CAMERA_BPS = 600e3;
export const CAMERA_SHARING_BPS = 150e3;
export const SCREEN_AUDIO_BPS = 96000;
export const CAPTURE_MAX_HEIGHT = 1080;
export const START_KBPS_MAX = 1500;
export const MIC_SLOT = 0;
export const CAMERA_SLOT = 1;
export const SCREEN_SLOT = 2;
export const SCREEN_AUDIO_SLOT = 3;

export const LAG_KINDS = {
  ok: { color: '#22C98A', label: 'Smooth playback' },
  kirim: { color: '#F5A524', label: 'Lag at sender' },
  terima: { color: '#FF5A5A', label: 'Lag at receiver' },
  jaringan: { color: '#8a8a8a', label: 'Network, side unknown' },
};

export const MIC_CONSTRAINTS = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
};
export const CAMERA_CONSTRAINTS = {
  video: {
    width: { ideal: 640 },
    height: { ideal: 480 },
    frameRate: { max: 24 },
    facingMode: 'user',
  },
};
export const CODEC_ORDER = ['video/AV1', 'video/VP9', 'video/H264', 'video/VP8'];
