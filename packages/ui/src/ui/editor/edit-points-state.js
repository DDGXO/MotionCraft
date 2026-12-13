import { mcInternal, callUiAction, getUiAction } from '../shared/ui-store.js';
import { computePathBounds, pointsToCommands } from './edit-points-path.js';

export const session = {
  layer: null,
  snapshotBefore: null,
  anchors: [],
  closed: true,
  selectedIndex: 0,
  keyframeMode: false,
  overlay: null,
};

export const byId = (id) => document.getElementById(id);

export function refreshDock() {
  if (typeof getUiAction('updateDockLayout') === 'function') callUiAction('updateDockLayout');
}

export function redrawPreview() {
  if (mcInternal.renderEngine && mcInternal.renderEngine.renderAt) {
    mcInternal.renderEngine.renderAt(mcInternal.playheadTimeMs);
  }
}

export function applyPointsToLayer() {
  if (!session.layer || session.anchors.length === 0) return;
  const commands = pointsToCommands(session.anchors, session.closed);
  session.layer.path = { commands, bounds: computePathBounds(commands) };
  session.layer.tag = 'shape';
  if (!Array.isArray(session.layer.effects)) session.layer.effects = [];
  if (!session.layer.fillKind) session.layer.fillKind = 'color';
  if (!session.layer.fillColor) session.layer.fillColor = [0, 1, 0.66, 1];
  delete session.layer.mt;
  delete session.layer.cachedLayerSize;
  delete session.layer.cachedSizeFrame;
  mcInternal.isDirty = true;
  redrawPreview();
}

export const editPointsState = {
  get activeEditPointsLayer() { return session.layer; },
  set activeEditPointsLayer(value) { session.layer = value; },
  get editPoints() { return session.anchors; },
  set editPoints(value) { session.anchors = value; },
  get isEditPathClosed() { return session.closed; },
  set isEditPathClosed(value) { session.closed = value; },
  get activeEditPointIndex() { return session.selectedIndex; },
  set activeEditPointIndex(value) { session.selectedIndex = value; },
  get isEditPointsKeyframeMode() { return session.keyframeMode; },
  set isEditPointsKeyframeMode(value) { session.keyframeMode = value; },
};
