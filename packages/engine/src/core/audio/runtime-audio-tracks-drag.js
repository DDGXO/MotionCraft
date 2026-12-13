import { sharedRuntimeState } from '../state/runtime-shared.js';
import { collectLayerChannels, shiftLayerKeyframes } from '../geometry/geometry.js';

export function initRuntimeAudioTracksDrag(ctx) {
  const state = sharedRuntimeState;
  const pixelsPerMs = (...args) => ctx.pixelsPerMs(...args);

    function attachDropHandlers(row, labelEl, block, thumb, layer) {
      const onDragOver = (event) => {
        if (!event || !event.dataTransfer || ![...event.dataTransfer.types].includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        row.classList.add("tl-drop");
      };
      const clearDrop = () => row.classList.remove("tl-drop");
      const onDrop = (event) => {
        clearDrop();
        state.inspectorToggleValue = 0;
        document.body.classList.remove("dragging");
        if (!event || !event.dataTransfer) return;
        const files = [...(event.dataTransfer.files || [])];
        if (!files.length || layer.fillKind !== "media") return;
        const uri = layer.fillVideoRef || layer.fillImageRef;
        const slot = (state.activeScene.media || []).find((entry) => entry.uri === uri);
        if (!slot) return;
        event.preventDefault();
        event.stopPropagation();
        state.replaceLayerMedia(layer, files[0]);
      };
      for (const el of [row, labelEl, block, thumb]) {
        el.addEventListener("dragover", onDragOver);
        el.addEventListener("dragleave", clearDrop);
        el.addEventListener("drop", onDrop);
      }
    }

    function makeEdgeHandle(layer, offsetMs, className, side) {
      const handle = document.createElement("i");
      handle.className = "tl-edge " + className;
      handle.title = side === "r" ? "Drag layer end" : "Drag layer start";
      handle.addEventListener("click", (event) => event.stopPropagation());
      handle.addEventListener("pointerdown", (event) => {
        if (event.button != null && event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        try { handle.setPointerCapture(event.pointerId); } catch {}
        const block = handle.parentElement;
        const snapshot = state.sceneSnapshot();
        const startX = event.clientX;
        const dragScale = pixelsPerMs();
        const originalStart = layer.startMs || 0;
        const originalEnd = layer.endMs != null ? layer.endMs : (state.activeScene.durationMs || 0);
        const companions = (state.selectedLayerIds && state.selectedLayerIds.size > 1 && state.selectedLayerIds.has(layer.id))
          ? state.selectedIdList().map((id) => state.resolveLayer(id)).filter((entry) => entry && entry !== layer)
              .map((entry) => ({ entry, start: entry.startMs || 0, end: entry.endMs != null ? entry.endMs : (state.activeScene.durationMs || 0) }))
          : [];
        let moved = false;
        const paintLive = () => {
          block.style.left = Math.round((offsetMs + (layer.startMs || 0)) * dragScale) + "px";
          block.style.width = Math.max(4, Math.round(((layer.endMs || 0) - (layer.startMs || 0)) * dragScale)) + "px";
        };
        // Moving the left edge must not move keyframes on the
        // timeline: keyframe time is relative to the layer start, so
        // shift it back by however far the start moved. The right
        // edge needs no shift; extending or shortening the end
        // already leaves keyframes where they are.
        const moveStartEdge = (entry, nextStart) => {
          shiftLayerKeyframes(entry, -((nextStart - (entry.startMs || 0)) / 1000));
          entry.startMs = nextStart;
        };
        const onMove = (moveEvent) => {
          const deltaMs = (moveEvent.clientX - startX) / dragScale;
          moved = Math.abs(moveEvent.clientX - startX) > 2;
          if (side === "r") layer.endMs = Math.max(originalStart + 100, originalEnd + deltaMs);
          else moveStartEdge(layer, Math.max(0, Math.min(originalEnd - 100, originalStart + deltaMs)));
          for (const companion of companions) {
            if (side === "r") companion.entry.endMs = Math.max(companion.start + 100, companion.end + deltaMs);
            else moveStartEdge(companion.entry, Math.max(0, Math.min(companion.end - 100, companion.start + deltaMs)));
          }
          if (moved) paintLive();
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          if (!moved) {
            moveStartEdge(layer, originalStart);
            layer.endMs = originalEnd;
            for (const companion of companions) {
              moveStartEdge(companion.entry, companion.start);
              companion.entry.endMs = companion.end;
            }
            return;
          }
          state.pushUndo(snapshot);
          state.isDirty = true;
          state.extendTimelineDuration(Math.max(layer.startMs || 0, layer.endMs || 0));
          state.appendLogMessage("[EDIT] Layer \"" + (layer.label || layer.id) + "\" duration " + Math.round(originalStart) + "→" + Math.round(originalEnd) + " ms  (" + Math.round(layer.startMs) + "–" + Math.round(layer.endMs) + " ms)");
          state.renderTimeline();
          if (state.renderEngine) state.renderEngine.renderAt(state.playheadTimeMs);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      }, { passive: false });
      return handle;
    }

    function attachBlockDrag(block, layer, offsetMs) {
      block.addEventListener("pointerdown", (event) => {
        if (event.button != null && event.button !== 0) return;
        if (event.target && event.target.classList && event.target.classList.contains("tl-edge")) return;
        const snapshot = state.sceneSnapshot();
        const startX = event.clientX;
        const dragScale = pixelsPerMs();
        const originalStart = layer.startMs || 0;
        const originalEnd = layer.endMs != null ? layer.endMs : (state.activeScene.durationMs || 0);
        const companions = (state.selectedLayerIds && state.selectedLayerIds.size > 1 && state.selectedLayerIds.has(layer.id))
          ? state.selectedIdList().map((id) => state.resolveLayer(id)).filter((entry) => entry && entry !== layer)
              .map((entry) => ({ entry, start: entry.startMs || 0, end: entry.endMs != null ? entry.endMs : (state.activeScene.durationMs || 0) }))
          : [];
        let moved = false;
        const onMove = (moveEvent) => {
          const deltaPx = moveEvent.clientX - startX;
          if (!moved && Math.abs(deltaPx) < 5) return;
          moved = Math.abs(deltaPx) >= 5;
          if (!moved) return;
          const durationMs = originalEnd - originalStart;
          const nextStart = Math.max(0, originalStart + deltaPx / dragScale);
          layer.startMs = nextStart;
          layer.endMs = nextStart + durationMs;
          for (const companion of companions) {
            const shift = nextStart - originalStart;
            companion.entry.startMs = Math.max(0, companion.start + shift);
            companion.entry.endMs = companion.entry.startMs + (companion.end - companion.start);
          }
          block.style.left = Math.round((offsetMs + nextStart) * dragScale) + "px";
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          if (!moved) return;
          state.pushUndo(snapshot);
          state.isDirty = true;
          state.extendTimelineDuration(Math.max(layer.startMs || 0, layer.endMs || 0));
          state.appendLogMessage("[EDIT] Layer \"" + (layer.label || layer.id) + "\" moved to " + Math.round(layer.startMs) + " ms");
          state.renderTimeline();
          if (state.renderEngine) state.renderEngine.renderAt(state.playheadTimeMs);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      }, { passive: false });
    }

    function attachLabelReorder(row, labelEl, layer) {
      labelEl.addEventListener("pointerdown", (event) => {
        if (event.button != null && event.button !== 0) return;
        if (event.target && event.target.closest && event.target.closest("button, .tl-thumb, .tl-edge")) return;
        const snapshot = state.sceneSnapshot();
        const startY = event.clientY;
        let active = false;
        const onMove = (moveEvent) => {
          const deltaY = moveEvent.clientY - startY;
          if (!active && Math.abs(deltaY) < 7) return;
          if (!active) {
            active = true;
            row.classList.add("tl-reorder");
            row.style.zIndex = "6";
          }
          row.style.transform = "translateY(" + deltaY + "px)";
        };
        const onUp = (upEvent) => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          row.classList.remove("tl-reorder");
          row.style.transform = "";
          row.style.zIndex = "";
          if (!active) return;
          const parentArray = state.findParentArray(layer);
          if (!parentArray || parentArray.length < 2) return;
          const siblingRows = [...document.querySelectorAll(".tl-track")]
            .filter((candidate) => candidate.layerRef && state.findParentArray(candidate.layerRef) === parentArray && candidate !== row);
          if (!siblingRows.length) return;
          let insertAt = 0;
          while (insertAt < siblingRows.length) {
            const rect = siblingRows[insertAt].getBoundingClientRect();
            if (upEvent.clientY < rect.top + rect.height / 2) break;
            insertAt++;
          }
          const domOrder = siblingRows.map((candidate) => candidate.layerRef);
          domOrder.splice(insertAt, 0, layer);
          const reordered = domOrder.slice().reverse().filter((entry) => parentArray.indexOf(entry) >= 0);
          for (const entry of parentArray) {
            if (reordered.indexOf(entry) < 0) reordered.push(entry);
          }
          if (reordered.length !== parentArray.length) return;
          const oldIndex = parentArray.indexOf(layer);
          const newIndex = reordered.indexOf(layer);
          if (oldIndex === newIndex) return;
          state.pushUndo(snapshot);
          parentArray.splice(0, parentArray.length, ...reordered);
          state.isDirty = true;
          state.appendLogMessage("[EDIT] Layer \"" + (layer.label || layer.id) + "\" order " + (oldIndex + 1) + " → " + (newIndex + 1));
          state.renderTimeline();
          if (state.renderEngine) state.renderEngine.renderAt(state.playheadTimeMs);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      }, { passive: false });
    }

    // Dragging a keyframe diamond moves every keyframe sitting at
    // that timeline moment (all channels of the layer) by the same
    // amount, clamped inside the layer span. A plain click seeks
    // the playhead to the keyframe instead.
    function attachKeyframeDrag(marker, layer, keyframeMs, baseLeftPx) {
      marker.title = "Drag keyframe";
      marker.addEventListener("click", (event) => event.stopPropagation());
      marker.addEventListener("pointerdown", (event) => {
        if (event.button != null && event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        try { marker.setPointerCapture(event.pointerId); } catch {}
        const snapshot = state.sceneSnapshot();
        const startX = event.clientX;
        const dragScale = pixelsPerMs();
        const layerStart = layer.startMs || 0;
        const layerEnd = layer.endMs != null ? layer.endMs : (state.activeScene.durationMs || 0);
        const originSeconds = (keyframeMs - layerStart) / 1000;
        const targets = [];
        for (const channel of collectLayerChannels(layer)) {
          for (const frame of channel.keyframes) {
            if (Math.abs(frame.timeSec - originSeconds) < 0.0015) {
              targets.push({ channel, frame, originalT: frame.timeSec });
            }
          }
        }
        if (!targets.length) return;
        let moved = false;
        const onMove = (moveEvent) => {
          const deltaPx = moveEvent.clientX - startX;
          if (!moved && Math.abs(deltaPx) < 3) return;
          moved = true;
          const deltaSeconds = deltaPx / dragScale / 1000;
          const minT = Math.max(0, originSeconds + deltaSeconds);
          const clampedDelta = Math.min(
            (layerEnd - layerStart) / 1000,
            minT,
          ) - originSeconds;
          for (const target of targets) target.frame.timeSec = target.originalT + clampedDelta;
          marker.style.left = Math.round(baseLeftPx + clampedDelta * 1000 * dragScale) + "px";
          if (state.renderEngine) state.renderEngine.renderAt(state.playheadTimeMs);
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          if (!moved) {
            state.selectLayer(layer);
            if (state.seekTo) state.seekTo(keyframeMs);
            return;
          }
          for (const target of targets) {
            target.channel.keyframes.sort((a, b) => a.timeSec - b.timeSec);
          }
          state.pushUndo(snapshot);
          state.isDirty = true;
          state.appendLogMessage("[EDIT] Keyframe moved to " + Math.round(layerStart + targets[0].frame.timeSec * 1000) + " ms");
          state.renderTimeline();
          if (state.renderEngine) state.renderEngine.renderAt(state.playheadTimeMs);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      }, { passive: false });
    }

  return {
    attachDropHandlers,
    makeEdgeHandle,
    attachBlockDrag,
    attachLabelReorder,
    attachKeyframeDrag,
  };
}
