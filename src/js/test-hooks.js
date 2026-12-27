import { getTransceiver } from './call/peer.js';
import { currentTrack } from './call/media.js';
import { sendToPeer } from './call/data-channel.js';
import { signalPartner } from './call/signaling.js';
import { CAMERA_SLOT, MIC_SLOT, SCREEN_AUDIO_SLOT, SCREEN_SLOT } from './config/media.js';
import { go } from './core/router.js';
import { state } from './core/state.js';
import { store } from './core/storage.js';
import { isBackground, isReceiverStats } from './core/validate.js';
import { listPhotos } from './gallery/photo-store.js';
import { shareFile } from './nobar/local-video.js';
import { startShare } from './nobar/screen-share.js';
import { showBar } from './room/fullscreen.js';
import { uploadBackground } from './studio/background.js';
import { persons } from './studio/print.js';
import { sceneLive } from './studio/segmenter.js';

export function exposeTestHooks() {
  window.kino = {
    CAMERA_SLOT,
    MIC_SLOT,
    SCREEN_AUDIO_SLOT,
    SCREEN_SLOT,
    currentTrack,
    getTransceiver,
    go,
    isBackground,
    isReceiverStats,
    listPhotos,
    persons,
    sceneLive,
    sendToPeer,
    shareFile,
    showBar,
    signalPartner,
    startShare,
    state,
    store,
    uploadBackground,
  };
}
