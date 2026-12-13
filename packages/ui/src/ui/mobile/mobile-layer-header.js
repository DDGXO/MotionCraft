import { uiState } from '../shared/ui-store.js';
import { byId, on, make, iconImage } from './mobile-events-dom.js';

export function createLayerHeader(engine, openParentPicker) {
  const selected = () => uiState.currentSelectedLayer;

  function bindLayerHeader() {
    const titleInput = byId('mc-elem-title');
    if (titleInput) {
      const saveTitle = () => {
        const layer = selected();
        const title = titleInput.value.trim();
        if (!layer || !title) return;
        layer.label = title;
        engine.isDirty = true;
        engine.renderTimeline?.();
        engine.scheduleProjectSave?.();
      };
      titleInput.addEventListener('change', saveTitle);
      titleInput.addEventListener('blur', saveTitle);
      titleInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') titleInput.blur();
      });
    }

    on('mc-btn-elem-back', 'click', () => engine.deselectLayer?.());

    const parentButton = byId('mc-btn-elem-parent');
    parentButton?.addEventListener('click', (event) => {
      event.stopPropagation();
      if (selected()) openParentPicker(parentButton);
    });

    on('mc-btn-elem-delete', 'click', () => {
      if (!selected() || !engine.removeLayer) return;
      engine.removeLayer(selected());
      engine.deselectLayer?.();
    });

    bindOverflowMenu();
  }

  function overflowEntries(layer) {
    const entries = [];
    if (engine.isGroup?.(layer)) {
      entries.push(
        {
          label: 'Open Group Contents',
          file: 'icon-080.svg',
          run: () => engine.enterGroup?.(layer),
        },
        {
          label: 'Open Group (Ungroup)',
          file: 'icon-069.svg',
          run: () => engine.ungroupLayer?.(layer),
        },
      );
    }
    entries.push(
      {
        label: 'Duplikat Layer',
        file: 'icon-090.svg',
        run: () => engine.duplicateLayers?.(layer),
      },
      {
        label: 'Delete Layer',
        file: 'icon-049.svg',
        danger: true,
        run: () => {
          engine.removeLayer?.(layer);
          engine.deselectLayer?.();
          uiState.currentSelectedLayer = null;
        },
      },
    );
    return entries;
  }

  function bindOverflowMenu() {
    const overflowButton = byId('mc-btn-elem-overflow');
    overflowButton?.addEventListener('click', () => {
      const layer = selected();
      if (!layer) return;
      const existing = byId('mc-layer-overflow-menu');
      if (existing) {
        existing.remove();
        return;
      }

      const menu = make('div');
      menu.id = 'mc-layer-overflow-menu';
      menu.style.cssText = 'position:absolute;top:46px;right:10px;background:#1a1d26;border:1px solid rgba(255,255,255,0.12);border-radius:8px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,0.6);z-index:999;display:flex;flex-direction:column;gap:4px;min-width:160px;';

      for (const entry of overflowEntries(layer)) {
        const button = make('button');
        button.type = 'button';
        button.style.cssText = `background:transparent;border:0;color:${entry.danger ? '#ff5252' : '#ffffff'};padding:8px 12px;font-size:12px;font-weight:600;display:flex;align-items:center;gap:8px;border-radius:6px;cursor:pointer;text-align:left;width:100%;`;
        const image = iconImage(entry.file, '');
        image.style.cssText = `width:16px;height:16px;filter:${entry.danger ? 'none' : 'brightness(0) invert(1)'}`;
        button.append(image, make('span', '', entry.label));
        button.addEventListener('click', () => {
          menu.remove();
          entry.run();
        });
        menu.appendChild(button);
      }

      document.body.appendChild(menu);
      const dismissOnOutside = (event) => {
        if (menu.contains(event.target) || event.target === overflowButton || overflowButton.contains(event.target)) return;
        menu.remove();
        document.removeEventListener('pointerdown', dismissOnOutside);
      };
      setTimeout(() => document.addEventListener('pointerdown', dismissOnOutside), 20);
    });
  }

  return { bindLayerHeader };
}
