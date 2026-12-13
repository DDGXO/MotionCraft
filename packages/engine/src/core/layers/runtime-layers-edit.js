import { initRuntimeLayersEditOps } from './runtime-layers-edit-ops.js';
import { initRuntimeLayersEditStyle } from './runtime-layers-edit-style.js';

export function initRuntimeLayersEdit() {
  const ops = initRuntimeLayersEditOps();
  const style = initRuntimeLayersEditStyle(ops);
  return {
    copyLayer: ops.copyLayer,
    commitEdit: ops.commitEdit,
    replaceLayerMedia: ops.replaceLayerMedia,
    splitLayersAtPlayhead: ops.splitLayersAtPlayhead,
    duplicateLayers: ops.duplicateLayers,
    copyLayersToClipboard: ops.copyLayersToClipboard,
    pasteLayersFromClipboard: ops.pasteLayersFromClipboard,
    captureLayerStyle: style.captureLayerStyle,
    applyClipboardStyle: style.applyClipboardStyle,
    selectEveryLayer: style.selectEveryLayer,
    toggleLayerSelection: style.toggleLayerSelection,
    removeLayer: style.removeLayer,
  };
}
