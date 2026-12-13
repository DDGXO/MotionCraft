import { uiState } from '../shared/ui-store.js';
import { byId, make, iconImage } from './mobile-events-dom.js';

export function createPlaybarCopyPaste(engine, sceneLayers) {
  let copyPastePopup = null;

  function currentLayer() {
    const debugId = engine.renderEngine?.debugSelectedLayerId;
    return uiState.currentSelectedLayer
      || engine.currentLayer?.()
      || (debugId && sceneLayers().find((layer) => layer.id === debugId))
      || null;
  }

  function closeCopyPastePopup() {
    copyPastePopup?.remove();
    copyPastePopup = null;
    document.removeEventListener('pointerdown', dismissCopyPasteOnOutside);
  }

  function dismissCopyPasteOnOutside(event) {
    if (!copyPastePopup) return;
    const trigger = byId('mc-btn-copypaste');
    if (copyPastePopup.contains(event.target) || trigger?.contains(event.target)) return;
    closeCopyPastePopup();
  }

  function copyPasteEntry({ id, file, alt, label, enabled, arrow, run }) {
    const button = make('button', `mc-copypaste-item${enabled ? '' : ' disabled'}`);
    button.type = 'button';
    button.id = id;
    const iconBox = make('span', 'mc-copypaste-item-icon');
    iconBox.appendChild(iconImage(file, alt));
    button.append(iconBox, make('span', 'mc-copypaste-item-label', label));
    if (arrow) button.appendChild(make('span', 'mc-copypaste-item-arrow', '›'));
    if (enabled && run) {
      button.addEventListener('click', () => {
        run();
        closeCopyPastePopup();
      });
    }
    return button;
  }

  function pasteStyleView() {
    const chosen = {
      colorFill: true,
      borderShadow: true,
      blendingOpacity: true,
      moveTransform: true,
      text: true,
      effects: true,
      speed: true,
      volume: true,
    };
    const names = {
      colorFill: 'Fill Style',
      borderShadow: 'Outline & Shadow',
      blendingOpacity: 'Blend & Transparency',
      moveTransform: 'Transform',
      text: 'Text',
      effects: 'Effects',
      speed: 'Speed',
      volume: 'Volume',
    };
    const rows = [
      [
        ['mc-ps-btn-color', 'colorFill', 'icon-043.svg', 'Fill Style', 'Fill Style'],
        ['mc-ps-btn-border', 'borderShadow', 'icon-034.svg', 'Outline & Shadow', 'Outline & Shadow'],
        ['mc-ps-btn-blend', 'blendingOpacity', 'icon-032.svg', 'Blend & Transparency', 'Blend & Transparency'],
        ['mc-ps-btn-volume', 'volume', 'icon-029.svg', 'Volume', 'Volume'],
      ],
      [
        ['mc-ps-btn-transform', 'moveTransform', 'icon-098.svg', 'Transform', 'Transform'],
        ['mc-ps-btn-text', 'text', 'icon-063.svg', 'Text Editor', 'Text'],
        ['mc-ps-btn-effects', 'effects', 'icon-066.svg', 'Effects', 'Effects'],
        ['mc-ps-btn-speed', 'speed', 'icon-143.svg', 'Speed', 'Speed'],
      ],
    ];

    const view = make('div', 'mc-copypaste-view');
    view.id = 'mc-copypaste-subview';
    view.style.display = 'none';

    const header = make('div', 'mc-pastestyle-header');
    const back = make('button', 'mc-pastestyle-back');
    back.type = 'button';
    back.id = 'mc-pastestyle-back';
    back.title = 'Back';
    back.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
    const heading = make('span', 'mc-pastestyle-title', 'Paste Style');
    heading.id = 'mc-pastestyle-title';
    header.append(back, heading);

    const grid = make('div', 'mc-pastestyle-grid');
    for (const rowSpec of rows) {
      const row = make('div', 'mc-pastestyle-row');
      for (const [id, property, file, alt, label] of rowSpec) {
        const button = make('button', 'mc-pastestyle-btn active');
        button.type = 'button';
        button.id = id;
        button.dataset.prop = property;
        button.title = property === 'text' ? 'Text Editor' : label;
        button.append(iconImage(file, alt), make('span', '', label));
        button.addEventListener('click', () => {
          chosen[property] = !chosen[property];
          button.classList.toggle('active', chosen[property]);
          heading.textContent = `${names[property] || 'Options'} ${chosen[property] ? 'Enabled' : 'Disabled'}`;
          heading.style.color = chosen[property] ? '#e5e5e5' : '#a3a3a3';
          setTimeout(() => {
            heading.textContent = 'Paste Style';
            heading.style.color = '#ffffff';
          }, 1000);
        });
        row.appendChild(button);
      }
      grid.appendChild(row);
    }

    const footer = make('div', 'mc-pastestyle-footer');
    const cancel = make('button', 'mc-pastestyle-btn-cancel', 'Cancel');
    cancel.type = 'button';
    cancel.id = 'mc-ps-btn-cancel';
    cancel.addEventListener('click', closeCopyPastePopup);
    const confirm = make('button', 'mc-pastestyle-btn-paste', 'Paste');
    confirm.type = 'button';
    confirm.id = 'mc-ps-btn-paste';
    confirm.addEventListener('click', () => {
      engine.applyClipboardStyle?.(chosen);
      closeCopyPastePopup();
    });
    footer.append(cancel, confirm);

    view.append(header, grid, footer);
    return { view, back };
  }

  function openCopyPastePopup(trigger) {
    if (copyPastePopup) {
      closeCopyPastePopup();
      return;
    }

    const layer = currentLayer();
    const layers = sceneLayers();
    const multiIds = engine.selectedLayerIds?.size ? engine.selectedIdList() : [];
    const selectedCount = multiIds.length || (layer ? 1 : 0);
    const allSelected = layers.length > 0 && selectedCount >= layers.length;
    const clipboardLayers = window.mcClipboardLayers || [];
    const hasClipboardLayers = clipboardLayers.length > 0;
    const hasClipboardStyle = Boolean(window.__mcClipboardStyle);
    const hasSelection = selectedCount > 0;
    const countLabel = (verb, count) => `${verb} ${count > 1 ? count : 1} Layer`;

    const stylePanel = pasteStyleView();
    const menuView = make('div', 'mc-copypaste-view');
    menuView.id = 'mc-copypaste-menu-view';
    const list = make('div', 'mc-copypaste-list');
    list.id = 'mc-copypaste-items';

    const pasteStyleEntry = copyPasteEntry({
      id: 'mc-cp-pastestyle',
      file: 'icon-109.svg',
      alt: 'Paste Style',
      label: 'Paste Style',
      enabled: hasClipboardStyle && hasSelection,
      arrow: true,
      run: null,
    });
    if (hasClipboardStyle && hasSelection) {
      pasteStyleEntry.addEventListener('click', () => {
        menuView.style.display = 'none';
        stylePanel.view.style.display = 'block';
      });
    }
    stylePanel.back.addEventListener('click', () => {
      stylePanel.view.style.display = 'none';
      menuView.style.display = 'block';
    });

    list.append(
      copyPasteEntry({
        id: 'mc-cp-selectall',
        file: allSelected ? 'icon-089.svg' : 'icon-088.svg',
        alt: 'Select',
        label: allSelected ? 'Deselect All' : 'Select All Layers',
        enabled: true,
        run: () => (allSelected ? engine.clearSelection?.() : engine.selectEveryLayer?.()),
      }),
      copyPasteEntry({
        id: 'mc-cp-duplicate',
        file: 'icon-044.svg',
        alt: 'Duplicate',
        label: countLabel('Duplicate', selectedCount),
        enabled: hasSelection,
        run: () => engine.duplicateLayers?.(layer),
      }),
      copyPasteEntry({
        id: 'mc-cp-savepreset',
        file: 'icon-045.svg',
        alt: 'Save Preset',
        label: 'Save Preset',
        enabled: hasSelection,
        run: () => {
          const copied = engine.copyLayersToClipboard?.() || [];
          if (!copied.length) return;
          const preset = {
            format: 'motioncraft-preset',
            version: 1,
            title: layer?.label || 'Preset',
            layers: copied,
          };
          const blob = new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' });
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = `${preset.title}.motioncraft-preset.json`;
          link.click();
          URL.revokeObjectURL(link.href);
        },
      }),
      copyPasteEntry({
        id: 'mc-cp-copystyle',
        file: 'icon-045.svg',
        alt: 'Copy Style',
        label: 'Copy Layer Style',
        enabled: hasSelection,
        run: () => engine.captureLayerStyle?.(layer),
      }),
      copyPasteEntry({
        id: 'mc-cp-copylayer',
        file: 'icon-044.svg',
        alt: 'Copy Layer',
        label: countLabel('Copy', selectedCount),
        enabled: hasSelection,
        run: () => engine.copyLayersToClipboard?.(),
      }),
      copyPasteEntry({
        id: 'mc-cp-pastelayer',
        file: 'icon-108.svg',
        alt: 'Paste Layer',
        label: countLabel('Paste', clipboardLayers.length),
        enabled: hasClipboardLayers,
        run: () => engine.pasteLayersFromClipboard?.(),
      }),
      pasteStyleEntry,
    );
    menuView.appendChild(list);

    const popup = make('div', 'mc-copypaste-popup');
    popup.id = 'mc-copypaste-popup';
    popup.append(menuView, stylePanel.view);
    document.body.appendChild(popup);
    copyPastePopup = popup;

    const rect = trigger.getBoundingClientRect();
    popup.style.left = `${Math.max(8, Math.min(window.innerWidth - 270, rect.left + rect.width / 2 - 130))}px`;
    if (rect.bottom + 270 < window.innerHeight) {
      popup.style.top = `${rect.bottom + 6}px`;
      popup.style.bottom = 'auto';
    } else {
      popup.style.bottom = `${window.innerHeight - rect.top + 6}px`;
      popup.style.top = 'auto';
    }

    setTimeout(() => document.addEventListener('pointerdown', dismissCopyPasteOnOutside), 20);
  }

  function bindCopyPaste() {
    const trigger = byId('mc-btn-copypaste');
    trigger?.addEventListener('click', (event) => {
      event.stopPropagation();
      openCopyPastePopup(trigger);
    });
  }

  return {
    bindCopyPaste,
    closeCopyPastePopup,
    getActiveCopyPastePopup: () => copyPastePopup
  };
}
