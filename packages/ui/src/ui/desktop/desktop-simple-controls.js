import { getActiveScene } from '../../core/state/engine-runtime.js';
import { pickFiles } from './desktop-simple-file-picker.js';

export function createSimpleControls(live, byId, media, text) {
  function showSimpleTab(tabName) {
    document.querySelectorAll("#sTabs .s-tab").forEach(tab => {
      tab.classList.toggle("active", tab.dataset.s === tabName);
    });
    for (const name of ["media", "audio", "text"]) {
      byId("sp-" + name).hidden = name !== tabName;
    }
  }

  function setSimpleModeInUrl(enabled) {
    const url = new URL(location.href);
    if (enabled) url.searchParams.set("mode", "simple");
    else url.searchParams.delete("mode");
    location.href = url.toString();
  }

  function setLandingVisible(showStart) {
    const startPanel = byId("sp-start");
    if (!startPanel) return;
    startPanel.hidden = !showStart;
    for (const id of ["sp-media", "sp-audio", "sp-text", "sTabs", "sTransport"]) {
      const element = byId(id);
      if (element) element.hidden = Boolean(showStart);
    }
    if (showStart) {
      byId("sTitle").textContent = "Enter a MotionCraft link";
      byId("sMotionCraftError").hidden = true;
      byId("sMotionCraftInput").focus({ preventScroll: true });
    } else {
      byId("sTabs").hidden = false;
      byId("sTransport").hidden = false;
    }
  }

  async function loadPresetFromInput() {
    const input = byId("sMotionCraftInput");
    const errorElement = byId("sMotionCraftError");
    const value = input ? input.value.trim() : "";
    if (!value) {
      errorElement.textContent = "Enter a MotionCraft link first.";
      errorElement.hidden = false;
      return;
    }
    errorElement.hidden = true;
    const loadButton = byId("sMotionCraftLoad");
    if (loadButton) loadButton.disabled = true;
    try {
      await window.MC.loadPreset(value);
      setLandingVisible(false);
      showSimpleTab("media");
    } catch (error) {
      errorElement.textContent = "Failed to open preset: " + error.message;
      errorElement.hidden = false;
      live.appendLogMessage("[SIMPLE] " + error.message);
    } finally {
      if (loadButton) loadButton.disabled = false;
    }
  }

  function formatClock(milliseconds) {
    const totalSeconds = Math.floor(milliseconds / 1000);
    const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
    const seconds = String(totalSeconds % 60).padStart(2, "0");
    return minutes + ":" + seconds;
  }

  function bindSimpleModeControls() {
    const root = document.documentElement;
    const seek = byId("sSeek");
    const playButton = byId("sPlay");
    const timeLabel = byId("sTime");
    const exportButton = byId("sExportBtn");
    const exportLabel = byId("sExportTxt");
    let scrubbing = false;
    let lastPlayingState = null;

    document.querySelectorAll("#sTabs .s-tab").forEach(tab => {
      tab.addEventListener("click", () => showSimpleTab(tab.dataset.s));
    });
    byId("sModeBtn")?.addEventListener("click", () => setSimpleModeInUrl(false));
    byId("sSettingsBtn")?.addEventListener("click", () => {
      live.refreshEngineControls();
      live.settingsDialogEl.showModal();
    });
    byId("sMotionCraftLoad")?.addEventListener("click", loadPresetFromInput);
    byId("sMotionCraftInput")?.addEventListener("keydown", event => {
      if (event.key === "Enter") loadPresetFromInput();
    });

    playButton.addEventListener("click", () => live.setPlaying(!live.isPlayingState));
    seek.addEventListener("pointerdown", () => { scrubbing = true; });
    window.addEventListener("pointerup", () => { scrubbing = false; });
    seek.addEventListener("input", () => {
      live.syncRangeFill(seek);
      live.seekEl.value = seek.value;
      live.seekEl.dispatchEvent(new Event("input", { bubbles: true }));
    });

    byId("sFillAll").addEventListener("click", () => {
      pickFiles("image/*,video/*", true, files => {
        media.replaceAllMedia(files).catch(error => live.appendLogMessage("[SIMPLE] " + error.message));
      });
    });

    text.bindTextEdit();

    const closeExportPanel = () => root.classList.remove("s-export");
    exportButton.addEventListener("click", () => {
      const codec = byId("expCodec");
      const audioRate = byId("expAudioSr");
      if (codec) codec.value = "h264";
      if (audioRate) audioRate.value = "auto";
      if (!live.exportRunning) {
        const startSeconds = byId("expStartSec");
        if (startSeconds) startSeconds.value = "0";
        if (typeof live.syncExportRange === "function") live.syncExportRange();
      }
      root.classList.add("s-export");
    });
    byId("sExportClose").addEventListener("click", closeExportPanel);
    byId("panes").addEventListener("click", event => {
      if (event.target === byId("panes")) closeExportPanel();
    });

    setInterval(() => {
      const scene = getActiveScene();
      if (scene) {
        const totalMs = Math.round(scene.durationMs);
        if (seek.max !== String(totalMs)) seek.max = String(totalMs);
        if (!scrubbing) {
          seek.value = String(Math.round(live.playheadTimeMs));
          live.syncRangeFill(seek);
        }
        timeLabel.textContent = formatClock(live.playheadTimeMs) + " · " + formatClock(scene.durationMs);
      }
      if (lastPlayingState !== live.isPlayingState) {
        lastPlayingState = live.isPlayingState;
        playButton.innerHTML = '<svg class="i"><use href="#i-' + (live.isPlayingState ? "pause" : "play") + '"/></svg>';
      }
      const exportPercent = live.exportRunning && live.exportBarEl.max
        ? Math.round(Number(live.exportBarEl.value) / Number(live.exportBarEl.max) * 100)
        : null;
      const nextLabel = exportPercent === null ? "Export" : exportPercent + "%";
      if (exportLabel.textContent !== nextLabel) exportLabel.textContent = nextLabel;
    }, 150);
  }

  return { setSimpleModeInUrl, setLandingVisible, bindSimpleModeControls };
}
