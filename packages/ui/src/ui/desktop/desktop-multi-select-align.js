import { getActiveScene } from '../../core/state/engine-runtime.js';

export function createAlignActions(S) {
  const live = S.live;

  function measureLayer(layer, meta) {
    let width = 100;
    let height = 100;
    try {
      if (live.renderEngine && typeof live.renderEngine.measureLayerSize === "function") {
        const measured = live.renderEngine.measureLayerSize(layer, layer.ownerScene || getActiveScene());
        const fitted = typeof live.renderEngine.scaleSizeToWorkHeight === "function" ? live.renderEngine.scaleSizeToWorkHeight(layer, measured) : measured;
        if (fitted && fitted[0] > 0 && fitted[1] > 0) {
          width = fitted[0];
          height = fitted[1];
        }
      }
    } catch {}
    if (width === 100 && height === 100 && layer.size) {
      const sizeValues = Array.isArray(layer.size.value) ? layer.size.value : layer.size;
      if (Array.isArray(sizeValues)) {
        width = sizeValues[0] || width;
        height = sizeValues[1] || height;
      }
    }
    let centerX = meta.width / 2;
    let centerY = meta.height / 2;
    const location = layer.transform && layer.transform.location;
    if (location) {
      const values = Array.isArray(location.value) ? location.value : location;
      if (Array.isArray(values)) {
        centerX = values[0];
        centerY = values[1];
      }
    }
    return {
      layer,
      width,
      height,
      centerX,
      centerY,
      left: centerX - width / 2,
      right: centerX + width / 2,
      top: centerY - height / 2,
      bottom: centerY + height / 2
    };
  }

  function moveLayer(layer, deltaX, deltaY, meta) {
    if (Math.abs(deltaX) < 0.001 && Math.abs(deltaY) < 0.001) return;
    layer.transform = layer.transform || {};
    if (!layer.transform.location) {
      layer.transform.location = {
        value: [Math.round(meta.width / 2 + deltaX), Math.round(meta.height / 2 + deltaY), 0],
        keyframes: []
      };
      return;
    }
    const location = layer.transform.location;
    if (Array.isArray(location.value)) {
      location.value[0] = Math.round(location.value[0] + deltaX);
      location.value[1] = Math.round(location.value[1] + deltaY);
      if (Array.isArray(location.keyframes)) {
        for (const keyframe of location.keyframes) {
          if (!Array.isArray(keyframe.value)) continue;
          keyframe.value[0] = Math.round(keyframe.value[0] + deltaX);
          keyframe.value[1] = Math.round(keyframe.value[1] + deltaY);
        }
      }
    } else if (Array.isArray(location)) {
      location[0] = Math.round(location[0] + deltaX);
      location[1] = Math.round(location[1] + deltaY);
    }
  }

  function alignLayersOnCanvas(kind) {
    if (!getActiveScene()) return;
    const layers = S.layersForAlignment();
    if (!layers.length) {
      live.appendLogMessage("[ALIGN] Choose a layer first");
      return;
    }
    const meta = live.currentSceneDimensions();
    const snapshot = S.sceneSnapshot();
    const boxes = layers.map(layer => measureLayer(layer, meta));
    const single = boxes.length === 1 ? boxes[0] : null;
    const moveBox = (box, deltaX, deltaY) => moveLayer(box.layer, deltaX, deltaY, meta);
    const logMessages = {
      left: "[ALIGN] Align Left to Screen",
      "center-h": "[ALIGN] Center Horizontally on Screen",
      right: "[ALIGN] Align Right to Screen",
      top: "[ALIGN] Align Top to Screen",
      "center-v": "[ALIGN] Center Vertically on Screen",
      bottom: "[ALIGN] Align Bottom to Screen",
      "distribute-h": "[ALIGN] Distribute Horizontally on Screen",
      "distribute-v": "[ALIGN] Distribute Vertically on Screen"
    };

    switch (kind) {
      case "left": {
        const target = single ? 0 : Math.min(...boxes.map(box => box.left));
        boxes.forEach(box => moveBox(box, target - box.left, 0));
        break;
      }
      case "center-h": {
        const target = single
          ? meta.width / 2
          : (Math.min(...boxes.map(box => box.left)) + Math.max(...boxes.map(box => box.right))) / 2;
        boxes.forEach(box => moveBox(box, target - box.centerX, 0));
        break;
      }
      case "right": {
        const target = single ? meta.width : Math.max(...boxes.map(box => box.right));
        boxes.forEach(box => moveBox(box, target - box.right, 0));
        break;
      }
      case "top": {
        const target = single ? 0 : Math.min(...boxes.map(box => box.top));
        boxes.forEach(box => moveBox(box, 0, target - box.top));
        break;
      }
      case "center-v": {
        const target = single
          ? meta.height / 2
          : (Math.min(...boxes.map(box => box.top)) + Math.max(...boxes.map(box => box.bottom))) / 2;
        boxes.forEach(box => moveBox(box, 0, target - box.centerY));
        break;
      }
      case "bottom": {
        const target = single ? meta.height : Math.max(...boxes.map(box => box.bottom));
        boxes.forEach(box => moveBox(box, 0, target - box.bottom));
        break;
      }
      case "distribute-h":
      case "distribute-v": {
        const horizontal = kind === "distribute-h";
        if (single) {
          moveBox(single, horizontal ? meta.width / 2 - single.centerX : 0, horizontal ? 0 : meta.height / 2 - single.centerY);
        } else if (boxes.length > 2) {
          const axis = horizontal ? "centerX" : "centerY";
          const ordered = [...boxes].sort((a, b) => a[axis] - b[axis]);
          const first = ordered[0][axis];
          const step = (ordered[ordered.length - 1][axis] - first) / (ordered.length - 1);
          ordered.forEach((box, index) => {
            if (index === 0 || index === ordered.length - 1) return;
            const delta = first + index * step - box[axis];
            moveBox(box, horizontal ? delta : 0, horizontal ? 0 : delta);
          });
        }
        break;
      }
      default:
        break;
    }

    if (logMessages[kind]) live.appendLogMessage(logMessages[kind]);
    S.finishSceneEdit(snapshot, { save: true });
  }

  function layerDuration(layer, totalMs) {
    return (layer.endMs != null ? layer.endMs : totalMs) - (layer.startMs || 0);
  }

  function alignLayersOnTimeline(mode) {
    if (!getActiveScene()) return;
    const layers = S.layersForAlignment();
    if (!layers.length) {
      live.appendLogMessage("[ALIGN] Choose a layer first");
      return;
    }
    const meta = live.currentSceneDimensions();
    const totalMs = meta.durationMs || (getActiveScene() ? getActiveScene().durationMs : 3000);
    const snapshot = S.sceneSnapshot();

    if (mode === "left") {
      const earliestStart = Math.min(...layers.map(layer => layer.startMs || 0));
      for (const layer of layers) {
        const duration = layerDuration(layer, totalMs);
        layer.startMs = earliestStart;
        layer.endMs = earliestStart + duration;
      }
      live.appendLogMessage(`[TIMELINE] Align Left on Timeline (${earliestStart} ms)`);
    } else if (mode === "right") {
      const latestEnd = Math.max(...layers.map(layer => layer.endMs != null ? layer.endMs : totalMs));
      for (const layer of layers) {
        const duration = layerDuration(layer, totalMs);
        layer.endMs = latestEnd;
        layer.startMs = Math.max(0, latestEnd - duration);
      }
      live.appendLogMessage(`[TIMELINE] Align Right on Timeline (${latestEnd} ms)`);
    } else if (mode === "distribute") {
      if (layers.length <= 2) {
        live.appendLogMessage("[TIMELINE] Distribution require minimal 3 layer");
        return;
      }
      const ordered = [...layers].sort((a, b) => (a.startMs || 0) - (b.startMs || 0));
      const firstStart = ordered[0].startMs || 0;
      const step = ((ordered[ordered.length - 1].startMs || 0) - firstStart) / (ordered.length - 1);
      ordered.forEach((layer, index) => {
        const duration = layerDuration(layer, totalMs);
        layer.startMs = Math.round(firstStart + index * step);
        layer.endMs = layer.startMs + duration;
      });
      live.appendLogMessage("[TIMELINE] Timeline Distribution Done");
    }

    S.finishSceneEdit(snapshot, { timeline: true, save: true });
  }

  return { alignLayersOnCanvas, alignLayersOnTimeline };
}
