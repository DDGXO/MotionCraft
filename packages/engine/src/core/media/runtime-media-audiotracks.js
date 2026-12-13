import { sharedRuntimeState } from '../state/runtime-shared.js';
import {
  collectActiveAudioLayers,
  evaluateLayerGain,
  layerSourceMsAt,
  layerSpeedMapping,
  speedAtItemMs,
} from '../geometry/geometry.js';
import { audioStudioPlaybackRate } from '../scene/audio-studio.js';
import {
  applyAudioStudioChain,
  effectiveAudioStudioSettings,
  ensureAudioStudioChain,
  isAudioStudioEnabled,
} from '../audio-studio/runtime-audio-studio.js';

export function initRuntimeMediaAudioTracks(ctx) {
  const state = sharedRuntimeState;
  const appendLog = (...args) => ctx.appendLog(...args);
  const lookupMedia = (...args) => ctx.lookupMedia(...args);
  const syncRangeFill = (...args) => ctx.syncRangeFill(...args);

  function firstAudioTrack() {
    return ctx.scene && ctx.scene.audio && ctx.scene.audio[0];
  }

  function firstAudioInTimeMs() {
    const track = firstAudioTrack();
    return (track && track.trimStartMs) || 0;
  }

  function firstAudioDurationMs() {
    const track = firstAudioTrack();
    if (track && track.endMs > track.startMs) return track.endMs - track.startMs;
    return ctx.scene ? ctx.scene.durationMs : 0;
  }

  function mainAudioTimeAt(playheadPositionMs) {
    return Math.max(0, firstAudioInTimeMs() + (playheadPositionMs - ctx.audioOffsetMs) * (ctx.audioRate || 1));
  }

  function effectivePlaybackRate(layer, itemMs) {
    const mapping = layer ? layerSpeedMapping(layer) : null;
    const layerSpeed = mapping
      ? speedAtItemMs(mapping, itemMs || 0)
      : layer && Number.isFinite(layer.speed) && layer.speed > 0 ? layer.speed : 1;
    const settings = effectiveAudioStudioSettings(ctx.scene, layer?.id);
    return audioStudioPlaybackRate(layerSpeed, ctx.audioRate || 1, settings);
  }

  function firstActiveAudioLayer() {
    if (!ctx.scene) return null;
    const activeLayers = collectActiveAudioLayers(ctx.scene, ctx.playheadMs);
    return activeLayers.length ? activeLayers[0] : null;
  }

  function fallbackAudioTimeAt(playheadPositionMs) {
    const layer = firstActiveAudioLayer();
    if (!layer) return mainAudioTimeAt(playheadPositionMs);
    return Math.max(0, firstAudioInTimeMs() + (playheadPositionMs - layer.startMs - ctx.audioOffsetMs) * effectivePlaybackRate(layer));
  }

  function disposeAudioTracks() {
    for (const track of ctx.audioTracks) {
      try { track.audioElement.pause(); } catch {}
      try {
        track.audioElement.removeAttribute("src");
        track.audioElement.load();
      } catch {}
    }
    ctx.audioTracks.length = 0;
    ctx.audioTrackById.clear();
  }

  function findMatchingAudioFile() {
    if (!ctx.audioFileOptions.length) return null;
    const baseName = (option) => String(option.name || "").replace(/\.[^.]+$/, "").toLowerCase();
    const sceneFileBase = String((ctx.scene && ctx.scene.filename) || "").replace(/\.[^./\\]+$/, "").toLowerCase();
    const sceneTitle = String((ctx.scene && ctx.scene.title) || "").toLowerCase();
    if (sceneFileBase) {
      const byFilename = ctx.audioFileOptions.find((option) => baseName(option) === sceneFileBase);
      if (byFilename) return byFilename;
      const byTitle = ctx.audioFileOptions.find((option) => baseName(option).length >= 3 && sceneTitle.includes(baseName(option)));
      if (byTitle) return byTitle;
    }
    return ctx.audioFileOptions.find((option) => {
      const name = baseName(option);
      return name.length >= 3 && sceneTitle.includes(name);
    }) || null;
  }

  function resolveLayerAudioSource(layer) {
    const chosenName = ctx.chosenAudioByLayerId.get(layer.id);
    let url = (chosenName ? ctx.audioUrlByName.get(chosenName) : "") || state.resolveMediaUrl(layer.src);
    if (!url) {
      const fallback = findMatchingAudioFile();
      if (fallback) {
        url = fallback.src;
        appendLog("[AUDIO] Source \"" + (layer.src || "(empty)") + "\" not in the package; layer \"" + (layer.label || layer.id) + "\" uses \"" + fallback.name + "\".");
      }
    }
    const name = chosenName || state.uploadedNameForUrl(url, layer.src);
    return { url, name };
  }

  function resolvePresetAudio(name) {
    const chosenName = ctx.mediaChoiceByUri.get(name);
    const entry = lookupMedia(chosenName || name);
    if (entry) {
      return { url: entry.src || entry.url, name: entry.name || chosenName || name };
    }
    const text = String(name || "");
    if (!text) return { url: "", name: "" };
    if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return { url: "", name: text };
    return { url: ctx.presetBaseUrl + encodeURIComponent(text), name: text };
  }

  function collectMediaLayers(sceneNode, offsetMs, output) {
    if (!sceneNode || !sceneNode.layers) return output;
    for (const layer of sceneNode.layers) {
      if (layer.scene) {
        collectMediaLayers(layer.scene, offsetMs + (layer.startMs || 0), output);
        continue;
      }
      if (layer.tag === "audio" || layer.fillKind !== "media") continue;
      const mediaKey = layer.fillVideoRef || layer.fillImageRef;
      if (mediaKey) output.push({ layer, offsetMs, key: mediaKey });
    }
    return output;
  }

  function collectAudioLayers(sceneNode, offsetMs, output) {
    if (!sceneNode || !sceneNode.layers) return output;
    for (const layer of sceneNode.layers) {
      if (layer.tag === "composition" && layer.scene) {
        collectAudioLayers(layer.scene, offsetMs + (layer.startMs || 0), output);
        continue;
      }
      if (layer.tag === "audio") output.push({ layer, offsetMs });
    }
    return output;
  }

  function rebuildAudioTracks() {
    disposeAudioTracks();
    if (!ctx.scene) return 0;
    const foundLayers = collectAudioLayers(ctx.scene, 0, []);
    foundLayers.forEach(({ layer, offsetMs }, index) => {
      const source = resolveLayerAudioSource(layer);
      const trackId = layer.id || "audio-" + index;
      if (!source.url) {
        appendLog("[AUDIO] Layer \"" + (layer.label || trackId) + "\" has no playable source.");
        return;
      }
      const element = new Audio(source.url);
      element.preload = "auto";
      element.loop = false;
      if (/^https?:\/\//i.test(source.url)) element.crossOrigin = "anonymous";
      // Audio Studio chain (pitch shift, low-pass, echo, volume).
      // It is attached even while the addon is disabled, with
      // neutral settings, so enabling the addon needs no rebuild;
      // the master gain still carries the layer gain channel.
      const chain = ensureAudioStudioChain(
        element, layer.label || trackId);
      const gainNode = chain ? chain.master : null;
      const track = {
        id: trackId,
        layer,
        offsetMs,
        audioElement: element,
        gainNode,
        chain,
        src: source.url,
        label: source.name || layer.src,
        broken: false,
        playPending: false,
        ready: false,
        durationMs: 0
      };
      element.addEventListener("error", () => {
        track.broken = true;
        appendLog("[AUDIO] Failed to load \"" + track.label + "\"" + (element.error ? " code " + element.error.code : "") + "; this layer is silent.");
      });
      element.addEventListener("loadedmetadata", () => {
        track.durationMs = Number.isFinite(element.duration) ? element.duration * 1000 : 0;
        track.ready = true;
      });
      element.load();
      ctx.audioTracks.push(track);
      ctx.audioTrackById.set(trackId, track);
    });
    window.__MC_AUDIO_BUS = ctx.audioTracks;
    ctx.hasSceneAudio = ctx.audioTracks.length > 0;
    appendLog("[AUDIO] " + ctx.audioTracks.length + " layer audio scene (" + foundLayers.length + " found, independent of the project timeline).");
    return ctx.audioTracks.length;
  }

  function isLayerMuted(layer) {
    return !!(!layer || layer.hidden === true || layer.hidden === "true" || layer.hiddenFlag
      || (ctx.renderEngine && ctx.renderEngine.hiddenLayers && ctx.renderEngine.hiddenLayers.has(layer.id)));
  }

  function audioTrackWindow(track) {
    return {
      start: track.offsetMs + (track.layer.startMs || 0),
      end: track.offsetMs + (track.layer.endMs || 0)
    };
  }

  function audioSourceTimeAt(track, positionMs) {
    const windowMs = audioTrackWindow(track);
    const itemMs = positionMs - ctx.audioOffsetMs - windowMs.start;
    const mappedSourceMs = layerSourceMsAt(track.layer, itemMs);
    if (mappedSourceMs != null) return mappedSourceMs;
    return (track.layer.trimStartMs || 0) + itemMs * effectivePlaybackRate(track.layer, itemMs);
  }

  function applyPitchSetting(element, layer) {
    // Per-layer Audio Studio setting wins while the addon is
    // enabled; otherwise the global Keep pitch checkbox applies.
    const keepPitch = isAudioStudioEnabled() && layer
      ? effectiveAudioStudioSettings(ctx.scene, layer.id).preservePitch
      : ctx.pitchKeepEl ? ctx.pitchKeepEl.checked : true;
    if (element.preservesPitch !== undefined) element.preservesPitch = keepPitch;
    if ("mozPreservesPitch" in element) element.mozPreservesPitch = element.preservesPitch;
    if ("webkitPreservesPitch" in element) element.webkitPreservesPitch = element.preservesPitch;
  }

  function syncAudioTrack(track, positionMs, forceSeek) {
    const element = track.audioElement;
    if (track.broken) return;
    const muted = isLayerMuted(track.layer);
    if (element.muted !== muted) element.muted = muted;
    if (muted) {
      if (!element.paused) element.pause();
      if (track.chain) applyAudioStudioChain(track.chain, null, 0);
      if (element.volume !== 0) element.volume = 0;
      track.playPending = false;
      return;
    }
    const windowMs = audioTrackWindow(track);
    if (!(positionMs >= windowMs.start && positionMs < windowMs.end)) {
      if (!element.paused) element.pause();
      track.playPending = false;
      return;
    }
    const rate = effectivePlaybackRate(track.layer, positionMs - ctx.audioOffsetMs - windowMs.start);
    if (Math.abs(element.playbackRate - rate) > 0.0001) element.playbackRate = rate;
    applyPitchSetting(element, track.layer);

    const sourceTimeMs = audioSourceTimeAt(track, positionMs);
    const durationMs = track.durationMs || (Number.isFinite(element.duration) ? element.duration * 1000 : 0);
    if (sourceTimeMs < 0 || (durationMs > 0 && sourceTimeMs >= durationMs)) {
      if (track.chain) applyAudioStudioChain(track.chain, null, 0);
      if (element.volume !== 0) element.volume = 0;
      if (!element.paused) element.pause();
      track.playPending = false;
      return;
    }

    const gain = Math.max(0, evaluateLayerGain(track.layer, positionMs - track.offsetMs));
    if (track.chain) {
      try {
        if (window.mcAudioContext && window.mcAudioContext.state === "suspended" && ctx.playing) {
          window.mcAudioContext.resume();
        }
        applyAudioStudioChain(track.chain,
          effectiveAudioStudioSettings(ctx.scene, track.layer.id), gain);
        element.volume = 1;
      } catch {
        element.volume = Math.max(0, Math.min(1, gain));
      }
    } else {
      const volume = Math.max(0, Math.min(1, gain));
      if (Math.abs(element.volume - volume) > 0.001) element.volume = volume;
    }

    const sourceTimeSec = sourceTimeMs / 1000;
    if (ctx.playing) {
      if (element.paused && !track.playPending) {
        track.playPending = true;
        try { element.currentTime = sourceTimeSec; } catch {}
        element.play().then(() => {
          track.playPending = false;
        }).catch(() => {
          track.playPending = false;
        });
      } else if ((forceSeek || Math.abs(element.currentTime - sourceTimeSec) > 0.12) && !track.playPending) {
        try { element.currentTime = sourceTimeSec; } catch {}
      }
    } else {
      track.playPending = false;
      if (forceSeek || Math.abs(element.currentTime - sourceTimeSec) * 1000 > 10) {
        try { element.currentTime = sourceTimeSec; } catch {}
      }
    }
  }

  function syncAllAudio({ force = false } = {}) {
    if (!ctx.scene) return;
    for (const track of ctx.audioTracks) syncAudioTrack(track, ctx.playheadMs, force);
    state.syncVideoPlayback(ctx.playheadMs, force);
    if (ctx.audioTracks.length || !ctx.mainAudioEl || ctx.mainAudioBlocked) return;
    if (!ctx.hasSceneAudio) {
      ctx.mainAudioEl.volume = 1;
      return;
    }
    const layer = firstActiveAudioLayer();
    if (layer) {
      const gain = evaluateLayerGain(layer, ctx.playheadMs);
      if (Math.abs(ctx.mainAudioEl.volume - gain) > 0.001) ctx.mainAudioEl.volume = gain;
      const rate = effectivePlaybackRate(layer, ctx.playheadMs - (layer.startMs || 0));
      if (Math.abs(ctx.mainAudioEl.playbackRate - rate) > 0.0001) ctx.mainAudioEl.playbackRate = rate;
      if (ctx.playing && ctx.mainAudioEl.paused && !ctx.mainAudioBlocked && ctx.mainAudioEl.readyState >= 2) {
        seekMainAudioToPlayhead();
        ctx.mainAudioEl.play().catch(() => {});
      }
    } else if (ctx.playing && !ctx.mainAudioEl.paused) {
      ctx.mainAudioEl.pause();
    }
  }

  function seekMainAudioToPlayhead() {
    if (ctx.audioTracks.length) {
      syncAllAudio({ force: true });
      return;
    }
    if (!ctx.mainAudioEl || ctx.mainAudioBlocked) return;
    ctx.mainAudioEl.currentTime = fallbackAudioTimeAt(ctx.playheadMs) / 1000;
  }

  function setAudioRate(rate, silent) {
    ctx.audioRate = Math.min(1.5, Math.max(0.5, rate));
    ctx.rateEl.value = String(ctx.audioRate);
    syncRangeFill(ctx.rateEl);
    ctx.rateLabelEl.textContent = ctx.audioRate.toFixed(3) + "x";
    if (ctx.mainAudioEl) {
      ctx.mainAudioEl.playbackRate = ctx.audioRate;
      ctx.mainAudioEl.preservesPitch = ctx.pitchKeepEl.checked;
      if ("mozPreservesPitch" in ctx.mainAudioEl) ctx.mainAudioEl.mozPreservesPitch = ctx.pitchKeepEl.checked;
      if ("webkitPreservesPitch" in ctx.mainAudioEl) ctx.mainAudioEl.webkitPreservesPitch = ctx.pitchKeepEl.checked;
    }
    seekMainAudioToPlayhead();
    state.updatePlayheadCursor(ctx.playheadMs);
    ctx.dirty = true;
    updateSyncStatus();
    if (!silent) {
      appendLog("[SYNC] Speed audio " + ctx.audioRate.toFixed(3) + "x (pitch " + (ctx.pitchKeepEl.checked ? "preserved" : "also drops") + ")");
    }
  }

  function updateSyncStatus() {
    if (!ctx.scene) return;
    const projectMs = ctx.scene.durationMs;
    if (ctx.audioTracks.length) {
      const durations = ctx.audioTracks.map((track) => (track.durationMs / 1000).toFixed(2) + "s").join(", ");
      ctx.syncStateEl.textContent = "sync: project " + (projectMs / 1000).toFixed(2) + "s, " + ctx.audioTracks.length + " layer audio (" + (durations || "loading") + ")";
      ctx.syncStateEl.style.color = "#2FBF71";
      return;
    }
    const fileMs = ctx.mainAudioEl && Number.isFinite(ctx.mainAudioEl.duration) ? ctx.mainAudioEl.duration * 1000 : 0;
    const neededRate = fileMs ? fileMs / projectMs : 0;
    if (!fileMs) {
      ctx.syncStateEl.textContent = "sync: project " + (projectMs / 1000).toFixed(2) + "s, file duration not read yet";
      return;
    }
    const matches = Math.abs(fileMs / ctx.audioRate - projectMs) < 100;
    ctx.syncStateEl.textContent = matches
      ? "sync: COCOK - file " + (fileMs / 1000).toFixed(2) + "s @" + ctx.audioRate.toFixed(3) + "x = project " + (projectMs / 1000).toFixed(2) + "s"
      : "sync: BEDA - file " + (fileMs / 1000).toFixed(2) + "s vs project " + (projectMs / 1000).toFixed(2) + "s, need " + neededRate.toFixed(3) + "x";
    ctx.syncStateEl.style.color = matches ? "#2FBF71" : "#e8b96a";
  }

  function targetFps() {
    if (ctx.fpsTargetEl.value !== "custom") return Number(ctx.fpsTargetEl.value) || 30;
    const custom = Number(ctx.fpsCustomEl.value);
    if (!Number.isFinite(custom) || custom <= 0) return 30;
    return Math.min(120, Math.max(1, custom));
  }

  return {
    firstAudioInTimeMs,
    firstAudioDurationMs,
    disposeAudioTracks,
    resolveLayerAudioSource,
    resolvePresetAudio,
    collectMediaLayers,
    collectAudioLayers,
    rebuildAudioTracks,
    isLayerMuted,
    audioTrackWindow,
    syncAllAudio,
    seekMainAudioToPlayhead,
    setAudioRate,
    updateSyncStatus,
    targetFps,
  };
}
