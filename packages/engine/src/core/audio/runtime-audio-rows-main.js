import { sharedRuntimeState } from '../state/runtime-shared.js';

export function initRuntimeAudioRowsMain(ctx, helpers) {
  const state = sharedRuntimeState;
  const { layerKey, pixelsPerMs, timelineBody, isGroupLayer } = helpers;

  function renderAudioTrackRows() {
    const rowsEl = document.getElementById("audioRows");
    if (!rowsEl) return;
    rowsEl.innerHTML = "";

    const tracks = [];
    if (state.activeScene && state.activeScene.audio && state.activeScene.audio.length) {
      state.activeScene.audio.forEach((track, index) => {
        tracks.push({
          id: track.id || "audio-" + index,
          label: track.label || "Track Audio " + (index + 1),
          src: track.src,
          startMs: track.startMs,
          endMs: track.endMs,
          trimStartMs: track.trimStartMs || 0
        });
      });
    } else {
      tracks.push({
        id: "main-audio",
        label: "Audio main",
        src: state.mainAudioUrl,
        startMs: 0,
        endMs: state.activeScene ? state.activeScene.durationMs : 0
      });
    }

    tracks.forEach((track, index) => {
      const resolved = state.resolveLayerAudioSource(track);
      const resolvedName = resolved.name;
      if (!state.chosenAudioByLayerId.has(track.id) && resolvedName) {
        state.chosenAudioByLayerId.set(track.id, resolvedName);
      }

      const row = document.createElement("div");
      row.className = "track";
      const head = document.createElement("div");
      head.className = "track-head";
      const badge = document.createElement("span");
      badge.className = "badge audio";
      badge.textContent = "Audio " + (index + 1);
      const title = document.createElement("strong");
      title.textContent = track.label;
      title.title = track.label;
      const time = document.createElement("span");
      time.className = "track-time";
      time.textContent = (track.startMs / 1000).toFixed(1) + "s - " + (track.endMs / 1000).toFixed(1) + "s";
      head.appendChild(badge);
      head.appendChild(title);
      head.appendChild(time);

      const picker = document.createElement("select");
      picker.setAttribute("aria-label", "Audio file for track " + (index + 1));
      for (const option of state.audioFileOptions) {
        const optionEl = document.createElement("option");
        optionEl.value = option.name;
        optionEl.textContent = option.name;
        picker.appendChild(optionEl);
      }
      picker.value = state.chosenAudioByLayerId.get(track.id) || state.audioFileOptions[0]?.name || "";
      picker.addEventListener("change", () => {
        const chosenName = picker.value;
        state.chosenAudioByLayerId.set(track.id, chosenName);
        state.rebuildAudioTracks();
        state.syncAllAudio({ force: true });
        state.appendLogMessage("[AUDIO] Layer Audio " + (index + 1) + " (\"" + track.label + "\") use: " + chosenName);
      });

      const uploadLabel = document.createElement("label");
      uploadLabel.className = "btn sm";
      uploadLabel.innerHTML = state.iconMarkup.upload + "<span>Upload new audio</span>";
      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = "audio/*,video/*";
      fileInput.hidden = true;
      fileInput.addEventListener("change", (event) => {
        const file = event.target.files[0];
        event.target.value = "";
        if (!file) return;
        state.chosenAudioByLayerId.set(track.id, file.name);
        state.addAudioFile(file);
        state.appendLogMessage("[AUDIO] Layer Audio " + (index + 1) + " (\"" + track.label + "\") file replaced: " + file.name);
      });
      uploadLabel.appendChild(fileInput);

      row.appendChild(head);
      row.appendChild(picker);
      row.appendChild(uploadLabel);
      rowsEl.appendChild(row);
    });

    if (state.isSimpleMode) state.renderAudioSlots(tracks);
  }

  function setTimelineZoom(level, fromUser) {
    ctx.zoomLevel = Math.min(20, Math.max(0.2, level));
    if (fromUser) ctx.autoFitZoom = true;
    const zoomInput = document.getElementById("tl-zoom");
    zoomInput.value = String(ctx.zoomLevel);
    state.syncRangeFill(zoomInput);
    document.getElementById("tl-zoom-label").textContent = ctx.zoomLevel.toFixed(1) + "x";
    if (state.activeScene) state.renderTimeline();
  }

  function fitZoomToWidth() {
    const body = timelineBody();
    if (!state.activeScene || !body || body.clientWidth < 160) return false;
    const availablePx = body.clientWidth - ctx.labelWidthPx - 6;
    ctx.autoFitZoom = false;
    setTimelineZoom(availablePx / Math.max(1, state.activeScene.durationMs / 100), false);
    return true;
  }

  function refreshTimelineLayout(scrollToPlayhead) {
    if (!state.activeScene || !state.renderEngine) return;
    if (!ctx.autoFitZoom && fitZoomToWidth()) return;
    state.renderTimeline();
    if (scrollToPlayhead) scrollPlayheadIntoView();
  }

  function scrollPlayheadIntoView() {
    const body = timelineBody();
    if (!body || body.clientWidth < 40) return;
    const playheadPx = ctx.labelWidthPx + Math.round(state.playheadTimeMs * pixelsPerMs());
    const beforeView = playheadPx < body.scrollLeft + ctx.labelWidthPx;
    const afterView = playheadPx > body.scrollLeft + body.clientWidth - 16;
    if (beforeView || afterView) {
      body.scrollLeft = Math.max(0, playheadPx - ctx.labelWidthPx - 32);
    }
  }

  function currentSceneContext() {
    if (!state.activeScene) return { scene: null, layers: [], offsetMs: 0 };
    let offsetMs = 0;
    let scene = state.activeScene;
    for (const entry of ctx.groupStack) {
      offsetMs += entry.layer.startMs || 0;
      scene = entry.layer.scene;
      if (!scene) break;
    }
    return { scene, layers: (scene && scene.layers) || [], offsetMs };
  }

  function toggleAllGroups() {
    const groupKeys = currentSceneContext().layers
      .map((layer, index) => ({ layer, key: layerKey(layer, index) }))
      .filter((entry) => isGroupLayer(entry.layer))
      .map((entry) => entry.key);
    if (!groupKeys.length) return false;
    const shouldExpand = groupKeys.some((key) => !ctx.expandedGroupKeys.has(key));
    for (const key of groupKeys) {
      if (shouldExpand) ctx.expandedGroupKeys.add(key);
      else ctx.expandedGroupKeys.delete(key);
    }
    state.renderTimeline();
    return shouldExpand;
  }

  function updateGroupToggleButton(layers) {
    const button = document.getElementById("tl-groups");
    if (!button) return;
    const groups = (layers || []).filter(isGroupLayer);
    button.hidden = groups.length === 0;
    if (!groups.length) return;
    const allExpanded = groups.every((layer) => ctx.expandedGroupKeys.has(layerKey(layer, (layers || []).indexOf(layer))));
    button.textContent = allExpanded ? "Collapse All Groups" : "Expand All Groups";
    button.title = allExpanded
      ? "Collapse " + groups.length + " groups to compact view"
      : "Show all " + groups.length + " groups";
    button.classList.toggle("on", allExpanded);
  }

  function clearLayerInspector() {
    const info = document.getElementById("layer-info");
    if (info) info.innerHTML = "<div class=\"empty\">Tap a layer block to view details and preview its media.</div>";
  }

  function toggleLayerVisibility(layer) {
    if (!state.renderEngine) return;
    if (!state.renderEngine.hiddenLayers) state.renderEngine.hiddenLayers = new Set();
    if (state.renderEngine.hiddenLayers.has(layer.id)) state.renderEngine.hiddenLayers.delete(layer.id);
    else state.renderEngine.hiddenLayers.add(layer.id);
    try {
      state.syncAllAudio();
    } catch {}
    state.renderTimeline();
    state.isDirty = true;
  }

  function selectLayer(layer, index) {
    ctx.selectedLayerKey = layer ? layerKey(layer, index) : null;
    if (state.renderEngine) state.renderEngine.debugSelectedLayerId = layer ? layer.id : null;
    document.querySelectorAll(".tl-block").forEach((el) => {
      el.classList.toggle("tl-selected", !!(ctx.selectedLayerKey && el.dataset.key === ctx.selectedLayerKey));
    });
    document.querySelectorAll(".tl-label").forEach((el) => {
      el.classList.toggle("sel", !!(ctx.selectedLayerKey && el.dataset.key === ctx.selectedLayerKey));
    });
    document.querySelectorAll(".st-row").forEach((el) => {
      el.classList.toggle("st-sel", !!(ctx.selectedLayerKey && el.dataset.key === ctx.selectedLayerKey));
    });
    if (layer) state.inspectLayerDetails(layer, index, layer.timelineOffsetMs || 0);
    else clearLayerInspector();
    state.isDirty = true;
    try {
      if (typeof window.mcOnLayerSelected === "function") window.mcOnLayerSelected(layer);
    } catch {}
  }

  return {
    renderAudioTrackRows,
    setTimelineZoom,
    refreshTimelineLayout,
    scrollPlayheadIntoView,
    currentSceneContext,
    toggleAllGroups,
    updateGroupToggleButton,
    clearLayerInspector,
    toggleLayerVisibility,
    selectLayer,
  };
}
