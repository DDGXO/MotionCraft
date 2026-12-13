import { mcInternal } from '../shared/ui-store.js';
import { simplifyPolyline, smoothingTolerance } from './drawing-path.js';

const byId = (id) => document.getElementById(id);

function stageGeometry() {
  const stage = byId('mc-preview-stage');
  const preview = byId('view') || (stage ? stage.querySelector('canvas') : null);
  if (!stage || !preview) return null;
  const previewRect = preview.getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  const sceneWidth = (mcInternal.activeScene && mcInternal.activeScene.width) || 1280;
  return {
    previewRect,
    stageRect,
    scale: previewRect.width / sceneWidth,
  };
}

function pointerToScene(event) {
  const geometry = stageGeometry();
  if (!geometry) return { x: 0, y: 0, p: 0.5 };
  const { previewRect, scale } = geometry;
  return {
    x: (event.clientX - (previewRect.left + previewRect.width / 2)) / scale,
    y: (event.clientY - (previewRect.top + previewRect.height / 2)) / scale,
    p: typeof event.pressure === 'number' && event.pressure > 0 ? event.pressure : 0.5,
  };
}

function sceneToStage(x, y) {
  const geometry = stageGeometry();
  if (!geometry) return { x: 0, y: 0, scale: 1 };
  const { previewRect, stageRect, scale } = geometry;
  return {
    x: previewRect.left - stageRect.left + previewRect.width / 2 + x * scale,
    y: previewRect.top - stageRect.top + previewRect.height / 2 + y * scale,
    scale,
  };
}

function paintFilledStroke(context, stroke, screenPoints, lineWidth) {
  context.beginPath();
  screenPoints.forEach((point, index) => {
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  });
  context.closePath();
  context.fillStyle = stroke.color;
  context.fill();
  context.strokeStyle = stroke.color;
  context.lineWidth = Math.max(1, lineWidth * 0.5);
  context.stroke();
}

function paintBrushStroke(context, stroke, screenPoints, lineWidth) {
  if (screenPoints.length === 1) {
    const only = screenPoints[0];
    context.beginPath();
    context.arc(only.x, only.y, Math.max(1, (lineWidth * only.p) / 2), 0, Math.PI * 2);
    context.fillStyle = stroke.color;
    context.fill();
    return;
  }
  const edgePoint = (index, side) => {
    const point = screenPoints[index];
    const before = screenPoints[Math.max(0, index - 1)];
    const after = screenPoints[Math.min(screenPoints.length - 1, index + 1)];
    const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    const normalX = (-(after.y - before.y) / length) * ((lineWidth * point.p) / 2);
    const normalY = ((after.x - before.x) / length) * ((lineWidth * point.p) / 2);
    return { x: point.x + side * normalX, y: point.y + side * normalY };
  };
  context.beginPath();
  screenPoints.forEach((unused, index) => {
    const point = edgePoint(index, 1);
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  });
  for (let index = screenPoints.length - 1; index >= 0; index -= 1) {
    const point = edgePoint(index, -1);
    context.lineTo(point.x, point.y);
  }
  context.closePath();
  context.fillStyle = stroke.color;
  context.fill();
}

function paintLineStroke(context, stroke, screenPoints, lineWidth) {
  context.beginPath();
  context.strokeStyle = stroke.color;
  context.lineWidth = lineWidth;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  if (screenPoints.length === 1) {
    context.arc(screenPoints[0].x, screenPoints[0].y, Math.max(0.5, lineWidth / 4), 0, Math.PI * 2);
    context.fillStyle = stroke.color;
    context.fill();
    return;
  }
  context.moveTo(screenPoints[0].x, screenPoints[0].y);
  if (screenPoints.length === 2) {
    context.lineTo(screenPoints[1].x, screenPoints[1].y);
  } else {
    for (let index = 1; index < screenPoints.length - 1; index += 1) {
      const midpointX = (screenPoints[index].x + screenPoints[index + 1].x) / 2;
      const midpointY = (screenPoints[index].y + screenPoints[index + 1].y) / 2;
      context.quadraticCurveTo(screenPoints[index].x, screenPoints[index].y, midpointX, midpointY);
    }
    const last = screenPoints[screenPoints.length - 1];
    context.lineTo(last.x, last.y);
  }
  context.stroke();
}

function paintStroke(context, stroke) {
  if (!stroke || !stroke.points || stroke.points.length === 0) return;
  const screenPoints = stroke.points.map((point) => ({
    ...sceneToStage(point.x, point.y),
    p: point.p || 0.5,
  }));
  const lineWidth = Math.max(1, stroke.width * screenPoints[0].scale);
  context.save();
  if (stroke.tool === 'fill') paintFilledStroke(context, stroke, screenPoints, lineWidth);
  else if (stroke.tool === 'brush') paintBrushStroke(context, stroke, screenPoints, lineWidth);
  else paintLineStroke(context, stroke, screenPoints, lineWidth);
  context.restore();
}

