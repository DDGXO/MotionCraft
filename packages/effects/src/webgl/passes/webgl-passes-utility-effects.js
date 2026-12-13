import { evaluateChannelInto } from '../../../core/geometry/geometry.js';

// Readers for utility effects that carry no shader or script program
// (drawing reveal, stroke colour, stroke taper, frame time steps,
// keyframe trail, parent link helper). Their parameters live on the effect
// instance as keyframed channels, evaluated at the layer progress.

export function findUtilityEffect(layer, suffix) {
  if (!layer || !Array.isArray(layer.effects)) return null;
  return layer.effects.find((effect) => effect && effect.id
    && !effect.disabled
    && effect.hidden !== true && effect.hidden !== 'true'
    && (effect.id === suffix || effect.id.endsWith('.' + suffix))) || null;
}

export function utilityParamValues(effect, progress) {
  const values = {};
  if (!effect) return values;
  for (const param of effect.params || []) {
    if (!param || !param.id) continue;
    if (param.channel) {
      const scratch = [0, 0, 0, 0];
      evaluateChannelInto(param.channel, progress, scratch);
      values[param.id] = scratch;
    } else if (Array.isArray(param.value)) {
      values[param.id] = param.value.slice();
    } else if (param.value !== undefined) {
      values[param.id] = [param.value];
    }
  }
  return values;
}

export function utilityNumber(values, key, fallback) {
  const value = values[key] && values[key][0];
  return Number.isFinite(value) ? value : fallback;
}

export function layerLocalProgress(layer) {
  const durationMs = layer.durationMs
    || (layer.endMs !== undefined && layer.startMs !== undefined
      ? layer.endMs - layer.startMs
      : 0);
  if (!(durationMs > 0)) return 0;
  const ratio = (layer.localTimeMs || 0) / durationMs;
  return ratio < 0 ? 0 : ratio > 1 ? 1 : ratio;
}

// Channel evaluation time for a layer, in seconds from its start.
export function layerLocalSeconds(layer) {
  return (layer.localTimeMs || 0) / 1000;
}

function clampedUnit(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function effectValuesAt(layer, suffix, progress) {
  const effect = findUtilityEffect(layer, suffix);
  if (!effect) return null;
  return utilityParamValues(
    effect,
    progress === undefined ? layerLocalSeconds(layer) : progress,
  );
}

// Visible arc-length window of a stroke outline, as fractions 0..1.
// Returns null when the effect is absent or shows the whole outline.
export function drawingRevealWindow(layer, progress) {
  const values = effectValuesAt(layer, 'drawing-reveal', progress);
  if (!values) return null;
  const from = clampedUnit(utilityNumber(values, 'startingPoint', 0) / 100);
  const to = clampedUnit(utilityNumber(values, 'endingPoint', 100) / 100);
  return from <= 0 && to >= 1 ? null : { from, to };
}

// Replacement stroke colour as an rgba array, or null when absent.
export function strokeColourOverride(layer, progress) {
  const values = effectValuesAt(layer, 'stroke-colour', progress);
  const colour = values && values.chosenColour;
  if (!colour || !Number.isFinite(colour[0])) return null;
  return [0, 1, 2, 3].map((channel) => (
    Number.isFinite(colour[channel])
      ? colour[channel]
      : (channel === 3 ? 1 : 0)));
}

// Stroke taper settings, or null when absent / squeeze is zero.
export function strokeTaperSettings(layer, progress) {
  const values = effectValuesAt(layer, 'stroke-tapering', progress);
  if (!values) return null;
  const squeeze = utilityNumber(values, 'squeezeAmount', 0);
  if (!(squeeze > 0)) return null;
  return {
    from: clampedUnit(utilityNumber(values, 'startingPoint', 0)),
    to: clampedUnit(utilityNumber(values, 'endingPoint', 1)),
    squeeze: Math.min(1, squeeze / 100),
  };
}

// Width multiplier at a fraction along a stroke: full width up to the taper
// start, then narrowing linearly towards the taper end by the squeeze
// amount (squeeze 1 closes the stroke completely at the end point).
export function taperWidthFactor(taper, fraction) {
  if (!taper) return 1;
  const span = taper.to - taper.from;
  const ramp = span > 0
    ? clampedUnit((fraction - taper.from) / span)
    : (fraction >= taper.to ? 1 : 0);
  return Math.max(0, 1 - taper.squeeze * ramp);
}

// Cumulative arc lengths for a polyline of [x, y] points.
export function polylineLengths(points) {
  const lengths = new Array(points.length);
  let total = 0;
  lengths[0] = 0;
  for (let index = 1; index < points.length; index += 1) {
    const dx = points[index][0] - points[index - 1][0];
    const dy = points[index][1] - points[index - 1][1];
    total += Math.sqrt(dx * dx + dy * dy);
    lengths[index] = total;
  }
  return { lengths, total };
}

export function pointAtLength(points, lengths, target) {
  if (points.length === 0) return [0, 0];
  if (target <= 0) return points[0].slice();
  const total = lengths[lengths.length - 1];
  if (target >= total) return points[points.length - 1].slice();
  // Binary search for the segment containing the target length.
  let low = 1;
  let high = lengths.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (lengths[mid] < target) low = mid + 1;
    else high = mid;
  }
  const index = low;
  const segment = lengths[index] - lengths[index - 1] || 1;
  const mix = (target - lengths[index - 1]) / segment;
  const before = points[index - 1];
  const after = points[index];
  const point = [
    before[0] + (after[0] - before[0]) * mix,
    before[1] + (after[1] - before[1]) * mix,
  ];
  if (before[2] !== undefined || after[2] !== undefined) {
    const pressureBefore = Number.isFinite(before[2]) ? before[2] : 1;
    const pressureAfter = Number.isFinite(after[2]) ? after[2] : 1;
    point[2] = pressureBefore + (pressureAfter - pressureBefore) * mix;
  }
  return point;
}

// Sub-polyline covering arc lengths [fromLength, toLength] of the input.
export function slicePolyline(points, lengths, fromLength, toLength) {
  if (points.length < 2 || toLength <= fromLength) return [];
  const sliced = [pointAtLength(points, lengths, fromLength)];
  for (let index = 0; index < points.length; index += 1) {
    if (lengths[index] > fromLength && lengths[index] < toLength) {
      sliced.push(points[index].slice());
    }
  }
  sliced.push(pointAtLength(points, lengths, toLength));
  return sliced;
}
