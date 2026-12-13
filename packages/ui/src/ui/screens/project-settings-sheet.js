import {
  ASPECT_RESOLUTIONS, customSize, activeScene, aspectForSize,
  resolutionLevelFor, backgroundKeyFor, applyCanvasReconfiguration
} from './project-settings-model.js';

function sheetParts(sheet) {
  return {
    sizeInfo: sheet.querySelector('#mc-settings-size-info'),
    resolution: sheet.querySelector('#mc-set-res'),
    customHolder: sheet.querySelector('#mc-custom-res-holder'),
    customWidth: sheet.querySelector('#mc-custom-w'),
    customHeight: sheet.querySelector('#mc-custom-h'),
    linkButton: sheet.querySelector('#mc-btn-size-link'),
    linkImage: sheet.querySelector('#mc-img-size-link'),
    frameRate: sheet.querySelector('#mc-set-fps'),
    background: sheet.querySelector('#mc-set-bg'),
    title: sheet.querySelector('#mc-set-title'),
  };
}

function paintSize(parts, width, height) {
  if (parts.sizeInfo) parts.sizeInfo.textContent = `${width} × ${height}`;
  parts.customWidth.value = width;
  parts.customHeight.value = height;
}

function paintAspect(sheet, parts, aspect) {
  sheet.querySelectorAll('.mc-aspect-card').forEach((card) => {
    card.classList.toggle('active', card.dataset.aspect === aspect);
  });
  const custom = aspect === 'custom';
  parts.resolution.style.display = custom ? 'none' : 'block';
  parts.customHolder.style.display = custom ? 'flex' : 'none';
}

function paintBackground(sheet, parts, key) {
  sheet.querySelectorAll('.mc-color-swatch').forEach((swatch) => {
    swatch.classList.toggle('active', swatch.dataset.bg === key);
  });
  if (parts.background) parts.background.value = key;
}

function presetSize(aspect, level) {
  return ASPECT_RESOLUTIONS[aspect]?.[level] || { w: 720, h: 1280 };
}

function paintPreview(sheet, aspect) {
  const box = sheet.querySelector('#mc-settings-preview-box');
  const label = sheet.querySelector('#mc-settings-preview-label');
  if (!box || !label) return;
  const scene = activeScene();
  const [w, h] = aspect === 'custom' ? [scene.width, scene.height] : aspect.split(':').map(Number);
  const scale = Math.min(150 / w, 210 / h);
  box.style.width = `${Math.round(w * scale)}px`;
  box.style.height = `${Math.round(h * scale)}px`;
  label.textContent = aspect === 'custom' ? `${scene.width} × ${scene.height}` : aspect;
}

function chooseAspect(sheet, parts, aspect) {
  paintAspect(sheet, parts, aspect);
  paintPreview(sheet, aspect);
  const scene = activeScene();
  if (aspect === 'custom') {
    paintSize(parts, scene.width, scene.height);
    customSize.ratio = scene.width / scene.height || 9 / 16;
    return;
  }
  const size = presetSize(aspect, parts.resolution.value || '720');
  paintSize(parts, size.w, size.h);
  applyCanvasReconfiguration({ width: size.w, height: size.h });
}

function evenAtLeast(value) {
  return Math.max(16, Math.round(value / 2) * 2);
}

function editCustomWidth(parts) {
  const width = Number.parseInt(parts.customWidth.value, 10);
  if (!(width >= 16)) return;
  let height = Number.parseInt(parts.customHeight.value, 10) || activeScene().height;
  if (customSize.linked && customSize.ratio > 0) {
    height = evenAtLeast(width / customSize.ratio);
    parts.customHeight.value = height;
  }
  if (parts.sizeInfo) parts.sizeInfo.textContent = `${width} × ${height}`;
  applyCanvasReconfiguration({ width, height });
}

function editCustomHeight(parts) {
  const height = Number.parseInt(parts.customHeight.value, 10);
  if (!(height >= 16)) return;
  let width = Number.parseInt(parts.customWidth.value, 10) || activeScene().width;
  if (customSize.linked && customSize.ratio > 0) {
    width = evenAtLeast(height * customSize.ratio);
    parts.customWidth.value = width;
  }
  if (parts.sizeInfo) parts.sizeInfo.textContent = `${width} × ${height}`;
  applyCanvasReconfiguration({ width, height });
}

