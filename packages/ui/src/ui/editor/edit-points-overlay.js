import { mcInternal } from '../shared/ui-store.js';
import { session, byId, applyPointsToLayer } from './edit-points-state.js';
import { updateEditPointsUI } from './edit-points-panel.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

export function initEditPointsCanvasOverlay() {
  removeEditPointsCanvasOverlay();
  const stage = byId('mc-preview-stage');
  if (!stage) return;
  session.overlay = document.createElementNS(SVG_NAMESPACE, 'svg');
  session.overlay.id = 'mc-ep-canvas-overlay';
  session.overlay.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:9000;';
  stage.appendChild(session.overlay);
  renderCanvasOverlay();
}

export function removeEditPointsCanvasOverlay() {
  if (session.overlay && session.overlay.parentNode) {
    session.overlay.parentNode.removeChild(session.overlay);
  }
  session.overlay = null;
}

function svgNode(name, attributes) {
  const node = document.createElementNS(SVG_NAMESPACE, name);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
  return node;
}

function dragWithPointer(event, scale, onMove) {
  event.stopPropagation();
  let lastX = event.clientX;
  let lastY = event.clientY;
  const move = (moveEvent) => {
    const deltaX = (moveEvent.clientX - lastX) / scale;
    const deltaY = (moveEvent.clientY - lastY) / scale;
    lastX = moveEvent.clientX;
    lastY = moveEvent.clientY;
    onMove(deltaX, deltaY);
    applyPointsToLayer();
    renderCanvasOverlay();
  };
  const release = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', release);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', release);
}

function outlinePathData(toStage) {
  const parts = [];
  session.anchors.forEach((anchor, index) => {
    const point = toStage(anchor.x, anchor.y);
    if (index === 0) {
      parts.push(`M ${point.x} ${point.y}`);
      return;
    }
    const previous = session.anchors[index - 1];
    if (previous.type === 'curved' || anchor.type === 'curved') {
      const outgoing = toStage(
        previous.out ? previous.out[0] : previous.x,
        previous.out ? previous.out[1] : previous.y,
      );
      const incoming = toStage(
        anchor.in ? anchor.in[0] : anchor.x,
        anchor.in ? anchor.in[1] : anchor.y,
      );
      parts.push(`C ${outgoing.x} ${outgoing.y}, ${incoming.x} ${incoming.y}, ${point.x} ${point.y}`);
    } else {
      parts.push(`L ${point.x} ${point.y}`);
    }
  });

  if (session.closed && session.anchors.length > 2) {
    const last = session.anchors[session.anchors.length - 1];
    const first = session.anchors[0];
    const start = toStage(first.x, first.y);
    if (last.type === 'curved' || first.type === 'curved') {
      const outgoing = toStage(last.out ? last.out[0] : last.x, last.out ? last.out[1] : last.y);
      const incoming = toStage(first.in ? first.in[0] : first.x, first.in ? first.in[1] : first.y);
      parts.push(`C ${outgoing.x} ${outgoing.y}, ${incoming.x} ${incoming.y}, ${start.x} ${start.y} Z`);
    } else {
      parts.push(`L ${start.x} ${start.y} Z`);
    }
  }
  return parts.join(' ');
}

export function renderCanvasOverlay() {
  if (!session.overlay || !session.layer || session.anchors.length === 0) return;
  session.overlay.innerHTML = '';
  const stage = byId('mc-preview-stage');
  const preview = byId('view') || (stage ? stage.querySelector('canvas') : null);
  if (!stage || !preview) return;

  const previewRect = preview.getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  const sceneWidth = (mcInternal.activeScene && mcInternal.activeScene.width) || 1280;
  const scale = previewRect.width / sceneWidth;
  const location = session.layer.transform && session.layer.transform.location;
  const layerX = (location && location.value[0]) || 0;
  const layerY = (location && location.value[1]) || 0;
  const toStage = (x, y) => ({
    x: previewRect.left - stageRect.left + previewRect.width / 2 + (layerX + x) * scale,
    y: previewRect.top - stageRect.top + previewRect.height / 2 + (layerY + y) * scale,
  });

  session.overlay.appendChild(svgNode('path', {
    d: outlinePathData(toStage),
    fill: 'none',
    stroke: '#d4d4d4',
    'stroke-width': '2',
    'stroke-dasharray': '4,3',
  }));

  const selected = session.anchors[session.selectedIndex];
  if (selected && selected.type === 'curved') {
    const anchorStage = toStage(selected.x, selected.y);
    ['in', 'out'].forEach((side) => {
      if (!selected[side]) return;
      const handleStage = toStage(selected[side][0], selected[side][1]);
      session.overlay.appendChild(svgNode('line', {
        x1: anchorStage.x,
        y1: anchorStage.y,
        x2: handleStage.x,
        y2: handleStage.y,
        stroke: '#ffffff',
        'stroke-width': '1.5',
      }));
      const grip = svgNode('rect', {
        x: handleStage.x - 4,
        y: handleStage.y - 4,
        width: '8',
        height: '8',
        fill: '#d4d4d4',
        stroke: '#ffffff',
        'stroke-width': '1',
      });
      grip.style.cursor = 'crosshair';
      grip.style.pointerEvents = 'auto';
      grip.addEventListener('pointerdown', (event) => {
        dragWithPointer(event, scale, (deltaX, deltaY) => {
          selected[side][0] += deltaX;
          selected[side][1] += deltaY;
        });
      });
      session.overlay.appendChild(grip);
    });
  }

  session.anchors.forEach((anchor, index) => {
    const point = toStage(anchor.x, anchor.y);
    const isSelected = index === session.selectedIndex;
    const marker = svgNode('circle', {
      cx: point.x,
      cy: point.y,
      r: isSelected ? '8' : '6',
      fill: isSelected ? '#a3a3a3' : '#ffffff',
      stroke: isSelected ? '#ffffff' : '#11131c',
      'stroke-width': '2',
    });
    marker.style.cursor = 'pointer';
    marker.style.pointerEvents = 'auto';
    marker.addEventListener('pointerdown', (event) => {
      session.selectedIndex = index;
      updateEditPointsUI();
      renderCanvasOverlay();
      dragWithPointer(event, scale, (deltaX, deltaY) => {
        anchor.x += deltaX;
        anchor.y += deltaY;
        if (anchor.in) { anchor.in[0] += deltaX; anchor.in[1] += deltaY; }
        if (anchor.out) { anchor.out[0] += deltaX; anchor.out[1] += deltaY; }
      });
    });
    session.overlay.appendChild(marker);
  });
}
