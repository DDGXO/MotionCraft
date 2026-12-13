import { initRuntimeExportAudioDecode } from './runtime-export-audio-decode.js';
import { initRuntimeExportAudioMix } from './runtime-export-audio-mix.js';

export function initRuntimeExportAudio(ctx) {
  const decode = initRuntimeExportAudioDecode(ctx);
  const mix = initRuntimeExportAudioMix(ctx, decode);
  return {
    clearAudioCache: decode.clearAudioCache,
    preflightAudioSources: decode.preflightAudioSources,
    mixAudioTracks: mix.mixAudioTracks,
    encodeMixedAudio: mix.encodeMixedAudio,
  };
}
