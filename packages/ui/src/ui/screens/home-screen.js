import { escapeHtml, generateLayerId, getAspectClass, calcDimensions } from '../shared/dom-formatting.js';
import { mcInternal, registerUiAction, callUiAction } from '../shared/ui-store.js';
import { editorParts, enterEditor, leaveEditor, openStoredProject } from './home-navigation.js';
import { loadHomeProjects, openProjectById } from './home-projects.js';
import { openNewProjectModal } from './home-new-project.js';
import { setupHomeScreen, updateTabIndicator } from './home-screen-view.js';

function checkInitialRoute() {
  const match = /\/project\/([A-Za-z0-9_-]{8,64})/.exec(location.pathname);
  if (!match) {
    const { home } = editorParts();
    leaveEditor();
    if (!home) return;
    loadHomeProjects();
    setTimeout(() => updateTabIndicator(home.querySelector('.mc-home-tab.active')), 60);
    return;
  }
  enterEditor();
  if (mcInternal.currentProjectId !== match[1]) openStoredProject(match[1]);
}

registerUiAction('openNewProjectModal', openNewProjectModal);
export { updateTabIndicator, setupHomeScreen, loadHomeProjects, openProjectById, openNewProjectModal, checkInitialRoute };
