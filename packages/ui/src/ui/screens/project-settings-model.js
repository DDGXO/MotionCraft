import { mcInternal } from '../shared/ui-store.js';

export const ASPECT_RESOLUTIONS = {
  '16:9': {
    1080: { w: 1920, h: 1080 },
    720: { w: 1280, h: 720 },
    540: { w: 960, h: 540 },
    480: { w: 854, h: 480 },
  },
  '9:16': {
    1080: { w: 1080, h: 1920 },
    720: { w: 720, h: 1280 },
    540: { w: 540, h: 960 },
    480: { w: 480, h: 854 },
  },
  '4:5': {
    1080: { w: 1080, h: 1350 },
    720: { w: 720, h: 900 },
    540: { w: 540, h: 676 },
    480: { w: 480, h: 600 },
  },
  '1:1': {
    1080: { w: 1080, h: 1080 },
    720: { w: 720, h: 720 },
    540: { w: 540, h: 540 },
    480: { w: 480, h: 480 },
  },
  '4:3': {
    1080: { w: 1440, h: 1080 },
    720: { w: 960, h: 720 },
    540: { w: 720, h: 540 },
    480: { w: 640, h: 480 },
  },
};

const KNOWN_ASPECTS = [
  ['16:9', 16 / 9],
  ['9:16', 9 / 16],
  ['4:5', 4 / 5],
  ['1:1', 1],
  ['4:3', 4 / 3],
];

const BACKGROUNDS = {
  transparent: { rgba: [0, 0, 0, 0], className: 'mc-canvas-bg-transparent' },
  white: { rgba: [1, 1, 1, 1], className: 'mc-canvas-bg-white' },
  grey: { rgba: [0.7, 0.7, 0.7, 1], className: 'mc-canvas-bg-grey' },
  black: { rgba: [0, 0, 0, 1], className: 'mc-canvas-bg-black' },
};

export const customSize = { linked: true, ratio: 9 / 16 };

export function engine() {
  return window.__MC_INTERNAL || mcInternal;
}

export function activeScene() {
  return engine()?.activeScene;
}

export function aspectForSize(width, height) {
  if (!width || !height) return '9:16';
  const ratio = width / height;
  const match = KNOWN_ASPECTS.find(([, known]) => Math.abs(ratio - known) < 0.05);
  return match ? match[0] : 'custom';
}

export function resolutionLevelFor(aspect, width, height) {
  if (aspect === 'custom') return '720';
  const reference = aspect === '16:9' || aspect === '4:3' ? height : width;
  if (reference >= 900) return '1080';
  if (reference >= 600) return '720';
  if (reference >= 500) return '540';
  return '480';
}

export function backgroundKeyFor(color) {
  if (!color) return 'black';
  if (typeof color === 'string') {
    const text = color.toLowerCase();
    if (text === 'transparent' || text === '#00000000') return 'transparent';
    if (text === '#ffffffff' || text === '#ffffff') return 'white';
    if (['b3b3b3', '808080', 'c0c0c0', 'd0d0d0'].some((shade) => text.includes(shade))) return 'grey';
    return 'black';
  }
  if (Array.isArray(color)) {
    const [red, green, blue, alpha] = color;
    if (alpha === 0 || alpha < 0.05) return 'transparent';
    if (red > 0.85 && green > 0.85 && blue > 0.85) return 'white';
    const neutral = Math.abs(red - green) < 0.08 && Math.abs(green - blue) < 0.08;
    if (red > 0.4 && red < 0.85 && neutral) return 'grey';
  }
  return 'black';
}

function resizeCanvases(width, height) {
  for (const id of ['view', 'debugCanvas']) {
    const canvas = document.getElementById(id);
    if (!canvas) continue;
    canvas.width = width;
    canvas.height = height;
  }
}

function resizeRenderer(width, height) {
  const renderer = engine().renderEngine;
  if (!renderer) return;
  if (renderer.scene) {
    renderer.scene.width = width;
    renderer.scene.height = height;
  }
  if (typeof renderer.setResolution === 'function') {
    renderer.setResolution(height);
    return;
  }
  renderer.workWidth = width;
  renderer.workHeight = height;
  renderer.baseWidth = width;
  renderer.baseHeight = height;
  renderer.refreshSize?.();
}

function applyTitle(scene, title) {
  const cleaned = String(title).trim();
  if (!cleaned || scene.title === cleaned) return false;
  scene.title = cleaned;
  const titleField = document.getElementById('mc-project-title');
  if (titleField) titleField.value = cleaned;
  return true;
}

function applySize(scene, widthValue, heightValue) {
  const width = Math.max(16, Math.round(widthValue));
  const height = Math.max(16, Math.round(heightValue));
  if (scene.width === width && scene.height === height) return false;
  scene.width = width;
  scene.height = height;
  scene.outputWidth = width;
  scene.outputHeight = height;
  engine().canvasWidth = width;
  engine().canvasHeight = height;
  resizeCanvases(width, height);
  resizeRenderer(width, height);
  return true;
}

function applyFrameRate(scene, frameRateValue) {
  const frameRate = Math.max(1, Math.min(120, Math.round(frameRateValue)));
  if (scene.fps === frameRate) return false;
  scene.fps = frameRate;
  const label = document.getElementById('mc-nav-fps');
  if (label) label.textContent = `${frameRate} FPS`;
  return true;
}

function applyBackground(scene, key) {
  const chosen = BACKGROUNDS[key] || BACKGROUNDS.black;
  const canvas = document.getElementById('view');
  if (canvas) {
    canvas.classList.remove(...Object.values(BACKGROUNDS).map((entry) => entry.className));
    canvas.classList.add(chosen.className);
  }
  scene.backgroundColor = [...chosen.rgba];
  return true;
}

function refreshEditor() {
  const host = engine();
  host.fitCanvas?.();
  host.renderEngine?.renderAt?.(host.playheadTimeMs || 0);
  host.buildTimeline?.();
  host.renderTimeline?.();
  host.scheduleProjectSave?.();
}

export function applyCanvasReconfiguration(changes = {}) {
  const scene = activeScene();
  if (!scene) return;
  let changed = false;
  if (changes.title !== undefined) changed = applyTitle(scene, changes.title) || changed;
  if (changes.width !== undefined && changes.height !== undefined) {
    changed = applySize(scene, changes.width, changes.height) || changed;
  }
  if (changes.fps !== undefined) changed = applyFrameRate(scene, changes.fps) || changed;
  if (changes.backgroundColor !== undefined) changed = applyBackground(scene, changes.backgroundColor) || changed;
  if (changed) refreshEditor();
}
