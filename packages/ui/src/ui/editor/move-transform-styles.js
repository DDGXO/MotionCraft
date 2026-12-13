import { panelRules, readoutRules, tabRailRules } from './move-transform-styles-panel.js';
import { padRules, wheelRules } from './move-transform-styles-pad.js';
import { actionRailRules, multiSelectBarRules } from './move-transform-styles-rails.js';

export function injectMoveTransformStyles() {
  if (document.getElementById('mc-mt-style')) return;
  const styleElement = document.createElement('style');
  styleElement.id = 'mc-mt-style';
  styleElement.textContent = [
    ...panelRules(),
    ...readoutRules(),
    ...tabRailRules(),
    ...padRules(),
    ...wheelRules(),
    ...actionRailRules(),
    ...multiSelectBarRules(),
  ].join('\n');
  document.head.appendChild(styleElement);
}
