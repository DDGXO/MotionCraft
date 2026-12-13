import { uiState } from '../shared/ui-store.js';
import {
  renderBlendingOpacity,
  renderColorFill,
  renderBorderShadow,
  renderAudioVolume,
  renderMoveTransform,
  renderCameraOptions,
  renderSpeedControl,
  renderEffects,
  renderObject3dOptions
} from '../inspector/inspector.js';
import { openLiveShape, openEditPoints } from '../editor/live-shape.js';
import { openTextEditor } from '../editor/text-editor.js';
import { on } from './mobile-events-dom.js';

export function createLayerInspectorGrid(engine, getSubpanel) {
  const selected = () => uiState.currentSelectedLayer;

  function bindInspectorGrid() {
    const subpanel = getSubpanel();
    const panels = [
      ['mc-btn-speed', 'Layer Timing', renderSpeedControl],
      ['mc-btn-audio', 'Audio Levels', renderAudioVolume],
      ['mc-btn-bordershadow', 'Outline & Shadow', renderBorderShadow],
      ['mc-btn-movetransform', 'Transform', renderMoveTransform],
      ['mc-btn-effects', 'Effects', renderEffects],
      ['mc-btn-colorfill', 'Fill Style', renderColorFill],
      ['mc-btn-blendopacity', 'Blend & Transparency', renderBlendingOpacity],
    ];
    for (const [id, title, render] of panels) {
      on(id, 'click', () => subpanel.open(title, render));
    }

    document.addEventListener('click', (event) => {
      const button = event.target.closest?.('#mc-btn-trim-left, #mc-btn-split, #mc-btn-trim-right');
      if (!button) return;
      if (button.id === 'mc-btn-trim-left') engine.trimLayerSide?.('l', selected());
      else if (button.id === 'mc-btn-split') engine.splitLayersAtPlayhead?.(selected());
      else engine.trimLayerSide?.('r', selected());
    });

    on('mc-btn-camera', 'click', () => {
      if (selected()) subpanel.open('Camera Controls', renderCameraOptions);
    });

    on('mc-btn-editcontext', 'click', () => {
      const layer = selected();
      if (!layer) return;
      if (layer.tag === 'object3d' || layer.tag === 'light') subpanel.open('3D (experimental)', renderObject3dOptions);
      else if (layer.tag === 'camera') subpanel.open('Camera Controls', renderCameraOptions);
      else if (engine.isGroup?.(layer)) engine.enterGroup?.(layer);
      else if (layer.tag === 'text') openTextEditor(layer);
      else if (layer.tag === 'drawing') window.openDrawingMode?.(layer);
      else if (layer.path || layer.points) openEditPoints(layer);
      else openLiveShape(layer);
    });
  }

  return { bindInspectorGrid };
}
