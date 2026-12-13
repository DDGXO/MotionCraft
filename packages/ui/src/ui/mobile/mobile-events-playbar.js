import { mcInternal, uiState, registerUiAction, callUiAction } from '../shared/ui-store.js';
import { escapeHtml } from '../shared/dom-formatting.js';
import { updateDockLayout, isDockMode } from './mobile-dock.js';
import { renderAddShapes, renderAddObjects, renderAddMedia, renderAddAudio, openAddPopup, closeAddPopup } from './mobile-add-popup.js';
import { openDrawingMode } from '../editor/drawing.js';
import { openProjectSettings } from '../screens/project-settings.js';
import { openExportSheet } from '../screens/export-sheet.js';
import { openTextEditor } from '../editor/text-editor.js';
import { loadHomeProjects, updateTabIndicator } from '../screens/home-screen.js';
import { createPlaybarTransport } from './mobile-playbar-transport.js';
import { createPlaybarCopyPaste } from './mobile-playbar-copypaste.js';
import { createPlaybarPreview } from './mobile-playbar-preview.js';
import { createPlaybarMultiSelect } from './mobile-playbar-multiselect.js';
import { createPlaybarAddProject } from './mobile-playbar-add-project.js';

export function bindPlaybarEvents(shared) {
  const { formatTimecodeMsRef } = shared;
  const engine = window.__MC_INTERNAL || {};
  const sceneLayers = () => engine.activeScene?.layers || [];

  const transport = createPlaybarTransport(engine, sceneLayers);
  const copyPaste = createPlaybarCopyPaste(engine, sceneLayers);
  const preview = createPlaybarPreview(engine, sceneLayers);
  const multiSelect = createPlaybarMultiSelect(engine);
  const addProject = createPlaybarAddProject(engine);

  transport.bindTransport();
  transport.startLevelMeter();
  copyPaste.bindCopyPaste();
  preview.bindPreviewModes();
  transport.bindTimeDisplays();
  multiSelect.bindMultiSelect();
  addProject.bindAddPopup();
  addProject.bindProjectHeader();

  formatTimecodeMsRef.fn = transport.formatTimecodeMs;
  shared.defaultNavigationBar = multiSelect.getDefaultNavigationBar();
  shared.elementNavigationBar = multiSelect.getElementNavigationBar();
  shared.closeCopyPastePopup = copyPaste.closeCopyPastePopup;
  shared.getActiveCopyPastePopup = copyPaste.getActiveCopyPastePopup;
  registerUiAction('formatTimecodeMs', transport.formatTimecodeMs);
}
