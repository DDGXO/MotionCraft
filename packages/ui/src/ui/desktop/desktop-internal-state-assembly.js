import { parseHexColor, parseEasingExpression, resolveEasingFunction } from '../../core/easing/easing.js';
import { indexSceneHierarchy, formatRgbaString } from '../../core/geometry/geometry.js';
import { getActiveScene, groupStackRef } from '../../core/state/engine-runtime.js';
import { createInternalAudio } from './desktop-internal-audio.js';
import { createInternalExport } from './desktop-internal-export.js';
import { createInternalSceneHelpers } from './desktop-internal-scene-helpers.js';

export function createInternalState(live, undoCore) {
  const { sceneSnapshot, pushUndo, findParentArray, applySceneSnapshot, undoScene, redoScene } = undoCore;
  const forward = methodName => (...args) => live[methodName](...args);
  const { setCanvasDimension, canvasDimension, syncBookmarksToScene } = createInternalSceneHelpers(live);
  const { addAudioLayer, setAudioGain } = createInternalAudio(live, undoCore);
  const internalExport = createInternalExport(live);

  const internalState = {
    get activeScene() { return getActiveScene(); },
    get renderEngine() { return live.renderEngine; },
    get canvasWidth() { return canvasDimension("width"); },
    set canvasWidth(value) { setCanvasDimension("width", value); },
    get canvasHeight() { return canvasDimension("height"); },
    set canvasHeight(value) { setCanvasDimension("height", value); },
    get playheadTimeMs() { return live.playheadTimeMs; },
    set playheadTimeMs(value) {
      live.playheadTimeMs = value;
      live.isDirty = true;
      if (typeof live.updatePlayheadCursor === "function") live.updatePlayheadCursor(live.playheadTimeMs);
      if (typeof live.updatePlayheadPosition === "function") live.updatePlayheadPosition();
      if (typeof window.mcOnTimeUpdate === "function") {
        const scene = getActiveScene();
        window.mcOnTimeUpdate(live.playheadTimeMs, scene ? scene.durationMs : 0, scene ? scene.fps || 30 : 30);
      }
    },
    get isDirty() { return live.isDirty; },
    set isDirty(value) { live.isDirty = value; },
    get selectedLayerIds() { return live.selectedLayerIds; },
    resolveLayer: id => live.resolveLayer(id),
    sceneSnapshot,
    undoScene,
    redoScene,
    pushUndo,
    applySceneSnapshot,
    parseHexColor,
    formatRgbaString,
    colorChannelToHex: forward("colorChannelToHex"),
    currentLayer: forward("currentLayer"),
    refreshPropsPanel: forward("refreshPropsPanel"),
    setKeyableValue: forward("setKeyableValue"),
    parseEasingExpression,
    resolveEasingFunction,
    appendLogMessage: forward("appendLogMessage"),
    renderTimeline: forward("renderTimeline"),
    uploadProjectFile: forward("uploadProjectFile"),
    rebuildAudioTracks: forward("rebuildAudioTracks"),
    syncAllAudio: forward("syncAllAudio"),
    get chosenAudioByLayerId() { return live.chosenAudioByLayerId; },
    get audioUrlByName() { return live.audioUrlByName; },
    findParentArray,
    shortLayerId: forward("shortLayerId"),
    currentSceneDimensions: forward("currentSceneDimensions"),
    createLayer: forward("createLayer"),
    appendLayerToScene: forward("appendLayerToScene"),
    centeredTransform: forward("centeredTransform"),
    refreshMediaKeepingGroup: forward("refreshMediaKeepingGroup"),
    scheduleProjectSave: forward("scheduleProjectSave"),
    selectLayer: layer => live.selectLayer(layer),
    deselectLayer: () => live.selectLayer(null),
    get isPlaying() { return live.isPlayingState; },
    togglePlay: () => live.setPlaying(!live.isPlayingState),
    play: () => live.setPlaying(true),
    pause: () => live.setPlaying(false),
    seek: timeMs => live.seekTo(timeMs),
    splitLayersAtPlayhead: forward("splitLayersAtPlayhead"),
    removeLayer: forward("removeLayer"),
    duplicateLayers: forward("duplicateLayers"),
    addMediaFileLayer: file => live.addMediaFileLayer(file),
    addAudioFileLayer: file => live.addAudioFileLayer(file),
    addNullLayer: () => live.addNullLayer(),
    addCameraLayer: () => live.addCameraLayer(),
    addObject3dLayer: primitive => live.addObject3dLayer(primitive),
    addLightLayer: kind => live.addLightLayer(kind),
    addModelFileLayer: file => live.addModelFileLayer(file),
    setCameraViewEnabled: enabled => {
      if (!live.renderEngine) return;
      live.renderEngine.cameraViewEnabled = Boolean(enabled);
      live.isDirty = true;
      if (live.renderEngine.renderAt) live.renderEngine.renderAt(live.playheadTimeMs);
    },
    addGroupLayer: () => live.addGroupLayer(),
    resolveHierarchy: scene => indexSceneHierarchy(scene || getActiveScene()),
    setLayerParent: (layer, parentId) => {
      if (!layer) return;
      const snapshot = sceneSnapshot();
      layer.parentId = parentId || "";
      if (getActiveScene()) indexSceneHierarchy(getActiveScene());
      if (snapshot) pushUndo(snapshot);
      live.isDirty = true;
      if (live.renderEngine && live.renderEngine.renderAt) {
        live.renderEngine.renderAt(live.playheadTimeMs);
      }
      if (typeof live.scheduleProjectSave === "function") live.scheduleProjectSave();
    },
    copyLayersToClipboard: layers => live.copyLayersToClipboard(layers),
    pasteLayersFromClipboard: () => live.pasteLayersFromClipboard(),
    captureLayerStyle: layer => live.captureLayerStyle(layer),
    applyClipboardStyle: options => live.applyClipboardStyle(options),
    selectEveryLayer: () => live.selectEveryLayer(),
    toggleLayerSelection: layer => live.toggleLayerSelection(layer),
    trimLayerSide: forward("trimLayerSide"),
    setLayerSpeed: forward("setLayerSpeed"),
    retimeLayer: forward("retimeLayer"),
    toggleFreezeFrame: forward("toggleFreezeFrame"),
    toggleReverse: forward("toggleReverse"),
    setSpeedCurve: forward("setSpeedCurve"),
    toggleLayerMute: forward("toggleLayerMute"),
    openTextDialog: forward("openTextDialog"),
    get bookmarks() { return live.bookmarkList; },
    addBookmark: timeMs => {
      live.bookmarkList.push(timeMs);
      syncBookmarksToScene();
    },
    removeBookmark: timeMs => {
      live.bookmarkList = live.bookmarkList.filter(bookmark => Math.abs(bookmark - timeMs) > 100);
      syncBookmarksToScene();
    },
    toggleBookmark: () => live.toggleBookmarkAtPlayhead(),
    get bookmarkSets() { return live.listBookmarkSets ? live.listBookmarkSets() : { current: [], sets: [], previous: null }; },
    saveBookmarkSet: forward("saveBookmarkSet"),
    overwriteBookmarkSet: forward("overwriteBookmarkSet"),
    restoreBookmarkSet: forward("restoreBookmarkSet"),
    mergeBookmarkSet: forward("mergeBookmarkSet"),
    deleteBookmarkSet: forward("deleteBookmarkSet"),
    renameBookmarkSet: forward("renameBookmarkSet"),
    restorePreviousBookmarks: forward("restorePreviousBookmarks"),
    openBookmarkSetsDialog: forward("openBookmarkSetsDialog"),
    jumpPrevKeyframeOrBookmark: forward("jumpPrevKeyframeOrBookmark"),
    jumpNextKeyframeOrBookmark: forward("jumpNextKeyframeOrBookmark"),
    groupSelectedLayers: mode => live.groupSelectedLayers(mode),
    ungroupLayer: layer => live.ungroupLayer(layer),
    enterGroup: layer => live.enterGroup(layer),
    exitGroup: () => live.exitGroup(),
    toggleSelection: id => live.toggleSelection(id),
    clearSelection: () => live.clearSelection(),
    selectedIdList: () => live.selectedIdList(),
    deleteSelectedLayers: () => live.deleteSelectedLayers(),
    alignLayersOnCanvas: mode => live.alignLayersOnCanvas(mode),
    alignLayersOnTimeline: mode => live.alignLayersOnTimeline(mode),
    trimSelectedLeft: () => live.trimLayerSide("l"),
    trimSelectedRight: () => live.trimLayerSide("r"),
    splitSelectedLayers: () => live.splitLayersAtPlayhead(),
    isGroup: layer => live.isGroupLayer(layer),
    get groupStack() { return groupStackRef.value; },
    stepFrame: frameDelta => {
      const scene = getActiveScene();
      const fps = scene ? scene.fps || 30 : 30;
      const target = live.playheadTimeMs + frameDelta * 1000 / fps;
      live.seekTo(Math.max(0, Math.min(scene ? scene.durationMs : 0, target)));
    },
    buildTimeline: () => { try { live.refreshTimelineLayout(); } catch {} },
    fitCanvas: () => { try { live.fitPreviewStage(); } catch {} },
    refreshScene: () => { try { live.prepareScene(); } catch {} },
    serializeActiveProject: () => {
      try { return live.serializeActiveProject(); } catch { return null; }
    },
    serializeActiveProjectText: () => {
      try { return live.serializeActiveProjectText(); } catch { return ""; }
    },
    openProjectById: id => live.openProjectById(id),
    blankProjectDocument: config => live.blankProjectDocument(config),
    makeProjectId: () => live.makeProjectId(),
    saveProjectToServer: () => live.saveProjectToServer(),
    openEffectPicker: layer => live.openAddEffectModal(layer, 0, 0),
    addAudioLayer,
    setAudioGain: setAudioGain,
    replaceLayerMedia: (layer, file) => live.replaceLayerMedia(layer, file),
    get currentProjectId() { return live.currentProjectId; },
    set currentProjectId(value) { live.currentProjectId = value; },
    startVideoExport: internalExport.startVideoExport,
    cancelVideoExport: internalExport.cancelVideoExport,
    exportCurrentFrameBlob: internalExport.exportCurrentFrameBlob,
    exportImageSequenceZip: internalExport.exportFrameSequence,
    buildEffectFromXml: forward("buildEffectFromXml"),
    addEffectToLayer: forward("addEffectToLayer"),
    writeChannelValue: forward("writeChannelValue"),
    readParamDefinition: forward("readParamDefinition"),
    loadEffect: async id => {
      if (live.renderEngine && typeof live.renderEngine.loadEffect === "function") {
        return live.renderEngine.loadEffect(id);
      }
      return false;
    },
    getLastExport: internalExport.getLastExport
  };

  return internalState;
}
