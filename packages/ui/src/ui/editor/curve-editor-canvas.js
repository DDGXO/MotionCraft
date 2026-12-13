import {
  EASING_GROUPS, readEasingValue, groupForValue, easingLabel
} from './curve-editor-easing.js';
import {
  editor, elementById, layerLocalSeconds, internalFunction,
  animatedProperty, segmentAtPlayhead, writeEasing
} from './curve-editor-model.js';

export function paintCurve() {
  const label = elementById('mc-curve-label');
  if (label) label.textContent = easingLabel(editor);
  const canvas = elementById('mc-curve-canvas');
  if (!canvas) return;
  const bounds = canvas.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;

  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(bounds.width * ratio);
  canvas.height = Math.round(bounds.height * ratio);
  const context = canvas.getContext('2d');
  const inset = 36 * ratio;
  const plotWidth = canvas.width - inset * 2;
  const plotHeight = canvas.height - inset * 2;
  const plotX = (u) => inset + u * plotWidth;
  const plotY = (v) => inset + (1 - v) * plotHeight;

  context.fillStyle = '#474d70';
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  context.lineWidth = ratio;
  context.beginPath();
  for (let division = 1; division < 4; division += 1) {
    context.moveTo(plotX(division / 4), plotY(0));
    context.lineTo(plotX(division / 4), plotY(1));
    context.moveTo(plotX(0), plotY(division / 4));
    context.lineTo(plotX(1), plotY(division / 4));
  }
  context.stroke();

  context.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  context.lineWidth = 1.2 * ratio;
  context.strokeRect(plotX(0), plotY(1), plotWidth, plotHeight);

  context.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  context.setLineDash([4 * ratio, 4 * ratio]);
  context.beginPath();
  context.moveTo(plotX(0), plotY(0));
  context.lineTo(plotX(1), plotY(1));
  context.stroke();
  context.setLineDash([]);

  context.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  context.lineWidth = 1.5 * ratio;
  context.beginPath();
  context.moveTo(plotX(0), plotY(0));
  context.lineTo(plotX(editor.firstHandle.x), plotY(editor.firstHandle.y));
  context.moveTo(plotX(1), plotY(1));
  context.lineTo(plotX(editor.secondHandle.x), plotY(editor.secondHandle.y));
  context.stroke();

  context.strokeStyle = '#e5e5e5';
  context.lineWidth = 3.5 * ratio;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  context.moveTo(plotX(0), plotY(0));
  const bezierPath = () => context.bezierCurveTo(
    plotX(editor.firstHandle.x), plotY(editor.firstHandle.y),
    plotX(editor.secondHandle.x), plotY(editor.secondHandle.y),
    plotX(1), plotY(1),
  );
  const evaluate = internalFunction('resolveEasingFunction');
  if (editor.group === 'bezier' || editor.easingValue.startsWith('bezier') || editor.easingValue === 'linear' || !evaluate) {
    bezierPath();
  } else {
    const easingFunction = evaluate(editor.easingValue);
    if (!easingFunction) {
      bezierPath();
    } else {
      for (let sample = 1; sample <= 80; sample += 1) {
        const t = sample / 80;
        context.lineTo(plotX(t), plotY(easingFunction(t)));
      }
    }
  }
  context.stroke();

  context.fillStyle = '#ffffff';
  context.beginPath();
  context.arc(plotX(0), plotY(0), 3.5 * ratio, 0, Math.PI * 2);
  context.arc(plotX(1), plotY(1), 3.5 * ratio, 0, Math.PI * 2);
  context.fill();

  [[editor.firstHandle, 1], [editor.secondHandle, 2]].forEach(([handle, slot]) => {
    const x = plotX(handle.x);
    const y = plotY(handle.y);
    if (editor.draggingHandle === slot) {
      context.fillStyle = 'rgba(229, 229, 229, 0.25)';
      context.beginPath();
      context.arc(x, y, 16 * ratio, 0, Math.PI * 2);
      context.fill();
    }
    context.strokeStyle = '#ffffff';
    context.lineWidth = 2.5 * ratio;
    context.fillStyle = '#e5e5e5';
    context.beginPath();
    context.arc(x, y, 7.5 * ratio, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  });
}

export function syncGroupControls() {
  document.querySelectorAll('.mc-curve-cat-btn').forEach((button) => {
    const selected = button.dataset.cat === editor.group;
    button.classList.toggle('active', selected);
    const holder = button.closest('.mc-curve-tab-holder');
    const marker = holder ? holder.querySelector('.mc-curve-cat-cue') : null;
    if (marker) marker.classList.toggle('active', selected);
  });

  const presets = EASING_GROUPS[editor.group] || EASING_GROUPS.bezier;
  presets.forEach((preset, index) => {
    const button = elementById(`mc-curve-preset-${index}`);
    if (!button) return;
    button.title = preset.label;
    const image = button.querySelector('img');
    if (image) image.src = preset.icon;
    const handlesMatch = editor.group === 'bezier'
      && Math.abs(preset.from[0] - editor.firstHandle.x) < 0.02
      && Math.abs(preset.from[1] - editor.firstHandle.y) < 0.02
      && Math.abs(preset.to[0] - editor.secondHandle.x) < 0.02
      && Math.abs(preset.to[1] - editor.secondHandle.y) < 0.02;
    button.classList.toggle('active', preset.value === editor.easingValue || handlesMatch);
  });
}

export function syncPanel() {
  const property = animatedProperty();
  const warning = elementById('mc-curve-warning');
  const keyframeIcon = elementById('mc-curve-img-kf');
  if (!property || !property.keyframes || property.keyframes.length < 2) {
    if (warning) warning.style.display = 'flex';
    if (keyframeIcon) keyframeIcon.src = './icons/icon-007.svg';
    paintCurve();
    return;
  }
  if (warning) warning.style.display = 'none';
  const now = layerLocalSeconds();
  const onKeyframe = property.keyframes.some((frame) => Math.abs(Number(frame.timeSec) - now) < 0.002);
  if (keyframeIcon) {
    keyframeIcon.src = onKeyframe ? './icons/icon-050.svg' : './icons/icon-007.svg';
  }
  const segment = segmentAtPlayhead(property);
  if (segment) {
    editor.easingValue = segment.end.easing || 'linear';
    const handles = readEasingValue(editor.easingValue);
    editor.firstHandle = { ...handles.first };
    editor.secondHandle = { ...handles.second };
    editor.group = groupForValue(editor.easingValue);
  }
  syncGroupControls();
  paintCurve();
}

export function adoptPreset(preset) {
  editor.easingValue = preset.value;
  editor.firstHandle = { x: preset.from[0], y: preset.from[1] };
  editor.secondHandle = { x: preset.to[0], y: preset.to[1] };
  writeEasing(animatedProperty(), editor.easingValue);
  syncGroupControls();
  paintCurve();
}
