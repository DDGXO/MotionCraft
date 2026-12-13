import { curveFromExpression } from '../easing/easing-curves.js';

// Speed map model: a speed map is a list of keyframes
// { sourceMs, speed, easing }
// where sourceMs is a position on the source (media or nested
// scene) timeline in milliseconds and speed is the playback rate
// at that source position. The easing on a keyframe shapes the
// segment ending at that keyframe; only linear and cubic bezier
// segments are part of the model. Speed is coerced to a minimum
// of 0.001, so a frozen frame is a near-zero speed and there is
// no negative (reverse) speed in this model.
//
// Between two keyframes the speed varies linearly with item
// (layer) time, not with source time. The item duration of a
// segment is therefore sourceDelta / averageSpeed, that is
// 2 * sourceDelta / (speedA + speedB), and the source position
// inside a segment is quadratic in item time.
// A bezier segment is first sampled into intermediate keyframes
// (at most one sample per 50 ms of source time, at most 250
// intervals per segment), each sampled value taken from the
// eased channel value at that source position, and every sampled
// sub-segment then follows the same linear-in-item-time rule.
//
// The mapping is anchored at the layer trim start (trimStartMs, a
// source position): item time 0 shows source time trimStartMs, even
// when the first speed keyframe sits before or after trimStartMs.
// Transform and effect keyframes are not shaped by the speed
// map; only the source time of media and nested scenes is.

const MIN_SPEED = 0.001;
const SAMPLE_INTERVAL_MS = 50;
const SAMPLE_MAX_INTERVALS = 250;

function coerceSpeed(value) {
  const speed = Number(value);
  if (!Number.isFinite(speed)) return 1;
  return Math.max(MIN_SPEED, speed);
}

function normalizeSpeedKeyframes(rawKeyframes) {
  if (!Array.isArray(rawKeyframes)) return [];
  return rawKeyframes
    .map((frame) => ({
      sourceMs: Number(frame && (frame.sourceMs ?? frame.timeSec ?? frame.time)),
      speed: coerceSpeed(frame && (frame.speed ?? frame.value ?? frame.value)),
      easing: frame && frame.easing ? String(frame.easing) : null,
      original: true,
    }))
    .filter((frame) => Number.isFinite(frame.sourceMs))
    .sort((left, right) => left.sourceMs - right.sourceMs);
}

function speedKeyframesOf(layer) {
  if (!layer) return [];
  const raw = Array.isArray(layer.speedMap)
    ? layer.speedMap
    : layer.speedMap && layer.speedMap.keyframes;
  return normalizeSpeedKeyframes(raw);
}

function hasSpeedMap(layer) {
  return speedKeyframesOf(layer).length > 1;
}

function isLinearEasing(easing) {
  if (!easing) return true;
  const words = String(easing).trim().split(/\s+/).filter(Boolean);
  const name = words[0] === 'local' ? words[1] : words[0];
  return !name || name === 'linear';
}

// Eased channel value of the speed keyframes at a source
// position: blend is the source-time fraction of the segment,
// shaped by the easing on the keyframe ending the segment.
function easedSpeedValueAt(keyframes, sourceMs) {
  if (!keyframes.length) return 1;
  let before = null;
  let after = null;
  for (const frame of keyframes) {
    if (frame.sourceMs <= sourceMs
      && (!before || sourceMs - frame.sourceMs < sourceMs - before.sourceMs)) {
      before = frame;
    }
    if (frame.sourceMs >= sourceMs
      && (!after || frame.sourceMs - sourceMs < after.sourceMs - sourceMs)) {
      after = frame;
    }
  }
  if (!before) return after.speed;
  if (!after || after === before) return before.speed;
  const span = after.sourceMs - before.sourceMs;
  if (!(span > 0)) return before.speed;
  let blend = (sourceMs - before.sourceMs) / span;
  const curve = isLinearEasing(after.easing)
    ? null
    : curveFromExpression(after.easing);
  if (curve) blend = curve(blend);
  return before.speed + (after.speed - before.speed) * blend;
}

