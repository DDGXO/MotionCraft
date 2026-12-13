import { registerRuntimeExports, defineRuntimeProperty } from '../state/runtime-shared.js';

export function publishRuntimeMedia(ctx) {
  defineRuntimeProperty("experimentConfig", () => ctx.experimentConfig, (value) => { ctx.experimentConfig = value; });
  defineRuntimeProperty("isSimpleMode", () => ctx.simpleMode, (value) => { ctx.simpleMode = value; });
  defineRuntimeProperty("presetProjectUrl", () => ctx.presetProjectUrl, (value) => { ctx.presetProjectUrl = value; });
  defineRuntimeProperty("defaultAudioUrl", () => ctx.defaultAudioUrl, (value) => { ctx.defaultAudioUrl = value; });
  defineRuntimeProperty("presetBaseUrl", () => ctx.presetBaseUrl, (value) => { ctx.presetBaseUrl = value; });
  defineRuntimeProperty("pendingAudioUrl", () => ctx.pendingAudioUrl, (value) => { ctx.pendingAudioUrl = value; });
  defineRuntimeProperty("mainAudioUrl", () => ctx.mainAudioUrl, (value) => { ctx.mainAudioUrl = value; });
  defineRuntimeProperty("mainAudioName", () => ctx.mainAudioName, (value) => { ctx.mainAudioName = value; });
  defineRuntimeProperty("audioFileOptions", () => ctx.audioFileOptions, (value) => { ctx.audioFileOptions = value; });
  defineRuntimeProperty("audioUrlByName", () => ctx.audioUrlByName, (value) => { ctx.audioUrlByName = value; });
  defineRuntimeProperty("chosenAudioByLayerId", () => ctx.chosenAudioByLayerId, (value) => { ctx.chosenAudioByLayerId = value; });
  defineRuntimeProperty("stageEl", () => ctx.stageEl, (value) => { ctx.stageEl = value; });
  defineRuntimeProperty("subtitleEl", () => ctx.subtitleEl, (value) => { ctx.subtitleEl = value; });
  defineRuntimeProperty("statusEl", () => ctx.statusEl, (value) => { ctx.statusEl = value; });
  defineRuntimeProperty("audioStateEl", () => ctx.audioStateEl, (value) => { ctx.audioStateEl = value; });
  defineRuntimeProperty("timeLabelEl", () => ctx.timeLabelEl, (value) => { ctx.timeLabelEl = value; });
  defineRuntimeProperty("seekEl", () => ctx.seekEl, (value) => { ctx.seekEl = value; });
  defineRuntimeProperty("playEl", () => ctx.playEl, (value) => { ctx.playEl = value; });
  defineRuntimeProperty("loopButtonEl", () => ctx.loopButtonEl, (value) => { ctx.loopButtonEl = value; });
  defineRuntimeProperty("scaleEl", () => ctx.scaleEl, (value) => { ctx.scaleEl = value; });
  defineRuntimeProperty("scaleLabelEl", () => ctx.scaleLabelEl, (value) => { ctx.scaleLabelEl = value; });
  defineRuntimeProperty("qualityEl", () => ctx.qualityEl, (value) => { ctx.qualityEl = value; });
  defineRuntimeProperty("resolutionLabelEl", () => ctx.resolutionLabelEl, (value) => { ctx.resolutionLabelEl = value; });
  defineRuntimeProperty("viewCanvasEl", () => ctx.viewCanvasEl, (value) => { ctx.viewCanvasEl = value; });
  defineRuntimeProperty("debugCanvasEl", () => ctx.debugCanvasEl, (value) => { ctx.debugCanvasEl = value; });
  defineRuntimeProperty("sizeScaleEl", () => ctx.sizeScaleEl, (value) => { ctx.sizeScaleEl = value; });
  defineRuntimeProperty("fpsTargetEl", () => ctx.fpsTargetEl, (value) => { ctx.fpsTargetEl = value; });
  defineRuntimeProperty("fpsCustomEl", () => ctx.fpsCustomEl, (value) => { ctx.fpsCustomEl = value; });
  defineRuntimeProperty("fpsCustomRowEl", () => ctx.fpsCustomRowEl, (value) => { ctx.fpsCustomRowEl = value; });
  defineRuntimeProperty("rateEl", () => ctx.rateEl, (value) => { ctx.rateEl = value; });
  defineRuntimeProperty("rateAutoEl", () => ctx.rateAutoEl, (value) => { ctx.rateAutoEl = value; });
  defineRuntimeProperty("pitchKeepEl", () => ctx.pitchKeepEl, (value) => { ctx.pitchKeepEl = value; });
  defineRuntimeProperty("offsetEl", () => ctx.offsetEl, (value) => { ctx.offsetEl = value; });
  defineRuntimeProperty("offsetLabelEl", () => ctx.offsetLabelEl, (value) => { ctx.offsetLabelEl = value; });
  defineRuntimeProperty("exportResolutionEl", () => ctx.exportResolutionEl, (value) => { ctx.exportResolutionEl = value; });
  defineRuntimeProperty("exportCodecEl", () => ctx.exportCodecEl, (value) => { ctx.exportCodecEl = value; });
  defineRuntimeProperty("exportFpsEl", () => ctx.exportFpsEl, (value) => { ctx.exportFpsEl = value; });
  defineRuntimeProperty("exportFpsCustomEl", () => ctx.exportFpsCustomEl, (value) => { ctx.exportFpsCustomEl = value; });
  defineRuntimeProperty("exportFpsCustomRowEl", () => ctx.exportFpsCustomRowEl, (value) => { ctx.exportFpsCustomRowEl = value; });
  defineRuntimeProperty("exportBitrateEl", () => ctx.exportBitrateEl, (value) => { ctx.exportBitrateEl = value; });
  defineRuntimeProperty("exportStartEl", () => ctx.exportStartEl, (value) => { ctx.exportStartEl = value; });
  defineRuntimeProperty("exportCancelEl", () => ctx.exportCancelEl, (value) => { ctx.exportCancelEl = value; });
  defineRuntimeProperty("exportBarEl", () => ctx.exportBarEl, (value) => { ctx.exportBarEl = value; });
  defineRuntimeProperty("exportStatsEl", () => ctx.exportStatsEl, (value) => { ctx.exportStatsEl = value; });
  defineRuntimeProperty("exportResultEl", () => ctx.exportResultEl, (value) => { ctx.exportResultEl = value; });
  defineRuntimeProperty("autoQualityEl", () => ctx.autoQualityEl, (value) => { ctx.autoQualityEl = value; });
  defineRuntimeProperty("effectsToggleEl", () => ctx.effectsToggleEl, (value) => { ctx.effectsToggleEl = value; });
  defineRuntimeProperty("performanceLabelEl", () => ctx.performanceLabelEl, (value) => { ctx.performanceLabelEl = value; });
  defineRuntimeProperty("importProjectEl", () => ctx.importProjectEl, (value) => { ctx.importProjectEl = value; });
  defineRuntimeProperty("importPhotoEl", () => ctx.importPhotoEl, (value) => { ctx.importPhotoEl = value; });
  defineRuntimeProperty("importPickEl", () => ctx.importPickEl, (value) => { ctx.importPickEl = value; });
  defineRuntimeProperty("importPickRowEl", () => ctx.importPickRowEl, (value) => { ctx.importPickRowEl = value; });
  defineRuntimeProperty("importResetEl", () => ctx.importResetEl, (value) => { ctx.importResetEl = value; });
  defineRuntimeProperty("importStateEl", () => ctx.importStateEl, (value) => { ctx.importStateEl = value; });
  defineRuntimeProperty("tiktokUrlEl", () => ctx.tiktokUrlEl, (value) => { ctx.tiktokUrlEl = value; });
  defineRuntimeProperty("tiktokGoEl", () => ctx.tiktokGoEl, (value) => { ctx.tiktokGoEl = value; });
  defineRuntimeProperty("tiktokStateEl", () => ctx.tiktokStateEl, (value) => { ctx.tiktokStateEl = value; });
  defineRuntimeProperty("shareUrlEl", () => ctx.shareUrlEl, (value) => { ctx.shareUrlEl = value; });
  defineRuntimeProperty("shareGoEl", () => ctx.shareGoEl, (value) => { ctx.shareGoEl = value; });
  defineRuntimeProperty("shareStateEl", () => ctx.shareStateEl, (value) => { ctx.shareStateEl = value; });
  defineRuntimeProperty("sharePickEl", () => ctx.sharePickEl, (value) => { ctx.sharePickEl = value; });
  defineRuntimeProperty("sharePickRowEl", () => ctx.sharePickRowEl, (value) => { ctx.sharePickRowEl = value; });
  defineRuntimeProperty("driveUrlEl", () => ctx.driveUrlEl, (value) => { ctx.driveUrlEl = value; });
  defineRuntimeProperty("driveGoEl", () => ctx.driveGoEl, (value) => { ctx.driveGoEl = value; });
  defineRuntimeProperty("driveStateEl", () => ctx.driveStateEl, (value) => { ctx.driveStateEl = value; });
  defineRuntimeProperty("driveAudioUrlEl", () => ctx.driveAudioUrlEl, (value) => { ctx.driveAudioUrlEl = value; });
  defineRuntimeProperty("driveAudioGoEl", () => ctx.driveAudioGoEl, (value) => { ctx.driveAudioGoEl = value; });
  defineRuntimeProperty("driveAudioStateEl", () => ctx.driveAudioStateEl, (value) => { ctx.driveAudioStateEl = value; });
  defineRuntimeProperty("photoGalleryEl", () => ctx.photoGalleryEl, (value) => { ctx.photoGalleryEl = value; });
  defineRuntimeProperty("loopLabelEl", () => ctx.loopLabelEl, (value) => { ctx.loopLabelEl = value; });
  defineRuntimeProperty("iconSvg", () => ctx.iconSvg, (value) => { ctx.iconSvg = value; });
  defineRuntimeProperty("iconMarkup", () => ctx.iconMarkup, (value) => { ctx.iconMarkup = value; });
  defineRuntimeProperty("wideLayoutQuery", () => ctx.wideLayoutQuery, (value) => { ctx.wideLayoutQuery = value; });
  defineRuntimeProperty("busyLabelEl", () => ctx.busyLabelEl, (value) => { ctx.busyLabelEl = value; });
  defineRuntimeProperty("busyDetailEl", () => ctx.busyDetailEl, (value) => { ctx.busyDetailEl = value; });
  defineRuntimeProperty("busyTasks", () => ctx.busyTasks, (value) => { ctx.busyTasks = value; });
  defineRuntimeProperty("busyActive", () => ctx.busyActive, (value) => { ctx.busyActive = value; });
  defineRuntimeProperty("resumePlaybackAfterBusy", () => ctx.resumePlaybackAfterBusy, (value) => { ctx.resumePlaybackAfterBusy = value; });
  defineRuntimeProperty("skipVideoWait", () => ctx.skipVideoWait, (value) => { ctx.skipVideoWait = value; });
  defineRuntimeProperty("videoWaitRunId", () => ctx.videoWaitRunId, (value) => { ctx.videoWaitRunId = value; });
  defineRuntimeProperty("waitNextFrame", () => ctx.waitNextFrame, (value) => { ctx.waitNextFrame = value; });
  defineRuntimeProperty("audioTracks", () => ctx.audioTracks, (value) => { ctx.audioTracks = value; });
  defineRuntimeProperty("activeScene", () => ctx.scene, (value) => { ctx.scene = value; });
  defineRuntimeProperty("renderEngine", () => ctx.renderEngine, (value) => { ctx.renderEngine = value; });
  defineRuntimeProperty("mainAudioEl", () => ctx.mainAudioEl, (value) => { ctx.mainAudioEl = value; });
  defineRuntimeProperty("audioLoadToken", () => ctx.audioLoadToken, (value) => { ctx.audioLoadToken = value; });
  defineRuntimeProperty("isInstantMode", () => ctx.instantMode, (value) => { ctx.instantMode = value; });
  defineRuntimeProperty("videoAudioSlotKeys", () => ctx.videoAudioSlotKeys, (value) => { ctx.videoAudioSlotKeys = value; });
  defineRuntimeProperty("videoAudioEntries", () => ctx.videoAudioEntries, (value) => { ctx.videoAudioEntries = value; });
  defineRuntimeProperty("playheadTimeMs", () => ctx.playheadMs, (value) => { ctx.playheadMs = value; });
  defineRuntimeProperty("lastFrameTimestamp", () => ctx.lastFrameTimestamp, (value) => { ctx.lastFrameTimestamp = value; });
  defineRuntimeProperty("lastRenderErrorMessage", () => ctx.lastRenderErrorMessage, (value) => { ctx.lastRenderErrorMessage = value; });
  defineRuntimeProperty("targetFpsValue", () => ctx.targetFpsValue, (value) => { ctx.targetFpsValue = value; });
  defineRuntimeProperty("isDirty", () => ctx.dirty, (value) => { ctx.dirty = value; });
  defineRuntimeProperty("lastRenderTimestamp", () => ctx.lastRenderTimestamp, (value) => { ctx.lastRenderTimestamp = value; });
  defineRuntimeProperty("smoothedFrameMs", () => ctx.smoothedFrameMs, (value) => { ctx.smoothedFrameMs = value; });
  defineRuntimeProperty("lastQualityDropAt", () => ctx.lastQualityDropAt, (value) => { ctx.lastQualityDropAt = value; });
  defineRuntimeProperty("recentFrameTimestamps", () => ctx.recentFrameTimestamps, (value) => { ctx.recentFrameTimestamps = value; });
  defineRuntimeProperty("isPlayingState", () => ctx.playing, (value) => { ctx.playing = value; });
  defineRuntimeProperty("isLoopEnabled", () => ctx.loopEnabled, (value) => { ctx.loopEnabled = value; });
  defineRuntimeProperty("mainAudioBlocked", () => ctx.mainAudioBlocked, (value) => { ctx.mainAudioBlocked = value; });
  defineRuntimeProperty("isScrubbingSeek", () => ctx.isScrubbingSeek, (value) => { ctx.isScrubbingSeek = value; });
  defineRuntimeProperty("lastStatusUpdateAt", () => ctx.lastStatusUpdateAt, (value) => { ctx.lastStatusUpdateAt = value; });
  defineRuntimeProperty("performanceText", () => ctx.performanceText, (value) => { ctx.performanceText = value; });
  defineRuntimeProperty("renderErrorCount", () => ctx.renderErrorCount, (value) => { ctx.renderErrorCount = value; });
  defineRuntimeProperty("exportRunning", () => ctx.exportRunning, (value) => { ctx.exportRunning = value; });
  defineRuntimeProperty("exportCancelRequested", () => ctx.exportCancelRequested, (value) => { ctx.exportCancelRequested = value; });
  defineRuntimeProperty("exportResultUrl", () => ctx.exportResultUrl, (value) => { ctx.exportResultUrl = value; });
  defineRuntimeProperty("exportStateText", () => ctx.exportStateText, (value) => { ctx.exportStateText = value; });
  defineRuntimeProperty("exportErrorMessage", () => ctx.exportErrorMessage, (value) => { ctx.exportErrorMessage = value; });
  defineRuntimeProperty("audioRate", () => ctx.audioRate, (value) => { ctx.audioRate = value; });
  defineRuntimeProperty("audioOffsetMs", () => ctx.audioOffsetMs, (value) => { ctx.audioOffsetMs = value; });
  defineRuntimeProperty("effectIndexPromise", () => ctx.effectIndexPromise, (value) => { ctx.effectIndexPromise = value; });
  defineRuntimeProperty("sampleNames", () => ctx.sampleNames, (value) => { ctx.sampleNames = value; });
  defineRuntimeProperty("mediaChoiceByUri", () => ctx.mediaChoiceByUri, (value) => { ctx.mediaChoiceByUri = value; });
  defineRuntimeProperty("mediaElementCache", () => ctx.mediaElementCache, (value) => { ctx.mediaElementCache = value; });
  defineRuntimeProperty("sampleEntries", () => ctx.sampleEntries, (value) => { ctx.sampleEntries = value; });
  defineRuntimeProperty("mediaByName", () => ctx.mediaByName, (value) => { ctx.mediaByName = value; });
  defineRuntimeProperty("mediaRegistry", () => ctx.mediaRegistry, (value) => { ctx.mediaRegistry = value; });
  defineRuntimeProperty("sceneMediaEntries", () => ctx.sceneMediaEntries, (value) => { ctx.sceneMediaEntries = value; });
  defineRuntimeProperty("uploadedSceneFiles", () => ctx.uploadedSceneFiles, (value) => { ctx.uploadedSceneFiles = value; });
  defineRuntimeProperty("uploadedGroupFiles", () => ctx.uploadedGroupFiles, (value) => { ctx.uploadedGroupFiles = value; });
  defineRuntimeProperty("ownedObjectUrls", () => ctx.ownedObjectUrls, (value) => { ctx.ownedObjectUrls = value; });
  defineRuntimeProperty("loadedProjectText", () => ctx.loadedProjectText, (value) => { ctx.loadedProjectText = value; });
  defineRuntimeProperty("loadedProjectFilename", () => ctx.loadedProjectFilename, (value) => { ctx.loadedProjectFilename = value; });
  defineRuntimeProperty("selectedSceneFileIndex", () => ctx.selectedSceneFileIndex, (value) => { ctx.selectedSceneFileIndex = value; });
  defineRuntimeProperty("uploadedAudioUrl", () => ctx.uploadedAudioUrl, (value) => { ctx.uploadedAudioUrl = value; });
  registerRuntimeExports({
    resolveSlotMediaName: ctx.resolveSlotMediaName,
    syncRangeFill: ctx.syncRangeFill,
    activateTab: ctx.activateTab,
    placeLayerPane: ctx.placeLayerPane,
    appendLogMessage: ctx.appendLog,
    startBusyTask: ctx.startBusyTask,
    updateBusyTask: ctx.updateBusyTask,
    finishBusyTask: ctx.finishBusyTask,
    showBusyError: ctx.showBusyError,
    runWithBusyIndicator: ctx.runWithBusyIndicator,
    firstAudioInTimeMs: ctx.firstAudioInTimeMs,
    firstAudioDurationMs: ctx.firstAudioDurationMs,
    disposeAudioTracks: ctx.disposeAudioTracks,
    resolveLayerAudioSource: ctx.resolveLayerAudioSource,
    resolvePresetAudio: ctx.resolvePresetAudio,
    collectMediaLayers: ctx.collectMediaLayers,
    collectAudioLayers: ctx.collectAudioLayers,
    rebuildAudioTracks: ctx.rebuildAudioTracks,
    isLayerMuted: ctx.isLayerMuted,
    audioTrackWindow: ctx.audioTrackWindow,
    syncAllAudio: ctx.syncAllAudio,
    seekMainAudioToPlayhead: ctx.seekMainAudioToPlayhead,
    setAudioRate: ctx.setAudioRate,
    updateSyncStatus: ctx.updateSyncStatus,
    targetFps: ctx.targetFps,
    setSampleEntries: ctx.setSampleEntries,
    registerPackageMedia: ctx.registerPackageMedia,
    clearPackageMedia: ctx.clearPackageMedia,
    lookupMedia: ctx.lookupMedia,
    collectSceneMediaEntries: ctx.collectSceneMediaEntries,
    waitMediaReady: ctx.waitMediaReady,
    buildImageMediaMap: ctx.buildImageMediaMap,
    fitPreviewStage: ctx.fitPreviewStage,
    isVideoMedia: ctx.isVideoMedia,
    createMediaThumbnail: ctx.createMediaThumbnail,
    renderMediaSlots: ctx.renderMediaSlots,
    openMediaPicker: ctx.openMediaPicker
  });
  defineRuntimeProperty("syncStateEl", () => ctx.syncStateEl, (value) => { ctx.syncStateEl = value; });
}
