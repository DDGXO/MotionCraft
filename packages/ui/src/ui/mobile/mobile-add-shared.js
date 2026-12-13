import { uiState } from '../shared/ui-store.js';

export const host = () => window.__MC_INTERNAL;
export const contentArea = () => document.getElementById('mc-add-content-area');

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function image(src, alt) {
  const node = element('img');
  node.src = src;
  if (alt !== undefined) node.alt = alt;
  return node;
}

export function freshTransform(scale) {
  return {
    location: { value: [0, 0, 0], keyframes: [] },
    scale: { value: scale, keyframes: [] },
    rotation: { value: [0], keyframes: [] },
    opacity: { value: [1], keyframes: [] }
  };
}

export function sceneSnapshot(internal) {
  return internal.sceneSnapshot ? internal.sceneSnapshot() : null;
}

export function layerWindow(internal, lengthMs) {
  const start = internal.playheadTimeMs || 0;
  return { startMs: start, endMs: start + lengthMs };
}

export function nextLabel(internal, prefix) {
  const count = internal.activeScene.layers ? internal.activeScene.layers.length + 1 : 1;
  return `${prefix} ${count}`;
}

export function publishLayer(internal, layer, snapshot) {
  if (!internal.activeScene.layers) return;
  internal.activeScene.layers.push(layer);
  if (snapshot && internal.pushUndo) internal.pushUndo(snapshot);
  internal.isDirty = true;
  if (internal.renderTimeline) internal.renderTimeline();
  if (internal.selectLayer) internal.selectLayer(layer);
  if (internal.renderEngine) internal.renderEngine.renderAt(internal.playheadTimeMs);
}

export const preview = { audio: null, card: null };

export function stopAudioPreview() {
  if (preview.audio) {
    try {
      preview.audio.pause();
      preview.audio.currentTime = 0;
    } catch (error) {}
    preview.audio = null;
  }
  if (preview.card) {
    preview.card.classList.remove('is-playing');
    const icon = preview.card.querySelector('.mc-audio-preview-btn img');
    if (icon) icon.src = './icons/icon-114.svg';
    preview.card = null;
  }
}

function setPopupVisibility(open) {
  const popup = document.getElementById('mc-add-popup');
  const fab = document.getElementById('mc-fab-add');
  if (popup) popup.style.display = open ? 'flex' : 'none';
  if (fab) fab.style.display = open ? 'none' : 'block';
  uiState.isAddPopupOpen = open;
}

export function openAddPopup() {
  setPopupVisibility(true);
}

export function closeAddPopup() {
  stopAudioPreview();
  setPopupVisibility(false);
}
