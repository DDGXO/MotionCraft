import { computePathBounds, commandsToPoints } from './live-shape.js';
import { uiState, registerUiAction, callUiAction } from '../shared/ui-store.js';
import {
  rounded, simplifyPolyline, smoothingTolerance, polylineToPathCommands, shiftCommands
} from './drawing-path.js';
import { createDrawingSurface } from './drawing-surface.js';
import { createDrawingControls } from './drawing-controls.js';

const drawing = {
  sourceLayer: null,
  strokes: [],
  redoStack: [],
  tool: 'pen',
  widthIndex: 11,
  width: 12,
  smoothing: 35,
  color: '#2fbf71',
  surface: null,
  context: null,
  inProgress: null,
  pointerActive: false,
  controlsReady: false,
};

const byId = (id) => document.getElementById(id);

function syncHistoryButtons() {
  const undo = byId('mc-btn-draw-undo');
  const redo = byId('mc-btn-draw-redo');
  if (undo) undo.disabled = drawing.strokes.length === 0;
  if (redo) redo.disabled = drawing.redoStack.length === 0;
}

const { repaintSurface, attachSurface, detachSurface } = createDrawingSurface(drawing, {
  syncHistoryButtons
});

const { initDrawingUI } = createDrawingControls(drawing, {
  commitDrawing: () => commitDrawing(),
  closeDrawingMode: (commit) => closeDrawingMode(commit),
  syncHistoryButtons,
  repaintSurface
});

function setDisplay(id, display) {
  const node = byId(id);
  if (node) node.style.display = display;
}

function setOpen(id, open) {
  const node = byId(id);
  if (node) node.classList.toggle('open', open);
}

function openDrawingMode(existingLayer) {
  initDrawingUI();
  drawing.sourceLayer = existingLayer || null;
  drawing.redoStack = [];
  drawing.inProgress = null;
  drawing.strokes = existingLayer && Array.isArray(existingLayer.strokes)
    ? existingLayer.strokes.map((stroke) => ({
      tool: stroke.type || 'pen',
      color: typeof stroke.color === 'string' ? stroke.color : '#2fbf71',
      width: stroke.width || 12,
      smoothing: 35,
      points: (stroke.points || []).map((point) => ({
        x: point[0],
        y: point[1],
        p: point[2] != null ? point[2] : 0.5,
      })),
    }))
    : [];

  ['mc-navbar-default', 'mc-navbar-element', 'mc-navbar-liveshape', 'mc-navbar-editpoints']
    .forEach((id) => setDisplay(id, 'none'));
  setDisplay('mc-navbar-drawing', 'flex');
  setDisplay('mc-timeline-view', 'none');
  setDisplay('mc-element-edit-panel', 'none');
  setOpen('mc-subpanel-container', false);
  setOpen('mc-liveshape-panel', false);
  setOpen('mc-editpoints-panel', false);
  setOpen('mc-drawing-panel', true);

  callUiAction('closeAddPopup');
  attachSurface();
  syncHistoryButtons();
  repaintSurface();
}

function closeDrawingMode(commit) {
  setDisplay('mc-navbar-drawing', 'none');
  setOpen('mc-drawing-panel', false);
  detachSurface();
  if (uiState.currentSelectedLayer) {
    setDisplay('mc-navbar-element', 'flex');
    setDisplay('mc-element-edit-panel', 'flex');
  } else {
    setDisplay('mc-navbar-default', 'flex');
    setDisplay('mc-timeline-view', 'flex');
  }
  drawing.sourceLayer = null;
  drawing.strokes = [];
  drawing.redoStack = [];
  drawing.inProgress = null;
}

function commitDrawing() {
  if (!drawing.strokes || drawing.strokes.length === 0) {
    closeDrawingMode(false);
    return;
  }
  const host = window.__MC_INTERNAL;
  if (!host || !host.activeScene) {
    closeDrawingMode(false);
    return;
  }
  const snapshot = host.sceneSnapshot ? host.sceneSnapshot() : null;

  let commands = [];
  let containsFill = false;
  drawing.strokes.forEach((stroke) => {
    if (!stroke.points || stroke.points.length === 0) return;
    if (stroke.tool === 'fill') containsFill = true;
    const simplified = simplifyPolyline(stroke.points, smoothingTolerance(stroke.smoothing));
    commands = commands.concat(polylineToPathCommands(simplified, stroke.tool === 'fill'));
  });
  if (commands.length === 0) {
    closeDrawingMode(false);
    return;
  }

  const rawBounds = computePathBounds(commands);
  const centeredCommands = shiftCommands(commands, rawBounds.cx, rawBounds.cy);
  const lastStroke = drawing.strokes[drawing.strokes.length - 1];
  const finalColor = lastStroke ? lastStroke.color : drawing.color;
  const finalWidth = lastStroke ? lastStroke.width : drawing.width;
  const layerCount = host.activeScene.layers ? host.activeScene.layers.length : 0;
  const startMs = host.playheadTimeMs || 0;

  const layer = {
    id: `vector_${Date.now().toString(36)}`,
    tag: 'shape',
    shapeType: 'vector',
    label: `Vector Sketch ${layerCount + 1}`,
    startMs,
    endMs: startMs + 3000,
    path: {
      commands: centeredCommands,
      bounds: computePathBounds(centeredCommands),
    },
    points: commandsToPoints(centeredCommands).points,
    strokes: drawing.strokes.map((stroke) => ({
      type: stroke.tool,
      color: stroke.color,
      width: stroke.width,
      points: stroke.points.map((point) => [
        rounded(point.x - rawBounds.cx),
        rounded(point.y - rawBounds.cy),
        point.p != null ? rounded(point.p) : 1,
      ]),
    })),
    pathStroke: {
      enabled: !containsFill,
      size: finalWidth,
      color: finalColor,
      cap: 'round',
      direction: 'centered',
    },
    fillKind: containsFill ? 'color' : 'none',
    fillColor: finalColor,
    color: finalColor,
    transform: {
      location: { value: [Math.round(rawBounds.cx), Math.round(rawBounds.cy), 0], keyframes: [] },
      scale: { value: [100, 100], keyframes: [] },
      rotation: { value: [0], keyframes: [] },
      opacity: { value: [1], keyframes: [] },
    },
    effects: [],
  };

  if (host.activeScene.layers) {
    host.activeScene.layers.push(layer);
    if (snapshot && host.pushUndo) host.pushUndo(snapshot);
    host.isDirty = true;
    if (host.renderTimeline) host.renderTimeline();
    if (host.selectLayer) host.selectLayer(layer);
    if (host.renderEngine) host.renderEngine.renderAt(host.playheadTimeMs);
  }
  uiState.currentSelectedLayer = layer;
  closeDrawingMode(true);
  if (typeof window.mcOnLayerSelected === 'function') window.mcOnLayerSelected(layer);
}

window.openDrawingMode = openDrawingMode;
if (window.__MC_INTERNAL) window.__MC_INTERNAL.openDrawingMode = openDrawingMode;

registerUiAction('openDrawingMode', openDrawingMode);
export { initDrawingUI, openDrawingMode, closeDrawingMode };
