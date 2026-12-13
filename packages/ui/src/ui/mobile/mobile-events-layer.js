import { mcInternal, uiState, registerUiAction, callUiAction, getUiAction, onReady, updateParentButtonState } from '../shared/ui-store.js';
import {
  renderBlendingOpacity,
  renderColorFill,
  renderBorderShadow,
  renderAudioVolume,
  renderMoveTransform,
  renderCameraOptions,
  renderSpeedControl,
  renderEffects,
  renderEffectInspector
} from '../inspector/inspector.js';
import { openLiveShape, closeLiveShape, openEditPoints, closeEditPoints, liveShapeState, applyPointsToLayer, updateEditPointsUI, renderCanvasOverlay } from '../editor/live-shape.js';
import { escapeHtml, generateLayerId } from '../shared/dom-formatting.js';
import { openDrawingMode } from '../editor/drawing.js';
import { openProjectSettings } from '../screens/project-settings.js';
import { openExportSheet } from '../screens/export-sheet.js';
import { openTextEditor, closeTextEditor, initTextEditorEvents, getActiveTextEditorLayer } from '../editor/text-editor.js';
import { setupHomeScreen, checkInitialRoute, updateTabIndicator, loadHomeProjects } from '../screens/home-screen.js';
import { initAnimationCurveEditor, openAnimationCurvePanel, closeAnimationCurvePanel } from '../editor/curve-editor.js';
import { updateDockLayout, initDockSystem } from './mobile-dock.js';
import { closeAddPopup } from './mobile-add-popup.js';
import { createLayerParentPicker } from './mobile-layer-parent.js';
import { createLayerHeader } from './mobile-layer-header.js';
import { createLayerSubpanel } from './mobile-layer-subpanel.js';
import { createLayerKeyboard } from './mobile-layer-keyboard.js';
import { createLayerInspectorGrid } from './mobile-layer-inspector-grid.js';
import { createLayerPointEditor } from './mobile-layer-point-editor.js';

export function bindLayerEvents(shared) {
  const engine = window.__MC_INTERNAL || {};
  const formatTimecodeMs = (...args) => shared.formatTimecodeMsRef.fn(...args);

  let subpanel = null;
  const parentPicker = createLayerParentPicker();
  const header = createLayerHeader(engine, parentPicker.openParentPicker);
  const subpanelFactory = createLayerSubpanel(shared);
  const keyboard = createLayerKeyboard(engine, shared, parentPicker, () => subpanel);
  const inspectorGrid = createLayerInspectorGrid(engine, () => subpanel);
  const pointEditor = createLayerPointEditor();

  subpanel = subpanelFactory.createSubpanel();
  header.bindLayerHeader();
  keyboard.bindKeyboard();
  inspectorGrid.bindInspectorGrid();
  pointEditor.bindShapeBar();
  pointEditor.bindPointEditor();

  registerUiAction('openSubpanel', subpanel.open);
  registerUiAction('closeSubpanel', subpanel.close);
  registerUiAction('formatTimecodeMs', formatTimecodeMs);
  shared.openSubpanelRef.fn = subpanel.open;
  shared.closeSubpanelRef.fn = subpanel.close;
}
