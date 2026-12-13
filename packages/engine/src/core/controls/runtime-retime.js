import { registerRuntimeExports } from '../state/runtime-shared.js';
import { initRuntimeRetimeActions } from './runtime-retime-actions.js';
import { initRuntimeRetimeDialog } from './runtime-retime-dialog.js';

export function initRuntimeRetime() {
  const actions = initRuntimeRetimeActions();
  const dialog = initRuntimeRetimeDialog(actions);

  dialog.buildElementBar();

  registerRuntimeExports({
    currentLayer: actions.currentLayer,
    refreshElementBar: actions.refreshElementBar,
    trimLayerSide: actions.trimLayerSide,
    toggleLayerMute: actions.toggleLayerMute,
    setLayerSpeed: actions.setLayerSpeed,
    retimeLayer: actions.retimeLayer,
    toggleFreezeFrame: actions.toggleFreezeFrame,
    toggleReverse: actions.toggleReverse,
    setSpeedCurve: actions.setSpeedCurve,
    openTextDialog: dialog.openTextDialog,
  });
}
