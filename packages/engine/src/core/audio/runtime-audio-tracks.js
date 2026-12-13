import { initRuntimeAudioTracksDrag } from './runtime-audio-tracks-drag.js';
import { initRuntimeAudioTracksMain } from './runtime-audio-tracks-main.js';

export function initRuntimeAudioTracks(ctx) {
  const drag = initRuntimeAudioTracksDrag(ctx);
  return initRuntimeAudioTracksMain(ctx, drag);
}
