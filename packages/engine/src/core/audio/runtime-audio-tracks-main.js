import { sharedRuntimeState } from '../state/runtime-shared.js';

export function initRuntimeAudioTracksMain(ctx, drag) {
  const state = sharedRuntimeState;
  const THUMB_WIDTH_PX = 26;
  const THUMB_HEIGHT_PX = 24;
  const escapeHtml = (...args) => ctx.escapeHtml(...args);
  const layerKey = (...args) => ctx.layerKey(...args);
  const pixelsPerMs = (...args) => ctx.pixelsPerMs(...args);
  const isLayerHidden = (...args) => ctx.isLayerHidden(...args);
  const isGroupLayer = (...args) => ctx.isGroupLayer(...args);
  const colorForLayer = (...args) => ctx.colorForLayer(...args);
  const collectKeyframeTimes = (...args) => ctx.collectKeyframeTimes(...args);
  const thumbnailSource = (...args) => ctx.thumbnailSource(...args);
  const paintThumbnail = (...args) => ctx.paintThumbnail(...args);
  const repaintLiveThumbnails = (...args) => ctx.repaintLiveThumbnails(...args);
  const currentSceneContext = (...args) => ctx.currentSceneContext(...args);
  const clearLayerInspector = (...args) => ctx.clearLayerInspector(...args);
  const toggleLayerVisibility = (...args) => ctx.toggleLayerVisibility(...args);
  const renderBookmarkMarkers = (...args) => ctx.renderBookmarkMarkers(...args);
  const renderWaveformSvgBars = (...args) => ctx.renderWaveformSvgBars(...args);
  const decodeAudioPeaks = (...args) => ctx.decodeAudioPeaks(...args);
  const renderSceneTree = (...args) => ctx.renderSceneTree(...args);
  const drawTimelineRuler = (...args) => ctx.drawTimelineRuler(...args);

  function renderTimelineTracks() {
    const tracksEl = document.getElementById("timeline-tracks");
    const innerEl = document.getElementById("timeline-inner");
    const countEl = document.getElementById("layers-count");
    if (!tracksEl || !innerEl) return;

    renderSceneTree();
    tracksEl.innerHTML = "";
    const context = currentSceneContext();
    const layers = context.layers;
    if (!layers.length) {
      tracksEl.innerHTML = "<div class=\"empty\">This scene has no layers.</div>";
      if (countEl) countEl.textContent = "";
      clearLayerInspector();
      return;
    }

    ctx.liveThumbnails = [];
    const totalMs = state.activeScene.durationMs || 1;
    if (countEl) {
      countEl.textContent = layers.length + " layer" + (ctx.groupStack.length ? " (scene " + ctx.groupStack.length + ")" : "");
    }
    if (state.renderEngine && !state.renderEngine.hiddenLayers) {
      state.renderEngine.hiddenLayers = new Set();
    }
    const scale = pixelsPerMs();
    const contentWidthPx = Math.max(160, Math.round(totalMs * scale));
    innerEl.style.width = ctx.labelWidthPx + contentWidthPx + "px";
    let selectedEntry = null;

    const { attachDropHandlers, makeEdgeHandle, attachBlockDrag, attachLabelReorder, attachKeyframeDrag } = drag;

    function appendRow(layer, index, depth, offsetMs) {
      const key = layerKey(layer, index);
      const hidden = isLayerHidden(layer);
      const selected = key === ctx.selectedLayerKey;
      if (selected) selectedEntry = { layer, layerIndex: index };
      layer.timelineOffsetMs = offsetMs;

      const absoluteStartMs = offsetMs + (layer.startMs || 0);
      const absoluteEndMs = offsetMs + (layer.endMs || totalMs);
      const durationMs = Math.max(0, absoluteEndMs - absoluteStartMs);
      const leftPx = Math.round(absoluteStartMs * scale);
      const widthPx = Math.max(4, Math.round(durationMs * scale));
      const colors = colorForLayer(layer);
      const background = depth > 0 ? colors.bg + "bb" : colors.bg;
      const displayName = layer.label || layer.id || "";

      const row = document.createElement("div");
      row.className = "tl-track" + (depth > 0 ? " tl-sub-track" : "");
      row.layerRef = layer;

      const labelEl = document.createElement("div");
      labelEl.className = "tl-label" + (hidden ? " tl-hidden" : "") + (selected ? " sel" : "") + (depth > 0 ? " tl-sub-label" : "");
      labelEl.dataset.key = key;
      labelEl.title = layer.label || layer.id || "Layer " + (index + 1);
      if (depth > 0) labelEl.style.paddingLeft = depth * 14 + "px";

      const eyeButton = document.createElement("button");
      eyeButton.type = "button";
      eyeButton.className = "tl-eye" + (hidden ? " off" : "");
      eyeButton.setAttribute("aria-label", hidden ? "Show layer" : "Hide layer");
      eyeButton.innerHTML = hidden ? state.iconMarkup.eyeOff : state.iconMarkup.eye;
      eyeButton.addEventListener("click", (event) => {
        event.stopPropagation();
        toggleLayerVisibility(layer);
      });
      labelEl.appendChild(eyeButton);

      if (isGroupLayer(layer)) {
        const expanded = ctx.expandedGroupKeys.has(key);
        const chevron = document.createElement("button");
        chevron.type = "button";
        chevron.className = "tl-chev" + (expanded ? "" : " closed");
        chevron.textContent = expanded ? "▾" : "▸";
        chevron.title = expanded ? "Hide group contents" : "Show group contents";
        chevron.setAttribute("aria-label", chevron.title);
        chevron.addEventListener("click", (event) => {
          event.stopPropagation();
          toggleGroupExpanded(key);
        });
        labelEl.appendChild(chevron);
      }

      const thumb = document.createElement("span");
      thumb.className = "tl-thumb";
      thumb.title = "View layer contents at this position";
      if (layer.tag === "audio") {
        thumb.innerHTML = `<img src="./icons/icon-029.svg" style="width:18px;height:18px;filter:brightness(0) invert(1) drop-shadow(0 0 2px rgba(255,255,255,0.45));" alt="Audio">`;
      } else {
        const canvas = document.createElement("canvas");
        canvas.width = THUMB_WIDTH_PX;
        canvas.height = THUMB_HEIGHT_PX;
        thumb.appendChild(canvas);
        const source = thumbnailSource(layer);
        paintThumbnail(canvas, source);
        if (source && typeof source === "object") {
          canvas.dataset.thumb = "live";
          ctx.liveThumbnails.push({ canvas, source });
        }
      }
      thumb.addEventListener("click", (event) => {
        event.stopPropagation();
        state.selectLayer(layer, index);
        state.seekTo(absoluteStartMs);
      });
      labelEl.appendChild(thumb);

      const nameEl = document.createElement("span");
      nameEl.textContent = layer.label || layer.id || "L" + (index + 1);
      labelEl.appendChild(nameEl);

      const canvasArea = document.createElement("div");
      canvasArea.className = "tl-canvas-area";
      canvasArea.style.width = contentWidthPx + "px";

      const block = document.createElement("div");
      block.className = "tl-block"
        + (hidden ? " tl-hidden-block" : "")
        + (selected ? " tl-selected" : "")
        + (depth > 0 ? " tl-sub-block" : "")
        + (layer.tag === "audio" ? " tl-audio-block" : "");
      block.dataset.key = key;
      block.style.cssText = "left:" + leftPx + "px;width:" + widthPx + "px;background:" + background + ";color:" + colors.text + ";";

      attachDropHandlers(row, labelEl, block, thumb, layer);

      if (layer.tag === "audio") {
        const durationSec = Math.max(0, ((layer.endMs || 0) - (layer.startMs || 0)) / 1000);
        const minutes = Math.floor(durationSec / 60);
        const seconds = Math.floor(durationSec % 60);
        const timeText = (minutes < 10 ? "0" : "") + minutes + ":" + (seconds < 10 ? "0" : "") + seconds;
        block.innerHTML = `
        <div class="tl-audio-header">
          <span class="tl-audio-title">${escapeHtml(background)}</span>
          <span class="tl-audio-dur">[${timeText}]</span>
        </div>
        <svg class="tl-audio-waveform-svg" viewBox="0 0 ${Math.max(50, widthPx)} 28" preserveAspectRatio="none">
          ${renderWaveformSvgBars(layer, Math.max(50, widthPx), 28)}
        </svg>
      `;
        block.title = `${background} [${timeText}]`;
        const resolved = state.resolveLayerAudioSource(layer);
        if (resolved.url && !layer.peaks) decodeAudioPeaks(layer, resolved.url);
      } else if (widthPx > 28) {
        block.textContent = displayName;
      } else {
        block.title = displayName;
      }

      const keyframeTimes = collectKeyframeTimes(layer, absoluteStartMs, absoluteEndMs);
      const shownKeyframes = keyframeTimes.length > 60
        ? keyframeTimes.filter((_, i) => i % Math.ceil(keyframeTimes.length / 60) === 0)
        : keyframeTimes;
      for (const keyframeMs of shownKeyframes) {
        const markerLeftPx = Math.round((keyframeMs - offsetMs) * scale) - leftPx;
        if (markerLeftPx < 0 || markerLeftPx > widthPx) continue;
        const marker = document.createElement("i");
        marker.className = "tl-kf" + (keyframeMs <= absoluteStartMs || keyframeMs >= absoluteEndMs ? " tl-kf-edge" : "");
        marker.style.left = markerLeftPx + "px";
        if (attachKeyframeDrag) attachKeyframeDrag(marker, layer, keyframeMs, markerLeftPx);
        block.appendChild(marker);
      }

      block.appendChild(makeEdgeHandle(layer, offsetMs, "tl-edge-l", "l"));
      block.appendChild(makeEdgeHandle(layer, offsetMs, "tl-edge-r", "r"));
      attachBlockDrag(block, layer, offsetMs);
      attachLabelReorder(row, labelEl, layer);

      block.addEventListener("dblclick", (event) => {
        if (event.target && event.target.classList && event.target.classList.contains("tl-edge")) return;
        if (isGroupLayer(layer)) {
          event.preventDefault();
          enterGroupScene(layer);
        }
      });
      labelEl.addEventListener("dblclick", (event) => {
        if (event.target && event.target.closest && event.target.closest("button, .tl-thumb")) return;
        if (isGroupLayer(layer)) {
          event.preventDefault();
          enterGroupScene(layer);
        }
      });

      if (keyframeTimes.length) {
        block.title = displayName + " - " + keyframeTimes.length + " keyframe";
      }
      block.addEventListener("click", (event) => {
        if (event.shiftKey) state.toggleLayerSelection(layer);
        else state.selectLayer(layer, index);
      });
      labelEl.addEventListener("click", (event) => {
        if (event.shiftKey) {
          state.toggleLayerSelection(layer);
          return;
        }
        state.selectLayer(layer, index);
        state.seekTo(absoluteStartMs);
      });

      canvasArea.appendChild(block);
      row.appendChild(labelEl);
      row.appendChild(canvasArea);
      tracksEl.appendChild(row);

      if (isGroupLayer(layer) && ctx.expandedGroupKeys.has(key)) {
        [...layer.scene.layers].reverse().forEach((child, reverseIndex) => {
          appendRow(child, layer.scene.layers.length - 1 - reverseIndex, depth + 1, absoluteStartMs);
        });
      }
    }

    [...layers].reverse().forEach((layer, reverseIndex) => {
      appendRow(layer, layers.length - 1 - reverseIndex, 0, context.offsetMs);
    });
    drawTimelineRuler();
    renderBookmarkMarkers();
    repaintLiveThumbnails();
    if (selectedEntry) state.inspectLayerDetails(selectedEntry.layer, selectedEntry.layerIndex);
    else clearLayerInspector();
  }

  function rerenderTimeline() {
    state.renderTimeline();
  }

  function sceneBreadcrumbText() {
    const parts = [(state.activeScene && state.activeScene.title) || "Project"];
    for (const entry of ctx.groupStack) {
      parts.push(entry.layer.label || entry.layer.id || "Scene");
    }
    return parts.join(" › ");
  }

  function enterGroupScene(layer) {
    if (!layer || !layer.scene) return;
    layer.scene.displayName = layer.label || layer.id || "Scene";
    ctx.groupStack.push({ layer });
    rerenderTimeline();
  }

  function exitGroupScene() {
    if (!ctx.groupStack.length) return;
    ctx.groupStack.pop();
    rerenderTimeline();
  }

  function toggleGroupExpanded(key) {
    if (ctx.expandedGroupKeys.has(key)) ctx.expandedGroupKeys.delete(key);
    else ctx.expandedGroupKeys.add(key);
    state.renderTimeline();
  }

  return {
    renderTimelineTracks,
    rerenderTimeline,
    sceneBreadcrumbText,
    enterGroupScene,
    exitGroupScene,
    toggleGroupExpanded,
  };
}
