import {
  closeLiveShape,
  closeEditPoints,
  liveShapeState,
  applyPointsToLayer,
  updateEditPointsUI,
  renderCanvasOverlay
} from '../editor/live-shape.js';
import { byId, on } from './mobile-events-dom.js';

export function createLayerPointEditor() {
  function bindShapeBar() {
    on('mc-btn-liveshape-back', 'click', () => closeLiveShape(true));

    const toggles = [
      {
        buttonId: 'mc-btn-liveshape-aspect',
        imageId: 'mc-img-liveshape-aspect',
        stateKey: 'isShapeRatioLocked',
        onFile: 'icon-135.svg',
        offFile: 'icon-136.svg',
      },
      {
        buttonId: 'mc-btn-liveshape-center',
        imageId: 'mc-img-liveshape-center',
        stateKey: 'isShapeFromCenter',
        onFile: 'icon-137.svg',
        offFile: 'icon-138.svg',
      },
    ];

    for (const toggle of toggles) {
      const button = byId(toggle.buttonId);
      button?.addEventListener('click', () => {
        liveShapeState[toggle.stateKey] = !liveShapeState[toggle.stateKey];
        button.classList.toggle('active', liveShapeState[toggle.stateKey]);
        const image = byId(toggle.imageId);
        if (image) image.src = `./icons/${liveShapeState[toggle.stateKey] ? toggle.onFile : toggle.offFile}`;
      });
    }
  }

  function refreshPointView() {
    applyPointsToLayer();
    renderCanvasOverlay();
  }

  function bindPointModes() {
    const pointModeButton = byId('mc-btn-mode-points');
    const keyframeModeButton = byId('mc-btn-mode-keyframes');
    if (!pointModeButton || !keyframeModeButton) return;

    const pointTools = ['mc-ep-btn-openclose', 'mc-ep-btn-curvetype', 'mc-ep-btn-adddelpoint']
      .map(byId).filter(Boolean);
    const keyframeTools = ['mc-ep-btn-kf-toggle', 'mc-ep-btn-kf-curve']
      .map(byId).filter(Boolean);

    const setMode = (keyframeMode) => {
      liveShapeState.isEditPointsKeyframeMode = keyframeMode;
      keyframeModeButton.classList.toggle('active', keyframeMode);
      pointModeButton.classList.toggle('active', !keyframeMode);
      for (const tool of pointTools) tool.style.display = keyframeMode ? 'none' : 'flex';
      for (const tool of keyframeTools) tool.style.display = keyframeMode ? 'flex' : 'none';
    };

    pointModeButton.addEventListener('click', () => setMode(false));
    keyframeModeButton.addEventListener('click', () => setMode(true));
  }

  function togglePointCurve() {
    const point = liveShapeState.editPoints[liveShapeState.activeEditPointIndex];
    if (!point) return;
    const image = byId('mc-ep-img-curvetype');

    if (point.type === 'curved') {
      point.type = 'corner';
      point.in = null;
      point.out = null;
      if (image) image.src = './icons/icon-163.svg';
    } else {
      const points = liveShapeState.editPoints;
      const index = liveShapeState.activeEditPointIndex;
      const previous = points[(index - 1 + points.length) % points.length];
      const next = points[(index + 1) % points.length];
      const reachX = (next.x - previous.x) * 0.25;
      const reachY = (next.y - previous.y) * 0.25;
      point.type = 'curved';
      point.in = [point.x - reachX, point.y - reachY];
      point.out = [point.x + reachX, point.y + reachY];
      if (image) image.src = './icons/icon-162.svg';
    }
    refreshPointView();
  }

  function addOrRemovePoint() {
    const points = liveShapeState.editPoints;
    const index = liveShapeState.activeEditPointIndex;
    if (points.length > 3) {
      points.splice(index, 1);
      liveShapeState.activeEditPointIndex = Math.max(0, index - 1);
    } else {
      const current = points[index];
      const next = points[(index + 1) % points.length];
      points.splice(index + 1, 0, {
        x: Math.round((current.x + next.x) / 2),
        y: Math.round((current.y + next.y) / 2),
        type: 'corner',
        in: null,
        out: null,
      });
      liveShapeState.activeEditPointIndex = index + 1;
    }
    applyPointsToLayer();
    updateEditPointsUI();
    renderCanvasOverlay();
  }

  function moveActivePoint(step) {
    const count = liveShapeState.editPoints.length;
    if (!count) return;
    liveShapeState.activeEditPointIndex = (liveShapeState.activeEditPointIndex + step + count) % count;
    updateEditPointsUI();
    renderCanvasOverlay();
  }

  function bindPointTrackpad() {
    const pad = byId('mc-ep-trackpad');
    pad?.addEventListener('pointerdown', (event) => {
      pad.setPointerCapture(event.pointerId);
      let lastX = event.clientX;
      let lastY = event.clientY;

      const drag = (moveEvent) => {
        const deltaX = (moveEvent.clientX - lastX) * 1.5;
        const deltaY = (moveEvent.clientY - lastY) * 1.5;
        lastX = moveEvent.clientX;
        lastY = moveEvent.clientY;
        const point = liveShapeState.editPoints[liveShapeState.activeEditPointIndex];
        if (!point) return;
        point.x += deltaX;
        point.y += deltaY;
        if (point.in) {
          point.in[0] += deltaX;
          point.in[1] += deltaY;
        }
        if (point.out) {
          point.out[0] += deltaX;
          point.out[1] += deltaY;
        }
        refreshPointView();
      };

      const finish = () => {
        pad.removeEventListener('pointermove', drag);
        pad.removeEventListener('pointerup', finish);
        pad.removeEventListener('pointercancel', finish);
      };

      pad.addEventListener('pointermove', drag);
      pad.addEventListener('pointerup', finish);
      pad.addEventListener('pointercancel', finish);
    });
  }

  function bindPointEditor() {
    on('mc-btn-editpoints-back', 'click', () => closeEditPoints(true));
    on('mc-ep-btn-back', 'click', () => closeEditPoints(true));
    bindPointModes();

    on('mc-ep-btn-kf-curve', 'click', () => {
      if (typeof window.openAnimationCurvePanel !== 'function') return;
      const panel = byId('mc-editpoints-panel');
      panel?.classList.remove('open');
      window.openAnimationCurvePanel({
        prop: 'points',
        layer: liveShapeState.activeEditPointsLayer,
        title: 'Point Editor',
        onBack: () => panel?.classList.add('open'),
      });
    });

    on('mc-ep-btn-openclose', 'click', () => {
      liveShapeState.isEditPathClosed = !liveShapeState.isEditPathClosed;
      const image = byId('mc-ep-img-openclose');
      if (image) {
        image.src = liveShapeState.isEditPathClosed
          ? './icons/icon-110.svg'
          : './icons/icon-111.svg';
      }
      refreshPointView();
    });

    on('mc-ep-btn-curvetype', 'click', togglePointCurve);
    on('mc-ep-btn-adddelpoint', 'click', addOrRemovePoint);
    on('mc-ep-btn-prev-contour', 'click', () => moveActivePoint(-1));
    on('mc-ep-btn-next-contour', 'click', () => moveActivePoint(1));
    bindPointTrackpad();
  }

  return { bindShapeBar, bindPointEditor };
}
