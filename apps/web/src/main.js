import { getInternalState, getPublicApi } from './core/state/state.js';
import './core/state/engine-runtime.js';
import { initDesktopToolbar } from './ui/desktop/desktop-toolbar.js';
import { initMoveTransform } from './ui/editor/move-transform.js';
import { initMobileUi } from './ui/mobile/mobile-shell.js';

const startupSteps = [
  getInternalState,
  getPublicApi,
  initDesktopToolbar,
  initMoveTransform,
  initMobileUi,
];

for (const runStep of startupSteps) {
  runStep();
}
