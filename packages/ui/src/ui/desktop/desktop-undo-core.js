import { getActiveScene, groupStackRef } from '../../core/state/engine-runtime.js';
import { uiState } from '../shared/ui-store.js';

export function createUndoCore(live) {
  const undoStack = [];
  const redoStack = [];

  function sceneSnapshot() {
    const scene = getActiveScene();
    if (!scene) return null;
    try {
      return structuredClone(scene);
    } catch {
      try {
        return JSON.parse(JSON.stringify(scene));
      } catch {
        return null;
      }
    }
  }

  function pushUndo(snapshot) {
    if (!snapshot) return;
    undoStack.push(snapshot);
    if (undoStack.length > 60) undoStack.shift();
    redoStack.length = 0;
    live.scheduleProjectSave();
  }

  function remapGroupStack() {
    if (!groupStackRef.value.length) return;
    const layersById = new Map();
    live.walkSceneTree(getActiveScene(), scene => {
      for (const layer of scene.layers || []) layersById.set(layer.id, layer);
    });
    groupStackRef.value = groupStackRef.value
      .map(entry => {
        const layer = entry.layer && layersById.get(entry.layer.id);
        return layer ? { layer } : null;
      })
      .filter(Boolean);
    if (!groupStackRef.value.length) live.rerenderTimeline();
  }

  // Restoring a snapshot replaces every layer object with a clone, so any
  // layer reference held by the UI would point at an orphaned object and
  // later edits would mutate a layer that is no longer in the scene.
  function remapSelectedLayer() {
    const layersById = new Map();
    live.walkSceneTree(getActiveScene(), scene => {
      for (const layer of scene.layers || []) layersById.set(layer.id, layer);
    });
    const remap = layer => (layer ? layersById.get(layer.id) || null : null);
    if (live.selectedLayerObject) {
      live.selectedLayerObject = remap(live.selectedLayerObject);
    }
    if (uiState.currentSelectedLayer) {
      uiState.currentSelectedLayer = remap(uiState.currentSelectedLayer);
    }
  }

  function applySceneSnapshot(snapshot) {
    const scene = getActiveScene();
    if (!scene || !snapshot) return false;
    for (const key of Object.keys(scene)) delete scene[key];
    Object.assign(scene, snapshot);
    remapGroupStack();
    remapSelectedLayer();
    try { if (live.renderEngine) live.renderEngine.setScene(scene); } catch {}
    try { if (live.renderEngine) live.renderEngine.setImages(live.buildImageMediaMap()); } catch {}
    live.isDirty = true;
    try {
      live.renderTimeline();
      live.renderMediaSlots();
      live.renderGallery();
    } catch {}
    try { if (live.renderEngine) live.renderEngine.renderAt(live.playheadTimeMs); } catch {}
    // Open inspector panels render from layer objects; let them re-render
    // against the restored scene instead of showing pre-undo state.
    try {
      window.dispatchEvent(new CustomEvent('mc-scene-restored', {
        detail: { layer: uiState.currentSelectedLayer },
      }));
    } catch {}
    live.scheduleProjectSave();
    return true;
  }

  function findParentArray(layer) {
    const scene = getActiveScene();
    if (!layer || !scene) return null;
    let found = null;
    const visit = currentScene => {
      if (found || !currentScene || !currentScene.layers) return;
      if (currentScene.layers.includes(layer)) {
        found = currentScene.layers;
        return;
      }
      for (const child of currentScene.layers) {
        if (child.scene) visit(child.scene);
      }
    };
    visit(scene);
    return found;
  }

  function undoScene() {
    if (!undoStack.length) {
      live.appendLogMessage("[UNDO] nothing to undo");
      return;
    }
    const current = sceneSnapshot();
    const previous = undoStack.pop();
    if (current) redoStack.push(current);
    applySceneSnapshot(previous);
    live.appendLogMessage("[UNDO] cancel (" + undoStack.length + " remaining)");
  }

  function redoScene() {
    if (!redoStack.length) {
      live.appendLogMessage("[REDO] nothing to redo");
      return;
    }
    const current = sceneSnapshot();
    const next = redoStack.pop();
    if (current) undoStack.push(current);
    applySceneSnapshot(next);
    live.appendLogMessage("[REDO] repeat (" + redoStack.length + " remaining)");
  }

  function bindUndoKeys() {
    window.addEventListener("keydown", event => {
      if (!event.ctrlKey && !event.metaKey) return;
      const key = (event.key || "").toLowerCase();
      if (key !== "z" && key !== "y") return;
      const target = event.target;
      const tagName = target && target.tagName;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(tagName) || (target && target.isContentEditable)) return;
      event.preventDefault();
      if (key === "y" || event.shiftKey) redoScene();
      else undoScene();
    });
  }

  function bindGlobalErrorLogging() {
    window.addEventListener("error", event => {
      if (!event || !event.message) return;
      live.appendLogMessage("[ERROR] " + event.message);
      live.showBusyError(event.message);
    });
    window.addEventListener("unhandledrejection", event => {
      const reason = event && event.reason;
      const message = reason && reason.message ? reason.message : String(reason);
      live.appendLogMessage("[ERROR] " + message);
      live.showBusyError(message);
    });
  }

  return {
    sceneSnapshot,
    pushUndo,
    applySceneSnapshot,
    findParentArray,
    undoScene,
    redoScene,
    bindUndoKeys,
    bindGlobalErrorLogging
  };
}
