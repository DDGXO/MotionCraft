import { uiState } from '../shared/ui-store.js';
import { updateDockLayout, isDockMode } from './mobile-dock.js';
import { byId, on } from './mobile-events-dom.js';

export function createPlaybarMultiSelect(engine) {
  let defaultNavigationBar = null;
  let elementNavigationBar = null;

  function bindMultiSelect() {
    defaultNavigationBar = byId('mc-navbar-default');
    elementNavigationBar = byId('mc-navbar-element');
    const navSelect = byId('mc-navbar-select');
    const normalHolder = byId('mc-sel-normal-holder');
    const alignHolder = byId('mc-sel-screen-align-holder');
    const countLabel = byId('mc-select-count');

    const engineCalls = [
      ['mc-btn-sel-cancel', () => engine.clearSelection?.()],
      ['mc-btn-sel-group', () => engine.groupSelectedLayers?.('normal')],
      ['mc-btn-sel-mask', () => engine.groupSelectedLayers?.('mask')],
      ['mc-btn-sel-exclude', () => engine.groupSelectedLayers?.('exclude')],
      ['mc-btn-sel-del', () => engine.deleteSelectedLayers?.()],
      ['mc-btn-multi-trim-left', () => engine.trimLayerSide?.('l')],
      ['mc-btn-multi-split', () => engine.splitLayersAtPlayhead?.()],
      ['mc-btn-multi-trim-right', () => engine.trimLayerSide?.('r')],
    ];
    for (const [id, run] of engineCalls) on(id, 'click', run);

    on('mc-btn-sel-align-toggle', 'click', () => {
      if (normalHolder) normalHolder.style.display = 'none';
      if (alignHolder) alignHolder.style.display = 'flex';
    });
    on('mc-btn-sel-align-back', 'click', () => {
      if (alignHolder) alignHolder.style.display = 'none';
      if (normalHolder) normalHolder.style.display = 'flex';
    });

    const screenAlign = [
      ['mc-btn-align-left-screen', 'left'],
      ['mc-btn-align-center-h-screen', 'center-h'],
      ['mc-btn-align-right-screen', 'right'],
      ['mc-btn-align-top-screen', 'top'],
      ['mc-btn-align-center-v-screen', 'center-v'],
      ['mc-btn-align-bottom-screen', 'bottom'],
      ['mc-btn-align-distrib-v-screen', 'distribute-v'],
      ['mc-btn-align-distrib-h-screen', 'distribute-h'],
    ];
    for (const [id, mode] of screenAlign) {
      on(id, 'click', () => engine.alignLayersOnCanvas?.(mode));
    }

    const timelineAlign = [
      ['mc-btn-align-left-tl', 'left'],
      ['mc-btn-align-distrib-tl', 'distribute'],
      ['mc-btn-align-right-tl', 'right'],
    ];
    for (const [id, mode] of timelineAlign) {
      on(id, 'click', () => engine.alignLayersOnTimeline?.(mode));
    }

    const setDisplay = (element, value) => {
      if (element) element.style.display = value;
    };

    window.mcOnMultiSelectChanged = (ids) => {
      const count = ids ? ids.length : 0;
      const elementPanel = byId('mc-element-edit-panel');
      const timelineView = byId('mc-timeline-view');
      const bottomBar = byId('mc-select-bottom-bar');
      const addButton = byId('mc-fab-add');
      const timelineOverflow = byId('mc-timeline-overflow-btn');

      if (count > 0) {
        setDisplay(defaultNavigationBar, 'none');
        setDisplay(elementNavigationBar, 'none');
        setDisplay(navSelect, 'flex');
        setDisplay(normalHolder, 'flex');
        setDisplay(alignHolder, 'none');
        if (countLabel) countLabel.textContent = `${count} selected`;
        setDisplay(elementPanel, 'none');
        setDisplay(timelineView, 'flex');
        setDisplay(bottomBar, 'flex');
        setDisplay(addButton, 'none');
        setDisplay(timelineOverflow, 'none');
        return;
      }

      setDisplay(navSelect, 'none');
      setDisplay(bottomBar, 'none');
      setDisplay(addButton, 'flex');
      setDisplay(timelineOverflow, 'flex');
      if (uiState.currentSelectedLayer) {
        setDisplay(elementNavigationBar, 'flex');
        setDisplay(elementPanel, 'flex');
        setDisplay(timelineView, isDockMode() ? 'flex' : 'none');
      } else {
        setDisplay(defaultNavigationBar, 'flex');
        setDisplay(timelineView, 'flex');
      }
      if (typeof updateDockLayout === 'function') updateDockLayout();
    };

    const groupUpButton = byId('mc-btn-group-up');
    groupUpButton?.addEventListener('click', () => engine.exitGroup?.());
    window.mcOnGroupStateChanged = (depth, pathTitle) => {
      if (groupUpButton) groupUpButton.style.display = depth > 0 ? 'flex' : 'none';
      const projectTitle = byId('mc-project-title');
      if (projectTitle && depth > 0 && pathTitle) projectTitle.value = pathTitle;
    };
  }

  return {
    bindMultiSelect,
    getDefaultNavigationBar: () => defaultNavigationBar,
    getElementNavigationBar: () => elementNavigationBar
  };
}
