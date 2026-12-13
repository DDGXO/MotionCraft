import { mcInternal } from '../shared/ui-store.js';
import { renderAddShapes } from './mobile-add-popup.js';
import { initDockSystem } from './mobile-dock.js';
import { getMobileOverlaysHtml } from './mobile-dom-overlays.js';
import { initAnimationCurveEditor } from '../editor/curve-editor.js';

const icon = (file, alt, extra = '') =>
  `<img src="./icons/${file}" alt="${alt}"${extra ? ` ${extra}` : ''}>`;

function barButton(id, title, file, alt, options = {}) {
  const className = options.className || 'mc-icon-btn';
  const attrs = [
    `id="${id}"`,
    `class="${className}"`,
    options.hidden ? 'style="display:none"' : '',
    options.data ? `data-align="${options.data}"` : '',
    `title="${title}"`,
  ].filter(Boolean).join(' ');
  const imgExtra = [
    options.imgId ? `id="${options.imgId}"` : '',
    options.imgStyle ? `style="${options.imgStyle}"` : '',
  ].filter(Boolean).join(' ');
  return `<button ${attrs}>${icon(file, alt, imgExtra)}</button>`;
}

const titleField = (id, value, placeholder) =>
  `<input type="text" id="${id}" class="mc-project-title-input" value="${value}" placeholder="${placeholder}">`;

const barTitle = (id, text) =>
  `<span id="${id}" class="mc-actionbar-title">${text}</span>`;

function projectBar() {
  return `
    <div id="mc-navbar-default">
      ${barButton('mc-btn-exit', 'Exit to Projects', 'icon-070.svg', 'Exit')}
      ${barButton('mc-btn-group-up', 'Exit Group', 'icon-031.svg', 'Back', { hidden: true })}
      ${titleField('mc-project-title', 'New Project', 'Project Name')}
      <div id="mc-nav-timecode" class="mc-nav-time-chip" title="Tap to add/remove a bookmark">
        <span id="mc-nav-time">00:00.00</span>
        <span id="mc-nav-fps">30 FPS</span>
      </div>
      ${barButton('mc-btn-settings', 'Project Settings', 'icon-134.svg', 'Settings')}
      ${barButton('mc-btn-share', 'Export Video', 'icon-140.svg', 'Share')}
    </div>`;
}

function layerBar() {
  return `
    <div id="mc-navbar-element">
      ${barButton('mc-btn-elem-back', 'Back', 'icon-031.svg', 'Back')}
      ${titleField('mc-elem-title', 'Layer', 'Layer Name')}
      ${barButton('mc-btn-elem-parent', 'Parenting Layer', 'icon-091.svg', 'Parent')}
      ${barButton('mc-btn-elem-delete', 'Delete Layer', 'icon-049.svg', 'Delete')}
      ${barButton('mc-btn-elem-overflow', 'Options Layer', 'icon-094.svg', 'More')}
    </div>`;
}

function settingBar() {
  return `
    <div id="mc-navbar-setting" style="display:none;">
      ${barButton('mc-btn-setting-back', 'Back', 'icon-031.svg', 'Back')}
      ${barTitle('mc-setting-title', 'Settings')}
      ${barButton('mc-btn-setting-overflow', 'Options', 'icon-094.svg', 'More', { hidden: true })}
    </div>`;
}

function selectionBar() {
  const actions = [
    ['mc-btn-sel-group', 'Group Together', 'icon-080.svg', 'Group'],
    ['mc-btn-sel-mask', 'Group + Masking', 'icon-092.svg', 'Mask'],
    ['mc-btn-sel-exclude', 'Group + Exclude', 'icon-069.svg', 'Exclude'],
    ['mc-btn-sel-del', 'Delete Selected', 'icon-049.svg', 'Delete'],
    ['mc-btn-sel-align-toggle', 'Screen Alignment', 'icon-099.svg', 'Align'],
  ].map(([id, title, file, alt]) => barButton(id, title, file, alt)).join('');

  const alignActions = [
    ['mc-btn-align-left-screen', 'Align Left to Screen', 'icon-023.svg', 'Align Left', 'left-screen'],
    ['mc-btn-align-center-h-screen', 'Center Horizontally on Screen', 'icon-018.svg', 'Center H', 'center-h-screen'],
    ['mc-btn-align-right-screen', 'Align Right to Screen', 'icon-025.svg', 'Align Right', 'right-screen'],
    ['mc-btn-align-top-screen', 'Align Top to Screen', 'icon-027.svg', 'Align Top', 'top-screen'],
    ['mc-btn-align-center-v-screen', 'Center Vertically on Screen', 'icon-019.svg', 'Center V', 'center-v-screen'],
    ['mc-btn-align-bottom-screen', 'Align Bottom to Screen', 'icon-017.svg', 'Align Bottom', 'bottom-screen'],
    ['mc-btn-align-distrib-v-screen', 'Vertical Distribution', 'icon-022.svg', 'Distribute V', 'distribute-v-screen'],
    ['mc-btn-align-distrib-h-screen', 'Horizontal Distribution', 'icon-020.svg', 'Distribute H', 'distribute-h-screen'],
  ].map(([id, title, file, alt, data]) => barButton(id, title, file, alt, { data })).join('');

  return `
    <div id="mc-navbar-select">
      ${barButton('mc-btn-sel-cancel', 'Cancel Multi-Select', 'icon-042.svg', 'Cancel', { className: 'mc-icon-btn mc-sel-cancel-btn' })}
      <div id="mc-sel-normal-holder">
        <span id="mc-select-count">1 layer selected</span>
        ${actions}
      </div>
      <div id="mc-sel-screen-align-holder" style="display:none;">
        ${barButton('mc-btn-sel-align-back', 'Back', 'icon-099.svg', 'Back', {
          className: 'mc-icon-btn mc-sel-align-back',
          imgStyle: 'transform:rotate(180deg);',
        })}
        ${alignActions}
      </div>
    </div>`;
}

