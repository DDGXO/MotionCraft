import { uiState } from '../shared/ui-store.js';
import { closeLiveShape, closeEditPoints, liveShapeState } from '../editor/live-shape.js';
import { closeTextEditor, getActiveTextEditorLayer } from '../editor/text-editor.js';
import { closeAddPopup } from './mobile-add-popup.js';
import { byId } from './mobile-events-dom.js';

export function createLayerKeyboard(engine, shared, parentPicker, getSubpanel) {
  const { closeCopyPastePopup } = shared;
  const selected = () => uiState.currentSelectedLayer;

  function handleEscape() {
    if (shared.getActiveCopyPastePopup()) {
      closeCopyPastePopup();
      return;
    }
    if (parentPicker.hasParentPopup()) {
      parentPicker.dismissParentPopup();
      return;
    }
    if (liveShapeState.activeLiveShapeLayer) {
      closeLiveShape(true);
      return;
    }
    if (liveShapeState.activeEditPointsLayer) {
      closeEditPoints(true);
      return;
    }
    if (getActiveTextEditorLayer()) {
      closeTextEditor(true);
      return;
    }
    const subpanel = getSubpanel();
    if (subpanel.container?.classList.contains('open')) {
      subpanel.close();
      return;
    }
    if (uiState.isAddPopupOpen) {
      closeAddPopup();
      return;
    }
    const effectSheet = byId('mc-effect-picker-sheet');
    if (effectSheet) {
      effectSheet.remove();
      return;
    }
    if (typeof window.closeMoveTransform === 'function') window.closeMoveTransform();
    engine.deselectLayer?.();
    uiState.currentSelectedLayer = null;
  }

  function deleteSelectedFromKeyboard(event) {
    const debugId = engine.renderEngine?.debugSelectedLayerId;
    const target = selected()
      || (debugId && engine.activeScene?.layers?.find((layer) => layer.id === debugId));
    if (!target || !engine.removeLayer) return;
    event.preventDefault();
    engine.removeLayer(target);
    engine.deselectLayer?.();
    uiState.currentSelectedLayer = null;
  }

  function bindKeyboard() {
    window.addEventListener('keydown', (event) => {
      const active = document.activeElement;
      const tag = active?.tagName.toLowerCase() || '';
      const editingText = tag === 'input' || tag === 'textarea' || Boolean(active?.isContentEditable);

      if (event.key === 'Escape') {
        if (editingText) active.blur();
        else handleEscape();
        return;
      }
      if ((event.key === 'Backspace' || event.key === 'Delete') && !editingText) {
        deleteSelectedFromKeyboard(event);
      }
    });
  }

  return { bindKeyboard };
}
