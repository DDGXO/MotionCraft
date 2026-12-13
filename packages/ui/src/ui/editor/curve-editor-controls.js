import { mcInternal } from '../shared/ui-store.js';
import { EASING_GROUPS, readEasingValue } from './curve-editor-easing.js';
import {
  editor, elementById, layerLocalSeconds, layerDurationSeconds,
  internalFunction, redrawPreview, logEdit,
  animatedProperty, segmentAtPlayhead, writeEasing
} from './curve-editor-model.js';
import { paintCurve, syncGroupControls, syncPanel, adoptPreset } from './curve-editor-canvas.js';

function bindClick(id, handler) {
  const node = elementById(id);
  if (node) node.addEventListener('click', handler);
  return node;
}

function movePlayheadTo(seconds) {
  mcInternal.playheadTimeMs = Math.round(seconds * 1000);
  if (mcInternal.seek) mcInternal.seek(mcInternal.playheadTimeMs);
  else redrawPreview();
  syncPanel();
}

export function createCurveEditorControls(context) {
  const { closeAnimationCurvePanel } = context;

  function initAnimationCurveEditor() {
    const canvas = elementById('mc-curve-canvas');
    if (!canvas) return;
    let snapshotBeforeDrag = null;

    const pointerPlotPosition = (event) => {
      const bounds = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      const inset = 36 * ratio;
      return {
        ratio,
        inset,
        width: canvas.width - inset * 2,
        height: canvas.height - inset * 2,
        x: (event.clientX - bounds.left) * ratio,
        y: (event.clientY - bounds.top) * ratio,
      };
    };

    canvas.addEventListener('pointerdown', (event) => {
      const property = animatedProperty();
      if (!property || !property.keyframes || property.keyframes.length < 2) return;
      const pointer = pointerPlotPosition(event);
      const handlePosition = (handle) => ({
        x: pointer.inset + handle.x * pointer.width,
        y: pointer.inset + (1 - handle.y) * pointer.height,
      });
      const first = handlePosition(editor.firstHandle);
      const second = handlePosition(editor.secondHandle);
      const firstDistance = Math.hypot(pointer.x - first.x, pointer.y - first.y);
      const secondDistance = Math.hypot(pointer.x - second.x, pointer.y - second.y);
      const reach = 32 * pointer.ratio;
      if (firstDistance <= reach && firstDistance <= secondDistance) editor.draggingHandle = 1;
      else if (secondDistance <= reach) editor.draggingHandle = 2;
      else return;
      snapshotBeforeDrag = mcInternal.sceneSnapshot ? mcInternal.sceneSnapshot() : null;
      canvas.setPointerCapture(event.pointerId);
      paintCurve();
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!editor.draggingHandle) return;
      const pointer = pointerPlotPosition(event);
      const u = Math.max(0, Math.min(1, (pointer.x - pointer.inset) / pointer.width));
      const v = Math.max(-0.5, Math.min(1.5, 1 - (pointer.y - pointer.inset) / pointer.height));
      const handle = editor.draggingHandle === 1 ? editor.firstHandle : editor.secondHandle;
      handle.x = Number(u.toFixed(4));
      handle.y = Number(v.toFixed(4));
      editor.group = 'bezier';
      editor.easingValue = `bezier ${editor.firstHandle.x} ${editor.firstHandle.y} ${editor.secondHandle.x} ${editor.secondHandle.y}`;
      const property = animatedProperty();
      const segment = segmentAtPlayhead(property);
      if (property && segment
        && layerLocalSeconds() < segment.frames[segment.frames.length - 1].timeSec) {
        const parse = internalFunction('parseEasingExpression');
        segment.end.easing = editor.easingValue;
        segment.end.easingCurve = parse ? parse(editor.easingValue) : null;
        mcInternal.isDirty = true;
        redrawPreview();
      }
      syncGroupControls();
      paintCurve();
    });

    const endDrag = () => {
      if (!editor.draggingHandle) return;
      editor.draggingHandle = 0;
      if (snapshotBeforeDrag && mcInternal.pushUndo) mcInternal.pushUndo(snapshotBeforeDrag);
      snapshotBeforeDrag = null;
      paintCurve();
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    document.querySelectorAll('.mc-curve-preset-btn').forEach((button) => {
      button.addEventListener('click', () => {
        const index = parseInt(button.dataset.idx, 10) || 0;
        const preset = (EASING_GROUPS[editor.group] || EASING_GROUPS.bezier)[index];
        if (!preset) return;
        editor.presetIndex = index;
        adoptPreset(preset);
      });
    });

    document.querySelectorAll('.mc-curve-cat-btn').forEach((button) => {
      button.addEventListener('click', () => {
        if (!EASING_GROUPS[button.dataset.cat]) return;
        editor.group = button.dataset.cat;
        adoptPreset(EASING_GROUPS[editor.group][0]);
      });
    });

    bindClick('mc-curve-btn-reverse', () => {
      const property = animatedProperty();
      if (!property || !property.keyframes || property.keyframes.length < 2) return;
      if (editor.easingValue.startsWith('bezier') || editor.easingValue === 'linear' || editor.group === 'bezier') {
        const mirroredFirst = {
          x: Number((1 - editor.secondHandle.x).toFixed(4)),
          y: Number((1 - editor.secondHandle.y).toFixed(4)),
        };
        const mirroredSecond = {
          x: Number((1 - editor.firstHandle.x).toFixed(4)),
          y: Number((1 - editor.firstHandle.y).toFixed(4)),
        };
        editor.firstHandle = mirroredFirst;
        editor.secondHandle = mirroredSecond;
        editor.easingValue = `bezier ${mirroredFirst.x} ${mirroredFirst.y} ${mirroredSecond.x} ${mirroredSecond.y}`;
      } else if (editor.easingValue.startsWith('spring-reverse')) {
        editor.easingValue = editor.easingValue.replace(/^spring-reverse/, 'spring');
      } else if (editor.easingValue.startsWith('spring')) {
        editor.easingValue = editor.easingValue.replace(/^spring/, 'spring-reverse');
      } else if (editor.easingValue.startsWith('bounce-reverse')) {
        editor.easingValue = editor.easingValue.replace(/^bounce-reverse/, 'bounce');
      } else if (editor.easingValue.startsWith('bounce')) {
        editor.easingValue = editor.easingValue.replace(/^bounce/, 'bounce-reverse');
      }
      writeEasing(property, editor.easingValue);
      syncGroupControls();
      paintCurve();
      logEdit('[EDIT] Curve reversed');
    });

    const overflowButton = elementById('mc-curve-btn-overflow');
    const overflowMenu = elementById('mc-curve-overflow-menu');
    if (overflowButton && overflowMenu) {
      overflowButton.addEventListener('click', (event) => {
        event.stopPropagation();
        overflowMenu.style.display = overflowMenu.style.display === 'none' ? 'flex' : 'none';
      });
      document.addEventListener('pointerdown', (event) => {
        if (!overflowMenu.contains(event.target) && event.target !== overflowButton && !overflowButton.contains(event.target)) {
          overflowMenu.style.display = 'none';
        }
      });
    }
    const hideOverflow = () => { if (overflowMenu) overflowMenu.style.display = 'none'; };

    bindClick('mc-curve-menu-copy', () => {
      editor.clipboardValue = editor.easingValue;
      hideOverflow();
      logEdit('[EDIT] Curve copied');
    });

    bindClick('mc-curve-menu-paste', () => {
      hideOverflow();
      if (!editor.clipboardValue) {
        logEdit('[EDIT] No copied curve');
        return;
      }
      editor.easingValue = editor.clipboardValue;
      const handles = readEasingValue(editor.easingValue);
      editor.firstHandle = { ...handles.first };
      editor.secondHandle = { ...handles.second };
      writeEasing(animatedProperty(), editor.easingValue);
      syncGroupControls();
      paintCurve();
      logEdit('[EDIT] Curve pasted');
    });

    bindClick('mc-curve-menu-paste-all', () => {
      hideOverflow();
      writeEasing(animatedProperty(), editor.clipboardValue || editor.easingValue, true);
      syncGroupControls();
      paintCurve();
      logEdit('[EDIT] Curve pasted to every keyframe');
    });

    bindClick('mc-curve-btn-kf', () => {
      const property = animatedProperty();
      if (!property) return;
      const now = layerLocalSeconds();
      const existingIndex = property.keyframes
        ? property.keyframes.findIndex((frame) => Math.abs(Number(frame.timeSec) - now) < 0.002)
        : -1;
      if (existingIndex >= 0) {
        if (mcInternal.removeKeyframeAtPlayhead && typeof editor.property === 'string') mcInternal.removeKeyframeAtPlayhead(editor.property, editor.layer);
        else property.keyframes.splice(existingIndex, 1);
      } else if (mcInternal.insertKeyframe && typeof editor.property === 'string') {
        mcInternal.insertKeyframe(editor.property, editor.layer);
      } else if (property.keyframes) {
        const value = Array.isArray(property.value) ? property.value.slice() : [Number(property.value) || 0];
        property.keyframes.push({ timeSec: now, value: value, easing: editor.easingValue, easingCurve: null });
        property.keyframes.sort((a, b) => a.timeSec - b.timeSec);
      }
      mcInternal.isDirty = true;
      redrawPreview();
      syncPanel();
    });

    bindClick('mc-curve-btn-add-kf-prompt', () => {
      const property = animatedProperty();
      if (!property) return;
      property.keyframes = property.keyframes || [];
      const value = Array.isArray(property.value) ? property.value.slice() : [Number(property.value) || 0];
      if (property.keyframes.length === 0) {
        property.keyframes.push({ timeSec: 0, value: value.slice(), easing: null, easingCurve: null });
        property.keyframes.push({
          timeSec: layerDurationSeconds(), value: value.slice(), easing: editor.easingValue, easingCurve: null,
        });
      } else if (property.keyframes.length === 1) {
        const firstTime = property.keyframes[0].timeSec;
        const duration = layerDurationSeconds();
        const secondTime = firstTime >= duration ? 0 : duration;
        property.keyframes.push({ timeSec: secondTime, value: value.slice(), easing: editor.easingValue, easingCurve: null });
        property.keyframes.sort((a, b) => a.timeSec - b.timeSec);
      }
      mcInternal.isDirty = true;
      redrawPreview();
      syncPanel();
    });

    bindClick('mc-curve-btn-prev', () => {
      const segment = segmentAtPlayhead(animatedProperty());
      if (!segment) return;
      const earlier = [...segment.frames].reverse()
        .find((frame) => frame.timeSec < layerLocalSeconds() - 0.01);
      const target = earlier ? earlier.timeSec : segment.frames[0].timeSec;
      movePlayheadTo(target + ((editor.layer && editor.layer.startMs) || 0) / 1000);
    });

    bindClick('mc-curve-btn-next', () => {
      const segment = segmentAtPlayhead(animatedProperty());
      if (!segment) return;
      const later = segment.frames.find((frame) => frame.timeSec > layerLocalSeconds() + 0.01);
      const target = later ? later.timeSec : segment.frames[segment.frames.length - 1].timeSec;
      movePlayheadTo(target + ((editor.layer && editor.layer.startMs) || 0) / 1000);
    });

    bindClick('mc-curve-btn-back', () => closeAnimationCurvePanel());

    window.addEventListener('resize', () => {
      const panel = elementById('mc-animcurve-panel');
      if (panel && panel.classList.contains('open')) paintCurve();
    });
  }

  return { initAnimationCurveEditor };
}
