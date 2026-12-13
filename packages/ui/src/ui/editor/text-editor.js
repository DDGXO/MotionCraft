import { registerUiAction } from '../shared/ui-store.js';
import { openTextEditor, closeTextEditor } from './text-editor-panel.js';

registerUiAction('openTextEditor', openTextEditor);
registerUiAction('closeTextEditor', closeTextEditor);

export { closeTextPopups, ensureGoogleFont } from './text-editor-state.js';
export {
  openTextEditor,
  closeTextEditor,
  initTextEditorEvents,
  getActiveTextEditorLayer,
} from './text-editor-panel.js';