// Speed at a source position. For a linear segment the speed is
// linear in item time, so as a function of source position it is
// the square root form below; for a bezier segment it is the
// plain eased channel value.
function speedValueAtSourceMs(rawKeyframes, sourceMs) {
  const keyframes = normalizeSpeedKeyframes(rawKeyframes);
  if (!keyframes.length) return 1;
  let before = null;
  let after = null;
  for (const frame of keyframes) {
    if (frame.sourceMs <= sourceMs
      && (!before || sourceMs - frame.sourceMs < sourceMs - before.sourceMs)) {
      before = frame;
    }
    if (frame.sourceMs >= sourceMs
      && (!after || frame.sourceMs - sourceMs < after.sourceMs - sourceMs)) {
      after = frame;
    }
  }
  if (!before) return after.speed;
  if (!after || after === before) return before.speed;
  if (before.speed === after.speed) return before.speed;
  if (!isLinearEasing(after.easing)) {
    return coerceSpeed(easedSpeedValueAt(keyframes, sourceMs));
  }
  const span = after.sourceMs - before.sourceMs;
  const speedDelta = after.speed - before.speed;
  const itemDuration = span / ((before.speed + after.speed) / 2);
  const slope = speedDelta / itemDuration;
  const halfSlope = slope / 2;
  const root = Math.sqrt(
    Math.max(0, before.speed * before.speed
      - 4 * halfSlope * (before.sourceMs - sourceMs)),
  );
  const itemElapsed = (root - before.speed) / (2 * halfSlope);
  return coerceSpeed(before.speed + slope * itemElapsed);
}

function itemDurationBetween(before, after) {
  return (2 * (after.sourceMs - before.sourceMs)) / (before.speed + after.speed);
}

function interpolatedSpeedKeyframes(keyframes) {
  if (!keyframes.length) return [];
  const sampled = [keyframes[0]];
  for (let index = 1; index < keyframes.length; index += 1) {
    const previous = keyframes[index - 1];
    const frame = keyframes[index];
    if (!isLinearEasing(frame.easing)) {
      const span = frame.sourceMs - previous.sourceMs;
      const intervals = Math.min(
        Math.ceil(span / SAMPLE_INTERVAL_MS),
        SAMPLE_MAX_INTERVALS,
      );
      if (intervals > 1 && span > 0) {
        const step = span / intervals;
        for (let sample = 1; sample < intervals; sample += 1) {
          const sourceMs = previous.sourceMs + step * sample;
          sampled.push({
            sourceMs,
            speed: coerceSpeed(easedSpeedValueAt(keyframes, sourceMs)),
            easing: null,
            original: false,
          });
        }
      }
    }
    sampled.push(frame);
  }
  return sampled;
}

// Build the item-time mapping for one layer: points of
// { itemMs, sourceMs, speed } where itemMs is relative to the
// layer start and itemMs 0 corresponds to source inTimeMs.
function buildSpeedTimeMapping(rawKeyframes, inTimeMs, durationMs) {
  const keyframes = normalizeSpeedKeyframes(rawKeyframes);
  if (!keyframes.length || !(durationMs >= 1)) return null;
  const trimStartMs = Number(inTimeMs) || 0;
  const sampled = interpolatedSpeedKeyframes(keyframes);
  const speedAtIn = coerceSpeed(speedValueAtSourceMs(keyframes, trimStartMs));
  const synthetic = { sourceMs: trimStartMs, speed: speedAtIn, easing: null };

  let itemMs;
  if (sampled[0].sourceMs < trimStartMs) {
    const beforeIn = sampled.filter((frame) => frame.sourceMs < trimStartMs);
    const chain = [...beforeIn, synthetic];
    let elapsed = 0;
    for (let index = 1; index < chain.length; index += 1) {
      elapsed += itemDurationBetween(chain[index - 1], chain[index]);
    }
    itemMs = -elapsed;
  } else {
    itemMs = itemDurationBetween(synthetic, sampled[0]);
  }

  const points = [];
  const chain = [...sampled, sampled[sampled.length - 1]];
  for (let index = 0; index < chain.length - 1; index += 1) {
    const frame = chain[index];
    points.push({
      itemMs,
      sourceMs: frame.sourceMs,
      speed: frame.speed,
      original: frame.original !== false,
    });
    itemMs += itemDurationBetween(frame, chain[index + 1]);
  }
  return { points, inTimeMs: trimStartMs, durationMs };
}

