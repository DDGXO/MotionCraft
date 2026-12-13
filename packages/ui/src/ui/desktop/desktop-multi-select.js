import { registerRuntimeExports } from '../../core/state/runtime-shared.js';
import { parseHexColor, createElasticEasing, parseEasingExpression, resolveEasingFunction } from '../../core/easing/easing.js';
import { evaluateLayerGain, indexSceneHierarchy, formatRgbaString } from '../../core/geometry/geometry.js';
import { WebGLRenderEngine, probeExportCapabilities } from '../../effects/webgl/engine/webgl-engine.js';
import { getActiveScene, groupStackRef, getRuntimeState } from '../../core/state/engine-runtime.js';
import { createSelection } from './desktop-multi-select-selection.js';
import { createGroupActions } from './desktop-multi-select-group.js';
import { createAlignActions } from './desktop-multi-select-align.js';
import { createSelectionListeners } from './desktop-multi-select-listeners.js';

export function initDesktopMultiSelect(context) {
  const { sceneSnapshot, pushUndo, findParentArray } = context.undoBridge;
  const S = {
    live: context.liveState,
    sceneSnapshot,
    pushUndo,
    findParentArray,
    selectedIds: new Set()
  };
  Object.assign(S, createSelection(S));
  Object.assign(S, createGroupActions(S));
  Object.assign(S, createAlignActions(S));
  Object.assign(S, createSelectionListeners(S));

  S.bindSelectionListeners();
  setInterval(() => {
    const needsAddButton =
      document.querySelector("#pane-layer .tl-toolbar") &&
      !document.getElementById("mc-add") &&
      typeof window.initializeAddButton === "function";
    if (!needsAddButton) return;
    try {
      window.initializeAddButton();
    } catch {}
  }, 1200);

  registerRuntimeExports({
    selectedLayerIds: S.selectedIds,
    refreshSelectionUi: S.refreshSelectionUi,
    selectedIdList: S.selectedIdList,
    toggleSelection: S.toggleSelection,
    clearSelection: S.clearSelection,
    groupSelectedLayers: S.groupSelectedLayers,
    alignLayersOnCanvas: S.alignLayersOnCanvas,
    alignLayersOnTimeline: S.alignLayersOnTimeline,
    ungroupLayer: S.ungroupLayer,
    enterGroup: S.enterGroup,
    exitGroup: S.exitGroup,
    deleteSelectedLayers: S.deleteSelectedLayers
  });
}
