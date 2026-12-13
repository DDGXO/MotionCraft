import { registerRuntimeExports } from '../../core/state/runtime-shared.js';
import { parseHexColor, createElasticEasing, parseEasingExpression, resolveEasingFunction } from '../../core/easing/easing.js';
import { evaluateLayerGain, indexSceneHierarchy, formatRgbaString } from '../../core/geometry/geometry.js';
import { WebGLRenderEngine, probeExportCapabilities } from '../../effects/webgl/engine/webgl-engine.js';
import { getActiveScene, groupStackRef, getRuntimeState } from '../../core/state/engine-runtime.js';
import { assignInternalState, assignPublicApi } from '../../core/state/state.js';
import { createUndoCore } from './desktop-undo-core.js';
import { createPublicApi } from './desktop-public-api.js';
import { createInternalState } from './desktop-internal-state.js';

export function createDesktopUndoBridge(context) {
  const live = context.liveState;
  const forward = methodName => (...args) => live[methodName](...args);
  const undoCore = createUndoCore(live);
  const {
    sceneSnapshot,
    pushUndo,
    findParentArray,
    applySceneSnapshot,
    undoScene,
    redoScene,
    bindUndoKeys,
    bindGlobalErrorLogging
  } = undoCore;
  const publicApi = createPublicApi(live);
  const internalState = createInternalState(live, undoCore);

  bindUndoKeys();
  live.wideLayoutQuery.addEventListener("change", live.placeLayerPane);
  live.placeLayerPane();
  live.activateTab("project");
  bindGlobalErrorLogging();
  assignPublicApi(publicApi);
  assignInternalState(internalState);

  window.insertKeyframe = forward("insertKeyframe");
  window.removeKeyframeAtPlayhead = forward("removeKeyframeAtPlayhead");
  window.copyKeyframeAtPlayhead = forward("copyKeyframeAtPlayhead");
  window.pasteKeyframeAtPlayhead = forward("pasteKeyframeAtPlayhead");
  window.resolveLayer = forward("resolveLayer");
  window.deleteSelectedLayers = forward("deleteSelectedLayers");
  window.clearSelection = forward("clearSelection");
  Object.defineProperty(window, "selectedLayerId", {
    get: () => live.selectedLayerId,
    set: value => { live.selectedLayerId = value; },
    configurable: true,
    enumerable: true
  });

  try {
    const originalRenderAt = WebGLRenderEngine.prototype.renderAt;
    WebGLRenderEngine.prototype.renderAt = function (...args) {
      const result = originalRenderAt.apply(this, args);
      try {
        if (typeof window.mcOnRender === "function") window.mcOnRender(args[0]);
      } catch {}
      return result;
    };
  } catch {}

  const originalAppendLogMessage = live.appendLogMessage;
  live.appendLogMessage = message => {
    originalAppendLogMessage(message);
    if (!window.MC || !Array.isArray(window.MC.logListeners)) return;
    for (const listener of window.MC.logListeners) {
      try { listener(message); } catch {}
    }
  };

  registerRuntimeExports({ sceneSnapshot, pushUndo, findParentArray });
  return { sceneSnapshot, pushUndo, findParentArray, applySceneSnapshot, undoScene, redoScene };
}