function toggleSizeLink(parts) {
  customSize.linked = !customSize.linked;
  if (parts.linkImage) {
    parts.linkImage.src = customSize.linked
      ? './icons/icon-123.svg'
      : './icons/icon-124.svg';
  }
  if (!customSize.linked) return;
  const scene = activeScene();
  const width = Number.parseInt(parts.customWidth.value, 10) || scene?.width || 720;
  const height = Number.parseInt(parts.customHeight.value, 10) || scene?.height || 1280;
  customSize.ratio = width / height || 9 / 16;
}

function buildSettingsSheet() {
  const sheet = document.createElement('div');
  sheet.id = 'mc-project-settings-backdrop';
  sheet.innerHTML = `
    <div id="mc-project-settings-sheet">
      <div class="mc-settings-header">
        <button type="button" id="mc-settings-close" class="mc-settings-cancel-btn" title="Close">
          <img src="./icons/icon-042.svg" alt="Cancel">
        </button>
        <div class="mc-settings-title">Project Settings</div>
        <div class="mc-settings-header-right"></div>
      </div>
      <div class="mc-settings-body">
      <div class="mc-settings-preview"><div id="mc-settings-preview-box"></div><span id="mc-settings-preview-label">1:1</span></div>
      <div class="mc-settings-main">
      <div class="mc-aspect-holder">
        <div class="mc-aspect-card mc-aspect-16-9" data-aspect="16:9"><div class="mc-aspect-box"></div><span>16:9</span></div>
        <div class="mc-aspect-card mc-aspect-9-16" data-aspect="9:16"><div class="mc-aspect-box"></div><span>9:16</span></div>
        <div class="mc-aspect-card mc-aspect-4-5" data-aspect="4:5"><div class="mc-aspect-box"></div><span>4:5</span></div>
        <div class="mc-aspect-card mc-aspect-1-1" data-aspect="1:1"><div class="mc-aspect-box"></div><span>1:1</span></div>
        <div class="mc-aspect-card mc-aspect-4-3" data-aspect="4:3"><div class="mc-aspect-box"></div><span>4:3</span></div>
        <div class="mc-aspect-card mc-aspect-custom" data-aspect="custom">
          <div class="mc-aspect-icon"><img src="./icons/icon-048.svg" alt="Custom"></div>
          <span>Custom</span>
        </div>
      </div>
      <div class="mc-settings-form">
        <div class="mc-setting-row">
          <div class="mc-setting-label-col">
            <span class="mc-setting-label">Resolution</span>
            <span id="mc-settings-size-info" class="mc-setting-sublabel">1080 × 1920</span>
          </div>
          <div id="mc-res-container">
            <select id="mc-set-res" class="mc-setting-select">
              <option value="1080">1080p FHD</option>
              <option value="720">720p HD</option>
              <option value="540">540p</option>
              <option value="480">480p</option>
            </select>
            <div id="mc-custom-res-holder" class="mc-custom-res-box" style="display:none;">
              <input type="number" id="mc-custom-w" class="mc-custom-res-input" min="16" max="7680" step="2" />
              <button type="button" id="mc-btn-size-link" class="mc-btn-size-link" title="Lock Aspect Ratio">
                <img id="mc-img-size-link" src="./icons/icon-123.svg" alt="Link" />
              </button>
              <input type="number" id="mc-custom-h" class="mc-custom-res-input" min="16" max="7680" step="2" />
            </div>
          </div>
        </div>
        <div class="mc-setting-row">
          <div class="mc-setting-label-col"><span class="mc-setting-label">Frame Rate</span></div>
          <select id="mc-set-fps" class="mc-setting-select">
            <option value="12">12 fps</option>
            <option value="15">15 fps</option>
            <option value="24">24 fps</option>
            <option value="30">30 fps</option>
            <option value="60">60 fps</option>
          </select>
        </div>
        <div class="mc-setting-row">
          <div class="mc-setting-label-col"><span class="mc-setting-label">Background</span></div>
          <div class="mc-bg-container">
            <div class="mc-color-swatches" id="mc-set-bgs">
              <div class="mc-color-swatch" data-bg="black" style="background:#000000;box-shadow:inset 0 0 0 1px #444;" title="Black"></div>
              <div class="mc-color-swatch" data-bg="white" style="background:#ffffff;" title="White"></div>
              <div class="mc-color-swatch" data-bg="grey" style="background:#b3b3b3;" title="Light Gray"></div>
              <div class="mc-color-swatch" data-bg="transparent" title="Transparent"></div>
            </div>
            <select id="mc-set-bg" class="mc-setting-select" style="min-width:110px;">
              <option value="black">Black</option>
              <option value="white">White</option>
              <option value="grey">Gray</option>
              <option value="transparent">Transparent</option>
            </select>
          </div>
        </div>
        <div class="mc-setting-row" style="margin-top:2px;">
          <div class="mc-setting-label-col"><span class="mc-setting-label">Project Name</span></div>
          <input type="text" id="mc-set-title" class="mc-custom-res-input" style="width:160px;text-align:right;padding:0 10px;" />
        </div>
      </div>
      </div>
      </div>
    </div>`;
  document.body.appendChild(sheet);

  const parts = sheetParts(sheet);
  sheet.addEventListener('click', (event) => {
    if (event.target === sheet) sheet.classList.remove('open');
  });
  sheet.querySelector('#mc-settings-close').addEventListener('click', () => sheet.classList.remove('open'));
  sheet.querySelectorAll('.mc-aspect-card').forEach((card) => {
    card.addEventListener('click', () => chooseAspect(sheet, parts, card.dataset.aspect));
  });
  parts.resolution.addEventListener('change', () => {
    const aspect = sheet.querySelector('.mc-aspect-card.active')?.dataset.aspect || '9:16';
    if (aspect === 'custom') return;
    const size = presetSize(aspect, parts.resolution.value);
    paintSize(parts, size.w, size.h);
    applyCanvasReconfiguration({ width: size.w, height: size.h });
  });
  parts.customWidth.addEventListener('input', () => editCustomWidth(parts));
  parts.customHeight.addEventListener('input', () => editCustomHeight(parts));
  parts.linkButton.addEventListener('click', () => toggleSizeLink(parts));
  parts.frameRate.addEventListener('change', () => {
    applyCanvasReconfiguration({ fps: Number.parseInt(parts.frameRate.value, 10) || 30 });
  });
  sheet.querySelectorAll('.mc-color-swatch').forEach((swatch) => {
    swatch.addEventListener('click', () => {
      paintBackground(sheet, parts, swatch.dataset.bg);
      applyCanvasReconfiguration({ backgroundColor: swatch.dataset.bg });
    });
  });
  parts.background.addEventListener('change', () => {
    paintBackground(sheet, parts, parts.background.value);
    applyCanvasReconfiguration({ backgroundColor: parts.background.value });
  });
  parts.title.addEventListener('input', () => {
    applyCanvasReconfiguration({ title: parts.title.value });
  });
  return sheet;
}

export function openProjectSettings() {
  const scene = activeScene();
  if (!scene) return;
  const sheet = document.getElementById('mc-project-settings-backdrop') || buildSettingsSheet();
  const parts = sheetParts(sheet);
  const width = scene.width || 720;
  const height = scene.height || 1280;
  const aspect = aspectForSize(width, height);
  paintSize(parts, width, height);
  parts.resolution.value = resolutionLevelFor(aspect, width, height);
  paintAspect(sheet, parts, aspect);
  const frameRate = Math.round(scene.fps || 30);
  const offered = [...parts.frameRate.options].some((option) => Number.parseInt(option.value, 10) === frameRate);
  parts.frameRate.value = offered ? String(frameRate) : '30';
  parts.title.value = scene.title || 'New Project';
  paintBackground(sheet, parts, backgroundKeyFor(scene.backgroundColor));
  sheet.classList.add('open');
}
