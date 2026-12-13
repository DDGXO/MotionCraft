import { registerRuntimeExports, defineRuntimeProperty } from '../state/runtime-shared.js';

export function createRuntimeAudioContext() {
  return {
    labelWidthPx: 112,
    liveThumbnails: [],
    zoomLevel: 3,
    autoFitZoom: false,
    selectedLayerKey: null,
    scrubbingRuler: false,
    bookmarksMs: [],
    bookmarkFlags: [],
    lastThumbnailPaintAt: 0,
    groupStack: [],
    expandedGroupKeys: new Set(),
    liveInspectorBindings: [],
    inspectedLayer: null,
    inspectedLayerIndex: 0,
  };
}

export function publishRuntimeAudio(ctx) {
  defineRuntimeProperty("labelWidthPx", () => ctx.labelWidthPx, (value) => { ctx.labelWidthPx = value; });
  defineRuntimeProperty("liveThumbnails", () => ctx.liveThumbnails, (value) => { ctx.liveThumbnails = value; });
  defineRuntimeProperty("timelineZoomLevel", () => ctx.zoomLevel, (value) => { ctx.zoomLevel = value; });
  defineRuntimeProperty("autoFitZoomEnabled", () => ctx.autoFitZoom, (value) => { ctx.autoFitZoom = value; });
  defineRuntimeProperty("selectedLayerKey", () => ctx.selectedLayerKey, (value) => { ctx.selectedLayerKey = value; });
  defineRuntimeProperty("isScrubbingRuler", () => ctx.scrubbingRuler, (value) => { ctx.scrubbingRuler = value; });
  defineRuntimeProperty("escapeHtml", () => ctx.escapeHtml, (value) => { ctx.escapeHtml = value; });
  defineRuntimeProperty("bookmarkList", () => ctx.bookmarksMs, (value) => { ctx.bookmarksMs = value; });
  defineRuntimeProperty("groupStack", () => ctx.groupStack, (value) => { ctx.groupStack = value; });
  defineRuntimeProperty("expandedGroupKeys", () => ctx.expandedGroupKeys, (value) => { ctx.expandedGroupKeys = value; });
  defineRuntimeProperty("liveInspectorBindings", () => ctx.liveInspectorBindings, (value) => { ctx.liveInspectorBindings = value; });
  defineRuntimeProperty("inspectedLayer", () => ctx.inspectedLayer, (value) => { ctx.inspectedLayer = value; });
  defineRuntimeProperty("inspectedLayerIndex", () => ctx.inspectedLayerIndex, (value) => { ctx.inspectedLayerIndex = value; });
  registerRuntimeExports({
    renderAudioTrackRows: ctx.renderAudioTrackRows,
    colorForLayer: ctx.colorForLayer,
    pixelsPerMs: ctx.pixelsPerMs,
    isLayerHidden: ctx.isLayerHidden,
    setTimelineZoom: ctx.setTimelineZoom,
    refreshTimelineLayout: ctx.refreshTimelineLayout,
    scrollPlayheadIntoView: ctx.scrollPlayheadIntoView,
    toggleAllGroups: ctx.toggleAllGroups,
    toggleLayerVisibility: ctx.toggleLayerVisibility,
    selectLayer: ctx.selectLayer,
    normalizeBookmarks: ctx.normalizeBookmarks,
    loadBookmarksFromScene: ctx.loadBookmarksFromScene,
    toggleBookmarkAtPlayhead: ctx.toggleBookmarkAtPlayhead,
    listBookmarkSets: ctx.listBookmarkSets,
    saveBookmarkSet: ctx.saveBookmarkSet,
    overwriteBookmarkSet: ctx.overwriteBookmarkSet,
    restoreBookmarkSet: ctx.restoreBookmarkSet,
    mergeBookmarkSet: ctx.mergeBookmarkSet,
    deleteBookmarkSet: ctx.deleteBookmarkSet,
    renameBookmarkSet: ctx.renameBookmarkSet,
    restorePreviousBookmarks: ctx.restorePreviousBookmarks,
    openBookmarkSetsDialog: ctx.openBookmarkSetsDialog,
    closeBookmarkSetsDialog: ctx.closeBookmarkSetsDialog,
    jumpPrevKeyframeOrBookmark: ctx.jumpPrevKeyframeOrBookmark,
    jumpNextKeyframeOrBookmark: ctx.jumpNextKeyframeOrBookmark,
    jumpKeyframeDirection: ctx.jumpKeyframeDirection,
    renderBookmarkMarkers: ctx.renderBookmarkMarkers,
    decodeAudioPeaks: ctx.decodeAudioPeaks,
    renderTimeline: ctx.renderTimelineTracks,
    currentSceneContext: ctx.currentSceneContext,
    rerenderTimeline: ctx.rerenderTimeline,
    enterGroupScene: ctx.enterGroupScene,
    exitGroupScene: ctx.exitGroupScene,
    isGroupLayer: ctx.isGroupLayer,
    updatePlayheadPosition: ctx.updatePlayheadPosition,
    describeEffectParam: ctx.describeEffectParam,
    sceneBreadcrumbText: ctx.sceneBreadcrumbText
  });
  registerRuntimeExports({ collectLayerEffectSummaries: ctx.collectLayerEffectSummaries });
}
