import { mcInternal } from '../shared/ui-store.js';

export const ALIGNMENT_ICONS = {
  left: './icons/icon-153.svg',
  center: './icons/icon-151.svg',
  right: './icons/icon-154.svg',
  justify: './icons/icon-152.svg',
};
export const ALIGNMENT_ORDER = ['left', 'center', 'right', 'justify'];
export const TEXT_SWATCHES = [
  '#ffffff', '#000000', '#808080', '#c0c0c0',
  '#ff3b30', '#ff9500', '#ffcc00', '#34c759',
  '#2fbf71', '#00c7be', '#30b0c7', '#007aff',
  '#5856d6', '#af52de', '#ff2d55', '#a2845e',
];
export const POPUP_IDS = {
  font: 'mc-text-font-popup',
  size: 'mc-text-size-popup',
  spacing: 'mc-text-spacing-popup',
  color: 'mc-text-color-popup',
};

export const editing = {
  layer: null,
  snapshotBefore: null,
  openPopup: null,
};

export const byId = (id) => document.getElementById(id);

export function markChanged() {
  mcInternal.isDirty = true;
  if (mcInternal.renderEngine) mcInternal.renderEngine.renderAt(mcInternal.playheadTimeMs);
}

export function setText(id, value) {
  const node = byId(id);
  if (node) node.textContent = value;
}

export function setInputValue(id, value) {
  const node = byId(id);
  if (node) node.value = value;
}

export function setDisplay(id, display) {
  const node = byId(id);
  if (node) node.style.display = display;
}

export function ensureGoogleFont(fontName) {
  if (!fontName || fontName === 'Roboto' || fontName === 'sans-serif') return;
  if (document.querySelector(`link[data-font="${fontName}"]`)) return;
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.dataset.font = fontName;
  const family = encodeURIComponent(fontName).replace(/%20/g, '+');
  stylesheet.href = `https://fonts.googleapis.com/css2?family=${family}:wght@300;400;500;600;700;800;900&display=swap`;
  document.head.appendChild(stylesheet);
  if (document.fonts && document.fonts.load) {
    document.fonts.load(`16px "${fontName}"`).then(() => {
      if (mcInternal && mcInternal.renderEngine) {
        mcInternal.renderEngine.renderAt(mcInternal.playheadTimeMs);
      }
    }).catch(() => {});
  }
}

export function closeTextPopups() {
  document.querySelectorAll('.mc-text-popup').forEach((popup) => popup.classList.remove('open'));
  const backdrop = byId('mc-text-popup-backdrop');
  if (backdrop) backdrop.style.display = 'none';
  editing.openPopup = null;
}
