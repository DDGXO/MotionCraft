import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';

export function initRuntimePropsState(ctx) {
  let pendingSnapshot = null;

  function resolveLayer(id) {
    if (!runtime.activeScene) return null;
    let found = null;
    runtime.walkSceneTree(runtime.activeScene, (scene) => {
      for (const layer of scene.layers || []) {
        if (!found && String(layer.id) === String(id)) found = layer;
      }
    });
    return found;
  }

  function selectedLayer() {
    return resolveLayer(ctx.selectedLayerId);
  }

  function renderAtPlayhead() {
    if (runtime.renderEngine) runtime.renderEngine.renderAt(runtime.playheadTimeMs);
  }

  function beginEdit() {
    if (!pendingSnapshot) pendingSnapshot = runtime.sceneSnapshot();
  }

  function commitEdit() {
    if (pendingSnapshot) {
      runtime.pushUndo(pendingSnapshot);
      pendingSnapshot = null;
    }
    runtime.isDirty = true;
    try {
      renderAtPlayhead();
    } catch {}
    try {
      runtime.refreshKeyframeButtons();
    } catch {}
  }

  function setKeyableValue(property, value, layer) {
    if (!property) return;
    property.keyframes = property.keyframes || [];
    const values = Array.isArray(value) ? value : [value];
    property.value = values;
    if (!property.keyframes.length) return;

    const owner = layer || selectedLayer();
    const timeSeconds = runtime.playheadTimeMs / 1000
      - ((owner && owner.startMs) || 0) / 1000;
    const existingIndex = property.keyframes.findIndex(
      (keyframe) => Math.abs(Number(keyframe.timeSec) - timeSeconds) < 0.001,
    );
    if (existingIndex >= 0) {
      property.keyframes[existingIndex].value = values;
    } else {
      property.keyframes.push({ timeSec: timeSeconds, value: values, easing: null, easingCurve: null });
    }
    property.keyframes.sort((left, right) => left.timeSec - right.timeSec);
  }

  return {
    resolveLayer,
    selectedLayer,
    renderAtPlayhead,
    beginEdit,
    commitEdit,
    setKeyableValue,
  };
}