export function createDrawingSurface(drawing, hooks) {
  function repaintSurface() {
    if (!drawing.context || !drawing.surface) return;
    drawing.context.save();
    drawing.context.setTransform(1, 0, 0, 1, 0, 0);
    drawing.context.clearRect(0, 0, drawing.surface.width, drawing.surface.height);
    drawing.context.restore();
    drawing.strokes.forEach((stroke) => paintStroke(drawing.context, stroke));
    if (drawing.inProgress) paintStroke(drawing.context, drawing.inProgress);
  }

  function fitSurfaceToStage() {
    if (!drawing.surface) return;
    const stage = byId('mc-preview-stage');
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    drawing.surface.width = Math.round(rect.width * ratio);
    drawing.surface.height = Math.round(rect.height * ratio);
    drawing.surface.style.width = `${rect.width}px`;
    drawing.surface.style.height = `${rect.height}px`;
    drawing.context = drawing.surface.getContext('2d');
    drawing.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    repaintSurface();
  }

  function eraseAt(scenePoint) {
    const reach = Math.max(12, drawing.width / 2);
    let removedAny = false;
    for (let index = drawing.strokes.length - 1; index >= 0; index -= 1) {
      const stroke = drawing.strokes[index];
      const limit = reach + (stroke.width || 0) / 2;
      if (stroke.points.some((point) => Math.hypot(point.x - scenePoint.x, point.y - scenePoint.y) <= limit)) {
        drawing.redoStack.push(drawing.strokes.splice(index, 1)[0]);
        removedAny = true;
      }
    }
    if (removedAny) {
      hooks.syncHistoryButtons();
      repaintSurface();
    }
  }

  function detachSurface() {
    if (drawing.surface && drawing.surface.parentNode) {
      drawing.surface.parentNode.removeChild(drawing.surface);
    }
    drawing.surface = null;
    drawing.context = null;
    window.removeEventListener('resize', fitSurfaceToStage);
  }

  function attachSurface() {
    detachSurface();
    const stage = byId('mc-preview-stage');
    if (!stage) return;
    drawing.surface = document.createElement('canvas');
    drawing.surface.id = 'mc-drawing-canvas';
    stage.appendChild(drawing.surface);
    fitSurfaceToStage();
    window.addEventListener('resize', fitSurfaceToStage);

    drawing.surface.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      drawing.surface.setPointerCapture(event.pointerId);
      drawing.pointerActive = true;
      const point = pointerToScene(event);
      if (drawing.tool === 'eraser') {
        eraseAt(point);
        return;
      }
      drawing.inProgress = {
        tool: drawing.tool,
        color: drawing.color,
        width: drawing.width,
        smoothing: drawing.smoothing,
        points: [point],
      };
      repaintSurface();
    });

    drawing.surface.addEventListener('pointermove', (event) => {
      if (!drawing.pointerActive) return;
      event.preventDefault();
      event.stopPropagation();
      const point = pointerToScene(event);
      if (drawing.tool === 'eraser') {
        eraseAt(point);
        return;
      }
      if (!drawing.inProgress) return;
      const previous = drawing.inProgress.points[drawing.inProgress.points.length - 1];
      if (previous && Math.hypot(point.x - previous.x, point.y - previous.y) < 1) return;
      drawing.inProgress.points.push(point);
      repaintSurface();
    });

    const finishPointer = (event) => {
      if (!drawing.pointerActive) return;
      drawing.pointerActive = false;
      try { drawing.surface.releasePointerCapture(event.pointerId); } catch { /* capture already released */ }
      if (drawing.tool === 'eraser') {
        drawing.inProgress = null;
        return;
      }
      if (drawing.inProgress && drawing.inProgress.points.length > 0) {
        if (drawing.smoothing > 0 && drawing.inProgress.points.length > 2) {
          drawing.inProgress.points = simplifyPolyline(
            drawing.inProgress.points,
            smoothingTolerance(drawing.smoothing),
          );
        }
        drawing.strokes.push(drawing.inProgress);
        drawing.redoStack = [];
        hooks.syncHistoryButtons();
      }
      drawing.inProgress = null;
      repaintSurface();
    };
    drawing.surface.addEventListener('pointerup', finishPointer);
    drawing.surface.addEventListener('pointercancel', finishPointer);
  }

  return { repaintSurface, attachSurface, detachSurface };
}
