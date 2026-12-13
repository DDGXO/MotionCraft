import { onReady } from '../shared/ui-store.js';
import { setupDom } from './mobile-dom.js';
import { addTextLayer } from './mobile-add-popup.js';
import { bindPlaybarEvents } from './mobile-events-playbar.js';
import { bindLayerEvents } from './mobile-events-layer.js';
import {
  openLiveShape,
  closeLiveShape,
  openEditPoints,
  closeEditPoints,
} from '../editor/live-shape.js';
import {
  openTextEditor,
  closeTextEditor,
  initTextEditorEvents,
} from '../editor/text-editor.js';
import { setupHomeScreen, checkInitialRoute } from '../screens/home-screen.js';
import {
  openAnimationCurvePanel,
  closeAnimationCurvePanel,
} from '../editor/curve-editor.js';
import { initLayerSelectionHook } from '../inspector/inspector-effects.js';

const nativeGetElementById = document.getElementById.bind(document);

const ELEMENT_ID_ALIASES = {
  buttonEditCamera: () => nativeGetElementById('mc-btn-camera'),
  addCameraObject: () =>
    nativeGetElementById('addCameraObject') ||
    nativeGetElementById('mc-add-camera-btn'),
};

document.getElementById = function getElementByIdWithAliases(elementId) {
  const resolveAlias = ELEMENT_ID_ALIASES[elementId];
  return resolveAlias ? resolveAlias() : nativeGetElementById(elementId);
};

function createPanelBridge() {
  const bridge = {
    openSubpanelRef: { fn: () => {} },
    closeSubpanelRef: { fn: () => {} },
    formatTimecodeMsRef: { fn: () => '00:00.00' },
  };
  bridge.openSubpanel = (...args) => bridge.openSubpanelRef.fn(...args);
  bridge.closeSubpanel = (...args) => bridge.closeSubpanelRef.fn(...args);
  return bridge;
}

function bindShellEvents() {
  const panelBridge = createPanelBridge();
  bindPlaybarEvents(panelBridge);
  bindLayerEvents(panelBridge);
}

function publishWindowHandlers() {
  Object.assign(window, {
    openAnimationCurvePanel: openAnimationCurvePanel,
    closeAnimationCurvePanel: closeAnimationCurvePanel,
    openLiveShape: openLiveShape,
    closeLiveShape: closeLiveShape,
    openEditPoints: openEditPoints,
    closeEditPoints: closeEditPoints,
    openTextEditor: openTextEditor,
    closeTextEditor: closeTextEditor,
    addTextLayer: addTextLayer,
  });
}

export function initMobileUi() {
  initLayerSelectionHook();
  onReady(() => {
    setupDom();
    setupHomeScreen();
    bindShellEvents();
    initTextEditorEvents();
    checkInitialRoute();
  });
  publishWindowHandlers();
  window.addEventListener('popstate', checkInitialRoute);
}
