import { registerRuntimeExports, defineRuntimeProperty } from '../../core/state/runtime-shared.js';
import { parseHexColor, createElasticEasing, parseEasingExpression, resolveEasingFunction } from '../../core/easing/easing.js';
import { evaluateLayerGain, indexSceneHierarchy, formatRgbaString } from '../../core/geometry/geometry.js';
import { WebGLRenderEngine, probeExportCapabilities } from '../../effects/webgl/engine/webgl-engine.js';
import { getActiveScene, groupStackRef, getRuntimeState } from '../../core/state/engine-runtime.js';
import { createDesktopUndoBridge } from './desktop-undo-bridge.js';
import { initDesktopMultiSelect } from './desktop-multi-select.js';
import { installThemeStyles } from './desktop-theme-styles.js';
import { createSimpleMode } from './desktop-simple-mode.js';
import { createDesktopTopbar } from './desktop-topbar.js';
import { createBulkMedia } from './desktop-bulk-media.js';
import { matchesAcceptList, projectFileAccept } from '../../core/native/addon-import-client.js';

export function initDesktopToolbar() {
  const live = getRuntimeState();
  const undoBridge = createDesktopUndoBridge({ liveState: live });
  const { undoScene, redoScene } = undoBridge;

  const byId = id => document.getElementById(id);
  const simpleMode = createSimpleMode(live, byId);
  const topbar = createDesktopTopbar(live, byId, undoScene, redoScene);
  createBulkMedia(live, byId).init();

  function openProjectFromPath() {
    const match = /\/project\/([A-Za-z0-9_-]{8,64})/.exec(location.pathname);
    if (!match) return;
    live.currentProjectId = match[1];
    setTimeout(() => live.openProjectById(match[1]), 0);
  }

  function bindFileDrop() {
    window.addEventListener("dragenter", event => {
      if (event.dataTransfer && [...event.dataTransfer.types].includes("Files")) {
        live.inspectorToggleValue++;
        document.body.classList.add("dragging");
      }
    });
    window.addEventListener("dragleave", () => {
      live.inspectorToggleValue = Math.max(0, live.inspectorToggleValue - 1);
      if (!live.inspectorToggleValue) document.body.classList.remove("dragging");
    });
    window.addEventListener("dragover", event => event.preventDefault());
    window.addEventListener("drop", event => {
      event.preventDefault();
      live.inspectorToggleValue = 0;
      document.body.classList.remove("dragging");
      const files = [...((event.dataTransfer && event.dataTransfer.files) || [])];
      if (!files.length || !live.renderEngine) return;
      (async () => {
        // Native project files plus whatever an installed import
        // addon declares in its manifest accept list.
        const accept = await projectFileAccept().catch(() => ".json,application/json");
        const isProjectFile = file => matchesAcceptList(file.name, file.type, accept);
        const projectFiles = files.filter(isProjectFile);
        const mediaFiles = files.filter(file => !projectFiles.includes(file));
        if (projectFiles.length) await live.importProjectFiles(projectFiles);
        for (const file of mediaFiles) {
          if (/^audio\//.test(file.type) && live.addAudioFileLayer) await live.addAudioFileLayer(file);
          else if (live.addMediaFileLayer) await live.addMediaFileLayer(file);
          else await live.importMediaFiles([file]);
        }
      })().catch(error => live.appendLogMessage("[IMPORT] " + error.message));
    });
  }

  function bindTrackContextMenu() {
    const tracks = byId("timeline-tracks");
    if (!tracks || tracks.__ctxBound) return;
    tracks.__ctxBound = true;
    tracks.addEventListener("contextmenu", event => {
      const track = event.target && event.target.closest && event.target.closest(".tl-track");
      const layer = track && track.__layer;
      if (!layer) return;
      event.preventDefault();
      event.stopPropagation();
      live.openLayerMenu(layer, event.clientX, event.clientY);
    });
  }

  installThemeStyles(byId);
  openProjectFromPath();
  bindFileDrop();
  bindTrackContextMenu();
  if (live.isSimpleMode) simpleMode.bindSimpleModeControls();
  live.bootPlayer().catch(error => {
    live.appendLogMessage("[ERROR] " + error.message);
    live.subtitleEl.textContent = "Failed to load project";
    live.showBusyError("Failed to load project: " + error.message);
    const bootError = byId("bootError");
    const bootErrorText = byId("bootErrorText");
    if (bootError && bootErrorText) {
      bootErrorText.textContent = "\n" + (error.stack || error.message || String(error));
      bootError.style.display = "block";
    }
  });
  topbar.initTopbar();

  defineRuntimeProperty("selectedTextIndex", simpleMode.getSelectedTextIndex, simpleMode.setSelectedTextIndex);
  registerRuntimeExports({
    renderSimpleMediaSlots: simpleMode.renderMediaSlots,
    renderAudioSlots: simpleMode.renderAudioSlots,
    renderTextSlots: simpleMode.renderTextSlots,
    setSimpleModeInUrl: simpleMode.setSimpleModeInUrl,
    setLandingVisible: simpleMode.setLandingVisible
  });
  initDesktopMultiSelect({ liveState: live, undoBridge });
}
