import {
  ALIGNMENT_ICONS,
  TEXT_SWATCHES,
  POPUP_IDS,
  editing,
  byId,
  markChanged,
  setText,
  setInputValue,
  closeTextPopups,
} from './text-editor-state.js';
import { buildQuickFontList } from './text-editor-fonts.js';

export function openTextPopup(kind, trigger) {
  if (editing.openPopup === kind) {
    closeTextPopups();
    return;
  }
  closeTextPopups();
  if (kind === 'font') buildQuickFontList();
  const popup = byId(POPUP_IDS[kind]);
  if (!popup) return;
  if (trigger) {
    const connector = popup.querySelector('.mc-text-popup-connector');
    if (connector) {
      const triggerRect = trigger.getBoundingClientRect();
      const center = triggerRect.left + triggerRect.width / 2 - 8;
      connector.style.left = `${Math.max(12, Math.min(window.innerWidth - 30, center))}px`;
    }
  }
  const backdrop = byId('mc-text-popup-backdrop');
  if (backdrop) backdrop.style.display = 'block';
  popup.classList.add('open');
  editing.openPopup = kind;
}

export function chooseFontSize(size) {
  if (!editing.layer) return;
  const bounded = Math.max(6, Math.min(300, size));
  editing.layer.fontSize = bounded;
  setText('mc-text-size-label', `${bounded} pt`);
  setText('mc-text-size-stepper-val', `${bounded} pt`);
  setInputValue('mc-text-size-slider', bounded);
  markChanged();
}

export function chooseAlignment(alignment) {
  if (!editing.layer) return;
  editing.layer.align = alignment;
  const icon = byId('mc-img-text-align');
  if (icon) icon.src = ALIGNMENT_ICONS[alignment] || ALIGNMENT_ICONS.center;
  markChanged();
}

export function chooseLetterSpacing(value) {
  if (!editing.layer) return;
  editing.layer.letterSpacing = value;
  setText('mc-letter-spacing-val', `${value > 0 ? '+' : ''}${value.toFixed(2)} em`);
  setInputValue('mc-letter-spacing-slider', value);
  markChanged();
}

export function chooseLineSpacing(value) {
  if (!editing.layer) return;
  editing.layer.lineSpacing = value;
  setText('mc-line-spacing-val', `${value.toFixed(2)}×`);
  setInputValue('mc-line-spacing-slider', value);
  markChanged();
}

function hexToRgba(hexValue) {
  let digits = String(hexValue || '#ffffffff').trim().replace(/^#/, '');
  if (digits.length === 3) digits = `${digits.split('').map((digit) => digit + digit).join('')}ff`;
  else if (digits.length === 6) digits += 'ff';
  else if (digits.length !== 8) digits = 'ffffffff';
  const channel = (start, fallback) => (parseInt(digits.slice(start, start + 2), 16) || fallback) / 255;
  return [channel(0, 0), channel(2, 0), channel(4, 0), channel(6, 255)];
}

export function chooseTextColor(hex) {
  if (!editing.layer) return;
  editing.layer.color = hex;
  editing.layer.fillColor = hexToRgba(hex);
  const preview = byId('mc-text-color-swatch');
  if (preview) preview.style.background = hex;
  setInputValue('mc-text-hex-input', hex.toUpperCase());
  setInputValue('mc-text-native-picker', hex.slice(0, 7));
  document.querySelectorAll('.mc-text-swatch').forEach((swatch) => {
    swatch.classList.toggle('active', swatch.dataset.color.toLowerCase() === hex.toLowerCase());
  });
  markChanged();
}

export function buildColorSwatches() {
  const grid = byId('mc-text-swatches-grid');
  if (!grid) return;
  grid.innerHTML = '';
  const current = ((editing.layer && editing.layer.color) || '#ffffff').toLowerCase();
  TEXT_SWATCHES.forEach((color) => {
    const swatch = document.createElement('div');
    swatch.className = `mc-text-swatch${color.toLowerCase() === current ? ' active' : ''}`;
    swatch.dataset.color = color;
    swatch.style.background = color;
    swatch.addEventListener('click', () => chooseTextColor(color));
    grid.appendChild(swatch);
  });
}
