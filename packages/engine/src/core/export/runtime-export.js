import { registerRuntimeExports, defineRuntimeProperty } from '../state/runtime-shared.js';
import { initRuntimeExportAudio } from './runtime-export-audio.js';
import { initRuntimeExportWebCodecs } from './runtime-export-webcodecs.js';
import { initRuntimeExportOrchestrate } from './runtime-export-orchestrate.js';
import { initRuntimeExportNames } from './runtime-export-names.js';

export function initRuntimeExport() {
  const ctx = { cachedAudioBytes: 0 };

  Object.assign(ctx, initRuntimeExportAudio(ctx));
  Object.assign(ctx, initRuntimeExportWebCodecs(ctx));
  Object.assign(ctx, initRuntimeExportOrchestrate(ctx));
  Object.assign(ctx, initRuntimeExportNames());

  defineRuntimeProperty(
    'cachedAudioBytes',
    () => ctx.cachedAudioBytes,
    (value) => { ctx.cachedAudioBytes = value; },
  );
  registerRuntimeExports({
    clearAudioCache: ctx.clearAudioCache,
    preflightAudioSources: ctx.preflightAudioSources,
    exportVideo: ctx.exportVideo,
    detectMediaKind: ctx.detectMediaKind,
    collectNameVariants: ctx.collectNameVariants,
    collectAlternateNames: ctx.collectAlternateNames,
  });
}