function shapeBar() {
  return `
    <div id="mc-navbar-liveshape">
      ${barButton('mc-btn-liveshape-back', 'Back', 'icon-031.svg', 'Back')}
      ${barTitle('mc-liveshape-title', 'Shape Settings')}
      ${barButton('mc-btn-liveshape-aspect', 'Lock Aspect Ratio', 'icon-135.svg', 'Aspect Ratio', {
        className: 'mc-icon-btn active', imgId: 'mc-img-liveshape-aspect',
      })}
      ${barButton('mc-btn-liveshape-center', 'Resize from Center', 'icon-137.svg', 'From Center', {
        className: 'mc-icon-btn active', imgId: 'mc-img-liveshape-center',
      })}
    </div>`;
}

function pointBar() {
  return `
    <div id="mc-navbar-editpoints">
      ${barButton('mc-btn-editpoints-back', 'Back / Done', 'icon-031.svg', 'Back')}
      ${barTitle('mc-editpoints-title', 'Point Editor')}
      ${barButton('mc-btn-editpoints-prev', 'Previous Contour', 'icon-116.svg', 'Prev', { hidden: true })}
      ${barButton('mc-btn-editpoints-next', 'Next Contour', 'icon-100.svg', 'Next', { hidden: true })}
      <div class="mc-actionbar-segmented">
        ${barButton('mc-btn-mode-keyframes', 'Point Animation', 'icon-084.svg', 'Keyframe Mode', { className: 'mc-seg-btn' })}
        ${barButton('mc-btn-mode-points', 'Point Editor', 'icon-115.svg', 'Point Mode', { className: 'mc-seg-btn active' })}
      </div>
    </div>`;
}

function drawingBar() {
  const tools = [
    ['mc-btn-draw-undo', 'Undo', 'icon-064.svg', 'Undo', 'mc-icon-btn'],
    ['mc-btn-draw-redo', 'Repeat', 'icon-062.svg', 'Redo', 'mc-icon-btn'],
    ['mc-btn-draw-done', 'Done', 'icon-133.svg', 'Done', 'mc-icon-btn active'],
  ].map(([id, title, file, alt, className]) =>
    barButton(id, title, file, alt, { className })).join('');

  return `
    <div id="mc-navbar-drawing">
      ${barButton('mc-btn-drawing-back', 'Back / Done', 'icon-031.svg', 'Back')}
      ${barTitle('mc-drawing-title', 'Vector Sketch')}
      <div class="mc-drawing-actionbar-tools">${tools}</div>
    </div>`;
}

function textBar() {
  const dropdown = icon('icon-052.svg', '▼', 'class="mc-text-dropdown-arrow"');
  return `
    <div id="mc-navbar-textedit">
      <button id="mc-btn-text-align" class="mc-textstyle-btn mc-textstyle-btn-icon" title="Text Alignment">
        ${icon('icon-151.svg', 'Align', 'id="mc-img-text-align"')}
      </button>
      <button id="mc-btn-text-font" class="mc-textstyle-btn mc-textstyle-btn-spinner" title="Options Font">
        <span id="mc-text-font-label">Roboto</span>
        ${dropdown}
      </button>
      <button id="mc-btn-text-size" class="mc-textstyle-btn mc-textstyle-btn-spinner mc-textstyle-btn-size" title="Font Size">
        <span id="mc-text-size-label">28 pt</span>
        ${dropdown}
      </button>
      <button id="mc-btn-text-spacing" class="mc-textstyle-btn mc-textstyle-btn-icon" title="Letter & Line Spacing">
        ${icon('icon-150.svg', 'Spacing')}
      </button>
      <button id="mc-btn-text-color" class="mc-textstyle-btn mc-textstyle-btn-color" title="Text Color">
        <span id="mc-text-color-swatch" class="mc-text-color-swatch-circle"></span>
      </button>
      ${barButton('mc-btn-text-ok', 'Done', 'icon-104.svg', 'OK', {
        className: 'mc-icon-btn mc-text-ok-btn',
      })}
    </div>`;
}

