import { callUiAction } from '../shared/ui-store.js';
import { renderAddShapes, renderAddObjects, renderAddMedia, renderAddAudio, openAddPopup, closeAddPopup } from './mobile-add-popup.js';
import { openDrawingMode } from '../editor/drawing.js';
import { openProjectSettings } from '../screens/project-settings.js';
import { openExportSheet } from '../screens/export-sheet.js';
import { openTextEditor } from '../editor/text-editor.js';
import { loadHomeProjects, updateTabIndicator } from '../screens/home-screen.js';
import { byId, on, make } from './mobile-events-dom.js';

export function createPlaybarAddProject(engine) {
  function bindAddPopup() {
    on('mc-fab-add', 'click', openAddPopup);
    on('mc-btn-close-add', 'click', closeAddPopup);

    on('mc-btn-quick-text', 'click', () => {
      closeAddPopup();
      const layer = callUiAction('addTextLayer');
      if (layer) openTextEditor(layer);
    });
    const startDrawing = () => {
      closeAddPopup();
      openDrawingMode();
    };
    on('mc-btn-quick-draw', 'click', startDrawing);
    on('mc-btn-quick-vector', 'click', startDrawing);

    const tabs = document.querySelectorAll('.mc-add-tab-item');
    tabs.forEach((tabButton) => {
      tabButton.addEventListener('click', () => {
        tabs.forEach((item) => item.classList.remove('active'));
        tabButton.classList.add('active');
        const area = byId('mc-add-content-area');
        if (!area) return;
        const tab = tabButton.dataset.tab;
        if (tab === 'shape') renderAddShapes();
        else if (tab === 'media') renderAddMedia(area);
        else if (tab === 'audio') renderAddAudio(area);
        else if (tab === 'object') renderAddObjects();
        else {
          const placeholder = make('div', '', `Category ${tab} is ready to use`);
          placeholder.style.cssText = 'padding:20px;color:#888;font-size:12px;width:100%;text-align:center;';
          area.replaceChildren(placeholder);
        }
      });
    });
  }

  function bindProjectHeader() {
    on('mc-btn-settings', 'click', () => openProjectSettings());
    on('mc-btn-share', 'click', () => openExportSheet());

    on('mc-btn-exit', 'click', async () => {
      if (engine.saveProjectToServer) {
        try {
          await engine.saveProjectToServer();
        } catch (error) {
          void error;
        }
      }
      const home = byId('mc-home-screen');
      const root = byId('mc-mobile-root');
      if (root) root.style.display = 'none';
      if (home) {
        home.classList.remove('hidden');
        loadHomeProjects();
        const activeTab = home.querySelector('.mc-home-tab.active');
        if (activeTab) updateTabIndicator(activeTab);
      }
      if (history.pushState && location.pathname !== '/') {
        history.pushState({ page: 'home' }, '', '/');
      }
    });

    const titleInput = byId('mc-project-title');
    if (!titleInput) return;
    const saveTitle = () => {
      const title = titleInput.value.trim();
      if (!title) return;
      if (engine.activeScene) engine.activeScene.title = title;
      if (engine.saveProjectToServer) engine.saveProjectToServer();
      else engine.scheduleProjectSave?.();
    };
    titleInput.addEventListener('change', saveTitle);
    titleInput.addEventListener('blur', saveTitle);
    titleInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') titleInput.blur();
    });
  }

  return { bindAddPopup, bindProjectHeader };
}
