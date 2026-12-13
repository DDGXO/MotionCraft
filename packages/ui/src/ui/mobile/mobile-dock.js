import { uiState, registerUiAction, isDockMode } from '../shared/ui-store.js';
import { closeLiveShape, closeEditPoints } from '../editor/live-shape.js';
import { previousOnLayerSelected } from '../inspector/inspector-effects.js';

const DOCK_WIDTH_STORAGE_KEY = 'mc_dock_inspector_width';
const MINIMUM_DOCK_WIDTH = 260;
const MAXIMUM_SAVED_DOCK_WIDTH = 850;
const DOCK_BREAKPOINT = 768;

function elementById(elementId) {
  return document.getElementById(elementId);
}

function setDisplay(element, displayValue) {
  if (element) element.style.display = displayValue;
}

function collectDockElements() {
  return {
    bottomContainer: elementById('mc-bottom-container'),
    timelineView: elementById('mc-timeline-view'),
    elementPanel: elementById('mc-element-edit-panel'),
    subpanel: elementById('mc-subpanel-container'),
    emptyState: elementById('mc-dock-empty-state'),
    tabTitle: elementById('mc-dock-tab-title'),
    subpanelBadge: elementById('mc-dock-subpanel-badge'),
    backButton: elementById('mc-dock-btn-back'),
    closeButton: elementById('mc-dock-btn-close'),
  };
}

function hasOpenOverlayPanel(elements) {
  const liveShapeOpen = elementById('mc-liveshape-panel')?.classList.contains('open');
  const editPointsOpen = elementById('mc-editpoints-panel')?.classList.contains('open');
  const drawingOpen = elementById('mc-drawing-panel')?.style.display === 'flex';
  const subpanelOpen = elements.subpanel?.classList.contains('open');
  return Boolean(subpanelOpen || liveShapeOpen || editPointsOpen || drawingOpen);
}

function showSelectedLayerInDock(elements, selectedLayer) {
  setDisplay(elements.emptyState, 'none');
  setDisplay(elements.closeButton, 'flex');
  if (elements.tabTitle) {
    elements.tabTitle.textContent = selectedLayer.label || selectedLayer.id || 'Layer';
  }
  if (hasOpenOverlayPanel(elements)) {
    setDisplay(elements.elementPanel, 'none');
    setDisplay(elements.backButton, 'flex');
  } else {
    setDisplay(elements.elementPanel, 'flex');
    setDisplay(elements.backButton, 'none');
    setDisplay(elements.subpanelBadge, 'none');
  }
}

function showEmptyDock(elements) {
  setDisplay(elements.emptyState, 'flex');
  setDisplay(elements.elementPanel, 'none');
  setDisplay(elements.backButton, 'none');
  setDisplay(elements.closeButton, 'none');
  setDisplay(elements.subpanelBadge, 'none');
  if (elements.tabTitle) elements.tabTitle.textContent = 'Inspector';
}

function hideDockChrome(elements) {
  setDisplay(elements.emptyState, 'none');
  setDisplay(elements.backButton, 'none');
  setDisplay(elements.closeButton, 'none');
  setDisplay(elements.subpanelBadge, 'none');
}

function updateDockLayout() {
  const elements = collectDockElements();
  if (!elements.bottomContainer) return;

  if (!isDockMode()) {
    elements.bottomContainer.classList.remove('mc-dock-active');
    hideDockChrome(elements);
    return;
  }

  elements.bottomContainer.classList.add('mc-dock-active');
  setDisplay(elements.timelineView, 'flex');
  const selectedLayer = uiState.currentSelectedLayer;
  if (selectedLayer) showSelectedLayerInDock(elements, selectedLayer);
  else showEmptyDock(elements);
}

function handleDockBack() {
  window.closeSubpanel?.();
  if (typeof closeLiveShape === 'function') closeLiveShape();
  if (typeof closeEditPoints === 'function') closeEditPoints();
  updateDockLayout();
}