function topBars() {
  return `<header id="mc-top-container">${[
    projectBar(),
    layerBar(),
    settingBar(),
    selectionBar(),
    shapeBar(),
    pointBar(),
    drawingBar(),
    textBar(),
  ].join('')}</header>`;
}

function previewStage() {
  const viewButtons = [
    ['mc-btn-vm-pixel', 'Pixel Preview', 'icon-093.svg', 'Pixel'],
    ['mc-btn-vm-grid', 'Grid', 'icon-119.svg', 'Grid'],
    ['mc-btn-vm-camera', 'Camera View Active', 'icon-117.svg', 'Camera View'],
  ].map(([id, title, file, alt]) =>
    barButton(id, title, file, alt, { className: 'mc-viewmode-btn' })).join('');

  return `
    <main id="mc-preview-stage">
      <div id="mc-canvas-wrapper"></div>
      <div id="mc-canvas-camera-pill" class="mc-canvas-camera-pill" style="display:none;" title="Camera View Active (Click to change)">
        ${icon('icon-039.svg', 'Camera')}
        <span>Camera</span>
      </div>
      <aside id="mc-viewmode-bar" style="display:none;">
        ${viewButtons}
        <div id="mc-canvas-zoom-holder">
          ${barButton('mc-btn-vm-zoom-in', 'Enlarge Canvas', 'icon-166.svg', '+', { className: 'mc-vm-zoom-btn' })}
          <span id="mc-vm-zoom-text">100%</span>
          ${barButton('mc-btn-vm-zoom-out', 'Shrink Canvas', 'icon-167.svg', '-', { className: 'mc-vm-zoom-btn' })}
        </div>
      </aside>
    </main>`;
}

function playBar() {
  const controls = [
    ['mc-btn-undo', 'Undo', 'icon-064.svg', 'Undo', ''],
    ['mc-btn-redo', 'Repeat', 'icon-062.svg', 'Redo', ''],
    ['mc-btn-prevframe', 'Jump Keyframe / Bookmark Previous', 'icon-061.svg', 'Prev Frame', ''],
    ['mc-btn-play', 'Play', 'icon-114.svg', 'Play', 'mc-play-icon'],
    ['mc-btn-nextframe', 'Jump to Next Keyframe / Bookmark', 'icon-060.svg', 'Next Frame', ''],
    ['mc-btn-copypaste', 'Copy / Paste Layer', 'icon-090.svg', 'Copy Paste', ''],
    ['mc-btn-bookmark', 'Mark Time (Bookmark)', 'icon-033.svg', 'Bookmark', ''],
    ['mc-btn-previewmode', 'Preview View Panel (ViewMode)', 'icon-165.svg', 'ViewMode', 'mc-previewmode-icon'],
  ].map(([id, title, file, alt, imgId]) =>
    barButton(id, title, file, alt, { className: 'mc-playbar-btn', imgId })).join('');

  return `
    <nav id="mc-playbar">
      ${controls}
      <canvas id="mc-level-meter-view" class="mc-level-meter-canvas" width="600" height="4"></canvas>
      <div id="mc-infobar-overlay">
        <div class="mc-info-pill" id="mc-infobar-time-pill" title="Tap the time to add/remove a bookmark">
          ${icon('icon-086.svg', 'Time')}
          <span id="mc-info-time">00:00.00</span>
        </div>
        <div class="mc-info-pill">
          ${icon('icon-087.svg', 'Offset')}
          <span id="mc-info-offset">+0.00s</span>
        </div>
      </div>
    </nav>`;
}

