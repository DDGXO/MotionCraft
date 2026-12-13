import { registerRuntimeExports, defineRuntimeProperty } from '../state/runtime-shared.js';
import { initRuntimeRenderPlayback } from './runtime-render-playback.js';
import { initRuntimeRenderBoot } from './runtime-render-boot.js';
import { initRuntimeRenderExport } from './runtime-render-export.js';
import { initRuntimeRenderExportResult } from './runtime-render-export-result.js';
import { initRuntimeRenderControls } from './runtime-render-controls.js';

export function initRuntimeRender() {
  const ctx = { renderLoopIdle: false, outputHeightLimitNote: '' };

  Object.assign(ctx, initRuntimeRenderPlayback(ctx));
  Object.assign(ctx, initRuntimeRenderBoot(ctx));
  Object.assign(ctx, initRuntimeRenderExportResult(ctx));
  Object.assign(ctx, initRuntimeRenderExport(ctx));
  Object.assign(ctx, initRuntimeRenderControls(ctx));

  defineRuntimeProperty('isRenderLoopIdle', () => ctx.renderLoopIdle, (value) => { ctx.renderLoopIdle = value; });
  registerRuntimeExports({
    uploadedNameForUrl: ctx.uploadedNameForUrl,
    stopProjectAudio: ctx.stopProjectAudio,
    loadProjectAudio: ctx.loadProjectAudio,
    bootPlayer: ctx.bootPlayer,
    updatePlayheadCursor: ctx.updatePlayheadCursor,
    setPlaying: ctx.setPlaying,
    seekTo: ctx.seekTo,
    selectedExportFps: ctx.selectedExportFps,
    runExport: ctx.runExport,
    syncExportRange: ctx.syncExportRange,
    nudgePlayhead: ctx.nudgePlayhead,
  });
}
