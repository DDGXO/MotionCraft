import { mcInternal, uiState } from '../shared/ui-store.js';
import { commandsToPoints, defaultPointsForLayer } from './edit-points-path.js';
import { session, byId, refreshDock, redrawPreview, applyPointsToLayer } from './edit-points-state.js';
import {
  initEditPointsCanvasOverlay,
  removeEditPointsCanvasOverlay,
  renderCanvasOverlay,
} from './edit-points-overlay.js';

function showOnlyPointEditorChrome() {
  const display = (id, value) => { const node = byId(id); if (node) node.style.display = value; };
  const open = (id, value) => { const node = byId(id); if (node) node.classList.toggle('open', value); };
  display('mc-navbar-default', 'none');
  display('mc-navbar-element', 'none');
  display('mc-navbar-liveshape', 'none');
  display('mc-navbar-editpoints', 'flex');
  display('mc-element-edit-panel', 'none');
  open('mc-subpanel-container', false);
  open('mc-liveshape-panel', false);
  open('mc-editpoints-panel', true);
}

export function openEditPoints(layer) {
  if (!layer) return;
  session.layer = layer;
  session.snapshotBefore = mcInternal.sceneSnapshot ? mcInternal.sceneSnapshot() : null;
  if (layer.path && layer.path.commands && layer.path.commands.length) {
    const decoded = commandsToPoints(layer.path.commands);
    session.anchors = decoded.points;
    session.closed = decoded.isClosed;
  } else {
    const generated = defaultPointsForLayer(layer);
    session.anchors = generated.points;
    session.closed = generated.isClosed;
    applyPointsToLayer();
  }
  session.selectedIndex = 0;
  session.keyframeMode = false;
  showOnlyPointEditorChrome();
  updateEditPointsUI();
  initEditPointsCanvasOverlay();
  refreshDock();
}

export function closeEditPoints(commit) {
  if (!session.layer) return;
  const navigation = byId('mc-navbar-editpoints');
  const elementNavigation = byId('mc-navbar-element');
  const panel = byId('mc-editpoints-panel');
  const elementPanel = byId('mc-element-edit-panel');
  if (navigation) navigation.style.display = 'none';
  if (panel) panel.classList.remove('open');
  if (uiState.currentSelectedLayer && elementNavigation) elementNavigation.style.display = 'flex';
  if (uiState.currentSelectedLayer && elementPanel) elementPanel.style.display = 'flex';
  removeEditPointsCanvasOverlay();

  if (commit) {
    applyPointsToLayer();
    if (session.snapshotBefore && mcInternal.pushUndo) mcInternal.pushUndo(session.snapshotBefore);
    if (mcInternal.scheduleProjectSave) mcInternal.scheduleProjectSave();
    mcInternal.isDirty = true;
    redrawPreview();
  }
  session.layer = null;
  session.snapshotBefore = null;
  session.anchors = [];
  refreshDock();
}

export function updateEditPointsUI() {
  const selected = session.anchors[session.selectedIndex];
  const openCloseIcon = byId('mc-ep-img-openclose');
  const curveIcon = byId('mc-ep-img-curvetype');
  const addRemoveIcon = byId('mc-ep-img-adddelpoint');
  const summary = byId('mc-ep-contour-info');
  const strip = byId('mc-ep-outline-scroller');

  if (openCloseIcon) {
    openCloseIcon.src = session.closed ? './icons/icon-110.svg' : './icons/icon-111.svg';
  }
  if (curveIcon && selected) {
    curveIcon.src = selected.type === 'curved'
      ? './icons/icon-162.svg'
      : './icons/icon-163.svg';
  }
  if (addRemoveIcon) {
    addRemoveIcon.src = session.anchors.length > 3
      ? './icons/icon-051.svg'
      : './icons/icon-012.svg';
  }
  if (summary) summary.textContent = `Point ${session.selectedIndex + 1} / ${session.anchors.length}`;
  if (!strip) return;

  strip.innerHTML = '';
  session.anchors.forEach((anchor, index) => {
    const chip = document.createElement('div');
    chip.className = `mc-ep-point-node${index === session.selectedIndex ? ' active' : ''}`;
    chip.textContent = String(index + 1);
    chip.addEventListener('click', () => {
      session.selectedIndex = index;
      updateEditPointsUI();
      renderCanvasOverlay();
    });
    strip.appendChild(chip);
    if (index === session.selectedIndex) {
      chip.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
}
