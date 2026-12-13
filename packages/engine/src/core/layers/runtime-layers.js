import { registerRuntimeExports as publishLayerTools } from '../state/runtime-shared.js';
import { initRuntimeLayersEdit } from './runtime-layers-edit.js';
import { initRuntimeLayersCreate } from './runtime-layers-create.js';
import { initRuntimeLayersMenu } from './runtime-layers-menu.js';

export function initRuntimeLayers() {
  const ctx = {
    layerMenu: { layer: null, element: null, filePicker: null },
    addMenu: { element: null },
  };

  Object.assign(ctx, initRuntimeLayersEdit());
  Object.assign(ctx, initRuntimeLayersCreate(ctx));
  Object.assign(ctx, initRuntimeLayersMenu(ctx));

  publishLayerTools({
    replaceLayerMedia: ctx.replaceLayerMedia,
    copyLayer: ctx.copyLayer,
    splitLayersAtPlayhead: ctx.splitLayersAtPlayhead,
    duplicateLayers: ctx.duplicateLayers,
    copyLayersToClipboard: ctx.copyLayersToClipboard,
    pasteLayersFromClipboard: ctx.pasteLayersFromClipboard,
    captureLayerStyle: ctx.captureLayerStyle,
    applyClipboardStyle: ctx.applyClipboardStyle,
    selectEveryLayer: ctx.selectEveryLayer,
    toggleLayerSelection: ctx.toggleLayerSelection,
    removeLayer: ctx.removeLayer,
    openLayerMenu: ctx.openLayerMenu,
    shortLayerId: ctx.shortLayerId,
    currentSceneDimensions: ctx.currentSceneDimensions,
    refreshMediaKeepingGroup: ctx.refreshMediaKeepingGroup,
    walkSceneTree: ctx.walkSceneTree,
    centeredTransform: ctx.centeredTransform,
    createLayer: ctx.createLayer,
    appendLayerToScene: ctx.appendLayerToScene,
    addCameraLayer: ctx.addCameraLayer,
    addNullLayer: ctx.addNullLayer,
    addObject3dLayer: ctx.addObject3dLayer,
    addLightLayer: ctx.addLightLayer,
    addModelFileLayer: ctx.addModelFileLayer,
    addGroupLayer: ctx.addGroupLayer,
    addMediaFileLayer: ctx.addMediaFileLayer,
    addAudioFileLayer: ctx.addAudioFileLayer,
  });
}
