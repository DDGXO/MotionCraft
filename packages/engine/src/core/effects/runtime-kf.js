import { sharedRuntimeState as state } from '../state/runtime-shared.js';
import { parseEasingExpression } from '../easing/easing.js';
import { evaluateChannel } from '../geometry/geometry.js';

export function initRuntimeKf(ctx) {
  const log = (message) => state.appendLogMessage(message);
  const markDirty = () => { state.isDirty = true; };
  const renderPreview = (...args) => ctx.renderPreview(...args);

  function currentPropsLayer() {
    if (state.selectedLayerId == null) return null;
    return state.resolveLayer(state.selectedLayerId);
  }

  function currentTransform() {
    const layer = currentPropsLayer();
    return layer && layer.transform ? layer.transform : null;
  }

  function keyableChannel(transform, propertyName) {
    if (propertyName === 'gain') {
      const layer = currentPropsLayer();
      return layer ? layer.gain : null;
    }
    switch (propertyName) {
      case 'loc': return transform.location;
      case 'rot': return transform.rotation;
      case 'rotX':
        if (!transform.rotationX) transform.rotationX = { value: [0], keyframes: [] };
        return transform.rotationX;
      case 'rotY':
        if (!transform.rotationY) transform.rotationY = { value: [0], keyframes: [] };
        return transform.rotationY;
      case 'scZ':
        if (!transform.scaleZ) transform.scaleZ = { value: [1], keyframes: [] };
        return transform.scaleZ;
      case 'sc': return transform.scale;
      case 'op': return transform.opacity;
      case 'skew': return transform.skew;
      case 'pivot': return transform.pivot;
      default: return null;
    }
  }

  function refreshKeyframeButtons() {
    const panel = document.getElementById('mc-props');
    if (!panel) return;
    const transform = currentTransform();
    panel.querySelectorAll('button[data-keyframe-property]').forEach((button) => {
      const channel = transform && keyableChannel(transform, button.dataset.keyframeProperty);
      const hasKeyframes = Boolean(channel && channel.keyframes && channel.keyframes.length);
      button.classList.toggle('on', hasKeyframes);
      button.title = hasKeyframes
        ? `KF active (${channel.keyframes.length})`
        : 'Add keyframe';
    });
    const curveButton = panel.querySelector('#mc-open-curve');
    const hasCurve = transform && ['loc', 'rot', 'sc', 'op'].some((propertyName) => {
      const channel = keyableChannel(transform, propertyName);
      return channel && channel.keyframes && channel.keyframes.length >= 2;
    });
    if (curveButton) curveButton.disabled = !hasCurve;
  }

  // Keyframe time is seconds relative to the layer start.
  function layerLocalSeconds(layer) {
    return state.playheadTimeMs / 1000 - ((layer && layer.startMs) || 0) / 1000;
  }

  // Adding or removing a keyframe matches by frame, not by a
  // millisecond tolerance: a keyframe counts as being at the
  // playhead when both fall in the same frame at the scene
  // frame rate.
  function sceneFramesPerSecond() {
    const fps = state.activeScene && Number(state.activeScene.fps);
    return fps > 0 ? fps : 30;
  }

  function sameFrame(leftSec, rightSec) {
    const fps = sceneFramesPerSecond();
    return Math.floor(leftSec * fps + 1e-6) === Math.floor(rightSec * fps + 1e-6);
  }

  function keyframeIndexAtFrame(channel, timeSec) {
    return (channel.keyframes || []).findIndex(
      (keyframe) => sameFrame(Number(keyframe.timeSec), timeSec),
    );
  }

  function upsertKeyframe(layer, channel, value) {
    if (!channel.keyframes) channel.keyframes = [];
    const timeSec = layerLocalSeconds(layer);
    const existingIndex = keyframeIndexAtFrame(channel, timeSec);
    if (existingIndex >= 0) {
      // A keyframe already sits in this frame; adding another
      // one here changes nothing.
    } else {
      // A new keyframe captures the channel value at the playhead,
      // interpolated from the surrounding keyframes, so inserting
      // it does not change the animation. The resting channel value
      // is only the fallback for a channel with no keyframes yet.
      const captured = channel.keyframes.length
        ? evaluateChannel(channel, timeSec)
        : value;
      channel.keyframes.push({ timeSec: timeSec, value: captured.slice(), easing: null, easingCurve: null });
    }
    channel.keyframes.sort((left, right) => left.timeSec - right.timeSec);
    return timeSec;
  }

  function finishKeyframeEdit(snapshot, message) {
    state.pushUndo(snapshot);
    markDirty();
    log(message);
    renderPreview();
    refreshKeyframeButtons();
  }

  function specialChannel(layer, propertyName) {
    if (!layer) return null;
    if (propertyName === 'gain') {
      if (!layer.gain) layer.gain = { value: [1], keyframes: [] };
      else if (typeof layer.gain === 'number') layer.gain = { value: [layer.gain], keyframes: [] };
      return {
        channel: layer.gain,
        value: Array.isArray(layer.gain.value)
          ? layer.gain.value.concat()
          : [Number(layer.gain.value) || 1],
        label: 'gain',
      };
    }
    if (propertyName === 'stroke' || propertyName === 'strokeWidth') {
      const width = layer.strokeWidth !== undefined ? Number(layer.strokeWidth) : 10;
      if (!layer.strokeKeyable) layer.strokeKeyable = { value: [width], keyframes: [] };
      return {
        channel: layer.strokeKeyable,
        value: [width],
        label: 'stroke',
        syncValue: () => { layer.strokeKeyable.value = [width]; },
      };
    }
    if (propertyName === 'color') {
      const color = Array.isArray(layer.fillColor) ? layer.fillColor.slice() : [1, 1, 1, 1];
      if (!layer.fillColorKeyable) layer.fillColorKeyable = { value: color.slice(), keyframes: [] };
      return {
        channel: layer.fillColorKeyable,
        value: color,
        label: 'color',
        syncValue: () => { layer.fillColorKeyable.value = color.slice(); },
      };
    }
    if (propertyName === 'shadow' || propertyName === 'shadowRadius') {
      const radius = layer.shadowRadius !== undefined ? Number(layer.shadowRadius) : 25;
      if (!layer.shadowKeyable) layer.shadowKeyable = { value: [radius], keyframes: [] };
      return {
        channel: layer.shadowKeyable,
        value: [radius],
        label: 'shadow',
        syncValue: () => { layer.shadowKeyable.value = [radius]; },
      };
    }
    return null;
  }

  function insertKeyframe(propertyName, explicitLayer) {
    const layer = explicitLayer || currentPropsLayer();
    if (layer) layer.userTouched = true;

    const special = specialChannel(layer, propertyName);
    if (special) {
      const snapshot = state.sceneSnapshot();
      if (special.syncValue) special.syncValue();
      const timeSec = upsertKeyframe(layer, special.channel, special.value);
      finishKeyframeEdit(snapshot, `[EDIT] Keyframe ${special.label} @ ${timeSec.toFixed(3)}s`);
      return;
    }
    if (propertyName === 'gain' || propertyName === 'color'
      || propertyName === 'stroke' || propertyName === 'strokeWidth'
      || propertyName === 'shadow' || propertyName === 'shadowRadius') {
      return;
    }

    const transform = (layer && layer.transform) || currentTransform();
    if (!transform) return;
    const channel = keyableChannel(transform, propertyName);
    if (!channel) return;
    const snapshot = state.sceneSnapshot();
    const value = Array.isArray(channel.value)
      ? channel.value.concat()
      : [Number(channel.value) || 0];
    const timeSec = upsertKeyframe(layer || currentPropsLayer(), channel, value);
    finishKeyframeEdit(snapshot, `[EDIT] Keyframe ${propertyName} @ ${timeSec.toFixed(3)}s`);
  }

  function existingSpecialChannel(layer, propertyName) {
    if (!layer) return null;
    if (propertyName === 'gain') return { channel: layer.gain, label: 'gain' };
    if (propertyName === 'stroke' || propertyName === 'strokeWidth') {
      return { channel: layer.strokeKeyable, label: 'stroke' };
    }
    if (propertyName === 'shadow' || propertyName === 'shadowRadius') {
      return { channel: layer.shadowKeyable, label: 'shadow' };
    }
    if (propertyName === 'color') {
      return { channel: layer.fillColorKeyable, label: 'color' };
    }
    return null;
  }

  function removeKeyframeAtPlayhead(propertyName, explicitLayer) {
    const specialNames = ['gain', 'color', 'stroke', 'strokeWidth', 'shadow', 'shadowRadius'];
    const layer = explicitLayer || currentPropsLayer();
    let channel;
    let label;

    if (specialNames.includes(propertyName)) {
      const special = existingSpecialChannel(layer, propertyName);
      channel = special && special.channel;
      label = special && special.label;
    } else {
      const transform = (layer && layer.transform) || currentTransform();
      if (!transform) return;
      channel = keyableChannel(transform, propertyName);
      label = propertyName;
    }

    if (!channel || !channel.keyframes || !channel.keyframes.length) return;
    const timeSec = layerLocalSeconds(layer);
    const index = keyframeIndexAtFrame(channel, timeSec);
    if (index < 0) {
      log('[EDIT] no keyframe at the playhead');
      return;
    }
    const snapshot = state.sceneSnapshot();
    const [removed] = channel.keyframes.splice(index, 1);
    // Removing the last keyframe leaves the channel at that
    // keyframe's value instead of jumping back to a stale resting
    // value.
    if (!channel.keyframes.length && removed && Array.isArray(removed.value)) {
      channel.value = removed.value.slice();
    }
    finishKeyframeEdit(snapshot, `[EDIT] Keyframe ${label} deleted @ ${timeSec.toFixed(3)}s`);
  }

  function setKeyframeEasing(propertyName, token) {
    const transform = currentTransform();
    if (!transform) return;
    const channel = keyableChannel(transform, propertyName);
    if (!channel || !channel.keyframes || !channel.keyframes.length) return;
    // Easing lives on the keyframe ending the segment at the
    // playhead: the first keyframe strictly after it. At or after
    // the last keyframe there is no segment to change.
    const layer = currentPropsLayer();
    const timeSec = layerLocalSeconds(layer);
    const target = [...channel.keyframes]
      .sort((left, right) => left.timeSec - right.timeSec)
      .find((keyframe) => keyframe.timeSec > timeSec);
    if (!target) return;
    const snapshot = state.sceneSnapshot();
    target.easing = token;
    target.easingCurve = parseEasingExpression(token);
    state.pushUndo(snapshot);
    markDirty();
    log(`[EDIT] Easing ${propertyName} → ${token}`);
    try {
      state.renderEngine.renderAt(state.playheadTimeMs);
    } catch {}
  }

  // Copy and paste a single keyframe: copy takes the keyframe
  // in the playhead frame of one channel (value, easing and
  // smoothing), paste writes it at the playhead frame of the
  // same channel on the selected layer, replacing a keyframe
  // already in that frame.
  let keyframeClipboard = null;

  function channelForProperty(layer, propertyName) {
    const special = existingSpecialChannel(layer, propertyName);
    if (special) return special;
    const transform = (layer && layer.transform) || currentTransform();
    if (!transform) return null;
    const channel = keyableChannel(transform, propertyName);
    return channel ? { channel, label: propertyName } : null;
  }

  function copyKeyframeAtPlayhead(propertyName, explicitLayer) {
    const layer = explicitLayer || currentPropsLayer();
    const found = layer && channelForProperty(layer, propertyName);
    if (!found || !found.channel || !found.channel.keyframes) return false;
    const index = keyframeIndexAtFrame(found.channel, layerLocalSeconds(layer));
    if (index < 0) {
      log('[EDIT] no keyframe at the playhead to copy');
      return false;
    }
    const frame = found.channel.keyframes[index];
    keyframeClipboard = {
      propertyName,
      value: (frame.value || []).slice(),
      easing: frame.easing || null,
      smoothing: frame.smoothing || null,
    };
    log(`[EDIT] Keyframe ${found.label} copied`);
    return true;
  }

  function pasteKeyframeAtPlayhead(propertyName, explicitLayer) {
    if (!keyframeClipboard) {
      log('[EDIT] no copied keyframe to paste');
      return false;
    }
    const layer = explicitLayer || currentPropsLayer();
    const name = propertyName || keyframeClipboard.propertyName;
    const found = layer && channelForProperty(layer, name);
    if (!found || !found.channel) return false;
    if (!found.channel.keyframes) found.channel.keyframes = [];
    const snapshot = state.sceneSnapshot();
    const timeSec = layerLocalSeconds(layer);
    const entry = {
      timeSec,
      value: keyframeClipboard.value.slice(),
      easing: keyframeClipboard.easing,
      easingCurve: keyframeClipboard.easing
        ? parseEasingExpression(keyframeClipboard.easing)
        : null,
      ...(keyframeClipboard.smoothing
        ? { smoothing: keyframeClipboard.smoothing }
        : {}),
    };
    const index = keyframeIndexAtFrame(found.channel, timeSec);
    if (index >= 0) found.channel.keyframes[index] = entry;
    else found.channel.keyframes.push(entry);
    found.channel.keyframes.sort((left, right) => left.timeSec - right.timeSec);
    finishKeyframeEdit(snapshot, `[EDIT] Keyframe ${found.label} pasted @ ${timeSec.toFixed(3)}s`);
    return true;
  }

  return {
    currentPropsLayer,
    currentTransform,
    keyableChannel,
    refreshKeyframeButtons,
    insertKeyframe,
    removeKeyframeAtPlayhead,
    setKeyframeEasing,
    copyKeyframeAtPlayhead,
    pasteKeyframeAtPlayhead,
  };
}
