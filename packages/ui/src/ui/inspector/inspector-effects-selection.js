import {
  uiState,
  callUiAction,
  getUiAction,
  isDockMode,
  updateParentButtonState,
} from '../shared/ui-store.js';
import {
  liveShapeState,
  closeLiveShape,
  closeEditPoints,
  removeEditPointsCanvasOverlay,
} from '../editor/live-shape.js';
import { closeTextPopups, closeTextEditor, getActiveTextEditorLayer } from '../editor/text-editor.js';
import { appState } from './inspector-effects-model.js';
import { layerTypeFlags } from '../shared/layer-type-flags.js';

export let previousOnLayerSelected = null;

function setDisplay(element, display) {
  if (element) element.style.display = display;
}

// The gain row is only offered when the layer carries audio, or when
// its gain is keyframed (more than one keyframe) so the keyframes stay
// editable on a layer without audio.
function layerCarriesAudio(layer, app) {
  if (!layer) return false;
  if (layer.tag === 'audio' || layer.tag === 'video') return true;
  if (layer.fillVideoRef) return true;
  const mediaRef = layer.fillImageRef || layer.src;
  const media = app?.activeScene?.media;
  if (mediaRef && Array.isArray(media)) {
    const entry = media.find((item) => item.uri === mediaRef || item.url === mediaRef);
    if (entry && /^(video|audio)\//.test(entry.type || '')) return true;
  }
  const inner = layer.scene?.layers || layer.layers || layer.children;
  if (Array.isArray(inner)) return inner.some((child) => layerCarriesAudio(child, app));
  return false;
}

function gainButtonLive(layer, app) {
  if (layerCarriesAudio(layer, app)) return true;
  const frames = layer?.gain?.keyframes;
  return Array.isArray(frames) && frames.length > 1;
}

// Actions a layer type cannot use are removed from the list, and a
// section left with no actions is hidden along with them, so the
// panel only ever shows what applies to the selected layer.
function setPanelButtonShown(element, shown) {
  if (!element) return;
  element.style.display = shown ? 'flex' : 'none';
  element.style.visibility = 'visible';
  element.style.pointerEvents = 'auto';
  element.style.opacity = '1';
}

function syncInspectorSections() {
  document.querySelectorAll('.mc-inspector-section').forEach((section) => {
    const hasAction = [...section.querySelectorAll('button')]
      .some((button) => button.style.display !== 'none');
    section.style.display = hasAction ? '' : 'none';
  });
}

export function initLayerSelectionHook() {
  previousOnLayerSelected = window.mcOnLayerSelected;
  window.mcOnLayerSelected = (layer) => {
    const app = appState();
    if (app.selectedLayerIds?.size > 0) return;

    if (liveShapeState.activeLiveShapeLayer && liveShapeState.activeLiveShapeLayer !== layer) closeLiveShape(false);
    if (liveShapeState.activeEditPointsLayer && liveShapeState.activeEditPointsLayer !== layer) closeEditPoints(false);
    const editingText = getActiveTextEditorLayer();
    if (editingText && editingText !== layer) closeTextEditor(false);

    uiState.currentSelectedLayer = layer;
    if (typeof previousOnLayerSelected === 'function') previousOnLayerSelected(layer);

    const byId = (id) => document.getElementById(id);
    const parts = {
      defaultBar: byId('mc-navbar-default'),
      elementBar: byId('mc-navbar-element'),
      timeline: byId('mc-timeline-view'),
      elementPanel: byId('mc-element-edit-panel'),
      contextLabel: byId('mc-context-text'),
      contextIcon: byId('mc-context-icon'),
      cameraButton: byId('mc-btn-camera'),
      contextButton: byId('mc-btn-editcontext'),
      colorButton: byId('mc-btn-colorfill'),
      borderButton: byId('mc-btn-bordershadow'),
    };
    setDisplay(byId('mc-navbar-liveshape'), 'none');
    setDisplay(byId('mc-navbar-editpoints'), 'none');
    setDisplay(byId('mc-navbar-textedit'), 'none');

    if (layer) {
      const camera = layer.tag === 'camera';
      const flags = layerTypeFlags(layer);
      setPanelButtonShown(parts.colorButton, flags.hasFill);
      setPanelButtonShown(parts.borderButton, flags.hasBorderAndShadow);
      setPanelButtonShown(
        byId('mc-btn-blendopacity'),
        flags.hasBlendingMode || flags.hasOpacity,
      );
      setPanelButtonShown(byId('mc-btn-movetransform'), flags.hasTransform);
      setPanelButtonShown(byId('mc-btn-effects'), flags.hasVisualEffects);
      // The content row is specific to the layer type: camera layers
      // get camera controls, audio and null objects get neither, and
      // everything else gets its own editor.
      const hasEditContext = !camera && layer.tag !== 'audio' && layer.tag !== 'null';
      setPanelButtonShown(parts.contextButton, hasEditContext);
      setPanelButtonShown(parts.cameraButton, camera);
      setPanelButtonShown(byId('mc-btn-speed'), true);
      const gainLive = gainButtonLive(layer, app);
      setPanelButtonShown(byId('mc-btn-audio'), gainLive);
      syncInspectorSections();
      const gainIcon = byId('mc-btn-audio')?.querySelector('img');
      if (gainIcon) {
        gainIcon.src = layerCarriesAudio(layer, app)
          ? './icons/icon-029.svg'
          : './icons/icon-102.svg';
      }
      setDisplay(parts.defaultBar, 'none');
      setDisplay(parts.elementBar, 'flex');
      const titleField = byId('mc-elem-title');
      if (titleField) titleField.value = layer.label || layer.id || 'Layer';
      updateParentButtonState(layer);
      setDisplay(parts.timeline, isDockMode() ? 'flex' : 'none');
      setDisplay(parts.elementPanel, 'flex');

      if (parts.contextLabel && parts.contextIcon) {
        // Type-specific button labels: a linked scene reads Linked
        // Scene instead of Open Group, a freeform shape reads Point
        // Editor, a live shape reads Shape Settings, and a drawing
        // reads Drawing Editor.
        const linkedScene = Boolean(
          layer.linkedSceneUUID || layer.linkedSceneId || layer.linkedScene,
        );
        const contexts = [
          [Boolean(app.isGroup?.(layer)) && linkedScene, 'Linked Scene', './icons/icon-080.svg'],
          [Boolean(app.isGroup?.(layer)), 'Open Group', './icons/icon-080.svg'],
          [layer.tag === 'text', 'Text Editor', './icons/icon-063.svg'],
          [layer.tag === 'drawing', 'Vector Sketch', './icons/icon-065.svg'],
          [Boolean(layer.path || layer.points), 'Point Editor', './icons/icon-065.svg'],
          [true, 'Shape Settings', './icons/icon-013.svg'],
        ];
        const [, label, icon] = contexts.find(([matches]) => matches);
        parts.contextLabel.textContent = label;
        parts.contextIcon.src = icon;
      }
    } else {
      for (const id of [
        'mc-btn-colorfill', 'mc-btn-bordershadow', 'mc-btn-blendopacity',
        'mc-btn-movetransform', 'mc-btn-effects', 'mc-btn-editcontext',
        'mc-btn-speed', 'mc-btn-audio',
      ]) {
        setPanelButtonShown(byId(id), true);
      }
      setPanelButtonShown(parts.cameraButton, false);
      syncInspectorSections();
      setDisplay(parts.defaultBar, 'flex');
      setDisplay(parts.elementBar, 'none');
      setDisplay(byId('mc-navbar-setting'), 'none');
      setDisplay(parts.timeline, 'flex');
      setDisplay(parts.elementPanel, 'none');
      byId('mc-subpanel-container')?.classList.remove('open');
      byId('mc-liveshape-panel')?.classList.remove('open');
      byId('mc-editpoints-panel')?.classList.remove('open');
      setDisplay(byId('mc-text-edit-bar'), 'none');
      if (typeof closeTextPopups === 'function') closeTextPopups();
      removeEditPointsCanvasOverlay();
    }

    if (typeof getUiAction('updateDockLayout') === 'function') callUiAction('updateDockLayout');
    // Last, so an open subpanel re-rendering for the new layer is not
    // undone by the element panel/bar display changes above.
    window.dispatchEvent(new CustomEvent('mc-layer-selected', { detail: { layer } }));
  };
}
