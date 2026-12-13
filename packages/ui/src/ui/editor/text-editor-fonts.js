import { mcInternal } from '../shared/ui-store.js';
import { FONT_CATALOG } from '../../catalog/fonts/fonts-catalog.js';
import { editing, byId, markChanged, setText, ensureGoogleFont, closeTextPopups } from './text-editor-state.js';

function fontChoiceNode(font, className, previewClass, nameClass, previewText, onPick) {
  ensureGoogleFont(font.family);
  const activeName = (editing.layer && editing.layer.font) || 'Roboto';
  const node = document.createElement('div');
  node.className = `${className}${font.name === activeName ? ' active' : ''}`;
  const preview = document.createElement('div');
  preview.className = previewClass;
  preview.style.fontFamily = `'${font.family}', sans-serif`;
  preview.textContent = previewText;
  const name = document.createElement('div');
  name.className = nameClass;
  name.textContent = font.name;
  node.append(preview, name);
  node.addEventListener('click', onPick);
  return node;
}

export function buildQuickFontList() {
  const host = byId('mc-text-minifont-list');
  if (!host) return;
  host.innerHTML = '';
  FONT_CATALOG.slice(0, 12).forEach((font) => {
    host.appendChild(fontChoiceNode(
      font,
      'mc-mini-font-item',
      'mc-mini-font-preview',
      'mc-mini-font-name',
      'Ag',
      () => {
        chooseFont(font.name);
        closeTextPopups();
      },
    ));
  });
}

export function buildFontBrowser(filterText = '') {
  const grid = byId('mc-fb-grid');
  if (!grid) return;
  grid.innerHTML = '';
  const query = filterText.toLowerCase().trim();
  FONT_CATALOG
    .filter((font) => !query || font.name.toLowerCase().includes(query))
    .forEach((font) => {
      grid.appendChild(fontChoiceNode(
        font,
        'mc-fb-card',
        'mc-fb-card-preview',
        'mc-fb-card-name',
        'Sample',
        () => {
          chooseFont(font.name);
          const modal = byId('mc-font-browser-modal');
          if (modal) modal.classList.remove('open');
        },
      ));
    });
}

export function chooseFont(fontName) {
  if (!editing.layer) return;
  editing.layer.font = fontName;
  ensureGoogleFont(fontName);
  setText('mc-text-font-label', fontName);
  buildQuickFontList();
  markChanged();
}

export function importFontFile(file, modal) {
  if (!file) return;
  const fontName = file.name.replace(/\.[^/.]+$/, '');
  const reader = new FileReader();
  reader.onload = async (event) => {
    try {
      const face = new FontFace(fontName, event.target.result);
      await face.load();
      document.fonts.add(face);
      if (mcInternal.renderEngine) {
        if (!mcInternal.renderEngine.customFonts) mcInternal.renderEngine.customFonts = new Map();
        mcInternal.renderEngine.customFonts.set(fontName, fontName);
      }
      FONT_CATALOG.unshift({ name: fontName, family: fontName, popular: true });
      chooseFont(fontName);
      if (modal) modal.classList.remove('open');
    } catch (error) {
      alert(`Could not load the font file: ${error.message}`);
    }
  };
  reader.readAsArrayBuffer(file);
}
