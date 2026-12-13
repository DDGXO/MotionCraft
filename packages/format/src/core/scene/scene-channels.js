import { resolveEasingFunction } from '../easing/easing.js';
import { audioEasingBlend } from './audio-easing.js';

// Runtime animated channels: { value: [...], keyframes: [{ timeSec, value,
// easing, easingCurve }] } where timeSec is in seconds relative to the layer start, so extending the
// layer end never moves existing keyframes. The native project document
// stores the same data as { value, keyframes: [{ time, value, easing }] }
// with time in the same layer-relative seconds; conversion and the
// legacy normalized-time migration live in ../native/native-project.js.

function fixedChannel(value) {
  return { value, keyframes: [] };
}

function copyFrameValues(values, destination) {
  values.forEach((value, index) => {
    destination[index] = value;
  });
  return destination;
}

function evaluateChannelInto(channel, timeSeconds, outBuffer = [0, 0, 0, 0]) {
  if (!channel) {
    outBuffer[0] = 0;
    return outBuffer;
  }

  const frames = channel.keyframes;
  if (!frames?.length) {
    return copyFrameValues(channel.value, outBuffer);
  }

  // Nearest keyframe at or before the time, and nearest at or
  // after it; on a tie (two keyframes at the same time) the first
  // one in the list wins both sides, so the later duplicate never
  // takes over the segment after it. Before the first keyframe
  // the first value holds, after the last keyframe the last
  // value holds.
  let startFrame = null;
  let endFrame = null;
  for (const frame of frames) {
    if (frame.timeSec <= timeSeconds
      && (!startFrame || timeSeconds - frame.timeSec < timeSeconds - startFrame.timeSec)) {
      startFrame = frame;
    }
    if (frame.timeSec >= timeSeconds
      && (!endFrame || frame.timeSec - timeSeconds < endFrame.timeSec - timeSeconds)) {
      endFrame = frame;
    }
  }
  if (!startFrame) return copyFrameValues(endFrame.value, outBuffer);
  if (!endFrame || endFrame === startFrame) {
    return copyFrameValues(startFrame.value, outBuffer);
  }
  const span = endFrame.timeSec - startFrame.timeSec;
  if (!(span > 1e-9)) return copyFrameValues(startFrame.value, outBuffer);
  let blend = (timeSeconds - startFrame.timeSec) / span;
  // Audio easing addon: when this exact interval is bound to an audio
  // envelope, the envelope drives the progress instead of the easing
  // curve. Unbound channels take the plain easing path unchanged.
  const drivenBlend = audioEasingBlend(
    channel, startFrame, endFrame, timeSeconds, blend,
  );
  if (drivenBlend !== null) {
    blend = drivenBlend;
  } else {
    const easing = resolveEasingFunction(endFrame.easing);
    if (easing) blend = easing(blend);
  }

  startFrame.value.forEach((startValue, index) => {
    const endValue = endFrame.value[index] ?? startValue;
    outBuffer[index] = startValue + (endValue - startValue) * blend;
  });
  return outBuffer;
}

function evaluateChannel(channel, timeSeconds) {
  return evaluateChannelInto(channel, timeSeconds, []);
}

function evaluateScalarChannel(channel, timeSeconds) {
  return evaluateChannel(channel, timeSeconds)[0];
}

function layerDurationSeconds(layer) {
  if (!layer) return 0;
  const durationMs = layer.durationMs
    || (layer.endMs !== undefined && layer.startMs !== undefined
      ? layer.endMs - layer.startMs
      : 0);
  return durationMs > 0 ? durationMs / 1000 : 0;
}

// Channel evaluation time for a shaped layer progress (0..1 after the
// speed curve, reverse, freeze, and frame-step shaping). Multiplying by
// the layer duration keeps the shaped mapping while keyframe times stay
// in absolute layer-relative seconds.
function channelTimeSeconds(layer, progress) {
  return (Number(progress) || 0) * layerDurationSeconds(layer);
}

// Every animated channel owned by a layer, including effect parameters,
// shape properties, and the keyable border/shadow/corner/fill channels.
// Gradient stop positions are not channels and are never included.
function collectLayerChannels(layer) {
  const channels = [];
  if (!layer) return channels;
  const add = (channel) => {
    if (channel && Array.isArray(channel.keyframes)) channels.push(channel);
  };
  for (const channel of Object.values(layer.transform || {})) add(channel);
  add(layer.gain);
  add(layer.size);
  add(layer.startAngle);
  add(layer.endAngle);
  add(layer.strokeKeyable);
  add(layer.shadowKeyable);
  add(layer.cornerRadiusKeyable);
  add(layer.fillColorKeyable);
  add(layer.pointsKeyable);
  for (const property of Object.values(layer.shapeProps || {})) {
    add(property?.channel || property);
  }
  for (const effect of layer.effects || []) {
    for (const parameter of effect.params || []) add(parameter.channel);
  }
  return channels;
}

function shiftLayerKeyframes(layer, deltaSeconds) {
  if (!deltaSeconds) return;
  for (const channel of collectLayerChannels(layer)) {
    for (const frame of channel.keyframes) frame.timeSec += deltaSeconds;
  }
  for (const child of layer.children || []) shiftLayerKeyframes(child, deltaSeconds);
}

function scaleLayerKeyframes(layer, ratio) {
  if (!(ratio > 0) || ratio === 1) return;
  for (const channel of collectLayerChannels(layer)) {
    for (const frame of channel.keyframes) frame.timeSec *= ratio;
  }
  for (const child of layer.children || []) scaleLayerKeyframes(child, ratio);
}

export {
  fixedChannel,
  evaluateChannel,
  evaluateChannelInto,
  evaluateScalarChannel,
  layerDurationSeconds,
  channelTimeSeconds,
  collectLayerChannels,
  shiftLayerKeyframes,
  scaleLayerKeyframes
};
