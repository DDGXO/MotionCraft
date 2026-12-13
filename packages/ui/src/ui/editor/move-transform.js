import { getInternalState } from '../../core/state/state.js';
import { injectMoveTransformStyles } from './move-transform-styles.js';
import { createGizmoController } from './move-transform-gizmo.js';
import { buildPanel } from './move-transform-panel.js';
import { createTransformModel } from './move-transform-model.js';
import { createMoveTransformControls } from './move-transform-controls.js';
import { createMultiSelectBar } from './move-transform-multi.js';

export function initMoveTransform() {
  const internal = getInternalState();
  const view = { tab: 'pos', linkAspect: true };

  injectMoveTransformStyles();

  const stageElement = document.getElementById('mc-preview-stage')
    || document.getElementById('stage');
  let gizmoCanvas = document.getElementById('mcGizmoCanvas');
  if (!gizmoCanvas && stageElement) {
    gizmoCanvas = document.createElement('canvas');
    gizmoCanvas.id = 'mcGizmoCanvas';
    stageElement.appendChild(gizmoCanvas);
  } else if (gizmoCanvas && stageElement && gizmoCanvas.parentElement !== stageElement) {
    stageElement.appendChild(gizmoCanvas);
  }

  const screenLock = { locked: localStorage.getItem('mc-preview-locked') === '1' };
  let lockButton = document.getElementById('mcPreviewLockBtn');
  if (!lockButton && stageElement) {
    lockButton = document.createElement('button');
    lockButton.id = 'mcPreviewLockBtn';
    lockButton.type = 'button';
    lockButton.style.cssText = [
      'position:absolute', 'top:10px', 'left:10px', 'z-index:30',
      'width:36px', 'height:36px', 'border-radius:10px',
      'border:1px solid rgba(255,255,255,0.12)',
      'background:rgba(34,34,34,0.92)', 'color:#e5e5e5',
      'display:flex', 'align-items:center', 'justify-content:center',
      'cursor:pointer', 'padding:0'
    ].join(';');
    stageElement.appendChild(lockButton);
  }
  function refreshLockButton() {
    if (!lockButton) return;
    lockButton.title = screenLock.locked ? 'Unlock screen' : 'Lock screen';
    lockButton.setAttribute('aria-pressed', String(screenLock.locked));
    lockButton.innerHTML = screenLock.locked
      ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
      : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>';
    if (gizmoCanvas) gizmoCanvas.style.pointerEvents = screenLock.locked ? 'none' : 'auto';
  }
  lockButton?.addEventListener('click', (event) => {
    event.stopPropagation();
    screenLock.locked = !screenLock.locked;
    localStorage.setItem('mc-preview-locked', screenLock.locked ? '1' : '0');
    refreshLockButton();
    hooks.drawGizmo();
  });
  refreshLockButton();

  let panel = document.getElementById('mcMtPanel');
  if (!panel) {
    panel = buildPanel();
    document.body.appendChild(panel);
  }

  const hooks = { refreshReadout: () => {}, drawGizmo: () => {} };
  const model = createTransformModel(internal, view, hooks);
  const {
    log,
    snapshot,
    layerLocalSeconds,
    activeSpec,
    currentLayer,
    ensureTransform,
    activeProperty,
    activePropertyKey,
    writeProperty,
    commitChange
  } = model;

  const { drawGizmo } = createGizmoController({
    mcInternal: internal,
    stageElement: stageElement,
    gizmoCanvas,
    getCurrentLayer: currentLayer,
    getActiveProp: activeProperty,
    ensureTransform,
    setTransformPropertyValue: writeProperty,
    commitTransformChange: commitChange,
    updateMoveTransformReadouts: () => hooks.refreshReadout(),
    isAspectRatioLinked: () => view.linkAspect,
    isScreenLocked: () => screenLock.locked
  });

  const { refreshCenter, refreshReadout } = createMoveTransformControls({
    view,
    snapshot,
    currentLayer,
    ensureTransform,
    writeProperty,
    commitChange,
    switchTab: (tab) => switchTab(tab)
  });
  hooks.refreshReadout = refreshReadout;
  hooks.drawGizmo = drawGizmo;

  const { refreshMultiBar } = createMultiSelectBar({
    internal,
    log,
    snapshot,
    drawGizmo
  });

  function refreshKeyframeButton() {
    const button = document.getElementById('mcMtKfBtn');
    if (!button) return;
    const property = activeProperty();
    const time = layerLocalSeconds(currentLayer());
    const present = Boolean(property && property.keyframes
      && property.keyframes.some((entry) => Math.abs(Number(entry.timeSec) - time) < 0.002));
    button.classList.toggle('active', present);
    const image = button.querySelector('img');
    if (image) image.src = present ? './icons/icon-085.svg' : './icons/icon-083.svg';
  }

  function switchTab(tab) {
    if (tab === 'pos' && view.tab === 'pos') view.tab = 'pivot';
    else if (tab === 'pos' && view.tab === 'pivot') view.tab = 'pos';
    else view.tab = tab;

    document.querySelectorAll('#mcMtTabs .mc-mt-tab-btn').forEach((button) => {
      button.classList.toggle('active', button.dataset.tab === (view.tab === 'pivot' ? 'pos' : view.tab));
      button.classList.toggle('pivot-mode', view.tab === 'pivot' && button.dataset.tab === 'pos');
    });
    const label = document.getElementById('mcMtPosLabel');
    if (label) label.textContent = view.tab === 'pivot' ? 'Anchor' : 'Position';
    const icon = document.getElementById('mcMtPosIcon');
    if (icon) icon.src = view.tab === 'pivot' ? './icons/icon-097.svg' : './icons/icon-096.svg';

    refreshCenter();
    refreshReadout();
    refreshKeyframeButton();
  }

  function openPanel(layer) {
    const target = layer || currentLayer();
    if (!target) {
      log('[EDIT] Choose a layer first');
      return;
    }
    ensureTransform(target);
    panel.classList.add('on');
    const propsPanel = document.getElementById('mc-props');
    if (propsPanel) propsPanel.classList.remove('on');
    const elementBar = document.getElementById('mc-elembar');
    if (elementBar) elementBar.classList.remove('on');
    const hint = document.getElementById('simpleHint');
    if (hint) hint.remove();

    document.getElementById('mcMtLayerName').textContent = target.label || target.id;
    refreshCenter();
    refreshReadout();
    refreshKeyframeButton();
    drawGizmo();
  }

  function closePanel() {
    panel.classList.remove('on');
    const elementBar = document.getElementById('mc-elembar');
    if (elementBar && currentLayer()) elementBar.classList.add('on');
    drawGizmo();
  }

  function jumpToKeyframe(direction) {
    const property = activeProperty();
    if (!property || !property.keyframes || !property.keyframes.length) {
      log('[KEYFRAME] No keyframe on the active property');
      return;
    }
    const layer = currentLayer();
    const now = layerLocalSeconds(layer);
    const candidates = property.keyframes.filter((entry) => (
      direction < 0 ? Number(entry.timeSec) < now - 0.005 : Number(entry.timeSec) > now + 0.005
    ));
    if (!candidates.length) return;
    const target = candidates.reduce((best, entry) => (
      direction < 0
        ? (Number(entry.timeSec) > Number(best.timeSec) ? entry : best)
        : (Number(entry.timeSec) < Number(best.timeSec) ? entry : best)
    ));

    const targetMs = Math.round(
      ((layer && layer.startMs) || 0) + Number(target.timeSec) * 1000,
    );
    if (internal.seek) internal.seek(targetMs);
    else {
      internal.playheadTimeMs = targetMs;
      if (internal.renderEngine && internal.renderEngine.renderAt) internal.renderEngine.renderAt(targetMs);
    }
    refreshKeyframeButton();
    refreshReadout();
    drawGizmo();
  }

  function resetActiveProperty() {
    const layer = currentLayer();
    if (!layer || !layer.transform) return;
    const before = snapshot();
    const spec = activeSpec();
    writeProperty(layer, spec.field, [...spec.reset]);
    commitChange(layer, before);
    refreshCenter();
    refreshReadout();
    refreshKeyframeButton();
    drawGizmo();
    log('[TRANSFORM] Property reset');
  }

  document.getElementById('mcMtClose').addEventListener('click', closePanel);
  document.querySelectorAll('#mcMtTabs .mc-mt-tab-btn').forEach((button) => {
    button.addEventListener('click', () => switchTab(button.dataset.tab));
  });

  document.getElementById('mcMtKfBtn').addEventListener('click', () => {
    const layer = currentLayer();
    if (!layer || !layer.transform) return;
    const property = activeProperty();
    const time = layerLocalSeconds(layer);
    const present = property && property.keyframes
      && property.keyframes.some((entry) => Math.abs(Number(entry.timeSec) - time) < 0.002);
    if (present) {
      if (internal.removeKeyframeAtPlayhead) internal.removeKeyframeAtPlayhead(activePropertyKey(), layer);
    } else if (internal.insertKeyframe) {
      internal.insertKeyframe(activePropertyKey(), layer);
    }
    refreshKeyframeButton();
    drawGizmo();
  });
  document.getElementById('mcMtKfPrevBtn').addEventListener('click', () => jumpToKeyframe(-1));
  document.getElementById('mcMtKfNextBtn').addEventListener('click', () => jumpToKeyframe(1));
  document.getElementById('mcMtResetBtn').addEventListener('click', resetActiveProperty);
  document.getElementById('mcMtCurveBtn').addEventListener('click', () => {
    if (typeof window.openAnimationCurvePanel === 'function') {
      const layer = currentLayer();
      const key = activePropertyKey();
      const transformPanel = document.getElementById('mcMtPanel');
      if (transformPanel) transformPanel.classList.remove('on');
      window.openAnimationCurvePanel({
        prop: key,
        layer,
        onBack: () => {
          if (transformPanel) transformPanel.classList.add('on');
        }
      });
    } else if (internal.openCurveEditor) {
      internal.openCurveEditor();
    }
  });

  window.openMoveTransform = openPanel;
  window.closeMoveTransform = closePanel;
  window.drawGizmo = drawGizmo;
  window.refreshMultiBar = refreshMultiBar;

  const previousSelectionHandler = window.mcOnLayerSelected;
  window.mcOnLayerSelected = function (layer) {
    if (typeof previousSelectionHandler === 'function') previousSelectionHandler(layer);
    if (panel.classList.contains('on')) {
      if (!layer) closePanel();
      else {
        document.getElementById('mcMtLayerName').textContent = layer.label || layer.id;
        refreshCenter();
        refreshReadout();
        refreshKeyframeButton();
      }
    }
    drawGizmo();
  };

  const previousRenderHandler = window.mcOnRender;
  window.mcOnRender = function (timeMs) {
    if (typeof previousRenderHandler === 'function') previousRenderHandler(timeMs);
    drawGizmo();
    if (panel.classList.contains('on')) refreshKeyframeButton();
  };

  // The gizmo must follow the playhead while playing, evaluated at the
  // current playhead time every frame, not only on the 300 ms interval or
  // when a render hook happens to fire. The same loop catches selection
  // changes (Select All, Cancel, Deselect All) within one frame so stale
  // outlines never linger after the selection changes.
  let lastSelectionSignature = '';
  let lastPlayheadMs = -1;
  function gizmoFrameLoop() {
    const selectedIds = internal.selectedLayerIds;
    const signature = selectedIds ? [...selectedIds].join(',') : '';
    const playheadMs = internal.playheadTimeMs || 0;
    if (internal.isPlaying || signature !== lastSelectionSignature || playheadMs !== lastPlayheadMs) {
      lastSelectionSignature = signature;
      lastPlayheadMs = playheadMs;
      drawGizmo();
    }
    requestAnimationFrame(gizmoFrameLoop);
  }
  requestAnimationFrame(gizmoFrameLoop);

  setInterval(() => {
    try {
      const previewStage = document.getElementById('mc-preview-stage');
      if (previewStage && lockButton && lockButton.parentElement !== previewStage) {
        previewStage.appendChild(lockButton);
        refreshLockButton();
      }
      if (internal.selectedLayerIds) refreshMultiBar();
    } finally {
      // A bar refresh failure must never skip the gizmo redraw.
      drawGizmo();
    }
  }, 300);
  window.addEventListener('resize', drawGizmo);
}
