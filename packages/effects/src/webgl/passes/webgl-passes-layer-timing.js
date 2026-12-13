import { clamp01, parentOf } from './webgl-passes-shared.js';
import { hasSpeedMap } from '../../../core/geometry/geometry.js';
import {
  findUtilityEffect,
  utilityNumber,
  utilityParamValues,
} from './webgl-passes-utility-effects.js';

// Channel progress for a layer. A speed map shapes only the
// source time of media and nested scenes, never the transform
// or effect channels, so a layer carrying one evaluates its
// channels at the raw layer progress. The editor shaping
// features (speed curve preset, reverse, freeze) anchor to
// absolute layer-local milliseconds captured when they were
// set, so trimming or splitting the layer does not move the
// shaped mapping; legacy layers without an anchor fall back to
// the current layer duration, which is the old fraction model.
function shapedProgress(layer, rawProgress) {
  const durationMs = layer ? layer.endMs - layer.startMs : 0;
  if (!(durationMs > 0)) return clamp01(rawProgress);
  if (hasSpeedMap(layer)) {
    return quantizeProgress(layer, clamp01(rawProgress));
  }
  const elapsedMs = clamp01(rawProgress) * durationMs;
  let shapedMs = elapsedMs;
  if (layer.freezeTimeSec != null) {
    shapedMs = Math.max(0, layer.freezeTimeSec * 1000);
  } else if (layer.freezeTime != null) {
    shapedMs = clamp01(layer.freezeTime) * durationMs;
  } else {
    if (layer.speedCurve && typeof layer.speedCurve.evaluate === 'function') {
      const spanMs = layer.speedCurveSpanMs > 0 ? layer.speedCurveSpanMs : durationMs;
      const offsetMs = layer.speedCurveOffsetMs || 0;
      const fraction = clamp01((elapsedMs - offsetMs) / spanMs);
      shapedMs = offsetMs + layer.speedCurve.evaluate(fraction) * spanMs;
    }
    if (layer.reversed) {
      const spanMs = layer.reverseSpanMs > 0 ? layer.reverseSpanMs : durationMs;
      shapedMs = spanMs - shapedMs;
    }
  }
  return quantizeProgress(layer, shapedMs / durationMs);
}

// Frame Time Steps: hold the layer animation on a coarse time grid with a
// fixed number of steps per second, measured from the layer start.
function quantizeProgress(layer, progress) {
  if (!layer) return progress;
  const effect = findUtilityEffect(layer, 'frame-time-steps');
  if (!effect) return progress;
  const durationSec = (layer.endMs - layer.startMs) / 1000;
  if (!(durationSec > 0)) return progress;
  const values = utilityParamValues(effect, progress * durationSec);
  const stepsPerSecond = utilityNumber(values, 'stepsPerSecond', 5);
  if (!(stepsPerSecond > 0)) return progress;
  const stepCount = durationSec * stepsPerSecond;
  if (progress >= 1) return 1;
  return Math.floor(progress * stepCount) / stepCount;
}

export const layerTimingMethods = {
  getLayerParentChain(layer) {
    const chain = [layer];
    let ancestor = parentOf(this, layer, true);
    let depth = 0;
    while (ancestor && depth < 16) {
      depth += 1;
      chain.push(ancestor);
      ancestor = parentOf(this, ancestor, false);
    }
    chain.reverse();
    return chain.length === 1 ? null : chain;
  },

  resolveEffectTime(layer, timeMs) {
    const durationMs = layer.endMs - layer.startMs;
    if (durationMs <= 0) return 0;
    return shapedProgress(layer, (timeMs - layer.startMs) / durationMs);
  },

  layerProgressAtTime(layer, timeMs) {
    if (timeMs < layer.startMs || timeMs > layer.endMs) return null;
    const durationMs = layer.endMs - layer.startMs;
    const rawProgress = durationMs > 0
      ? (timeMs - layer.startMs) / durationMs
      : 0;
    return shapedProgress(layer, rawProgress);
  },
};