function bottomSection() {
  const multiButtons = (items) => items
    .map(([id, title, file, alt]) => barButton(id, title, file, alt, { className: 'mc-sel-bottom-btn' }))
    .join('');

  const trimSide = multiButtons([
    ['mc-btn-multi-trim-left', 'Trim Left (Multi)', 'icon-159.svg', 'Trim Left'],
    ['mc-btn-multi-split', 'Split at Playhead (Multi)', 'icon-146.svg', 'Split'],
    ['mc-btn-multi-trim-right', 'Trim Right (Multi)', 'icon-160.svg', 'Trim Right'],
  ]);
  const alignSide = multiButtons([
    ['mc-btn-align-left-tl', 'Align Left on Timeline', 'icon-024.svg', 'Align Left Timeline'],
    ['mc-btn-align-distrib-tl', 'Distribution Timeline', 'icon-021.svg', 'Distribute Timeline'],
    ['mc-btn-align-right-tl', 'Align Right on Timeline', 'icon-026.svg', 'Align Right Timeline'],
  ]);

  return `
    <section id="mc-bottom-container">
      <div id="mc-timeline-view">
        <div id="mc-timeline-mount" style="flex:1;min-height:0;position:relative;"></div>
        <button id="mc-fab-add" title="Add Layer">
          ${icon('icon-008.svg', 'Add Layer')}
        </button>
        <div id="mc-select-bottom-bar" class="mc-select-bottom-bar" style="display:none;">
          <div class="mc-sel-bottom-left">${trimSide}</div>
          <div class="mc-sel-bottom-right">${alignSide}</div>
        </div>
      </div>
      <div id="mc-dock-splitter" class="mc-dock-splitter" title="Drag to resize the panel">
        <div id="mc-dock-splitter-handle" class="mc-dock-splitter-handle"></div>
      </div>
      <div id="mc-dock-inspector" class="mc-dock-inspector">
        <div class="mc-dock-header">
          <div class="mc-dock-tabs">
            <div id="mc-dock-tab-inspector" class="mc-dock-tab active">
              ${icon('icon-066.svg', 'Inspector')}
              <span id="mc-dock-tab-title">Inspector</span>
            </div>
            <div id="mc-dock-subpanel-badge" class="mc-dock-badge" style="display:none;"></div>
          </div>
          <div class="mc-dock-actions">
            <button type="button" id="mc-dock-btn-back" class="mc-dock-btn" title="Back to main menu" style="display:none;">
              ${icon('icon-031.svg', 'Back', 'style="width:12px;height:12px;filter:invert(1);"')}
              <span>Back</span>
            </button>
            <button type="button" id="mc-dock-btn-close" class="mc-dock-btn" title="Close / Clear Layer Selection" style="display:none;">
              <span style="font-size:14px;line-height:1;">&times;</span>
            </button>
          </div>
        </div>
        ${getMobileOverlaysHtml()}`;
}

function ensureRoot() {
  const onProjectRoute = /\/project\/([A-Za-z0-9_-]{8,64})/.test(location.pathname);
  let root = document.getElementById('mc-mobile-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'mc-mobile-root';
    document.body.appendChild(root);
  }
  root.style.display = onProjectRoute ? 'flex' : 'none';
  return root;
}

function adoptPreviewCanvases() {
  const wrap = document.getElementById('mc-canvas-wrapper');
  if (!wrap) return;
  for (const id of ['view', 'debugCanvas']) {
    const canvas = document.getElementById(id);
    if (canvas) wrap.appendChild(canvas);
  }
}

function addTimeBadge(timelineCap) {
  if (!timelineCap || document.getElementById('tl-cap-badge')) return;
  const badge = document.createElement('div');
  badge.id = 'tl-cap-badge';
  badge.className = 'tl-cap-badge';
  badge.textContent = '00:00.00';
  badge.title = 'Tap to add/remove a bookmark';
  badge.addEventListener('click', (event) => {
    event.stopPropagation();
    if (mcInternal?.toggleBookmark) mcInternal.toggleBookmark();
    else if (mcInternal?.addBookmark) mcInternal.addBookmark(mcInternal.playheadTimeMs);
  });
  timelineCap.appendChild(badge);
}

function adoptTimeline() {
  const timeline = document.getElementById('timeline-wrap');
  const mount = document.getElementById('mc-timeline-mount');
  if (!timeline || !mount) return;
  mount.appendChild(timeline);
  timeline.style.height = '100%';
  timeline.style.borderRadius = '0';
  timeline.style.border = '0';
  addTimeBadge(document.getElementById('tl-cap'));
}

function fitPreviewSoon() {
  if (mcInternal?.fitCanvas) setTimeout(() => mcInternal.fitCanvas(), 50);
}

function setupDom() {
  const root = ensureRoot();
  root.innerHTML = [topBars(), previewStage(), playBar(), bottomSection()].join('');

  adoptPreviewCanvases();
  adoptTimeline();
  fitPreviewSoon();

  if (typeof initAnimationCurveEditor === 'function') initAnimationCurveEditor();
  window.addEventListener('resize', () => {
    if (mcInternal?.fitCanvas) mcInternal.fitCanvas();
  });

  renderAddShapes();
  initDockSystem();
}

export { setupDom };
