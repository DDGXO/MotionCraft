import { evaluateScalarChannel } from './scene-channels.js';

function computeDrawingBounds(layer) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;

  for (const stroke of layer.strokes || []) {
    const reach = Math.max(0, stroke.width || 0) / 2;
    for (const [x, y] of stroke.points) {
      left = Math.min(left, x - reach);
      right = Math.max(right, x + reach);
      top = Math.min(top, y - reach);
      bottom = Math.max(bottom, y + reach);
    }
  }

  if (!(left <= right)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, cx: 0, cy: 0, hx: 1, hy: 1, w: 2, h: 2 };
  }

  const width = right - left;
  const height = bottom - top;
  return {
    minX: left,
    minY: top,
    maxX: right,
    maxY: bottom,
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
    hx: width / 2,
    hy: height / 2,
    w: width,
    h: height
  };
}

function findActiveCamera(scene, timeMs) {
  const layers = scene?.layers || [];
  for (let index = layers.length - 1; index >= 0; index--) {
    const layer = layers[index];
    if (layer.tag === 'camera' && timeMs >= layer.startMs && timeMs <= layer.endMs) {
      return { camera: layer, index };
    }
  }
  return null;
}

function collectActiveAudioLayers(scene, timeMs) {
  if (!scene?.layers) return [];
  const time = Number(timeMs) || 0;
  return scene.layers.filter(
    layer => layer.tag === 'audio' && time >= layer.startMs && time < layer.endMs
  );
}

function evaluateLayerGain(layer, timeMs) {
  const carriesAudio = layer && (layer.tag === 'audio' || layer.tag === 'video' || layer.fillKind === 'media');
  if (!carriesAudio) return 0;

  const time = Number(timeMs) || 0;
  if (time < layer.startMs || time >= layer.endMs) return 0;

  const gain = evaluateScalarChannel(
    layer.gain,
    Math.max(0, (time - layer.startMs) / 1000),
  );
  return Math.max(0, Math.min(5, Number.isFinite(gain) ? gain : 1));
}

function computeNormalizedLayerProgress(layer, timeMs) {
  const span = layer.endMs - layer.startMs;
  return span <= 0 ? 0 : (timeMs - layer.startMs) / span;
}

export {
  computeDrawingBounds,
  findActiveCamera,
  collectActiveAudioLayers,
  evaluateLayerGain,
  computeNormalizedLayerProgress
};
