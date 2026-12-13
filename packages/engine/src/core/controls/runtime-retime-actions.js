import { sharedRuntimeState } from '../state/runtime-shared.js';
import {
  scaleLayerKeyframes,
  shiftLayerKeyframes,
  hasSpeedMap,
  layerSourceMsAt,
  speedKeyframesFromProgressCurve,
  freezeSpeedKeyframes,
} from '../geometry/geometry.js';

export function initRuntimeRetimeActions() {
  const runtime = sharedRuntimeState;

  function currentLayer() {
    if (runtime.selectedLayerObject) return runtime.selectedLayerObject;
    if (runtime.selectedLayerId == null) return null;
    return runtime.resolveLayer(runtime.selectedLayerId);
  }

  function layerEndMs(layer) {
    if (layer.endMs != null) return layer.endMs;
    return runtime.activeScene ? runtime.activeScene.durationMs : 0;
  }

  function layerHasAudio(layer) {
    return Boolean(layer && (layer.tag === 'audio' || layer.fillVideoRef || layer.src));
  }

  function refreshElementBar(layer) {
    const bar = document.getElementById('mc-elembar');
    if (!bar) return;
    const hasLayer = Boolean(layer);
    const enabledByRole = {
      'Trim left': hasLayer,
      Split: hasLayer,
      'Trim right': hasLayer,
      Mute: layerHasAudio(layer),
      Text: Boolean(layer && layer.tag === 'text'),
      'Fill Style': hasLayer,
      'Outline & Shadow': hasLayer,
      'Blend & Transparency': hasLayer,
      'Transform': hasLayer,
    };
    for (const button of bar.querySelectorAll('button')) {
      const role = button.dataset.role;
      if (role && role in enabledByRole) button.disabled = !enabledByRole[role];
    }
  }

  function focusPanelSection(sectionId) {
    runtime.refreshPropsPanel();
    const section = document.getElementById(sectionId);
    if (!section) return;
    section.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const panel = document.getElementById('mc-props');
    if (panel) panel.scrollTop = Math.max(0, section.offsetTop - 60);
  }

  function renderAtPlayhead() {
    if (runtime.renderEngine) runtime.renderEngine.renderAt(runtime.playheadTimeMs);
  }

  function trimLayerSide(side, layer) {
    const selectedIds = runtime.selectedLayerIds.size ? runtime.selectedIdList() : [];
    const targets = layer
      ? [layer]
      : selectedIds.length > 1
        ? selectedIds.map((id) => runtime.resolveLayer(id)).filter(Boolean)
        : [currentLayer()].filter(Boolean);
    if (!targets.length) {
      runtime.appendLogMessage('[EDIT] trim: choose a layer first');
      return;
    }

    const snapshot = runtime.sceneSnapshot();
    const playhead = runtime.playheadTimeMs;
    let trimmedCount = 0;

    for (const target of targets) {
      const start = target.startMs || 0;
      const end = layerEndMs(target);
      // Minimum layer duration is 1 ms; trimming to within a
      // millisecond of either edge is allowed.
      if (playhead < start + 1 || playhead > end - 1) continue;

      const usesSourceRange = target.trimStartMs != null || target.trimEndMs != null || target.src || target.fillVideoRef;
      // The source position at the playhead comes from the speed
      // map when one is present, so the trimmed layer keeps
      // showing the same source frame at the same timeline time.
      const mappedSourceMs = layerSourceMsAt(target, playhead - start);
      const sourceAtPlayhead = mappedSourceMs != null
        ? mappedSourceMs
        : (target.trimStartMs || 0) + (playhead - start) * (target.speed || 1);
      if (side === 'l') {
        if (usesSourceRange) target.trimStartMs = sourceAtPlayhead;
        // Keyframe time is relative to the layer start; shifting it
        // back by the trim amount keeps every keyframe at the same
        // absolute timeline position, including ones now before the
        // layer start.
        shiftLayerKeyframes(target, -(playhead - start) / 1000);
        if (target.freezeTimeSec != null) {
          target.freezeTimeSec -= (playhead - start) / 1000;
        }
        if (target.speedCurveOffsetMs != null) {
          target.speedCurveOffsetMs -= playhead - start;
        }
        if (target.reverseSpanMs != null) {
          target.reverseSpanMs -= playhead - start;
        }
        target.startMs = playhead;
      } else {
        if (usesSourceRange) target.trimEndMs = sourceAtPlayhead;
        target.endMs = playhead;
      }
      trimmedCount += 1;
    }

    if (!trimmedCount) {
      runtime.appendLogMessage('[EDIT] trim: drag the playhead into the layer first');
      return;
    }
    runtime.pushUndo(snapshot);
    runtime.isDirty = true;
    const label = side === 'l' ? 'Trim left' : 'Trim right';
    runtime.appendLogMessage(`[EDIT] ${label} (${trimmedCount} layer) → ${Math.round(playhead)} ms`);
    runtime.renderTimeline();
    renderAtPlayhead();
  }

  function toggleLayerMute() {
    const layer = currentLayer();
    if (!layer) return;
    const snapshot = runtime.sceneSnapshot();
    const currentGain = layer.gain && layer.gain.value ? Number(layer.gain.value[0]) : 1;
    layer.gain = { value: [currentGain > 0 ? 0 : 1], keyframes: [] };
    runtime.pushUndo(snapshot);
    runtime.isDirty = true;
    runtime.appendLogMessage(`[EDIT] ${currentGain > 0 ? 'Mute' : 'Unmute'} layer "${layer.label || layer.id}"`);
    try {
      renderAtPlayhead();
    } catch {}
  }

  function rememberSourceDuration(layer) {
    if (layer.originalDurationMs && typeof layer.originalDurationMs === 'number') return;
    const duration = Math.max(50, layerEndMs(layer) - (layer.startMs || 0));
    layer.originalDurationMs = duration * (layer.speed || 1);
  }

  function setLayerSpeed(layer, speed, stretchDuration = true) {
    const target = layer || currentLayer();
    if (!target) return;
    const snapshot = runtime.sceneSnapshot();
    const clampedSpeed = Math.max(0.1, Math.min(16, Number(speed) || 1));
    rememberSourceDuration(target);
    // A scalar speed is a single speed keyframe; setting one
    // replaces any keyframed speed map on the layer.
    if (hasSpeedMap(target)) {
      target.speedMap = undefined;
      target.speedCurvePreset = undefined;
    }
    target.speed = clampedSpeed;
    target.timeScale = clampedSpeed;

    if (stretchDuration) {
      target.timeStretchMode = 'stretch';
      const stretchedDuration = Math.max(50, Math.round(target.originalDurationMs / clampedSpeed));
      const previousDuration = Math.max(50, layerEndMs(target) - (target.startMs || 0));
      scaleLayerKeyframes(target, stretchedDuration / previousDuration);
      target.endMs = (target.startMs || 0) + stretchedDuration;
      runtime.extendTimelineDuration(target.endMs);
    } else {
      target.timeStretchMode = 'keep';
    }

    runtime.pushUndo(snapshot);
    runtime.isDirty = true;
    const modeLabel = target.timeStretchMode === 'stretch' ? 'Change Duration' : 'Keep Duration';
    runtime.appendLogMessage(`[SPEED] Speed layer "${target.label || target.id}" set to ${clampedSpeed}x (${modeLabel})`);
    runtime.renderTimeline();
    renderAtPlayhead();
  }

  function applyRetimeSpeed(layer, previousDuration, nextDuration) {
    const ratio = previousDuration / nextDuration;
    const scaled = (layer.speed || 1) * ratio;
    layer.speed = Number(Math.max(0.1, Math.min(16, scaled)).toFixed(3));
    layer.timeScale = layer.speed;
  }

  function retimeLayer(action, layer) {
    const target = layer || currentLayer();
    if (!target) {
      runtime.appendLogMessage('[RETIME] Choose a layer first');
      return;
    }
    const snapshot = runtime.sceneSnapshot();
    const playhead = Math.round(runtime.playheadTimeMs);
    const start = target.startMs || 0;
    const end = layerEndMs(target);
    const previousDuration = Math.max(50, end - start);
    if (!target.originalDurationMs) target.originalDurationMs = previousDuration * (target.speed || 1);

    if (action === 'extend_start' || action === 'reduce_start') {
      const nextStart = action === 'extend_start'
        ? Math.min(playhead, end - 50)
        : Math.min(Math.max(playhead, 0), end - 50);
      const nextDuration = Math.max(50, end - nextStart);
      scaleLayerKeyframes(target, nextDuration / previousDuration);
      target.startMs = nextStart;
      applyRetimeSpeed(target, previousDuration, nextDuration);
    } else if (action === 'reduce_end' || action === 'extend_end') {
      const nextEnd = Math.max(playhead, start + 50);
      const nextDuration = Math.max(50, nextEnd - start);
      scaleLayerKeyframes(target, nextDuration / previousDuration);
      target.endMs = nextEnd;
      applyRetimeSpeed(target, previousDuration, nextDuration);
      if (action === 'extend_end') runtime.extendTimelineDuration(target.endMs);
    }

    runtime.pushUndo(snapshot);
    runtime.isDirty = true;
    runtime.appendLogMessage(
      `[RETIME] ${action} layer "${target.label || target.id}" (${target.speed}x, duration ${Math.round(target.endMs - target.startMs)} ms)`,
    );
    runtime.renderTimeline();
    renderAtPlayhead();
  }

  function layerHasSource(layer) {
    return Boolean(layer && (layer.src || layer.fillVideoRef || layer.scene));
  }

  function isFreezeSpeedMap(layer) {
    const keyframes = layer && layer.speedMap && layer.speedMap.keyframes;
    return Array.isArray(keyframes) && keyframes.length > 1
      && keyframes.every((frame) => Number(frame.speed) <= 0.0011);
  }

  function toggleFreezeFrame(layer) {
    const target = layer || currentLayer();
    if (!target) return;
    const snapshot = runtime.sceneSnapshot();
    const start = target.startMs || 0;
    const duration = Math.max(1, layerEndMs(target) - start);
    const elapsedMs = Math.max(0, Math.min(duration, runtime.playheadTimeMs - start));

    if (isFreezeSpeedMap(target)) {
      target.speedMap = undefined;
      target.freezeFrame = false;
      runtime.appendLogMessage('[SPEED] Freeze frame disabled');
    } else if (target.freezeTime != null || target.freezeTimeSec != null) {
      target.freezeTime = null;
      target.freezeTimeSec = null;
      target.freezeFrame = false;
      runtime.appendLogMessage('[SPEED] Freeze frame disabled');
    } else if (layerHasSource(target)) {
      // Freeze in the speed map model: near-zero speed anchored
      // at the source frame under the playhead, with the trim
      // start moved to that frame so the mapping holds it.
      const mappedSourceMs = layerSourceMsAt(target, elapsedMs);
      const frozenSourceMs = mappedSourceMs != null
        ? mappedSourceMs
        : (target.trimStartMs || 0) + elapsedMs * (target.speed || 1);
      target.trimStartMs = frozenSourceMs;
      target.speedMap = { keyframes: freezeSpeedKeyframes(frozenSourceMs, duration) };
      target.speedCurve = null;
      target.speedCurvePreset = undefined;
      target.freezeFrame = true;
      runtime.appendLogMessage(
        `[SPEED] Freeze frame active at source ${(frozenSourceMs / 1000).toFixed(2)}s`,
      );
    } else {
      // No source timeline to freeze: hold the channel time at
      // the playhead position in absolute layer seconds, so a
      // later trim or split does not move the frozen pose.
      target.freezeTimeSec = elapsedMs / 1000;
      target.freezeTime = elapsedMs / duration;
      target.freezeFrame = true;
      runtime.appendLogMessage(
        `[SPEED] Freeze frame active at ${((elapsedMs / duration) * 100).toFixed(1)}%`,
      );
    }

    runtime.pushUndo(snapshot);
    runtime.isDirty = true;
    renderAtPlayhead();
  }

  function toggleReverse(layer) {
    const target = layer || currentLayer();
    if (!target) return;
    const snapshot = runtime.sceneSnapshot();
    target.reversed = !target.reversed;
    // Anchor the reversal to the layer duration at toggle time
    // in absolute milliseconds; trimming or splitting later
    // keeps the same channel-time mapping instead of rescaling
    // it to the new duration. A speed map has no negative
    // speed, so reverse does not apply to speed-mapped source
    // time.
    target.reverseSpanMs = target.reversed
      ? Math.max(1, layerEndMs(target) - (target.startMs || 0))
      : undefined;
    runtime.pushUndo(snapshot);
    runtime.isDirty = true;
    runtime.appendLogMessage(`[SPEED] Reverse playback ${target.reversed ? 'active' : 'inactive'}`);
    renderAtPlayhead();
  }

  const speedCurves = {
    ease_in: (t) => t * t,
    ease_out: (t) => t * (2 - t),
    ease_in_out: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
    fast_start: (t) => 1 - Math.pow(1 - t, 3),
    slow_motion: (t) => (t < 0.5
      ? 0.5 * Math.pow(2 * t, 0.6)
      : 1 - 0.5 * Math.pow(2 * (1 - t), 0.6)),
    dramatic: (t) => Math.pow(t, 3),
  };

  function setSpeedCurve(layer, curveType) {
    const target = layer || currentLayer();
    if (!target) return;
    const snapshot = runtime.sceneSnapshot();
    const durationMs = Math.max(1, layerEndMs(target) - (target.startMs || 0));
    if (layerHasSource(target)) {
      // A speed curve on a source layer becomes speed keyframes
      // on the source timeline; the transform channels keep
      // their raw timing, matching the speed map model.
      if (!curveType || curveType === 'linear' || !speedCurves[curveType]) {
        target.speedMap = undefined;
        target.speedCurvePreset = undefined;
      } else {
        const inTimeMs = Number(target.trimStartMs) || 0;
        const sourceSpanMs = target.trimEndMs > inTimeMs
          ? target.trimEndMs - inTimeMs
          : durationMs * (target.speed || 1);
        target.speedMap = {
          keyframes: speedKeyframesFromProgressCurve(
            speedCurves[curveType], inTimeMs, sourceSpanMs, durationMs,
          ),
        };
        target.speedCurvePreset = curveType;
      }
      target.speedCurve = null;
    } else {
      target.speedCurve = !curveType || curveType === 'linear'
        ? null
        : { type: curveType, evaluate: speedCurves[curveType] || ((t) => t) };
      target.speedCurveSpanMs = target.speedCurve ? durationMs : undefined;
      target.speedCurveOffsetMs = target.speedCurve ? 0 : undefined;
    }
    runtime.pushUndo(snapshot);
    runtime.isDirty = true;
    runtime.appendLogMessage(`[SPEED] Speed curve set to ${curveType || 'linear'}`);
    renderAtPlayhead();
  }

  return {
    currentLayer,
    refreshElementBar,
    focusPanelSection,
    renderAtPlayhead,
    trimLayerSide,
    toggleLayerMute,
    setLayerSpeed,
    retimeLayer,
    toggleFreezeFrame,
    toggleReverse,
    setSpeedCurve,
  };
}
