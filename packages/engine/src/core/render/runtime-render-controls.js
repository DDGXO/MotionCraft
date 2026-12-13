import { sharedRuntimeState } from '../state/runtime-shared.js';

export function initRuntimeRenderControls(ctx) {
  const runtime = sharedRuntimeState;
  const setPlaying = (...args) => ctx.setPlaying(...args);
  const seekTo = (...args) => ctx.seekTo(...args);

  const bitrateLabel = document.getElementById('expBitrateLabel');
  const exportStartInput = document.getElementById('expStartSec');
  const exportEndInput = document.getElementById('expEndSec');
  const exportStartLabel = document.getElementById('expStartSecLabel');
  const exportEndLabel = document.getElementById('expEndSecLabel');

  function resetRangeInput(input, fallback) {
    if (!input) return;
    const value = input.getAttribute('data-default') ?? fallback ?? input.min;
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function updateBitrateLabel() {
    const factor = Number(runtime.exportBitrateEl.value) || 0.08;
    let label = 'File Jumbo';
    if (factor <= 0.05) label = 'Burik Enteng';
    else if (factor <= 0.1) label = 'Hemat';
    else if (factor <= 0.2) label = 'Low';
    else if (factor <= 0.35) label = 'Currently';
    else if (factor <= 0.5) label = 'Lumayan';
    else if (factor <= 0.75) label = 'Clear';
    else if (factor <= 1) label = 'Makan Memory';
    else if (factor <= 1.25) label = 'Boros Memory';
    else if (factor <= 1.5) label = 'Height';
    else if (factor <= 2) label = 'Extreme';
    bitrateLabel.textContent = `${label} (${factor.toFixed(2)}×)`;
  }

  function refreshExportRangeLabels() {
    const durationSec = runtime.activeScene ? runtime.activeScene.durationMs / 1000 : 0;
    const startSec = Number(exportStartInput?.value) || 0;
    const endSec = Number(exportEndInput?.value) || durationSec;
    if (exportStartLabel) exportStartLabel.textContent = `${startSec.toFixed(1)} s`;
    if (exportEndLabel) {
      exportEndLabel.textContent = endSec >= durationSec - 0.05 ? 'full' : `${endSec.toFixed(1)} s`;
    }
    if (exportStartInput) runtime.syncRangeFill(exportStartInput);
    if (exportEndInput) runtime.syncRangeFill(exportEndInput);
  }

  function syncExportRange() {
    if (!runtime.activeScene) return;
    const durationSec = runtime.activeScene.durationMs / 1000;
    const step = Math.max(0.01, durationSec / 1000).toFixed(3);
    if (exportStartInput) {
      exportStartInput.max = durationSec;
      exportStartInput.step = step;
    }
    if (exportEndInput) {
      exportEndInput.max = durationSec;
      exportEndInput.step = step;
      exportEndInput.value = durationSec;
    }
    refreshExportRangeLabels();
  }

  function nudgePlayhead(deltaMs) {
    if (!runtime.activeScene) return;
    seekTo(Math.max(0, Math.min(runtime.activeScene.durationMs, runtime.playheadTimeMs + deltaMs)));
  }

  function wireControls() {
    runtime.playEl.addEventListener('click', () => setPlaying(!runtime.isPlayingState));

    runtime.importProjectEl.addEventListener('change', (event) => {
      const files = [...event.target.files];
      event.target.value = '';
      if (!runtime.renderEngine) {
        runtime.appendLogMessage('[IMPORT] Please wait for the renderer to finish initializing.');
        return;
      }
      runtime.importProjectFiles(files).catch((error) => {
        runtime.appendLogMessage(`[IMPORT] ${error.message}`);
      });
    });
    runtime.importPhotoEl.addEventListener('change', (event) => {
      const files = [...event.target.files];
      event.target.value = '';
      runtime.importMediaFiles(files).catch((error) => {
        runtime.appendLogMessage(`[IMPORT] ${error.message}`);
      });
    });
    runtime.importPickEl.addEventListener('change', () => {
      runtime.assembleScene(Number(runtime.importPickEl.value), []).catch((error) => {
        runtime.appendLogMessage(`[IMPORT] ${error.message}`);
      });
    });
    runtime.importResetEl.addEventListener('click', () => {
      runtime.resetToSamplePreset().catch((error) => {
        runtime.appendLogMessage(`[IMPORT] ${error.message}`);
      });
    });
    runtime.tiktokGoEl.addEventListener('click', () => runtime.loadTikTokMedia());
    runtime.shareGoEl.addEventListener('click', () => runtime.loadShareLink());
    runtime.sharePickEl.addEventListener('change', () => {
      runtime.loadShareLink(runtime.sharePickEl.value);
    });
    runtime.driveGoEl.addEventListener('click', () => runtime.loadDriveProject());
    runtime.driveUrlEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') runtime.loadDriveProject();
    });
    document.getElementById('tl-bm').addEventListener('click', () => runtime.toggleBookmarkAtPlayhead());
    document.getElementById('tl-bm-next').addEventListener('click', () => runtime.jumpKeyframeDirection(1));
    document.getElementById('tl-bm-prev').addEventListener('click', () => runtime.jumpKeyframeDirection(-1));
    document.getElementById('tl-bm-sets')?.addEventListener('click', () => runtime.openBookmarkSetsDialog?.());
    runtime.driveAudioGoEl.addEventListener('click', () => runtime.loadDriveAudio());
    runtime.driveAudioUrlEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') runtime.loadDriveAudio();
    });

    document.querySelectorAll('.range-reset[data-reset]').forEach((button) => {
      button.addEventListener('click', () => {
        resetRangeInput(document.getElementById(button.dataset.reset), button.dataset.default);
      });
    });
    document.getElementById('seekReset').addEventListener('click', () => {
      seekTo(0);
      setPlaying(false);
    });

    runtime.exportBitrateEl.addEventListener('input', updateBitrateLabel);
    updateBitrateLabel();

    exportStartInput?.addEventListener('input', () => {
      if (exportEndInput && Number(exportStartInput.value) >= Number(exportEndInput.value)) {
        exportStartInput.value = Math.max(0, Number(exportEndInput.value) - 0.1);
      }
      refreshExportRangeLabels();
    });
    exportEndInput?.addEventListener('input', () => {
      if (exportStartInput && Number(exportEndInput.value) <= Number(exportStartInput.value)) {
        exportEndInput.value = Math.min(Number(exportEndInput.max) || 100, Number(exportStartInput.value) + 0.1);
      }
      refreshExportRangeLabels();
    });
    document.getElementById('expStartReset')?.addEventListener('click', () => {
      if (exportStartInput) exportStartInput.value = 0;
      refreshExportRangeLabels();
    });
    document.getElementById('expEndReset')?.addEventListener('click', () => {
      const durationSec = runtime.activeScene ? runtime.activeScene.durationMs / 1000 : 0;
      if (exportEndInput) exportEndInput.value = durationSec || 100;
      refreshExportRangeLabels();
    });
  }

  wireControls();

  return {
    syncExportRange,
    nudgePlayhead,
  };
}
