import { generateLayerId } from '../shared/dom-formatting.js';
import { mcInternal } from '../shared/ui-store.js';

export function editorParts() {
  return {
    home: document.getElementById('mc-home-screen'),
    root: document.getElementById('mc-mobile-root'),
  };
}

export function enterEditor() {
  const { home, root } = editorParts();
  home?.classList.add('hidden');
  if (root) root.style.display = 'flex';
}

export function leaveEditor() {
  mcInternal.pause?.();
  for (const track of window.__MC_AUDIO_BUS || []) track.audioElement?.pause();
  const { home, root } = editorParts();
  if (root) root.style.display = 'none';
  home?.classList.remove('hidden');
}

export function freshProjectRoute() {
  const projectId = mcInternal.makeProjectId ? mcInternal.makeProjectId() : generateLayerId();
  mcInternal.currentProjectId = projectId;
  history.pushState?.({ projectId }, '', `/project/${projectId}`);
  return projectId;
}

export function syncEditorTitle(fallback) {
  const titleField = document.getElementById('mc-project-title');
  if (titleField && mcInternal.activeScene) {
    titleField.value = mcInternal.activeScene.title || fallback;
  }
}

export async function loadIntoEditor(source, fallbackTitle, option = null) {
  freshProjectRoute();
  await window.MC.loadPreset(source, option);
  enterEditor();
  syncEditorTitle(fallbackTitle);
  mcInternal.fitCanvas?.();
  mcInternal.scheduleProjectSave?.();
}

export function openStoredProject(projectId) {
  const opener = window.__MC_INTERNAL?.openProjectById || mcInternal.openProjectById;
  if (opener) return opener(projectId);
  setTimeout(() => {
    const retry = window.__MC_INTERNAL?.openProjectById || mcInternal.openProjectById;
    retry?.(projectId);
  }, 100);
  return undefined;
}
