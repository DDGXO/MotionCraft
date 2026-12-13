import { mcInternal, uiState, registerUiAction, isDockMode } from '../shared/ui-store.js';
import { editor, elementById, refreshDock } from './curve-editor-model.js';
import { syncPanel } from './curve-editor-canvas.js';
import { createCurveEditorControls } from './curve-editor-controls.js';

const { initAnimationCurveEditor } = createCurveEditorControls({
  closeAnimationCurvePanel: () => closeAnimationCurvePanel()
});

function openAnimationCurvePanel(options = {}) {
  editor.property = options.prop || 'loc';
  editor.layer = options.layer || uiState.currentSelectedLayer
    || (mcInternal.currentLayer && mcInternal.currentLayer()) || null;
  editor.channel = options.channel || null;
  editor.returnHandler = options.onBack || null;

  const panel = elementById('mc-animcurve-panel');
  if (!panel) return;
  const hide = (id) => { const node = elementById(id); if (node) node.style.display = 'none'; };
  const collapse = (id) => { const node = elementById(id); if (node) node.classList.remove('open'); };
  hide('mc-element-edit-panel');
  collapse('mc-subpanel-container');
  collapse('mc-liveshape-panel');
  collapse('mc-editpoints-panel');
  hide('mc-drawing-panel');
  const timeline = elementById('mc-timeline-view');
  if (timeline) timeline.style.display = isDockMode() ? 'flex' : 'none';

  const root = elementById('mc-mobile-root');
  panel.classList.toggle('mc-curve-floating', !(root && root.offsetWidth <= 920));
  panel.classList.add('open');
  syncPanel();
  refreshDock();
  setTimeout(syncPanel, 30);
}

function closeAnimationCurvePanel() {
  const panel = elementById('mc-animcurve-panel');
  if (panel) panel.classList.remove('open', 'mc-curve-floating');
  if (typeof editor.returnHandler === 'function') {
    const handler = editor.returnHandler;
    editor.returnHandler = null;
    handler();
    refreshDock();
    return;
  }
  const elementPanel = elementById('mc-element-edit-panel');
  const timeline = elementById('mc-timeline-view');
  if (uiState.currentSelectedLayer && elementPanel) elementPanel.style.display = 'flex';
  else if (timeline) timeline.style.display = 'flex';
  refreshDock();
}

registerUiAction('openAnimationCurvePanel', openAnimationCurvePanel);
registerUiAction('closeAnimationCurvePanel', closeAnimationCurvePanel);
export { initAnimationCurveEditor, openAnimationCurvePanel, closeAnimationCurvePanel };
