import { hexToRgba } from '../../catalog/effects/effects-catalog.js';

export const appState = () => window.__MC_INTERNAL || {};
export const playheadSeconds = (app) => (app.playheadTimeMs || 0) / 1000;
// Keyframe time is seconds relative to the layer start.
export const layerLocalSeconds = (app, layer) => playheadSeconds(app)
  - ((layer && layer.startMs) || 0) / 1000;
export const isEffectOff = (effect) => Boolean(effect.disabled || effect.hidden === true || effect.hidden === 'true');

export function repaint(app) {
  app.isDirty = true;
  app.renderEngine?.renderAt(app.playheadTimeMs || 0);
}

// Undo snapshots must be taken BEFORE the mutation they should revert.
// snapshotForUndo is for discrete actions: call it, then mutate.
// beginUndoGesture is for continuous controls (drag, color picker, typing):
// capture() before the first change, commit() when the gesture ends, so one
// gesture becomes one undo step holding the pre-gesture scene.
export function snapshotForUndo(app) {
  if (app.pushUndo && app.sceneSnapshot) app.pushUndo(app.sceneSnapshot());
}

export function beginUndoGesture(app) {
  let snapshot = null;
  return {
    capture() {
      if (!snapshot && app.sceneSnapshot) snapshot = app.sceneSnapshot();
    },
    commit() {
      if (snapshot && app.pushUndo) app.pushUndo(snapshot);
      snapshot = null;
    },
  };
}

export async function ensureEffectLoaded(app, effectId) {
  try {
    if (app.loadEffect) await app.loadEffect(effectId);
    else if (typeof app.renderEngine?.loadEffect === 'function') await app.renderEngine.loadEffect(effectId);
  } catch {}
}

function startingValue(definition) {
  const raw = definition.value;
  if (definition.valueKind === 'color') {
    if (typeof raw === 'string') return hexToRgba(raw);
    return Array.isArray(raw) ? raw : [1, 1, 1, 1];
  }
  return Array.isArray(raw) ? raw : [Number(raw) || 0];
}

export function freshParameter(definition) {
  return {
    id: definition.key,
    dataType: definition.valueKind,
    channel: { value: startingValue(definition), keyframes: [] },
  };
}

export function recordValueAtPlayhead(app, parameter, value, layer) {
  const frames = parameter.channel.keyframes;
  if (!frames?.length) return;
  const at = layerLocalSeconds(app, layer);
  const existing = frames.find((frame) => Math.abs(Number(frame.timeSec) - at) < 0.002);
  if (existing) {
    existing.value = value;
    return;
  }
  frames.push({ timeSec: at, value: value, easing: null, easingCurve: null });
  frames.sort((left, right) => left.timeSec - right.timeSec);
}
