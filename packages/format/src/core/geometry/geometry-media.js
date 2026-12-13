import { layerSourceMsAt } from './geometry-speed-map.js';

function mediaTrimWindow(layer, durationSec) {
  const startMs = Math.max(0, Number(layer.trimStartMs) || 0);
  const requestedOutMs = Number(layer.trimEndMs) || 0;
  let endMs = Infinity;
  if (requestedOutMs > startMs) endMs = requestedOutMs;
  else if (Number.isFinite(durationSec) && durationSec > 0) endMs = durationSec * 1000;
  return { startMs, endMs, spanMs: Math.max(1, layer.endMs - layer.startMs) };
}

function mediaTimeAt(layer, localTimeMs, durationSec) {
  if (!(Number.isFinite(durationSec) && durationSec > 0)) return null;
  const trimWindow = mediaTrimWindow(layer, durationSec);
  // A speed map anchors the source position at the trim start
  // and integrates the keyframed speed from there; it replaces
  // the scalar rate, curve, reverse and freeze shaping below.
  const mappedSourceMs = layerSourceMsAt(layer, localTimeMs);
  if (mappedSourceMs != null) {
    return Math.max(0, Math.min(durationSec - 0.001, mappedSourceMs / 1000));
  }
  const trimLengthMs = trimWindow.endMs - trimWindow.startMs;
  if (!(trimLengthMs > 1)) return trimWindow.startMs / 1000;
  if (layer && layer.freezeTime != null) {
    const frozenSec = (trimWindow.startMs + layer.freezeTime * trimLengthMs) / 1000;
    return Math.max(0, Math.min(durationSec - 0.001, frozenSec));
  }
  let rate = 1;
  if (layer && typeof layer.speed === 'number' && layer.speed > 0) rate = layer.speed;
  else if (layer && typeof layer.timeScale === 'number' && layer.timeScale > 0) rate = layer.timeScale;
  let progress = trimWindow.spanMs > 0
    ? Math.max(0, Math.min(1, localTimeMs / trimWindow.spanMs))
    : 0;
  if (layer && layer.speedCurve && typeof layer.speedCurve.evaluate === 'function') {
    progress = layer.speedCurve.evaluate(progress);
  }
  if (layer && layer.reversed) progress = 1 - progress;
  const normalized = Boolean(
    layer && (layer.speedCurve || layer.reversed || layer.timeStretchMode === 'keep')
  );
  let offsetMs = normalized ? progress * trimLengthMs : localTimeMs * rate;
  if (offsetMs >= trimLengthMs) {
    offsetMs = trimWindow.spanMs > trimLengthMs + 1 ? offsetMs % trimLengthMs : trimLengthMs;
  }
  return Math.max(0, Math.min(durationSec - 0.001, (trimWindow.startMs + offsetMs) / 1000));
}

function sceneSize(scene) {
  const usable = (value) => (Number(value) > 0 ? Number(value) : 0);
  return {
    w: usable(scene && scene.width) || usable(scene && scene.outputWidth) || 1080,
    h: usable(scene && scene.height) || usable(scene && scene.outputHeight) || 1920
  };
}

function mediaOrientation(layer) {
  const wrapped = (((Number(layer && layer.mediaOrientation) || 0) % 360) + 360) % 360;
  return wrapped === 90 || wrapped === 180 || wrapped === 270 ? wrapped : 0;
}

function mediaRotation(layer, videoWidth, videoHeight) {
  const orientation = mediaOrientation(layer);
  if (!orientation) return 0;
  const nativeWidth = Number(layer && layer.mediaNativeWidth) || 0;
  const nativeHeight = Number(layer && layer.mediaNativeHeight) || 0;
  const dimensionsAlreadyTurned = (orientation === 90 || orientation === 270)
    && nativeWidth > 0
    && nativeHeight > 0
    && nativeWidth !== nativeHeight
    && videoWidth === nativeWidth
    && videoHeight === nativeHeight;
  return dimensionsAlreadyTurned ? 0 : (360 - orientation) % 360;
}

function mediaDrawSize(rotationDeg, srcWidth, srcHeight, boxWidth, boxHeight, fitMode) {
  const turnedSideways = rotationDeg === 90 || rotationDeg === 270;
  const orientedWidth = turnedSideways ? srcHeight : srcWidth;
  const orientedHeight = turnedSideways ? srcWidth : srcHeight;
  let drawWidth = boxWidth;
  let drawHeight = boxHeight;
  if (fitMode !== 'stretch') {
    const scale = fitMode === 'fit'
      ? Math.min(boxWidth / orientedWidth, boxHeight / orientedHeight)
      : Math.max(boxWidth / orientedWidth, boxHeight / orientedHeight);
    if (scale > 0) {
      drawWidth = orientedWidth * scale;
      drawHeight = orientedHeight * scale;
    }
  }
  return {
    dw: turnedSideways ? drawHeight : drawWidth,
    dh: turnedSideways ? drawWidth : drawHeight
  };
}

function mediaSourceCrop(fitMode, srcWidth, srcHeight, boxWidth, boxHeight) {
  const wholeFrame = { sx: 0, sy: 0, sw: srcWidth, sh: srcHeight };
  if (fitMode === 'stretch' || !(srcWidth > 0) || !(srcHeight > 0)) return wholeFrame;
  const scale = fitMode === 'fit'
    ? Math.min(boxWidth / srcWidth, boxHeight / srcHeight)
    : Math.max(boxWidth / srcWidth, boxHeight / srcHeight);
  if (!(scale > 0)) return wholeFrame;
  const cropWidth = Math.min(srcWidth, boxWidth / scale);
  const cropHeight = Math.min(srcHeight, boxHeight / scale);
  return {
    sx: (srcWidth - cropWidth) / 2,
    sy: (srcHeight - cropHeight) / 2,
    sw: cropWidth,
    sh: cropHeight
  };
}

function awaitMediaMetadata(mediaElement, timeoutMs = 1500) {
  if (!mediaElement || mediaElement.readyState >= 2) return Promise.resolve();
  return new Promise((resolve) => {
    let timerId = null;
    const settle = () => {
      clearTimeout(timerId);
      for (const eventName of ['loadedmetadata', 'loadeddata', 'canplay', 'error']) {
        mediaElement.removeEventListener(eventName, settle);
      }
      resolve();
    };
    timerId = setTimeout(settle, timeoutMs);
    for (const eventName of ['loadedmetadata', 'loadeddata', 'canplay', 'error']) {
      mediaElement.addEventListener(eventName, settle, { once: true });
    }
  });
}

function seekTimeAllowed(mediaElement, timeSec) {
  const ranges = mediaElement.seekable;
  if (!ranges || !ranges.length) return true;
  for (let index = 0; index < ranges.length; index += 1) {
    if (timeSec >= ranges.start(index) - 0.05 && timeSec <= ranges.end(index) + 0.05) {
      return true;
    }
  }
  return false;
}

export {
  mediaTrimWindow,
  mediaTimeAt,
  sceneSize,
  mediaOrientation,
  mediaRotation,
  mediaDrawSize,
  mediaSourceCrop,
  awaitMediaMetadata,
  seekTimeAllowed
};
