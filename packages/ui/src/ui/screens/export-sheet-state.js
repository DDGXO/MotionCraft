import { mcInternal } from '../shared/ui-store.js';

export const videoChoice = { resolution: '720', frameRate: 30, quality: 0.5, codec: 'h264' };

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

function bitrateMbps() {
  const height = Number.parseInt(videoChoice.resolution, 10) || 720;
  const width = Math.round((height * 9) / 16);
  const raw = (width * height * videoChoice.frameRate * videoChoice.quality * 0.08) / 1000000;
  return Math.max(1, Math.min(40, raw));
}

export function refreshEstimates(sheet) {
  const seconds = Math.max(1, (engine()?.activeScene?.durationMs || 3000) / 1000);
  const megabits = bitrateMbps();
  const sizeMb = ((megabits + 0.128) * seconds) / 8;
  const sizeNode = sheet.querySelector('#mc-exp-est-size');
  if (sizeNode) sizeNode.textContent = `~${sizeMb.toFixed(1)} MB`;
  const qualityNode = sheet.querySelector('#mc-settings-quality-label');
  if (qualityNode) qualityNode.textContent = `${megabits.toFixed(2)} Mbps`;
  const summary = sheet.querySelector('#mc-video-desc-label');
  if (summary) {
    const height = Number.parseInt(videoChoice.resolution, 10) || 720;
    summary.textContent = `MP4 · ${height}p · ${videoChoice.frameRate} fps`;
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
  refreshEstimates(sheet);
}

export function showSheetPage(sheet, page) {
  const showingSettings = page === 'settings';
  sheet.querySelector('#mc-export-list-view').classList.toggle('hidden', showingSettings);
  sheet.querySelector('#mc-export-settings-view').classList.toggle('active', showingSettings);
  sheet.querySelector('#mc-export-back').classList.toggle('visible', showingSettings);
  sheet.querySelector('#mc-export-title').textContent = showingSettings
    ? 'Export Settings'
    : 'Export and Share';
  refreshEstimates(sheet);
}
