import { mcInternal, uiState, registerUiAction, callUiAction, getUiAction } from '../shared/ui-store.js';
import { createValueSpinner, createRotateView } from './live-shape-widgets.js';
import {
  editPointsState, computePathBounds, commandsToPoints,
  openEditPoints, closeEditPoints, applyPointsToLayer, updateEditPointsUI,
  removeEditPointsCanvasOverlay, renderCanvasOverlay
} from './edit-points.js';
import { shapeDefinition } from './live-shape-definitions.js';
import { refreshCanvas } from './live-shape-params.js';
import { createLiveShapeSettings } from './live-shape-settings.js';

const editor = {
  layer: null,
  snapshotBefore: null,
  lockRatio: true,
  fromCenter: true,
  selectedParam: null,
  selectedAxis: 'x'
};

const byId = (id) => document.getElementById(id);

function refreshDock() {
  if (typeof getUiAction('updateDockLayout') === 'function') callUiAction('updateDockLayout');
}

function log(message) {
  if (mcInternal.appendLogMessage) mcInternal.appendLogMessage(message);
}

function markChanged() {
  if (editor.snapshotBefore && mcInternal.pushUndo) {
    mcInternal.pushUndo(editor.snapshotBefore);
    editor.snapshotBefore = null;
  }
  if (mcInternal.scheduleProjectSave) mcInternal.scheduleProjectSave();
}

const { renderLiveShapeSettings } = createLiveShapeSettings({
  editor,
  closeLiveShape: (commit) => closeLiveShape(commit),
  markChanged,
  log
});

function setDisplay(element, display) {
  if (element) element.style.display = display;
}

function bindToggleButton(button, image, enabled, onFlip) {
  if (!button) return;
  button.classList.toggle('active', enabled);
  button.onclick = () => {
    const next = onFlip();
    button.classList.toggle('active', next);
    if (image) image(next);
  };
}

function openLiveShape(layer) {
  if (!layer) return;
  editor.layer = layer;
  editor.snapshotBefore = mcInternal.sceneSnapshot ? mcInternal.sceneSnapshot() : null;

  setDisplay(byId('mc-navbar-default'), 'none');
  setDisplay(byId('mc-navbar-element'), 'none');
  setDisplay(byId('mc-navbar-editpoints'), 'none');
  setDisplay(byId('mc-navbar-liveshape'), 'flex');
  setDisplay(byId('mc-element-edit-panel'), 'none');

  const subpanel = byId('mc-subpanel-container');
  if (subpanel) subpanel.classList.remove('open');
  const pointsPanel = byId('mc-editpoints-panel');
  if (pointsPanel) pointsPanel.classList.remove('open');
  const shapePanel = byId('mc-liveshape-panel');
  if (shapePanel) shapePanel.classList.add('open');

  const definition = shapeDefinition(layer);
  const title = byId('mc-liveshape-title');
  if (title) title.textContent = definition.title || 'Shape Settings';

  const offersSize = definition.settings.some((param) => param.kind === 'vector2' && (param.key === 'dimensions' || param.valueKind === 'dimensions'));

  const ratioButton = byId('mc-btn-liveshape-aspect');
  const ratioImage = byId('mc-img-liveshape-aspect');
  const paintRatio = (locked) => {
    if (ratioImage) ratioImage.src = locked ? './icons/icon-135.svg' : './icons/icon-136.svg';
  };
  setDisplay(ratioButton, offersSize ? 'flex' : 'none');
  paintRatio(editor.lockRatio);
  bindToggleButton(ratioButton, paintRatio, editor.lockRatio, () => {
    editor.lockRatio = !editor.lockRatio;
    log(editor.lockRatio ? '[SHAPE] Lock Aspect Ratio Active' : '[SHAPE] Lock Aspect Ratio Inactive');
    return editor.lockRatio;
  });

  const centerButton = byId('mc-btn-liveshape-center');
  setDisplay(centerButton, offersSize ? 'flex' : 'none');
  bindToggleButton(centerButton, null, editor.fromCenter, () => {
    editor.fromCenter = !editor.fromCenter;
    log(editor.fromCenter ? '[SHAPE] Resize from Center' : '[SHAPE] Free Resize');
    return editor.fromCenter;
  });

  const backButton = byId('mc-btn-liveshape-back');
  if (backButton) backButton.onclick = () => closeLiveShape(true);

  renderLiveShapeSettings(byId('mc-liveshape-list'), layer);
  refreshDock();
}

function closeLiveShape(commit) {
  if (!editor.layer) return;

  setDisplay(byId('mc-navbar-liveshape'), 'none');
  const shapePanel = byId('mc-liveshape-panel');
  if (shapePanel) shapePanel.classList.remove('open');
  if (uiState.currentSelectedLayer) {
    setDisplay(byId('mc-navbar-element'), 'flex');
    setDisplay(byId('mc-element-edit-panel'), 'flex');
  }

  if (commit) {
    if (editor.snapshotBefore && mcInternal.pushUndo) mcInternal.pushUndo(editor.snapshotBefore);
    if (mcInternal.scheduleProjectSave) mcInternal.scheduleProjectSave();
    refreshCanvas();
  }

  editor.layer = null;
  editor.snapshotBefore = null;
  editor.selectedParam = null;
  refreshDock();
}

export const liveShapeState = {
  get activeLiveShapeLayer() { return editor.layer; },
  set activeLiveShapeLayer(value) { editor.layer = value; },
  get isShapeRatioLocked() { return editor.lockRatio; },
  set isShapeRatioLocked(value) { editor.lockRatio = value; },
  get isShapeFromCenter() { return editor.fromCenter; },
  set isShapeFromCenter(value) { editor.fromCenter = value; },
  get activeEditPointsLayer() { return editPointsState.activeEditPointsLayer; },
  set activeEditPointsLayer(value) { editPointsState.activeEditPointsLayer = value; },
  get editPoints() { return editPointsState.editPoints; },
  set editPoints(value) { editPointsState.editPoints = value; },
  get isEditPathClosed() { return editPointsState.isEditPathClosed; },
  set isEditPathClosed(value) { editPointsState.isEditPathClosed = value; },
  get activeEditPointIndex() { return editPointsState.activeEditPointIndex; },
  set activeEditPointIndex(value) { editPointsState.activeEditPointIndex = value; },
  get isEditPointsKeyframeMode() { return editPointsState.isEditPointsKeyframeMode; },
  set isEditPointsKeyframeMode(value) { editPointsState.isEditPointsKeyframeMode = value; }
};

registerUiAction('openLiveShape', openLiveShape);
registerUiAction('closeLiveShape', closeLiveShape);

export {
  openLiveShape, closeLiveShape, openEditPoints, closeEditPoints, renderLiveShapeSettings,
  computePathBounds, commandsToPoints, createValueSpinner, createRotateView,
  removeEditPointsCanvasOverlay, applyPointsToLayer, updateEditPointsUI, renderCanvasOverlay
};
