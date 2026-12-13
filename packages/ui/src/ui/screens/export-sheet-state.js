import { mcInternal } from '../shared/ui-store.js';
import {
  resolveExportRangeMs,
  validateExportRangeSeconds,
  formatSeconds,
} from '../../core/export/export-range.js';

// rangeEndSec stays null for "scene end" so the default export is
// always the full timeline, even after the scene duration changes.
export const videoChoice = {
  resolution: '720',
  frameRate: 30,
  quality: 0.5,
  codec: 'h264',
  rangeStartSec: 0,
  rangeEndSec: null,
};

export function engine() {
  return window.__MC_INTERNAL || mcInternal;
}

export function saveBlob(blob, filename) {
  const link = document.createElement('a');
  link.download = filename;
  link.href = URL.createObjectURL(blob);
  link.click();
}

export function sceneTitle(fallback) {
  return engine()?.activeScene?.title || fallback;
}

export function logExportStep(message) {
  const now = new Date();
  const pad = (value, width = 2) => String(value).padStart(width, '0');
  const clock = `${pad(now.getHours())}:${pad(now.getMinutes())}:`
    + `${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
  console.log(`[EXPORT] ${clock} ${message}`);
}

export function sceneDurationSec() {
  return Math.max(0, (engine()?.activeScene?.durationMs || 0) / 1000);
}

// The range the next video/sequence export will use, resolved
// against the current scene. error is set when the sheet inputs do
// not describe an exportable range.
export function currentRange() {
  const durationSec = sceneDurationSec();
  const startSec = videoChoice.rangeStartSec;
  const endSec = videoChoice.rangeEndSec == null ? durationSec : videoChoice.rangeEndSec;
  const error = durationSec > 0
    ? validateExportRangeSeconds({ startSec, endSec, durationSec })
    : null;
  const range = resolveExportRangeMs({
    startMs: (Number(startSec) || 0) * 1000,
    endMs: videoChoice.rangeEndSec == null ? null : (Number(endSec) || 0) * 1000,
    durationMs: durationSec * 1000,
  });
  return { ...range, startSec, endSec, durationSec, error };
}

export function setRangeSeconds(startSec, endSec) {
  videoChoice.rangeStartSec = startSec;
  videoChoice.rangeEndSec = endSec;
}

// Union of the selected layers on the timeline, falling back to the
// current layer. Null when nothing is selected.
export function selectedLayerRangeSeconds() {
  const runtime = engine();
  const durationSec = sceneDurationSec();
  if (!runtime || !(durationSec > 0)) return null;
  let layers = [];
  try {
    const selectedIds = runtime.selectedLayerIds;
    if (selectedIds?.size && typeof runtime.resolveLayer === 'function') {
      layers = [...selectedIds].map((id) => runtime.resolveLayer(id)).filter(Boolean);
    }
    if (!layers.length && typeof runtime.currentLayer === 'function') {
      const current = runtime.currentLayer();
      if (current) layers = [current];
    }
  } catch {
    return null;
  }
  if (!layers.length) return null;
  const startSec = Math.max(0, Math.min(...layers.map((layer) => (layer.startMs || 0) / 1000)));
  const endSec = Math.min(
    durationSec,
    Math.max(...layers.map((layer) => (layer.endMs == null ? durationSec : layer.endMs / 1000))),
  );
  if (!(endSec > startSec)) return null;
  return { startSec, endSec, layerCount: layers.length };
}

export function playheadSeconds() {
  const durationSec = sceneDurationSec();
  const playheadSec = Math.max(0, (engine()?.playheadTimeMs || 0) / 1000);
  return Math.min(playheadSec, durationSec);
}

function chosenExportType(sheet) {
  if (sheet.querySelector('#mc-export-settings-view')?.classList.contains('active')) {
    return 'video';
  }
  return sheet.querySelector('.mc-export-item.active')?.dataset.type || 'video';
}

export function rangeAppliesTo(sheet) {
  const type = chosenExportType(sheet);
  return type === 'video' || type === 'sequence';
}

// Sync the range inputs, summary, validation message, quick-button
// states, and the EXPORT button with videoChoice. syncInputs is off
// while typing so the field being edited is never rewritten.
export function refreshRangeControls(sheet, { syncInputs = false } = {}) {
  const block = sheet.querySelector('#mc-export-range');
  if (!block) {
    refreshEstimates(sheet);
    return;
  }
  const applies = rangeAppliesTo(sheet);
  block.style.display = applies ? 'flex' : 'none';

  const range = currentRange();
  const startInput = sheet.querySelector('#mc-range-start');
  const endInput = sheet.querySelector('#mc-range-end');
  if (syncInputs) {
    if (startInput) {
      startInput.value = Number.isFinite(range.startSec) ? formatSeconds(range.startSec) : '';
    }
    if (endInput) {
      endInput.value = Number.isFinite(range.endSec) ? formatSeconds(range.endSec) : '';
    }
  }
  for (const input of [startInput, endInput]) {
    if (!input) continue;
    input.max = formatSeconds(range.durationSec);
    input.classList.toggle('invalid', Boolean(range.error));
  }

  const summary = sheet.querySelector('#mc-range-summary');
  if (summary) {
    summary.textContent = range.isPartial
      ? `${formatSeconds(range.rangeMs / 1000)}s of ${formatSeconds(range.durationSec)}s`
      : `Full timeline (${formatSeconds(range.durationSec)}s)`;
  }
  const errorNode = sheet.querySelector('#mc-range-error');
  if (errorNode) {
    errorNode.textContent = range.error || '';
    errorNode.hidden = !range.error;
  }

  const layerButton = sheet.querySelector('#mc-range-layer');
  if (layerButton) layerButton.disabled = !selectedLayerRangeSeconds();
  const playheadButton = sheet.querySelector('#mc-range-playhead');
  if (playheadButton) {
    const playheadSec = playheadSeconds();
    playheadButton.disabled = !(playheadSec > 0 && playheadSec < range.durationSec - 0.1);
  }

  const exportButton = sheet.querySelector('#mc-btn-do-export');
  if (exportButton) exportButton.disabled = applies && Boolean(range.error);
  refreshEstimates(sheet);
}

function bitrateMbps() {
  const height = Number.parseInt(videoChoice.resolution, 10) || 720;
  const width = Math.round((height * 9) / 16);
  const raw = (width * height * videoChoice.frameRate * videoChoice.quality * 0.08) / 1000000;
  return Math.max(1, Math.min(40, raw));
}

export function refreshEstimates(sheet) {
  const range = currentRange();
  const seconds = range.isPartial && !range.error
    ? Math.max(0.1, range.rangeMs / 1000)
    : Math.max(1, (engine()?.activeScene?.durationMs || 3000) / 1000);
  const megabits = bitrateMbps();
  const sizeMb = ((megabits + 0.128) * seconds) / 8;
  const sizeNode = sheet.querySelector('#mc-exp-est-size');
  if (sizeNode) sizeNode.textContent = `~${sizeMb.toFixed(1)} MB`;
  const qualityNode = sheet.querySelector('#mc-settings-quality-label');
  if (qualityNode) qualityNode.textContent = `${megabits.toFixed(2)} Mbps`;
  const summary = sheet.querySelector('#mc-video-desc-label');
  if (summary) {
    const height = Number.parseInt(videoChoice.resolution, 10) || 720;
    const rangeLabel = range.isPartial && !range.error
      ? ` · ${formatSeconds(range.startMs / 1000)}-${formatSeconds(range.endMs / 1000)}s`
      : '';
    summary.textContent = `MP4 · ${height}p · ${videoChoice.frameRate} fps${rangeLabel}`;
  }
}

export function syncVideoControls(sheet) {
  const quickResolution = sheet.querySelector('#mc-quick-res');
  const quickFrameRate = sheet.querySelector('#mc-quick-fps');
  const detailResolution = sheet.querySelector('#mc-settings-res');
  if (quickResolution) quickResolution.value = videoChoice.resolution;
  if (detailResolution) detailResolution.value = videoChoice.resolution;
  if (quickFrameRate) quickFrameRate.value = String(videoChoice.frameRate);
  sheet.querySelectorAll('#mc-fps-segmented .mc-segmented-btn').forEach((button) => {
    button.classList.toggle('active', button.dataset.fps === String(videoChoice.frameRate));
  });
  sheet.querySelectorAll('#mc-codec-segmented .mc-segmented-btn').forEach((button) => {
    button.classList.toggle('active', button.dataset.codec === videoChoice.codec);
  });
  const frameRateLabel = sheet.querySelector('#mc-settings-fps-label');
  if (frameRateLabel) frameRateLabel.textContent = `${videoChoice.frameRate} fps`;
  refreshRangeControls(sheet);
}

export function showSheetPage(sheet, page) {
  const showingSettings = page === 'settings';
  sheet.querySelector('#mc-export-list-view').classList.toggle('hidden', showingSettings);
  sheet.querySelector('#mc-export-settings-view').classList.toggle('active', showingSettings);
  sheet.querySelector('#mc-export-back').classList.toggle('visible', showingSettings);
  sheet.querySelector('#mc-export-title').textContent = showingSettings
    ? 'Export Settings'
    : 'Export and Share';
  refreshRangeControls(sheet);
}
