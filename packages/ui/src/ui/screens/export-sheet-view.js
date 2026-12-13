import {
  videoChoice,
  refreshRangeControls,
  syncVideoControls,
  showSheetPage,
  setRangeSeconds,
  selectedLayerRangeSeconds,
  playheadSeconds,
  currentRange,
  logExportStep,
} from './export-sheet-state.js';
import { dispatchExport } from './export-actions.js';

function buildExportSheet() {
  const sheet = document.createElement('div');
  sheet.id = 'mc-export-backdrop';
  sheet.innerHTML = `
    <div id="mc-export-sheet">
      <div class="mc-sheet-header-export">
        <button id="mc-export-back" class="mc-sheet-back">
          <img src="./icons/icon-031.svg" alt="Back">
        </button>
        <div id="mc-export-title" class="mc-sheet-title">Export and Share</div>
        <button id="mc-export-close" class="mc-sheet-close">
          <img src="./icons/icon-042.svg" alt="Cancel">
        </button>
      </div>
      <div class="mc-export-estimates">
        <span id="mc-storage-quota-row">Available space: <strong id="mc-storage-quota">-</strong></span>
        <span>Estimated size: <strong id="mc-exp-est-size">~3.8 MB</strong></span>
      </div>
      <div id="mc-export-list-view">
        <div class="mc-export-list">
          <div class="mc-export-item active" data-type="video">
            <div class="mc-export-radio"></div>
            <img class="mc-export-icon" src="./icons/icon-077.svg" alt="Video">
            <div class="mc-export-info">
              <div class="mc-export-name">Video</div>
              <div class="mc-export-desc" id="mc-video-desc-label">MP4 · 720p HD · 30 fps</div>
            </div>
            <button type="button" id="mc-btn-to-settings" class="mc-export-arrow-btn" aria-label="Video Settings">
              <img src="./icons/icon-071.svg" alt="Settings">
            </button>
          </div>
          <div class="mc-export-quick-options" id="mc-video-quick-options">
            <div class="mc-quick-opt-row">
              <span>Export Resolution</span>
              <select id="mc-quick-res" class="mc-quick-opt-select">
                <option value="1080">1080p FHD</option>
                <option value="720" selected>720p HD</option>
                <option value="540">540p</option>
                <option value="480">480p</option>
                <option value="360">360p</option>
              </select>
            </div>
            <div class="mc-quick-opt-row">
              <span>Frame Rate</span>
              <select id="mc-quick-fps" class="mc-quick-opt-select">
                <option value="60">60 fps</option>
                <option value="30" selected>30 fps</option>
                <option value="24">24 fps</option>
              </select>
            </div>
          </div>
          <div class="mc-export-item" data-type="sequence">
            <div class="mc-export-radio"></div>
            <img class="mc-export-icon" src="./icons/icon-074.svg" alt="Image Sequence">
            <div class="mc-export-info">
              <div class="mc-export-name">PNG Image Sequence</div>
              <div class="mc-export-desc">All frames in a ZIP package</div>
            </div>
          </div>
          <div class="mc-export-item" data-type="currentframe">
            <div class="mc-export-radio"></div>
            <img class="mc-export-icon" src="./icons/icon-072.svg" alt="Current Frame">
            <div class="mc-export-info">
              <div class="mc-export-name">Current Frame as PNG</div>
              <div class="mc-export-desc">Single image at the playhead</div>
            </div>
          </div>
          <div class="mc-export-item" data-type="package">
            <div class="mc-export-radio"></div>
            <img class="mc-export-icon" src="./icons/icon-075.svg" alt="Project Package">
            <div class="mc-export-info">
              <div class="mc-export-name">Project Package</div>
              <div class="mc-export-desc">Bundle all assets and project (.mcproject)</div>
            </div>
          </div>
          <div class="mc-export-item" data-type="project">
            <div class="mc-export-radio"></div>
            <img class="mc-export-icon" src="./icons/icon-078.svg" alt="Project">
            <div class="mc-export-info">
              <div class="mc-export-name">MotionCraft Project</div>
              <div class="mc-export-desc">Native MotionCraft project file (.json)</div>
            </div>
          </div>
          <div class="mc-export-item" data-type="xml">
            <div class="mc-export-radio"></div>
            <img class="mc-export-icon" src="./icons/icon-078.svg" alt="Preset XML">
            <div class="mc-export-info">
              <div class="mc-export-name">Preset XML</div>
              <div class="mc-export-desc">Preset XML file (.xml) via the preset support addon</div>
            </div>
          </div>
        </div>
        <div class="mc-template-toggle-row">
          <div class="mc-template-toggle-label">
            <img src="./icons/icon-076.svg" alt="Template">
            <span>Export as Template</span>
          </div>
          <label class="mc-switch">
            <input type="checkbox" id="mc-template-toggle-input">
            <span class="mc-switch-slider"></span>
          </label>
        </div>
      </div>
      <div id="mc-export-settings-view">
        <div class="mc-settings-group">
          <div class="mc-settings-label-row"><span>Export Resolution</span></div>
          <select id="mc-settings-res" class="mc-settings-select">
            <option value="1080">1080p FHD</option>
            <option value="720" selected>720p HD</option>
            <option value="540">540p</option>
            <option value="480">480p</option>
            <option value="360">360p</option>
          </select>
        </div>
        <div class="mc-settings-group">
          <div class="mc-settings-label-row"><span>Codec</span></div>
          <div class="mc-segmented-group" id="mc-codec-segmented">
            <button type="button" class="mc-segmented-btn active" data-codec="h264">H.264/AVC</button>
            <button type="button" class="mc-segmented-btn" data-codec="h265">H.265/HEVC</button>
          </div>
        </div>
        <div class="mc-settings-group">
          <div class="mc-settings-label-row">
            <span>Frame Rate</span>
            <span id="mc-settings-fps-label" class="mc-settings-val-badge">30 fps</span>
          </div>
          <div class="mc-segmented-group" id="mc-fps-segmented">
            <button type="button" class="mc-segmented-btn" data-fps="24">Low (24)</button>
            <button type="button" class="mc-segmented-btn active" data-fps="30">Reduced (30)</button>
            <button type="button" class="mc-segmented-btn" data-fps="60">Full (60)</button>
          </div>
        </div>
        <div class="mc-settings-group">
          <div class="mc-settings-label-row">
            <span>Quality</span>
            <span id="mc-settings-quality-label" class="mc-settings-val-badge">8.00 Mbps</span>
          </div>
          <div class="mc-quality-range-row"><span>Low</span><span>Height</span></div>
          <input type="range" id="mc-settings-quality-slider" class="mc-export-slider" min="0.1" max="2.0" step="0.05" value="0.5">
        </div>
      </div>
      <div id="mc-export-range" class="mc-export-range">
        <div class="mc-range-header">
          <span>Export range</span>
          <span id="mc-range-summary" class="mc-range-summary">Full timeline</span>
        </div>
        <div class="mc-range-inputs">
          <label class="mc-range-field">
            <span>Start (s)</span>
            <input id="mc-range-start" type="number" min="0" step="0.1" value="0" inputmode="decimal">
          </label>
          <label class="mc-range-field">
            <span>End (s)</span>
            <input id="mc-range-end" type="number" min="0" step="0.1" value="0" inputmode="decimal">
          </label>
        </div>
        <div class="mc-range-quick">
          <button type="button" id="mc-range-full" class="mc-range-quick-btn">Full</button>
          <button type="button" id="mc-range-layer" class="mc-range-quick-btn">Selected layer</button>
          <button type="button" id="mc-range-playhead" class="mc-range-quick-btn">From playhead</button>
        </div>
        <div id="mc-range-error" class="mc-range-error" hidden></div>
      </div>
      <button id="mc-btn-do-export" class="mc-btn-apply">EXPORT</button>
    </div>`;
  document.body.appendChild(sheet);

  sheet.addEventListener('click', (event) => {
    if (event.target === sheet) sheet.classList.remove('open');
  });
  sheet.querySelector('#mc-export-close').addEventListener('click', () => sheet.classList.remove('open'));
  sheet.querySelector('#mc-export-back').addEventListener('click', () => showSheetPage(sheet, 'list'));
  sheet.querySelector('#mc-btn-to-settings').addEventListener('click', (event) => {
    event.stopPropagation();
    showSheetPage(sheet, 'settings');
  });
  sheet.querySelectorAll('.mc-export-item').forEach((item) => {
    item.addEventListener('click', () => {
      sheet.querySelectorAll('.mc-export-item').forEach((other) => other.classList.remove('active'));
      item.classList.add('active');
      const quickOptions = sheet.querySelector('#mc-video-quick-options');
      if (quickOptions) quickOptions.style.display = item.dataset.type === 'video' ? 'flex' : 'none';
      refreshRangeControls(sheet);
    });
  });
  sheet.querySelector('#mc-quick-res').addEventListener('change', (event) => {
    videoChoice.resolution = event.target.value;
    syncVideoControls(sheet);
  });
  sheet.querySelector('#mc-settings-res').addEventListener('change', (event) => {
    videoChoice.resolution = event.target.value;
    syncVideoControls(sheet);
  });
  sheet.querySelector('#mc-quick-fps').addEventListener('change', (event) => {
    videoChoice.frameRate = Number.parseInt(event.target.value, 10) || 30;
    syncVideoControls(sheet);
  });
  sheet.querySelectorAll('#mc-codec-segmented .mc-segmented-btn').forEach((button) => {
    button.addEventListener('click', () => {
      videoChoice.codec = button.dataset.codec || 'h264';
      syncVideoControls(sheet);
    });
  });
  sheet.querySelectorAll('#mc-fps-segmented .mc-segmented-btn').forEach((button) => {
    button.addEventListener('click', () => {
      videoChoice.frameRate = Number.parseInt(button.dataset.fps, 10) || 30;
      syncVideoControls(sheet);
    });
  });
  sheet.querySelector('#mc-settings-quality-slider').addEventListener('input', (event) => {
    videoChoice.quality = Number.parseFloat(event.target.value) || 0.5;
    refreshRangeControls(sheet);
  });
  sheet.querySelector('#mc-range-start').addEventListener('input', (event) => {
    videoChoice.rangeStartSec = event.target.value === '' ? NaN : Number(event.target.value);
    refreshRangeControls(sheet);
  });
  sheet.querySelector('#mc-range-end').addEventListener('input', (event) => {
    videoChoice.rangeEndSec = event.target.value === '' ? NaN : Number(event.target.value);
    refreshRangeControls(sheet);
  });
  sheet.querySelector('#mc-range-full').addEventListener('click', () => {
    setRangeSeconds(0, null);
    refreshRangeControls(sheet, { syncInputs: true });
    const range = currentRange();
    logExportStep(`range preset full: 0s-${range.durationSec}s (${range.rangeMs}ms)`);
  });
  sheet.querySelector('#mc-range-layer').addEventListener('click', () => {
    const layerRange = selectedLayerRangeSeconds();
    if (!layerRange) return;
    setRangeSeconds(layerRange.startSec, layerRange.endSec);
    refreshRangeControls(sheet, { syncInputs: true });
    const range = currentRange();
    logExportStep(
      `range preset selected layer (${layerRange.layerCount} layer): `
      + `${layerRange.startSec}s-${layerRange.endSec}s (${range.rangeMs}ms)`,
    );
  });
  sheet.querySelector('#mc-range-playhead').addEventListener('click', () => {
    const startSec = playheadSeconds();
    setRangeSeconds(startSec, null);
    refreshRangeControls(sheet, { syncInputs: true });
    const range = currentRange();
    logExportStep(`range preset from playhead: ${startSec}s-${range.durationSec}s (${range.rangeMs}ms)`);
  });
  sheet.querySelector('#mc-btn-do-export').addEventListener('click', () => dispatchExport(sheet));
  refreshRangeControls(sheet, { syncInputs: true });
  return sheet;
}

function refreshStorageQuota(sheet) {
  const quotaNode = sheet.querySelector('#mc-storage-quota');
  if (!quotaNode || !navigator.storage?.estimate) return;
  navigator.storage.estimate().then((estimate) => {
    if (!Number.isFinite(estimate?.quota) || !Number.isFinite(estimate?.usage)) return;
    const freeGb = Math.max(0, (estimate.quota - estimate.usage) / 1024 ** 3);
    quotaNode.textContent = `${freeGb.toFixed(1)} GB`;
  }).catch(() => {});
}

export function openExportSheet() {
  const sheet = document.getElementById('mc-export-backdrop') || buildExportSheet();
  sheet.classList.add('open');
  refreshRangeControls(sheet, { syncInputs: true });
  refreshStorageQuota(sheet);
}
