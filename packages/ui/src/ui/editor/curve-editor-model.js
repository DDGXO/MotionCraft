import { mcInternal, callUiAction, getUiAction } from '../shared/ui-store.js';

export const editor = {
  property: 'loc',
  layer: null,
  channel: null,
  group: 'bezier',
  presetIndex: 3,
  firstHandle: { x: 0.42, y: 0 },
  secondHandle: { x: 0.58, y: 1 },
  easingValue: 'bezier 0.42 0.0 0.58 1.0',
  returnHandler: null,
  draggingHandle: 0,
  clipboardValue: null,
};

export const elementById = (id) => document.getElementById(id);
export const playheadSeconds = () => (mcInternal.playheadTimeMs || 0) / 1000;
// Keyframe time is seconds relative to the layer start.
export const layerLocalSeconds = () => playheadSeconds()
  - ((editor.layer && editor.layer.startMs) || 0) / 1000;
export const layerDurationSeconds = () => {
  const layer = editor.layer;
  if (!layer || layer.endMs === undefined || layer.startMs === undefined) return 1;
  const duration = (layer.endMs - layer.startMs) / 1000;
  return duration > 0 ? duration : 1;
};
export const internalFunction = (name) => (window.__MC_INTERNAL && window.__MC_INTERNAL[name]) || mcInternal[name];

export function redrawPreview() {
  if (mcInternal.renderEngine && mcInternal.renderEngine.renderAt) {
    try { mcInternal.renderEngine.renderAt(mcInternal.playheadTimeMs); } catch { /* preview unavailable */ }
  }
}

export function refreshDock() {
  if (typeof getUiAction('updateDockLayout') === 'function') callUiAction('updateDockLayout');
}

export function logEdit(message) {
  if (mcInternal.appendLogMessage) mcInternal.appendLogMessage(message);
}

export function animatedProperty() {
  if (editor.channel && editor.channel.keyframes) return editor.channel;
  const layer = editor.layer;
  if (!layer) return null;
  const transform = layer.transform || {};
  const named = {
    loc: transform.location,
    rot: transform.rotation,
    sc: transform.scale,
    op: transform.opacity || layer.opacity,
    skew: transform.skew,
    pivot: transform.pivot,
    points: layer.pointsKeyable,
    gain: layer.gain,
    color: layer.fillColorKeyable,
    stroke: layer.strokeKeyable,
    shadow: layer.shadowKeyable,
  };
  if (Object.prototype.hasOwnProperty.call(named, editor.property) && named[editor.property]) {
    return named[editor.property];
  }
  if (transform[editor.property] && transform[editor.property].keyframes) return transform[editor.property];
  if (layer[editor.property] && layer[editor.property].keyframes) return layer[editor.property];
  return null;
}

export function segmentAtPlayhead(property) {
  if (!property || !property.keyframes || property.keyframes.length < 2) return null;
  const frames = [...property.keyframes].sort((a, b) => a.timeSec - b.timeSec);
  const now = layerLocalSeconds();
  let index = 0;
  frames.forEach((frame, i) => {
    if (i < frames.length - 1 && now >= frame.timeSec - 0.001) index = i;
  });
  return { index, frames, start: frames[index], end: frames[index + 1] };
}

export function writeEasing(property, value, everyFrame = false) {
  if (!property || !property.keyframes || property.keyframes.length === 0) return;
  const segment = segmentAtPlayhead(property);
  // Easing belongs to the segment ending at the next keyframe
  // after the playhead. At or after the last keyframe there is no
  // such segment, so a single-segment edit changes nothing
  // instead of falling back to every keyframe.
  if (!everyFrame && (!segment
    || layerLocalSeconds() >= segment.frames[segment.frames.length - 1].timeSec)) return;
  const before = mcInternal.sceneSnapshot ? mcInternal.sceneSnapshot() : null;
  const parse = internalFunction('parseEasingExpression');
  const parsed = parse ? parse(value) : null;
  const targets = everyFrame ? property.keyframes : [segment.end];
  targets.forEach((frame) => {
    frame.easing = value;
    frame.easingCurve = parsed;
  });
  if (before && mcInternal.pushUndo) mcInternal.pushUndo(before);
  mcInternal.isDirty = true;
  redrawPreview();
}
