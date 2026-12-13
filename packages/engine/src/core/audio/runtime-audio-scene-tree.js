import { sharedRuntimeState } from '../state/runtime-shared.js';
import { evaluateChannel } from '../geometry/geometry.js';

export function initRuntimeAudioSceneTree(ctx) {
  const state = sharedRuntimeState;
  const layerKey = (...args) => ctx.layerKey(...args);
  const pixelsPerMs = (...args) => ctx.pixelsPerMs(...args);
  const timelineBody = (...args) => ctx.timelineBody(...args);
  const isLayerHidden = (...args) => ctx.isLayerHidden(...args);
  const isGroupLayer = (...args) => ctx.isGroupLayer(...args);
  const colorForLayer = (...args) => ctx.colorForLayer(...args);
  const repaintLiveThumbnails = (...args) => ctx.repaintLiveThumbnails(...args);
  const currentSceneContext = (...args) => ctx.currentSceneContext(...args);
  const updateGroupToggleButton = (...args) => ctx.updateGroupToggleButton(...args);
  const toggleLayerVisibility = (...args) => ctx.toggleLayerVisibility(...args);
  const updateBookmarkActiveState = (...args) => ctx.updateBookmarkActiveState(...args);
  const sceneBreadcrumbText = (...args) => ctx.sceneBreadcrumbText(...args);
  const exitGroupScene = (...args) => ctx.exitGroupScene(...args);
  const toggleGroupExpanded = (...args) => ctx.toggleGroupExpanded(...args);
  const enterGroupScene = (...args) => ctx.enterGroupScene(...args);
  const scrollPlayheadIntoView = (...args) => ctx.scrollPlayheadIntoView(...args);

  function renderSceneTree() {
    const listEl = document.getElementById("scene-tree-list");
    const breadcrumbEl = document.getElementById("scene-tree-breadcrumb");
    const upButton = document.getElementById("scene-tree-up");
    if (!listEl || !breadcrumbEl || !upButton) return;

    breadcrumbEl.textContent = sceneBreadcrumbText();
    breadcrumbEl.title = breadcrumbEl.textContent;
    upButton.style.display = ctx.groupStack.length ? "" : "none";
    upButton.onclick = exitGroupScene;

    const panelEl = document.getElementById("scene-tree-panel");
    const context = currentSceneContext();
    const showPanel = ctx.groupStack.length > 0 || context.layers.some(isGroupLayer);
    if (panelEl) panelEl.style.display = showPanel ? "" : "none";
    updateGroupToggleButton(context.layers);
    listEl.innerHTML = "";

    if (!state.activeScene) {
      listEl.innerHTML = "<div class=\"st-empty\">No scenes yet.</div>";
      return;
    }
    if (!context.layers.length) {
      listEl.innerHTML = "<div class=\"st-empty\">This scene has no layers.</div>";
      return;
    }
    [...context.layers].reverse().forEach((layer, reverseIndex) => {
      appendSceneTreeRow(listEl, layer, context.offsetMs, 0, context.layers.length - 1 - reverseIndex);
    });
  }

  function appendSceneTreeRow(listEl, layer, offsetMs, depth, index) {
    const key = layerKey(layer, index);
    const absoluteStartMs = offsetMs + (layer.startMs || 0);
    layer.timelineOffsetMs = offsetMs;
    const group = isGroupLayer(layer);
    const hidden = isLayerHidden(layer);
    const expanded = ctx.expandedGroupKeys.has(key);

    const row = document.createElement("div");
    row.className = "st-row" + (depth > 0 ? " st-sub-row" : "") + (key === ctx.selectedLayerKey ? " st-sel" : "");
    row.dataset.key = key;
    for (let i = 0; i < depth; i++) {
      const indent = document.createElement("div");
      indent.className = "st-indent-line";
      row.appendChild(indent);
    }

    const chevron = document.createElement("button");
    chevron.type = "button";
    chevron.className = "st-chevron" + (group ? (expanded ? " open" : "") : " leaf");
    chevron.textContent = "▶";
    if (group) {
      chevron.title = expanded ? "Hide scene contents" : "Show scene contents";
      chevron.addEventListener("click", (event) => {
        event.stopPropagation();
        toggleGroupExpanded(key);
      });
    }
    row.appendChild(chevron);

    const icon = document.createElement("div");
    icon.className = "st-icon";
    icon.style.background = colorForLayer(layer).bg;
    row.appendChild(icon);

    const name = document.createElement("span");
    name.className = "st-name";
    name.textContent = layer.label || layer.id || "Layer " + (index + 1);
    name.title = name.textContent;
    row.appendChild(name);

    const tag = document.createElement("span");
    tag.className = "st-tag";
    tag.textContent = group ? "Scene " + layer.scene.layers.length : (layer.tag || layer.fillKind || "?");
    row.appendChild(tag);

    if (group) {
      const openButton = document.createElement("button");
      openButton.type = "button";
      openButton.className = "st-open-btn";
      openButton.textContent = "Open";
      openButton.title = "Enter this scene";
      openButton.addEventListener("click", (event) => {
        event.stopPropagation();
        enterGroupScene(layer);
      });
      row.appendChild(openButton);
    }

    const eyeButton = document.createElement("button");
    eyeButton.type = "button";
    eyeButton.className = "st-eye" + (hidden ? "" : " on");
    eyeButton.title = hidden ? "Show layer" : "Hide layer";
    eyeButton.innerHTML = hidden ? state.iconMarkup.eyeOff : state.iconMarkup.eye;
    eyeButton.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleLayerVisibility(layer);
    });
    row.appendChild(eyeButton);

    row.addEventListener("click", () => {
      state.selectLayer(layer, index);
      state.seekTo(absoluteStartMs);
    });
    listEl.appendChild(row);

    if (group && expanded) {
      const children = layer.scene.layers;
      [...children].reverse().forEach((child, reverseIndex) => {
        appendSceneTreeRow(listEl, child, absoluteStartMs, depth + 1, children.length - 1 - reverseIndex);
      });
    }
  }

  function drawTimelineRuler() {
    const canvas = document.getElementById("timeline-ruler-canvas");
    if (!canvas || !state.activeScene) return;
    const totalMs = state.activeScene.durationMs || 1;
    const scale = pixelsPerMs();
    const widthPx = Math.max(160, Math.round(totalMs * scale));
    const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(widthPx * pixelRatio);
    canvas.height = Math.round(26 * pixelRatio);
    canvas.style.width = widthPx + "px";

    const ctx = canvas.getContext("2d");
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.fillStyle = "#0f1117";
    ctx.fillRect(0, 0, widthPx, 26);

    let stepMs = 30000;
    for (const candidate of [100, 200, 500, 1000, 2000, 5000, 10000, 30000]) {
      if (candidate * scale >= 48) {
        stepMs = candidate;
        break;
      }
    }
    ctx.font = "10px ui-monospace, Menlo, monospace";
    ctx.textBaseline = "top";
    for (let timeMs = 0; timeMs <= totalMs; timeMs += stepMs) {
      const x = Math.round(timeMs * scale);
      ctx.fillStyle = "#343b4d";
      ctx.fillRect(x, 16, 1, 10);
      ctx.fillStyle = "#8c93a7";
      const label = timeMs >= 60000
        ? Math.floor(timeMs / 60000) + "m" + String(Math.round((timeMs % 60000) / 1000)).padStart(2, "0") + "s"
        : (timeMs / 1000).toFixed(stepMs < 1000 ? 1 : 0) + "s";
      ctx.fillText(label, x + 3, 4);
    }
  }

  function updatePlayheadPosition() {
    if (!state.activeScene) return;
    const playheadEl = document.getElementById("tl-playhead");
    const capEl = document.getElementById("tl-cap");
    const body = timelineBody();
    if (!playheadEl || !capEl || !body) return;
    updateBookmarkActiveState();
    repaintLiveThumbnails();
    const leftPx = ctx.labelWidthPx + Math.round(state.playheadTimeMs * pixelsPerMs());
    playheadEl.style.left = leftPx + "px";
    capEl.style.left = leftPx + "px";
    if (state.isPlayingState && !ctx.scrubbingRuler) scrollPlayheadIntoView();
  }

  function collectLayerEffectSummaries(layer) {
    return (layer.effects || []).map((effect) => {
      const definition = state.effectDefinitionCache.get(effect.id) || null;
      let status = "";
      if (effect.hidden) status = "mati";
      else if (state.renderEngine && state.renderEngine.failedEffects && state.renderEngine.failedEffects.has(effect.id)) status = "skipped";
      return {
        name: (definition && definition.name) || effect.shortId || String(effect.id).split(".").pop(),
        state: status,
        definition,
        params: effect.params || []
      };
    });
  }

  function describeEffectParam(param, definition, channelTimeSec) {
    if (!param || !param.channel) return "";
    const paramDefinition = definition && definition.params.find((entry) => entry.id === param.id);
    const values = evaluateChannel(param.channel, channelTimeSec);
    const dataType = param.dataType || (paramDefinition && paramDefinition.type) || "";
    let valueText;
    if (dataType === "color") {
      valueText = "#" + values.slice(0, 4)
        .map((value) => Math.round(Math.max(0, Math.min(255, value * 255))).toString(16).padStart(2, "0"))
        .join("");
    } else if (dataType === "bool") {
      valueText = values[0] >= 0.5 ? "yes" : "no";
    } else {
      valueText = values
        .filter((value) => Number.isFinite(value))
        .map((value) => Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(2))
        .join(", ");
    }
    return ((paramDefinition && paramDefinition.label) ? paramDefinition.label : param.id) + " " + valueText;
  }

  return {
    renderSceneTree,
    drawTimelineRuler,
    updatePlayheadPosition,
    collectLayerEffectSummaries,
    describeEffectParam,
  };
}
