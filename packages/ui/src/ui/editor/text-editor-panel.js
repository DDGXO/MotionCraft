import { mcInternal, uiState } from '../shared/ui-store.js';
import {
  ALIGNMENT_ORDER,
  editing,
  byId,
  markChanged,
  setText,
  setDisplay,
  ensureGoogleFont,
  closeTextPopups,
} from './text-editor-state.js';
import { buildQuickFontList, buildFontBrowser, importFontFile } from './text-editor-fonts.js';
import {
  openTextPopup,
  chooseFontSize,
  chooseAlignment,
  chooseLetterSpacing,
  chooseLineSpacing,
  chooseTextColor,
  buildColorSwatches,
} from './text-editor-controls.js';

function layerColorAsHex(layer) {
  if (layer.color) return layer.color;
  if (!Array.isArray(layer.fillColor)) return '#ffffff';
  const part = (value) => Math.round((value || 0) * 255).toString(16).padStart(2, '0');
  return `#${part(layer.fillColor[0])}${part(layer.fillColor[1])}${part(layer.fillColor[2])}`;
}

export function openTextEditor(layer) {
  if (!layer || layer.tag !== 'text') return;
  editing.layer = layer;
  editing.snapshotBefore = mcInternal.sceneSnapshot ? mcInternal.sceneSnapshot() : null;

  ['mc-navbar-default', 'mc-navbar-element', 'mc-navbar-liveshape', 'mc-navbar-editpoints', 'mc-navbar-drawing']
    .forEach((id) => setDisplay(id, 'none'));
  setDisplay('mc-navbar-textedit', 'flex');
  setDisplay('mc-element-edit-panel', 'none');
  setDisplay('mc-timeline-view', 'none');
  const editBar = byId('mc-text-edit-bar');
  const previewStage = byId('mc-preview-stage');
  if (editBar && previewStage && editBar.parentElement !== previewStage) {
    previewStage.appendChild(editBar);
  }
  setDisplay('mc-text-edit-bar', 'block');

  const input = byId('mc-text-input-box');
  if (input) {
    input.value = layer.textContent || '';
    setTimeout(() => {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }, 50);
  }

  chooseAlignment(layer.align || 'center');
  const fontName = layer.font || 'Roboto';
  ensureGoogleFont(fontName);
  setText('mc-text-font-label', fontName);
  chooseFontSize(layer.fontSize || 28);
  chooseLetterSpacing(layer.letterSpacing !== undefined ? layer.letterSpacing : 0);
  chooseLineSpacing(layer.lineSpacing !== undefined ? layer.lineSpacing : 1);
  chooseTextColor(layerColorAsHex(layer));
  buildQuickFontList();
  buildColorSwatches();
  closeTextPopups();
}

export function closeTextEditor(commit = true) {
  if (!editing.layer) return;
  if (commit && editing.snapshotBefore && mcInternal.pushUndo) {
    mcInternal.pushUndo(editing.snapshotBefore);
    if (mcInternal.appendLogMessage) {
      mcInternal.appendLogMessage(`[EDIT] Text editing finished: ${editing.layer.label || 'Text'}`);
    }
  }
  closeTextPopups();
  const modal = byId('mc-font-browser-modal');
  if (modal) modal.classList.remove('open');
  setDisplay('mc-navbar-textedit', 'none');
  setDisplay('mc-text-edit-bar', 'none');
  if (uiState.currentSelectedLayer) {
    setDisplay('mc-navbar-element', 'flex');
    setDisplay('mc-element-edit-panel', 'flex');
  } else {
    setDisplay('mc-navbar-default', 'flex');
    setDisplay('mc-timeline-view', 'flex');
  }
  editing.layer = null;
  editing.snapshotBefore = null;
}

function onClick(id, handler) {
  const node = byId(id);
  if (node) node.addEventListener('click', handler);
  return node;
}

function onInput(id, handler) {
  const node = byId(id);
  if (node) node.addEventListener('input', handler);
  return node;
}

export function initTextEditorEvents() {
  onClick('mc-btn-text-align', () => {
    if (!editing.layer) return;
    const current = ALIGNMENT_ORDER.indexOf(editing.layer.align || 'center');
    chooseAlignment(ALIGNMENT_ORDER[(current + 1) % ALIGNMENT_ORDER.length]);
  });
  [['mc-btn-text-font', 'font'], ['mc-btn-text-size', 'size'], ['mc-btn-text-spacing', 'spacing'], ['mc-btn-text-color', 'color']]
    .forEach(([id, kind]) => {
      const button = byId(id);
      if (button) button.addEventListener('click', () => openTextPopup(kind, button));
    });
  onClick('mc-text-popup-backdrop', closeTextPopups);
  onClick('mc-btn-text-ok', () => closeTextEditor(true));

  onInput('mc-text-input-box', (event) => {
    if (!editing.layer) return;
    editing.layer.textContent = event.target.value;
    markChanged();
  });

  onClick('mc-btn-size-minus', () => {
    if (editing.layer) chooseFontSize((editing.layer.fontSize || 28) - 2);
  });
  onClick('mc-btn-size-plus', () => {
    if (editing.layer) chooseFontSize((editing.layer.fontSize || 28) + 2);
  });
  onInput('mc-text-size-slider', (event) => chooseFontSize(parseInt(event.target.value, 10)));
  onInput('mc-letter-spacing-slider', (event) => chooseLetterSpacing(parseFloat(event.target.value)));
  onInput('mc-line-spacing-slider', (event) => chooseLineSpacing(parseFloat(event.target.value)));
  onClick('mc-btn-spacing-reset', () => {
    chooseLetterSpacing(0);
    chooseLineSpacing(1);
  });

  const nativePicker = byId('mc-text-native-picker');
  onClick('mc-btn-text-eyedropper', async () => {
    if (window.EyeDropper) {
      try {
        const picked = await new window.EyeDropper().open();
        if (picked && picked.sRGBHex) chooseTextColor(picked.sRGBHex);
      } catch { /* picker dismissed */ }
    } else if (nativePicker) {
      nativePicker.click();
    }
  });
  if (nativePicker) {
    nativePicker.addEventListener('input', (event) => chooseTextColor(event.target.value));
  }
  onInput('mc-text-hex-input', (event) => {
    let value = event.target.value.trim();
    if (!value.startsWith('#')) value = `#${value}`;
    if (/^#[0-9a-fA-F]{6}$/.test(value) || /^#[0-9a-fA-F]{8}$/.test(value)) {
      chooseTextColor(value);
    }
  });

  const fontBrowser = byId('mc-font-browser-modal');
  onClick('mc-btn-view-all-fonts', () => {
    closeTextPopups();
    if (fontBrowser) {
      fontBrowser.classList.add('open');
      buildFontBrowser();
    }
  });
  onClick('mc-btn-fb-back', () => {
    if (fontBrowser) fontBrowser.classList.remove('open');
  });
  onInput('mc-fb-search-input', (event) => buildFontBrowser(event.target.value));

  const fileInput = byId('mc-fb-file-input');
  if (fileInput) {
    onClick('mc-btn-fb-import', () => fileInput.click());
    fileInput.addEventListener('change', (event) => {
      importFontFile(event.target.files && event.target.files[0], fontBrowser);
    });
  }
}

export function getActiveTextEditorLayer() {
  return editing.layer;
}
