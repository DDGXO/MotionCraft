import { uiState } from '../shared/ui-store.js';
import { updateDockLayout } from './mobile-dock.js';
import { byId, on } from './mobile-events-dom.js';
import { layerTypeFlags } from '../shared/layer-type-flags.js';

export function createLayerSubpanel(shared) {
  const { defaultNavigationBar, elementNavigationBar } = shared;
  const selected = () => uiState.currentSelectedLayer;

  function createSubpanel() {
    const elementPanel = byId('mc-element-edit-panel');
    const container = byId('mc-subpanel-container');
    const content = byId('mc-subpanel-content');
    const settingBar = byId('mc-navbar-setting');
    const settingTitle = byId('mc-setting-title');

    function syncDockBadge(title) {
      if (typeof updateDockLayout !== 'function') return;
      const badge = byId('mc-dock-subpanel-badge');
      if (badge) {
        if (title) badge.textContent = ` › ${title}`;
        badge.style.display = title ? 'inline-block' : 'none';
      }
      updateDockLayout();
    }

    let openPanel = null;

    function open(title, render) {
      const layer = selected();
      if (!layer) return;
      openPanel = { title, render, layer };
      if (elementPanel) elementPanel.style.display = 'none';
      if (elementNavigationBar) elementNavigationBar.style.display = 'none';
      if (defaultNavigationBar) defaultNavigationBar.style.display = 'none';
      if (settingBar) {
        settingBar.style.display = 'flex';
        if (settingTitle) settingTitle.textContent = title;
      }
      if (container) {
        container.classList.add('open');
        if (content) {
          content.innerHTML = '';
          render(content, layer);
        }
      }
      syncDockBadge(title);
    }

    function close() {
      openPanel = null;
      container?.classList.remove('open');
      if (settingBar) settingBar.style.display = 'none';
      if (selected()) {
        if (elementNavigationBar) elementNavigationBar.style.display = 'flex';
        if (elementPanel) elementPanel.style.display = 'flex';
      } else if (defaultNavigationBar) {
        defaultNavigationBar.style.display = 'flex';
      }
      syncDockBadge('');
    }

    // Selecting another layer while a subpanel is open re-renders that
    // panel against the newly selected layer, no Back needed. When the
    // new layer type does not support the open panel at all, the panel
    // closes instead of rendering controls the type does not have.
    const panelSupportedBy = (title, layer) => {
      const flags = layerTypeFlags(layer);
      if (title === 'Fill Style') return flags.hasFill;
      if (title === 'Outline & Shadow') return flags.hasBorderAndShadow;
      if (title === 'Blend & Transparency') return flags.hasBlendingMode || flags.hasOpacity;
      if (title === 'Transform') return flags.hasTransform;
      if (title === 'Effect' || title === 'Effects') return flags.hasVisualEffects;
      if (title === 'Audio Levels') return flags.hasGain || flags.hasVolume;
      if (title === 'Camera Controls') return layer.tag === 'camera';
      return true;
    };

    window.addEventListener('mc-layer-selected', (event) => {
      if (!openPanel || !container?.classList.contains('open')) return;
      const layer = event.detail?.layer ?? selected();
      if (!layer) {
        close();
        return;
      }
      if (layer === openPanel.layer) return;
      if (!panelSupportedBy(openPanel.title, layer)) {
        close();
        return;
      }
      open(openPanel.title, openPanel.render);
    });

    // Undo/redo swaps in cloned layer objects; re-render the open panel
    // against the restored layer so it does not show pre-undo state.
    window.addEventListener('mc-scene-restored', () => {
      if (!openPanel || !container?.classList.contains('open')) return;
      if (!selected()) {
        close();
        return;
      }
      open(openPanel.title, openPanel.render);
    });

    on('mc-btn-setting-back', 'click', close);
    window.closeSubpanel = close;
    return { open, close, container };
  }

  return { createSubpanel };
}
