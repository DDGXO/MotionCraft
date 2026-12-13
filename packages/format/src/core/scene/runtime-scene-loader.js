import { registerRuntimeExports } from '../state/runtime-shared.js';
import { initRuntimeSceneAudio } from './runtime-scene-audio.js';
import { initRuntimeScenePrepare } from './runtime-scene-prepare.js';
import { initRuntimeSceneImportProject } from './runtime-scene-import-project.js';
import { initRuntimeSceneImportMedia } from './runtime-scene-import-media.js';
import { initRuntimeSceneImportUrl } from './runtime-scene-import-url.js';

export function initRuntimeSceneLoader() {
  const ctx = {
    presetSummary: '',
    audioSummary: '',
    mediaSummary: '',
  };

  Object.assign(ctx, initRuntimeSceneAudio());
  Object.assign(ctx, initRuntimeScenePrepare(ctx));
  Object.assign(ctx, initRuntimeSceneImportProject(ctx));
  Object.assign(ctx, initRuntimeSceneImportMedia(ctx));
  Object.assign(ctx, initRuntimeSceneImportUrl(ctx));

  registerRuntimeExports({
    layerGainAt: ctx.layerGainAt,
    askAudioProblem: ctx.askAudioProblem,
    collectExportAudioTracks: ctx.collectExportAudioTracks,
    prepareScene: ctx.prepareScene,
    updateImportSummary: ctx.updateImportSummary,
    assembleScene: ctx.assembleScene,
    importProjectFiles: ctx.importProjectFiles,
    importMediaFiles: ctx.importMediaFiles,
    renderGallery: ctx.renderGallery,
    addAudioFile: ctx.addAudioFile,
    resetToSamplePreset: ctx.resetToSamplePreset,
    loadTikTokMedia: ctx.loadTikTokMedia,
    loadShareLink: ctx.loadShareLink,
    loadDriveProject: ctx.loadDriveProject,
    loadDriveAudio: ctx.loadDriveAudio,
    describeAudioState: ctx.describeAudioState,
    resolveMediaUrl: ctx.resolveMediaUrl,
  });
}