function sourceMsAtItemMs(mapping, itemMs) {
  if (!mapping || !mapping.points.length) return null;
  const points = mapping.points;
  const item = Number(itemMs) || 0;
  const first = points[0];
  if (item <= first.itemMs) {
    return first.sourceMs + (item - first.itemMs) * first.speed;
  }
  for (let index = 0; index < points.length - 1; index += 1) {
    const point = points[index];
    const next = points[index + 1];
    if (item > next.itemMs) continue;
    const segmentMs = next.itemMs - point.itemMs;
    if (!(segmentMs > 0)) return next.sourceMs;
    const elapsed = item - point.itemMs;
    const slope = (next.speed - point.speed) / segmentMs;
    return point.sourceMs + point.speed * elapsed + 0.5 * slope * elapsed * elapsed;
  }
  const last = points[points.length - 1];
  return last.sourceMs + (item - last.itemMs) * last.speed;
}

function speedAtItemMs(mapping, itemMs) {
  if (!mapping || !mapping.points.length) return 1;
  const points = mapping.points;
  const item = Number(itemMs) || 0;
  if (item <= points[0].itemMs) return points[0].speed;
  for (let index = 0; index < points.length - 1; index += 1) {
    const point = points[index];
    const next = points[index + 1];
    if (item > next.itemMs) continue;
    const segmentMs = next.itemMs - point.itemMs;
    if (!(segmentMs > 0)) return next.speed;
    const blend = (item - point.itemMs) / segmentMs;
    return point.speed + (next.speed - point.speed) * blend;
  }
  return points[points.length - 1].speed;
}

// Cached mapping for a runtime layer. The cache key covers every
// input, so edits, trims and splits never read a stale mapping.
function layerSpeedMapping(layer) {
  const keyframes = speedKeyframesOf(layer);
  if (keyframes.length < 2) return null;
  const durationMs = Math.max(1, (layer.endMs || 0) - (layer.startMs || 0));
  const inTimeMs = Number(layer.trimStartMs) || 0;
  const key = [
    inTimeMs,
    durationMs,
    keyframes.map((frame) => `${frame.sourceMs}:${frame.speed}:${frame.easing || ''}`).join('|'),
  ].join('#');
  const cache = layer._speedMappingCache;
  if (cache && cache.key === key) return cache.mapping;
  const mapping = buildSpeedTimeMapping(keyframes, inTimeMs, durationMs);
  try {
    layer._speedMappingCache = { key, mapping };
  } catch {
    // A frozen layer object simply rebuilds every call.
  }
  return mapping;
}

// Source position shown at a layer-local item time, or null when
// the layer carries no speed map.
function layerSourceMsAt(layer, itemMs) {
  const mapping = layerSpeedMapping(layer);
  if (!mapping) return null;
  return sourceMsAtItemMs(mapping, itemMs);
}

// Speed keyframes that reproduce a progress preset curve
// (item fraction -> source fraction) over a source span: the
// speed at each sampled source position is the curve derivative
// scaled by sourceSpan / itemDuration.
function speedKeyframesFromProgressCurve(evaluate, inTimeMs, sourceSpanMs, itemDurationMs) {
  const samples = 16;
  const baseRate = sourceSpanMs / Math.max(1, itemDurationMs);
  const keyframes = [];
  for (let index = 0; index <= samples; index += 1) {
    const fraction = index / samples;
    const epsilon = 0.001;
    const low = Math.max(0, fraction - epsilon);
    const high = Math.min(1, fraction + epsilon);
    const derivative = (evaluate(high) - evaluate(low)) / (high - low);
    keyframes.push({
      sourceMs: inTimeMs + evaluate(fraction) * sourceSpanMs,
      speed: coerceSpeed(derivative * baseRate),
      easing: null,
    });
  }
  return keyframes;
}

// A frozen frame in this model: near-zero speed anchored at the
// frozen source position.
function freezeSpeedKeyframes(frozenSourceMs, itemDurationMs) {
  return [
    { sourceMs: frozenSourceMs, speed: MIN_SPEED, easing: null },
    {
      sourceMs: frozenSourceMs + Math.max(1, itemDurationMs) * MIN_SPEED,
      speed: MIN_SPEED,
      easing: null,
    },
  ];
}

export {
  MIN_SPEED as SPEED_MAP_MIN_SPEED,
  coerceSpeed,
  normalizeSpeedKeyframes,
  speedKeyframesOf,
  hasSpeedMap,
  speedValueAtSourceMs,
  itemDurationBetween,
  interpolatedSpeedKeyframes,
  buildSpeedTimeMapping,
  sourceMsAtItemMs,
  speedAtItemMs,
  layerSpeedMapping,
  layerSourceMsAt,
  speedKeyframesFromProgressCurve,
  freezeSpeedKeyframes,
};
