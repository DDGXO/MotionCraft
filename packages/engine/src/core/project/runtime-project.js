import {
  registerRuntimeExports as publishProjectTools,
  defineRuntimeProperty as defineSharedProperty,
} from '../state/runtime-shared.js';
import { initRuntimeProjectStore } from './runtime-project-store.js';
import { initRuntimeProjectCreate } from './runtime-project-create.js';
import { initRuntimeProjectSerialize } from './runtime-project-serialize.js';
import { initRuntimeProjectOpen } from './runtime-project-open.js';
import { initRuntimeProjectSettings } from './runtime-project-settings.js';

export function initRuntimeProject() {
  const ctx = {
    currentProjectId: null,
    uploadedFiles: [],
  };

  Object.assign(ctx, initRuntimeProjectStore(ctx));
  Object.assign(ctx, initRuntimeProjectCreate(ctx));
  Object.assign(ctx, initRuntimeProjectSerialize(ctx));
  Object.assign(ctx, initRuntimeProjectOpen(ctx));
  Object.assign(ctx, initRuntimeProjectSettings(ctx));

  defineSharedProperty(
    'currentProjectId',
    () => ctx.currentProjectId,
    (value) => {
      ctx.currentProjectId = value;
    },
  );
  // uploadedFiles must stay one shared reference: replace-media
  // reassigns the array on the runtime bag, and the save path reads
  // it from ctx. Publishing the initial array as a snapshot split
  // the two, so saves wrote an empty uploads list and photos were
  // missing after refresh even though the files were on the server.
  defineSharedProperty(
    'uploadedFiles',
    () => ctx.uploadedFiles,
    (value) => {
      ctx.uploadedFiles = value;
    },
  );
  publishProjectTools({
    blankProjectDocument: ctx.blankProjectDocument,
    showLandingScreen: ctx.showLandingScreen,
    makeProjectId: ctx.makeProjectId,
    scheduleProjectSave: ctx.scheduleProjectSave,
    saveProjectToServer: ctx.saveProjectToServer,
    uploadProjectFile: ctx.uploadProjectFile,
    extendTimelineDuration: ctx.extendTimelineDuration,
    colorChannelToHex: ctx.colorChannelToHex,
    serializeActiveProject: ctx.serializeActiveProject,
    serializeActiveProjectText: ctx.serializeActiveProjectText,
    restoreUploadedMedia: ctx.restoreUploadedMedia,
    openProjectById: ctx.openProjectById,
  });
}
