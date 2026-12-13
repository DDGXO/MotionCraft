import { initRuntimeAudioRowsHelpers } from './runtime-audio-rows-helpers.js';
import { initRuntimeAudioRowsMain } from './runtime-audio-rows-main.js';

export function initRuntimeAudioRows(ctx) {
  const helpers = initRuntimeAudioRowsHelpers(ctx);
  const main = initRuntimeAudioRowsMain(ctx, helpers);
  return {
    escapeHtml: helpers.escapeHtml,
    layerKey: helpers.layerKey,
    pixelsPerMs: helpers.pixelsPerMs,
    timelineBody: helpers.timelineBody,
    isLayerHidden: helpers.isLayerHidden,
    isGroupLayer: helpers.isGroupLayer,
    colorForLayer: helpers.colorForLayer,
    collectKeyframeTimes: helpers.collectKeyframeTimes,
    thumbnailSource: helpers.thumbnailSource,
    paintThumbnail: helpers.paintThumbnail,
    repaintLiveThumbnails: helpers.repaintLiveThumbnails,
    renderAudioTrackRows: main.renderAudioTrackRows,
    setTimelineZoom: main.setTimelineZoom,
    refreshTimelineLayout: main.refreshTimelineLayout,
    scrollPlayheadIntoView: main.scrollPlayheadIntoView,
    currentSceneContext: main.currentSceneContext,
    toggleAllGroups: main.toggleAllGroups,
    updateGroupToggleButton: main.updateGroupToggleButton,
    clearLayerInspector: main.clearLayerInspector,
    toggleLayerVisibility: main.toggleLayerVisibility,
    selectLayer: main.selectLayer,
  };
}
