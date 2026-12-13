import { uiState } from '../shared/ui-store.js';
import { byId, make, iconImage } from './mobile-events-dom.js';

export function createLayerParentPicker() {
  const selected = () => uiState.currentSelectedLayer;
  let parentPopup = null;

  function refreshParentButton(layer) {
    const button = byId('mc-btn-elem-parent');
    if (!button) return;
    const parentName = layer?.parentId
      ? (layer.parentLayer?.label || layer.parentLayer?.id || layer.parentId)
      : '';
    button.classList.toggle('has-parent', Boolean(parentName));
    button.title = parentName ? `Parent: ${parentName}` : 'Parenting Layer';
  }

  function dismissParentPopup() {
    parentPopup?.remove();
    parentPopup = null;
  }

  function assignParent(engineNow, layer, parentId) {
    if (engineNow.setLayerParent) {
      engineNow.setLayerParent(layer, parentId);
    } else {
      layer.parentId = parentId;
      if (!parentId) layer.parentLayer = null;
      engineNow.resolveHierarchy?.();
      engineNow.isDirty = true;
      engineNow.renderEngine?.renderAt?.(engineNow.playheadTimeMs);
    }
    refreshParentButton(layer);
  }

  function createsCycle(engineNow, layer, candidate) {
    if (!layer || !candidate) return false;
    let cursor = candidate;
    for (let depth = 0; cursor && depth < 32; depth += 1) {
      if (cursor.id === layer.id) return true;
      if (!cursor.parentId) return false;
      const scene = engineNow.activeScene;
      cursor = cursor.parentLayer
        || scene?.layerById?.get(cursor.parentId)
        || scene?.layers?.find((item) => item.id === candidate.parentId)
        || null;
    }
    return false;
  }

  function parentKind(engineNow, layer) {
    if (layer.tag === 'null') return ['icon-103.svg', '#d4d4d4', 'Null Object'];
    if (layer.tag === 'camera') return ['icon-039.svg', '#00c3ff', 'Camera'];
    if (layer.tag === 'composition' || layer.tag === 'group' || engineNow.isGroup?.(layer)) {
      return ['icon-080.svg', '#a370f7', 'Group'];
    }
    if (layer.tag === 'object3d') return ['icon-067.svg', '#7ee2a8', '3D Object'];
    if (layer.tag === 'light') return ['icon-039.svg', '#ffd75e', 'Light'];
    if (layer.tag === 'text') return ['icon-063.svg', '#ff9c00', 'Text'];
    if (layer.tag === 'audio') return ['icon-029.svg', '#5cdbd3', 'Audio'];
    if (layer.fillKind === 'media' || layer.fillImageRef || layer.fillVideoRef) {
      return ['icon-006.svg', '#ff5c7c', 'Media'];
    }
    return ['icon-013.svg', '#3366ff', ''];
  }

  function parentRow({ engineNow, layer, candidate }) {
    const isCurrent = layer.parentId === candidate.id;
    const blocked = candidate.id === layer.id || createsCycle(engineNow, layer, candidate);
    const [file, color, subtitle] = parentKind(engineNow, candidate);

    const row = make('div', [
      'mc-parent-item',
      isCurrent ? 'selected' : '',
      blocked ? 'disabled' : '',
    ].filter(Boolean).join(' '));
    row.dataset.layerId = candidate.id;

    const tag = make('div', 'mc-parent-tag-color');
    tag.style.background = color;
    const iconBox = make('div', 'mc-parent-icon');
    iconBox.appendChild(iconImage(file, candidate.tag));

    const labels = make('div', 'mc-parent-labels');
    labels.appendChild(make('span', 'mc-parent-label', candidate.label || candidate.id || 'Layer'));
    if (subtitle) labels.appendChild(make('span', 'mc-parent-sublabel', subtitle));

    const endMark = make('div', 'mc-parent-end-icon');
    if (!isCurrent) endMark.style.display = 'none';
    endMark.appendChild(iconImage('icon-107.svg', 'Parent'));

    row.append(
      make('div', 'mc-parent-select-view'),
      tag,
      iconBox,
      labels,
      endMark,
      make('div', 'mc-parent-disable-view'),
    );

    if (!blocked) {
      row.addEventListener('click', () => {
        dismissParentPopup();
        assignParent(engineNow, layer, candidate.id);
      });
    }
    return row;
  }

  function openParentPicker(anchor) {
    dismissParentPopup();
    const layer = selected();
    if (!layer) return;

    const engineNow = window.__MC_INTERNAL || {};
    const layers = engineNow.activeScene?.layers || [];
    const noneSelected = !layer.parentId;

    const popup = make('div', 'mc-parent-popup');
    popup.id = 'mc-parent-popup';
    const card = make('div', 'mc-parent-card');

    const noneRow = make('div', `mc-parent-none${noneSelected ? ' selected' : ''}`);
    noneRow.id = 'mc-parent-item-none';
    const noneIcon = make('div', 'mc-parent-none-icon');
    noneIcon.appendChild(iconImage('icon-102.svg', 'None'));
    const noneLabels = make('div', 'mc-parent-labels');
    noneLabels.appendChild(make('span', 'mc-parent-none-label', 'None'));
    const noneMark = make('div', 'mc-parent-end-icon');
    if (!noneSelected) noneMark.style.display = 'none';
    noneMark.appendChild(iconImage('icon-107.svg', 'Selected'));
    noneRow.append(make('div', 'mc-parent-select-view'), noneIcon, noneLabels, noneMark);
    noneRow.addEventListener('click', () => {
      dismissParentPopup();
      assignParent(engineNow, layer, '');
    });

    const list = make('div', 'mc-parent-list');
    list.id = 'mc-parent-layer-list';
    for (const candidate of [...layers].reverse()) {
      list.appendChild(parentRow({ engineNow, layer, candidate }));
    }

    card.append(noneRow, make('div', 'mc-parent-divider'), list);
    popup.appendChild(card);
    document.body.appendChild(popup);
    parentPopup = popup;

    if (anchor) {
      const rect = anchor.getBoundingClientRect();
      popup.style.top = `${rect.bottom + 6}px`;
      popup.style.left = `${Math.max(8, rect.right - 260)}px`;
    }

    const dismissOnOutside = (event) => {
      if (popup.contains(event.target) || event.target === anchor || anchor?.contains(event.target)) return;
      dismissParentPopup();
      document.removeEventListener('pointerdown', dismissOnOutside);
    };
    setTimeout(() => document.addEventListener('pointerdown', dismissOnOutside), 20);
  }

  return {
    openParentPicker,
    dismissParentPopup,
    hasParentPopup: () => Boolean(parentPopup)
  };
}