function handleDockClose() {
  const internalApi = window.__MC_INTERNAL || {};
  internalApi.deselectLayer?.();
  uiState.currentSelectedLayer = null;
  if (typeof previousOnLayerSelected === 'function') previousOnLayerSelected(null);
  setDisplay(elementById('mc-navbar-default'), 'flex');
  setDisplay(elementById('mc-navbar-element'), 'none');
  updateDockLayout();
}

function applyDockWidth(inspectorPanel, bottomContainer, widthInPixels) {
  inspectorPanel.style.width = `${widthInPixels}px`;
  bottomContainer.style.setProperty('--mc-dock-width', `${widthInPixels}px`);
}

function restoreSavedDockWidth(inspectorPanel, bottomContainer) {
  const savedWidth = parseInt(localStorage.getItem(DOCK_WIDTH_STORAGE_KEY), 10);
  if (savedWidth >= MINIMUM_DOCK_WIDTH && savedWidth <= MAXIMUM_SAVED_DOCK_WIDTH) {
    applyDockWidth(inspectorPanel, bottomContainer, savedWidth);
  }
}

function clampDockWidth(requestedWidth, containerWidth) {
  const widestAllowed = Math.min(containerWidth - 300, Math.floor(containerWidth * 0.65));
  return Math.max(MINIMUM_DOCK_WIDTH, Math.min(widestAllowed, requestedWidth));
}

function wireDockSplitter(splitter, bottomContainer, inspectorPanel) {
  restoreSavedDockWidth(inspectorPanel, bottomContainer);

  const dragSession = { active: false, pointerStartX: 0, widthAtStart: 0 };

  splitter.addEventListener('pointerdown', (event) => {
    if (window.innerWidth < DOCK_BREAKPOINT) return;
    dragSession.active = true;
    dragSession.pointerStartX = event.clientX;
    dragSession.widthAtStart = inspectorPanel.offsetWidth;
    splitter.classList.add('dragging');
    try {
      splitter.setPointerCapture(event.pointerId);
    } catch {
      dragSession.captureFailed = true;
    }
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    event.preventDefault();
  });

  splitter.addEventListener('pointermove', (event) => {
    if (!dragSession.active) return;
    const draggedDistance = dragSession.pointerStartX - event.clientX;
    const nextWidth = clampDockWidth(
      dragSession.widthAtStart + draggedDistance,
      bottomContainer.offsetWidth,
    );
    applyDockWidth(inspectorPanel, bottomContainer, nextWidth);
  });

  function finishDrag(event) {
    if (!dragSession.active) return;
    dragSession.active = false;
    splitter.classList.remove('dragging');
    try {
      splitter.releasePointerCapture(event.pointerId);
    } catch {
      dragSession.captureFailed = true;
    }
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    localStorage.setItem(DOCK_WIDTH_STORAGE_KEY, inspectorPanel.offsetWidth);
    const internalApi = window.__MC_INTERNAL || {};
    internalApi.fitCanvas?.();
  }

  splitter.addEventListener('pointerup', finishDrag);
  splitter.addEventListener('pointercancel', finishDrag);
}

function initDockSystem() {
  const splitter = elementById('mc-dock-splitter');
  const bottomContainer = elementById('mc-bottom-container');
  const inspectorPanel = elementById('mc-dock-inspector');

  elementById('mc-dock-btn-back')?.addEventListener('click', handleDockBack);
  elementById('mc-dock-btn-close')?.addEventListener('click', handleDockClose);

  if (splitter && bottomContainer && inspectorPanel) {
    wireDockSplitter(splitter, bottomContainer, inspectorPanel);
  }

  window.addEventListener('resize', updateDockLayout);
  updateDockLayout();
}

registerUiAction('updateDockLayout', updateDockLayout);

export { isDockMode, updateDockLayout, initDockSystem };
