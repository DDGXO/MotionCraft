import { mcInternal, uiState, registerUiAction, callUiAction, getUiAction } from '../shared/ui-store.js';
import { ASPECT_RESOLUTIONS, activeScene, applyCanvasReconfiguration } from './project-settings-model.js';
import { openProjectSettings } from './project-settings-sheet.js';

function exposeDimension(host, property, sceneField, exportField) {
  if (Object.getOwnPropertyDescriptor(host, property)) return;
  Object.defineProperty(host, property, {
    configurable: true,
    get() {
      return activeScene()?.[sceneField] || document.getElementById('view')?.[sceneField] || 0;
    },
    set(value) {
      const scene = activeScene();
      if (!scene) return;
      scene[sceneField] = Math.round(value);
      scene[exportField] = Math.round(value);
    },
  });
}

if (typeof window !== 'undefined' && window.__MC_INTERNAL) {
  window.__MC_INTERNAL.openProjectSettings = openProjectSettings;
  window.__MC_INTERNAL.applyCanvasReconfiguration = applyCanvasReconfiguration;
  exposeDimension(window.__MC_INTERNAL, 'canvasWidth', 'width', 'outputWidth');
  exposeDimension(window.__MC_INTERNAL, 'canvasHeight', 'height', 'outputHeight');
}

registerUiAction('openProjectSettings', openProjectSettings);
export { ASPECT_RESOLUTIONS, applyCanvasReconfiguration, openProjectSettings };
