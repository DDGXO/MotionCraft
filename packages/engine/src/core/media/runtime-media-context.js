import { sharedRuntimeState } from '../state/runtime-shared.js';
import { loadExpConfig } from '../geometry/geometry.js';
import { createMediaRegistryTools } from './runtime-media-registry.js';
import { applyProjectFileAccept } from '../native/addon-import-client.js';

export function createRuntimeMediaContext() {
  const state = sharedRuntimeState;
  const ctx = {};
  const { MediaRegistry, findInRegistry, resolveSlotMediaName } =
    createMediaRegistryTools(state);

  ctx.experimentConfig = loadExpConfig();
  ctx.simpleMode = document.documentElement.classList.contains("simple");
  ctx.presetProjectUrl = "";
  ctx.defaultAudioUrl = "../preset/Sample.mp3";
  ctx.presetBaseUrl = "../preset/";
  ctx.pendingAudioUrl = ctx.defaultAudioUrl;
  ctx.mainAudioUrl = ctx.defaultAudioUrl;
  ctx.mainAudioName = ctx.defaultAudioUrl.split("/").pop();
  ctx.audioFileOptions = [{ name: "Sample.mp3", src: ctx.defaultAudioUrl }];
  ctx.audioUrlByName = new Map([["Sample.mp3", ctx.defaultAudioUrl]]);
  ctx.chosenAudioByLayerId = new Map();

  const byId = (id) => document.getElementById(id);
  ctx.logEl = byId("log");
  ctx.stageEl = byId("stage");
  ctx.subtitleEl = byId("subtitle");
  ctx.statusEl = byId("status");
  ctx.audioStateEl = byId("audioState");
  ctx.timeLabelEl = byId("timeLabel");
  ctx.seekEl = byId("seek");
  ctx.playEl = byId("play");
  ctx.loopButtonEl = byId("loopBtn");
  ctx.scaleEl = byId("scale");
  ctx.scaleLabelEl = byId("scaleLabel");
  ctx.mediaRowsEl = byId("mediaRows");
  ctx.qualityEl = byId("quality");
  ctx.resolutionLabelEl = byId("resLabel");
  ctx.viewCanvasEl = byId("view");
  ctx.debugCanvasEl = byId("debugCanvas");
  ctx.sizeScaleEl = byId("sizeScale");
  ctx.fpsTargetEl = byId("fpsTarget");
  ctx.fpsCustomEl = byId("fpsCustom");
  ctx.fpsCustomRowEl = byId("fpsCustomRow");
  ctx.syncStateEl = byId("syncState");
  ctx.rateEl = byId("rate");
  ctx.rateLabelEl = byId("rateLabel");
  ctx.rateAutoEl = byId("rateAuto");
  ctx.pitchKeepEl = byId("pitchKeep");
  ctx.offsetEl = byId("offset");
  ctx.offsetLabelEl = byId("offsetLabel");
  ctx.exportResolutionEl = byId("expRes");
  ctx.exportCodecEl = byId("expCodec");
  ctx.exportFpsEl = byId("expFps");
  ctx.exportFpsCustomEl = byId("expFpsCustom");
  ctx.exportFpsCustomRowEl = byId("expFpsCustomRow");
  ctx.exportBitrateEl = byId("expBitrate");
  ctx.exportStartEl = byId("expStart");
  ctx.exportCancelEl = byId("expCancel");
  ctx.exportBarEl = byId("expBar");
  ctx.exportStatsEl = byId("expStats");
  ctx.exportResultEl = byId("expResult");
  ctx.autoQualityEl = byId("autoQuality");
  ctx.effectsToggleEl = byId("fxToggle");
  ctx.performanceLabelEl = byId("perfLabel");
  ctx.importProjectEl = byId("impProject");
  applyProjectFileAccept(ctx.importProjectEl);
  ctx.importPhotoEl = byId("impPhoto");
  ctx.importPickEl = byId("impPick");
  ctx.importPickRowEl = byId("impPickRow");
  ctx.importResetEl = byId("impReset");
  ctx.importStateEl = byId("impState");
  ctx.tiktokUrlEl = byId("urlTiktok");
  ctx.tiktokGoEl = byId("urlTiktokGo");
  ctx.tiktokStateEl = byId("urlTiktokState");
  ctx.shareUrlEl = byId("urlShare");
  ctx.shareGoEl = byId("urlShareGo");
  ctx.shareStateEl = byId("urlShareState");
  ctx.sharePickEl = byId("urlSharePick");
  ctx.sharePickRowEl = byId("urlSharePickRow");
  ctx.driveUrlEl = byId("urlDrive");
  ctx.driveGoEl = byId("urlDriveGo");
  ctx.driveStateEl = byId("urlDriveState");
  ctx.driveAudioUrlEl = byId("urlDriveAudio");
  ctx.driveAudioGoEl = byId("urlDriveAudioGo");
  ctx.driveAudioStateEl = byId("urlDriveAudioState");
  ctx.photoGalleryEl = byId("photoGallery");
  ctx.loopLabelEl = byId("loopLabel");

  ctx.iconSvg = (name, sizeClass = "") => "<svg class=\"i " + sizeClass + "\" aria-hidden=\"true\"><use href=\"#i-" + name + "\"/></svg>";
  ctx.iconMarkup = {
    play: ctx.iconSvg("play", "sm"),
    pause: ctx.iconSvg("pause", "sm"),
    upload: ctx.iconSvg("upload", "sm"),
    eye: ctx.iconSvg("eye"),
    eyeOff: ctx.iconSvg("eyeoff")
  };

  ctx.tabButtons = [...document.querySelectorAll(".tab-btn")];
  ctx.tabNames = ["project", "media", "audio", "layer", "export"];
  ctx.tabPanes = Object.fromEntries(ctx.tabNames.map((name) => [name, byId("pane-" + name)]));
  ctx.panesEl = byId("panes");
  ctx.timelineDockEl = byId("timelineDock");
  ctx.wideLayoutQuery = window.matchMedia("(min-width: 900px) and (min-height: 620px)");
  ctx.activeTabName = "project";

  ctx.scene = null;
  ctx.renderEngine = null;
  ctx.mainAudioEl = null;
  ctx.audioLoadToken = 0;
  ctx.instantMode = false;
  ctx.hasSceneAudio = false;
  ctx.videoAudioSlotKeys = [];
  ctx.videoAudioEntries = [];
  ctx.playheadMs = 0;
  ctx.lastFrameTimestamp = 0;
  ctx.lastRenderErrorMessage = null;
  ctx.targetFpsValue = 30;
  ctx.dirty = true;
  ctx.lastRenderTimestamp = 0;
  ctx.smoothedFrameMs = 0;
  ctx.lastQualityDropAt = 0;
  ctx.recentFrameTimestamps = [];
  ctx.playing = false;
  ctx.loopEnabled = true;
  ctx.mainAudioBlocked = false;
  ctx.isScrubbingSeek = false;
  ctx.lastStatusUpdateAt = 0;
  ctx.performanceText = "fps - | frame -";
  ctx.renderErrorCount = 0;
  ctx.exportRunning = false;
  ctx.exportCancelRequested = false;
  ctx.exportResultUrl = null;
  ctx.exportStateText = "idle";
  ctx.exportErrorMessage = "";
  ctx.audioRate = 1;
  ctx.audioOffsetMs = 0;
  ctx.effectIndexPromise = null;
  ctx.sampleNames = [];
  ctx.mediaChoiceByUri = new Map();
  ctx.mediaElementCache = new Map();
  ctx.sampleEntries = [];
  ctx.mediaByName = new Map();
  ctx.mediaRegistry = new MediaRegistry();
  ctx.sceneMediaEntries = [];
  ctx.uploadedSceneFiles = [];
  ctx.uploadedGroupFiles = [];
  ctx.ownedObjectUrls = [];
  ctx.loadedProjectText = "";
  ctx.loadedProjectFilename = "";
  ctx.selectedSceneFileIndex = -1;
  ctx.uploadedAudioUrl = null;

  ctx.logLines = [];
  ctx.busyOverlayEl = byId("stageBusy");
  ctx.busyLabelEl = byId("busyLabel");
  ctx.busyDetailEl = byId("busyDetail");
  ctx.busyDismissEl = byId("busyDismiss");
  ctx.busyTasks = new Map();
  ctx.busyActive = false;
  ctx.busyErrorText = "";
  ctx.resumePlaybackAfterBusy = false;
  ctx.skipVideoWait = false;
  ctx.videoWaitRunId = 0;
  ctx.waitNextFrame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  ctx.audioTracks = [];
  ctx.audioTrackById = new Map();
  ctx.mediaPickerDialog = byId("mediaPickerDlg");
  ctx.mediaPickerGrid = byId("mediaPickerGrid");
  ctx.mediaPickerTitle = byId("mediaPickerTitle");

  ctx.findInRegistry = findInRegistry;
  ctx.resolveSlotMediaName = resolveSlotMediaName;

  return ctx;
}

