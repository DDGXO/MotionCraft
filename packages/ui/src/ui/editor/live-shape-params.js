import { mcInternal } from '../shared/ui-store.js';

const playheadSeconds = () => (mcInternal.playheadTimeMs || 0) / 1000;
// Keyframe time is seconds relative to the layer start.
const layerLocalSeconds = (layer) => playheadSeconds()
  - ((layer && layer.startMs) || 0) / 1000;

export function refreshCanvas() {
  mcInternal.isDirty = true;
  if (mcInternal.renderEngine && mcInternal.renderEngine.renderAt) {
    mcInternal.renderEngine.renderAt(mcInternal.playheadTimeMs);
  }
}

function isSizeAxis(paramId) {
  return paramId === 'dimensions.x' || paramId === 'dimensionsX' || paramId === 'dimensions.y' || paramId === 'dimensionsY';
}

function sizeAxisIndex(paramId) {
  return paramId === 'dimensions.y' || paramId === 'dimensionsY' ? 1 : 0;
}

function ensureSize(layer) {
  if (!layer.size) layer.size = { value: [100, 100], keyframes: [] };
  if (!Array.isArray(layer.size.value)) layer.size.value = [100, 100];
  return layer.size;
}

function ensureCorner(layer) {
  if (!layer.cornerRadiusKeyable) {
    layer.cornerRadiusKeyable = {
      value: [layer.cornerRadius !== undefined ? layer.cornerRadius : 25],
      keyframes: []
    };
  }
  return layer.cornerRadiusKeyable;
}

function storedEntry(layer, paramId) {
  return layer.shapeProps ? layer.shapeProps[paramId] : undefined;
}

function entryChannel(entry) {
  return entry ? entry.channel || entry : null;
}

function ensureStoredChannel(layer, paramId, fallback = 100) {
  if (!layer.shapeProps) layer.shapeProps = {};
  if (!layer.shapeProps[paramId]) {
    layer.shapeProps[paramId] = { channel: { value: [fallback], keyframes: [] } };
  }
  return entryChannel(layer.shapeProps[paramId]);
}

function channelFor(layer, paramId) {
  if (paramId.startsWith('dimensions')) return ensureSize(layer);
  if (paramId === 'radialReach') return ensureCorner(layer);
  return ensureStoredChannel(layer, paramId);
}

function existingChannel(layer, paramId) {
  if (paramId.startsWith('dimensions')) return layer.size || null;
  if (paramId === 'radialReach') return layer.cornerRadiusKeyable || null;
  return entryChannel(storedEntry(layer, paramId));
}

function recordKeyframe(layer, channel, value) {
  if (!channel || !channel.keyframes || !channel.keyframes.length) return;
  const time = layerLocalSeconds(layer);
  const found = channel.keyframes.find((frame) => Math.abs(frame.timeSec - time) < 0.001);
  if (found) {
    found.value = value.slice();
  } else {
    channel.keyframes.push({ timeSec: time, value: value.slice() });
    channel.keyframes.sort((a, b) => a.timeSec - b.timeSec);
  }
}

export function readParam(layer, paramId, fallback) {
  if (!layer) return fallback;
  if (isSizeAxis(paramId)) {
    const index = sizeAxisIndex(paramId);
    if (layer.size && layer.size.value && layer.size.value[index] !== undefined) return layer.size.value[index];
    return Array.isArray(fallback) ? fallback[index] : fallback;
  }
  if (paramId === 'dimensions') return layer.size && layer.size.value ? layer.size.value : fallback;
  if (paramId === 'radialReach' && layer.cornerRadius !== undefined) return layer.cornerRadius;

  const entry = storedEntry(layer, paramId);
  if (entry) {
    if (entry.channel && Array.isArray(entry.channel.value)) return entry.channel.value[0];
    if (Array.isArray(entry.value)) return entry.value[0];
    if (typeof entry === 'number') return entry;
  }
  return fallback;
}

export function writeParam(layer, paramId, value) {
  if (!layer) return;

  if (isSizeAxis(paramId)) {
    const size = ensureSize(layer);
    size.value[sizeAxisIndex(paramId)] = value;
    recordKeyframe(layer, size, size.value);
  } else if (paramId === 'radialReach') {
    layer.cornerRadius = value;
    const corner = ensureCorner(layer);
    corner.value = [value];
    recordKeyframe(layer, corner, corner.value);
  } else {
    const existed = Boolean(storedEntry(layer, paramId));
    const channel = ensureStoredChannel(layer, paramId, value);
    if (existed) {
      channel.value = [value];
      recordKeyframe(layer, channel, channel.value);
    }
  }

  delete layer.mt;
  delete layer.cachedLayerSize;
  delete layer.cachedSizeFrame;
  refreshCanvas();
}

export function keyableFor(layer, paramId) {
  if (!layer) return null;
  return channelFor(layer, paramId);
}

export function hasKeyframeHere(layer, paramId) {
  if (!layer) return false;
  const channel = existingChannel(layer, paramId);
  if (!channel || !channel.keyframes) return false;
  const time = layerLocalSeconds(layer);
  return channel.keyframes.some((frame) => Math.abs(frame.timeSec - time) < 0.001);
}

export function toggleKeyframe(layer, paramId) {
  if (!layer) return;
  const channel = channelFor(layer, paramId);
  if (!channel.keyframes) channel.keyframes = [];

  const time = layerLocalSeconds(layer);
  const index = channel.keyframes.findIndex((frame) => Math.abs(frame.timeSec - time) < 0.001);
  if (index >= 0) {
    channel.keyframes.splice(index, 1);
  } else {
    let value;
    if (paramId.startsWith('dimensions')) value = channel.value.slice();
    else if (paramId === 'radialReach') value = [layer.cornerRadius || 25];
    else value = channel.value ? channel.value.slice() : [100];
    channel.keyframes.push({ timeSec: time, value: value });
    channel.keyframes.sort((a, b) => a.timeSec - b.timeSec);
  }
  refreshCanvas();
}
