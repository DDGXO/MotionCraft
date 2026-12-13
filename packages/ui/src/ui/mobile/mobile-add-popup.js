import { escapeHtml, generateLayerId } from '../shared/dom-formatting.js';
import { mcInternal, uiState, registerUiAction } from '../shared/ui-store.js';
import { openTextEditor } from '../editor/text-editor.js';
import { openDrawingMode } from '../editor/drawing.js';
import { openAddPopup, closeAddPopup } from './mobile-add-shared.js';
import { renderAddShapes, renderAddObjects, addShapeLayer, addTextLayer } from './mobile-add-basic.js';
import { addAudioLayer } from './mobile-add-audio-synth.js';
import { renderAddMedia } from './mobile-add-media.js';
import { renderAddAudio } from './mobile-add-audio-list.js';

registerUiAction('addTextLayer', addTextLayer);
registerUiAction('closeAddPopup', closeAddPopup);

export {
  renderAddShapes, renderAddObjects, addShapeLayer, addTextLayer, addAudioLayer,
  renderAddMedia, renderAddAudio, openAddPopup, closeAddPopup
};
