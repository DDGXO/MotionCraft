const TRANSFORM_DEFAULTS = {
  location: [0, 0, 0],
  scale: [1, 1],
  rotation: [0],
  pivot: [0, 0],
  skew: [0, 0]
};

const TAB_PROPERTIES = {
  pos: { field: 'location', key: 'loc', reset: [0, 0, 0] },
  pivot: { field: 'pivot', key: 'pivot', reset: [0, 0] },
  rot: { field: 'rotation', key: 'rot', reset: [0] },
  scale: { field: 'scale', key: 'sc', reset: [1, 1] },
  skew: { field: 'skew', key: 'skew', reset: [0, 0] }
};

export function createTransformModel(internal, view, hooks) {
  const log = (message) => {
    if (internal.appendLogMessage) internal.appendLogMessage(message);
  };
  const snapshot = () => (internal.sceneSnapshot ? internal.sceneSnapshot() : null);
  const playheadSeconds = () => (internal.playheadTimeMs || 0) / 1000;
  // Keyframe time is seconds relative to the layer start.
  const layerLocalSeconds = (layer) => playheadSeconds()
    - ((layer && layer.startMs) || 0) / 1000;
  const activeSpec = () => TAB_PROPERTIES[view.tab] || TAB_PROPERTIES.pos;

  function currentLayer() {
    if (internal.currentLayer) return internal.currentLayer();
    if (typeof window.selectedLayerId !== 'undefined' && typeof window.resolveLayer === 'function') {
      return window.resolveLayer(window.selectedLayerId);
    }
    return null;
  }

  function ensureTransform(layer) {
    if (!layer) return null;
    layer.transform = layer.transform || {};
    for (const [field, fallback] of Object.entries(TRANSFORM_DEFAULTS)) {
      if (!layer.transform[field]) layer.transform[field] = { value: [...fallback], keyframes: [] };
    }
    return layer.transform;
  }

  function activeProperty() {
    const layer = currentLayer();
    if (!layer || !layer.transform) return null;
    return layer.transform[activeSpec().field];
  }

  function activePropertyKey() {
    return activeSpec().key;
  }

  function writeProperty(layer, field, values) {
    const property = ensureTransform(layer)[field];
    if (!property) return;
    if (property.keyframes && property.keyframes.length && internal.setKeyableValue) {
      internal.setKeyableValue(property, values, layer);
      return;
    }
    if (property.keyframes && property.keyframes.length) {
      const time = layerLocalSeconds(layer);
      const frame = property.keyframes.find((entry) => Math.abs(Number(entry.timeSec) - time) < 0.002);
      const copy = Array.isArray(values) ? [...values] : [values];
      if (frame) frame.value = copy;
      else {
        property.keyframes.push({ timeSec: time, value: copy, easing: null, easingCurve: null });
        property.keyframes.sort((a, b) => Number(a.timeSec) - Number(b.timeSec));
      }
    }
    property.value = values;
  }

  function commitChange(layer, before) {
    if (!layer) return;
    layer.userTouched = true;
    if (before && internal.pushUndo) internal.pushUndo(before);
    if (internal.renderEngine && internal.renderEngine.renderAt) {
      internal.renderEngine.renderAt(internal.playheadTimeMs || 0);
    }
    if (internal.scheduleProjectSave) internal.scheduleProjectSave();
    hooks.refreshReadout();
    hooks.drawGizmo();
  }

  return {
    log,
    snapshot,
    playheadSeconds,
    layerLocalSeconds,
    activeSpec,
    currentLayer,
    ensureTransform,
    activeProperty,
    activePropertyKey,
    writeProperty,
    commitChange
  };
}
