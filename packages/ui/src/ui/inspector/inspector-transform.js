import { callUiAction } from '../shared/ui-store.js';
import { createValueSpinner, createRotateView } from '../editor/live-shape.js';

const TRACK_BY_MODE = { rotate: 'rot', scale: 'sc', skew: 'skew' };
const oneDecimal = (value) => (Math.round(value * 10) / 10).toFixed(1);

function renderMoveTransform(host, layer) {
  if (!layer) return;
  const app = window.__MC_INTERNAL || {};
  const view = { mode: 'move', pivot: false, depth: false, linkedScale: true };

  function transformData() {
    layer.transform ||= {
      location: { value: [0, 0, 0], keyframes: [] },
      pivot: { value: [0, 0, 0], keyframes: [] },
      rotation: { value: 0, keyframes: [] },
      scale: { value: [1, 1], keyframes: [] },
      skew: { value: [0, 0], keyframes: [] },
    };
    return layer.transform;
  }

  const trackKey = () => (view.mode === 'move' ? (view.pivot ? 'pivot' : 'loc') : TRACK_BY_MODE[view.mode] || 'loc');

  function activeTrack(data) {
    return {
      loc: data.location,
      pivot: data.pivot,
      rot: data.rotation,
      sc: data.scale,
      skew: data.skew,
    }[trackKey()];
  }

  function keyframeHere(data) {
    const seconds = (app.playheadTimeMs || 0) / 1000 - (layer.startMs || 0) / 1000;
    return Boolean(activeTrack(data)?.keyframes?.some((frame) => Math.abs(Number(frame.timeSec) - seconds) < 0.002));
  }

  let snapshotBeforeEdit = null;
  if (host._mcUndoPointerHook) host.removeEventListener('pointerdown', host._mcUndoPointerHook, true);
  host._mcUndoPointerHook = () => {
    if (!snapshotBeforeEdit && app.sceneSnapshot) snapshotBeforeEdit = app.sceneSnapshot();
  };
  host.addEventListener('pointerdown', host._mcUndoPointerHook, true);

  function announceChange() {
    if (snapshotBeforeEdit && app.pushUndo) {
      app.pushUndo(snapshotBeforeEdit);
      snapshotBeforeEdit = null;
    }
    layer.userTouched = true;
    app.isDirty = true;
    app.rebuildAudioTracks?.();
    app.renderTimeline?.();
    app.scheduleProjectSave?.();
  }

  function snapshot(data) {
    const point = (entry, fallback) => (Array.isArray(entry?.value) ? entry.value : fallback);
    const rotation = typeof data.rotation?.value === 'number' ? data.rotation.value : Number(data.rotation) || 0;
    return {
      location: point(data.location, [0, 0, 0]),
      pivot: point(data.pivot, [0, 0, 0]),
      rotation,
      scale: point(data.scale, [1, 1]),
      skew: point(data.skew, [0, 0]),
    };
  }

  function pill(id, valueId, value, label, selected, clickable = false, style = '') {
    return `<div class="mc-mt-pill ${clickable ? 'clickable' : ''} ${selected ? 'selected' : ''}" ${id ? `id="${id}"` : ''} style="${style}">
      <span class="mc-mt-pill-val" id="${valueId}">${value}</span>
      <span class="mc-mt-pill-lbl">${label}</span>
    </div>`;
  }

  function moveBody(values) {
    const point = view.pivot ? values.pivot : values.location;
    const [x, y, z] = [0, 1, 2].map((index) => Math.round(point[index] || 0));
    const depthGuide = `<div class="mc-mt-z-guide-wrap">
      <svg class="mc-mt-z-arrow" viewBox="0 0 24 24" fill="none" stroke="#d4d4d4" stroke-width="2.5"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
      <span class="mc-mt-z-text">Adjust Z position</span>
      <svg class="mc-mt-z-arrow" viewBox="0 0 24 24" fill="none" stroke="#d4d4d4" stroke-width="2.5"><path d="M12 5v14m7-7l-7 7-7-7"/></svg>
    </div>`;
    const flatGuide = `<div class="mc-mt-pad-guide" id="mc-mt-pad-guide">${view.pivot ? 'Drag here to move the pivot' : 'Drag here to move the layer'}</div>`;
    return `<div class="mc-mt-top-readouts">
        <div class="mc-mt-pill-group">
          <div class="mc-mt-pill clickable ${view.depth ? '' : 'selected'}" id="mc-mt-readout-xy">
            <span class="mc-mt-pill-val" id="mc-mt-val-x">${x}</span><span class="mc-mt-pill-lbl">X</span>
            <span style="color:rgba(255,255,255,0.2);margin:0 2px;">|</span>
            <span class="mc-mt-pill-val" id="mc-mt-val-y">${y}</span><span class="mc-mt-pill-lbl">Y</span>
          </div>
        </div>
        ${pill('mc-mt-readout-z', 'mc-mt-val-z', z, 'Z', view.depth, true, 'margin-left: 8px;')}
      </div>
      <div class="mc-mt-pad" id="mc-mt-trackpad">
        <div class="mc-mt-corner mc-mt-nw"></div><div class="mc-mt-corner mc-mt-ne"></div>
        <div class="mc-mt-corner mc-mt-sw"></div><div class="mc-mt-corner mc-mt-se"></div>
        ${view.depth ? depthGuide : flatGuide}
      </div>`;
  }

  function rotateBody(values) {
    return `<div class="mc-mt-top-readouts">
        ${pill('', 'mc-mt-val-rot', `${oneDecimal(values.rotation)}°`, 'CORNER', true, false, 'min-width: 90px;')}
      </div>
      <canvas id="mc-mt-rotate-canvas" class="mc-mt-rotate-canvas"></canvas>`;
  }

  function spinnerRow(label, canvasId) {
    return `<div class="mc-mt-spinner-row">
      ${label ? `<span class="mc-mt-spinner-label">${label}</span>` : ''}
      <div class="mc-mt-spinner-box"><canvas id="${canvasId}" class="mc-mt-spinner-canvas"></canvas></div>
    </div>`;
  }

  function scaleBody(values) {
    const width = Math.round((values.scale[0] || 1) * 100);
    const height = Math.round((values.scale[1] || 1) * 100);
    const linkPaths = view.linkedScale
      ? '<path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/>'
      : '<path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/>';
    return `<div class="mc-mt-top-readouts">
        ${pill('mc-mt-readout-sx', 'mc-mt-val-sx', `${width} px`, 'WIDTH', true)}
        <button type="button" id="mc-mt-btn-link" class="mc-mt-link-btn ${view.linkedScale ? 'active' : ''}" title="${view.linkedScale ? 'Unlock Ratio' : 'Lock Ratio'}">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">${linkPaths}</svg>
        </button>
        ${pill('mc-mt-readout-sy', 'mc-mt-val-sy', `${height} px`, 'HEIGHT', true)}
      </div>
      <div class="mc-mt-scale-desc">${view.linkedScale ? 'Scale ratio locked: width and height stay balanced' : 'Free scale ratio: set width and height separately'}</div>
      <div class="mc-mt-spinners-container">
        ${view.linkedScale
          ? spinnerRow('', 'mc-mt-scale-spinner')
          : spinnerRow('WIDTH', 'mc-mt-scale-w-spinner') + spinnerRow('HEIGHT', 'mc-mt-scale-h-spinner')}
      </div>`;
  }

  function skewBody(values) {
    return `<div class="mc-mt-top-readouts">
        ${pill('mc-mt-readout-skewx', 'mc-mt-val-skewx', `${oneDecimal(values.skew[0] || 0)}°`, 'X SKEW', true)}
        ${pill('mc-mt-readout-skewy', 'mc-mt-val-skewy', `${oneDecimal(values.skew[1] || 0)}°`, 'Y SKEW', true, false, 'margin-left: 8px;')}
      </div>
      <div class="mc-mt-spinners-container">
        ${spinnerRow('SKEW X', 'mc-mt-skew-x-spinner')}
        ${spinnerRow('SKEW Y', 'mc-mt-skew-y-spinner')}
      </div>`;
  }

  function draw() {
    const data = transformData();
    const values = snapshot(data);
    const marked = keyframeHere(data);
    const bodies = { move: moveBody, rotate: rotateBody, scale: scaleBody, skew: skewBody };
    const modeButton = (mode, icon, alt, title) => `
      <button type="button" id="mc-mt-tab-${mode}" class="mc-mt-tab-btn ${view.mode === mode ? 'active' : ''}" title="${title}">
        <img src="./icons/${icon}" alt="${alt}">
      </button>`;

    host.innerHTML = `<div class="mc-mt-root">
      <div class="mc-mt-sidebar-left">
        <button type="button" id="mc-mt-btn-back" class="mc-vol-side-btn" title="Back">
          <img src="./icons/icon-031.svg" alt="Back">
        </button>
        <button type="button" id="mc-mt-btn-kf" class="mc-vol-side-btn ${marked ? 'active' : ''}" title="${marked ? 'Delete Keyframe' : 'Add Keyframe'}">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="${marked ? '#e5e5e5' : 'none'}" stroke="${marked ? '#e5e5e5' : '#fff'}" stroke-width="2"><path d="M12 2L4 12l8 10 8-10L12 2z"/></svg>
        </button>
        <button type="button" id="mc-mt-btn-curve" class="mc-vol-side-btn" title="Easing Curve">
          <img src="./icons/icon-028.svg" alt="Curve">
        </button>
        <div style="flex:1;"></div>
      </div>
      <div class="mc-mt-center">${bodies[view.mode](values)}</div>
      <div class="mc-mt-sidebar-right">
        ${modeButton('move', view.pivot ? 'icon-097.svg' : 'icon-096.svg', 'Move', view.pivot ? 'Pivot Point Mode (Click for Layer)' : 'Layer Mode (Click for Pivot Point)')}
        ${modeButton('rotate', 'icon-131.svg', 'Rotate', 'Rotation')}
        ${modeButton('scale', 'icon-132.svg', 'Scale', 'Scale & Size')}
        ${modeButton('skew', 'icon-142.svg', 'Skew', 'Skew (Skew)')}
      </div>
    </div>`;

    wire(data, values);
  }

  function wire(data, values) {
    const find = (id) => host.querySelector(`#${id}`);
    const setText = (id, text) => {
      const element = find(id);
      if (element) element.textContent = text;
    };

    find('mc-mt-btn-back')?.addEventListener('click', () => {
      document.getElementById('mc-subpanel-container')?.classList.remove('open');
      const panel = document.getElementById('mc-element-edit-panel');
      if (panel) panel.style.display = 'flex';
    });

    find('mc-mt-btn-kf')?.addEventListener('click', () => {
      if (typeof window.insertKeyframe === 'function') window.insertKeyframe(trackKey(), layer);
      else app.insertKeyframe?.(trackKey(), layer);
      draw();
    });

    find('mc-mt-btn-curve')?.addEventListener('click', () => {
      window.openAnimationCurvePanel?.({
        prop: trackKey(),
        layer,
        title: view.mode.toUpperCase(),
        onBack: () => callUiAction('openSubpanel', 'Transform', renderMoveTransform),
      });
    });

    find('mc-mt-tab-move')?.addEventListener('click', () => {
      if (view.mode === 'move') view.pivot = !view.pivot;
      else view.mode = 'move';
      draw();
    });
    for (const mode of ['rotate', 'scale', 'skew']) {
      find(`mc-mt-tab-${mode}`)?.addEventListener('click', () => {
        view.mode = mode;
        draw();
      });
    }
    find('mc-mt-btn-link')?.addEventListener('click', () => {
      view.linkedScale = !view.linkedScale;
      draw();
    });
    find('mc-mt-readout-xy')?.addEventListener('click', () => {
      view.depth = false;
      draw();
    });
    find('mc-mt-readout-z')?.addEventListener('click', () => {
      view.depth = true;
      draw();
    });

    wireTrackpad(data, values);
    wireRotation(data);
    if (view.mode === 'scale') wireScale(data, values, setText);
    if (view.mode === 'skew') wireSkew(data, values, setText);
  }

  function wireTrackpad(data, values) {
    const pad = host.querySelector('#mc-mt-trackpad');
    if (!pad) return;
    const drag = { active: false, fromX: 0, fromY: 0, origin: [0, 0, 0] };

    pad.addEventListener('pointerdown', (event) => {
      const point = view.pivot ? values.pivot : values.location;
      drag.active = true;
      pad.setPointerCapture(event.pointerId);
      drag.fromX = event.clientX;
      drag.fromY = event.clientY;
      drag.origin = [point[0] || 0, point[1] || 0, point[2] || 0];
    });

    pad.addEventListener('pointermove', (event) => {
      if (!drag.active) return;
      const track = (view.pivot ? data.pivot : data.location) || { value: [0, 0, 0] };
      track.value ||= [0, 0, 0];
      if (view.depth) {
        track.value[2] = Math.round(drag.origin[2] - (event.clientY - drag.fromY) * 2);
        const readout = host.querySelector('#mc-mt-val-z');
        if (readout) readout.textContent = track.value[2];
      } else {
        track.value[0] = Math.round(drag.origin[0] + event.clientX - drag.fromX);
        track.value[1] = Math.round(drag.origin[1] + event.clientY - drag.fromY);
        const xReadout = host.querySelector('#mc-mt-val-x');
        const yReadout = host.querySelector('#mc-mt-val-y');
        if (xReadout) xReadout.textContent = track.value[0];
        if (yReadout) yReadout.textContent = track.value[1];
      }
      announceChange();
    });

    const finish = (event) => {
      if (!drag.active) return;
      drag.active = false;
      try {
        pad.releasePointerCapture(event.pointerId);
      } catch {}
      draw();
    };
    pad.addEventListener('pointerup', finish);
    pad.addEventListener('pointercancel', finish);
  }

  function wireRotation(data) {
    const canvas = host.querySelector('#mc-mt-rotate-canvas');
    if (!canvas) return;
    createRotateView(canvas, {
      getVal: () => (typeof data.rotation?.value === 'number' ? data.rotation.value : Number(data.rotation) || 0),
      setVal: (degrees) => {
        if (data.rotation == null || typeof data.rotation === 'number') data.rotation = { value: degrees, keyframes: [] };
        else data.rotation.value = degrees;
        const readout = host.querySelector('#mc-mt-val-rot');
        if (readout) readout.textContent = `${oneDecimal(degrees)}°`;
        announceChange();
      },
    });
  }

  function scaleSpinner(data, values, setText, canvasId, axis) {
    const canvas = host.querySelector(`#${canvasId}`);
    if (!canvas) return;
    createValueSpinner(canvas, {
      min: 1,
      max: 5000,
      step: 1,
      getVal: () => Math.round((values.scale[axis ?? 0] || 1) * 100),
      setVal: (percent) => {
        const factor = Math.max(0.01, percent / 100);
        data.scale ||= { value: [1, 1], keyframes: [] };
        if (axis === null) {
          data.scale.value = [factor, factor];
          setText('mc-mt-val-sx', `${Math.round(percent)} px`);
          setText('mc-mt-val-sy', `${Math.round(percent)} px`);
        } else {
          data.scale.value[axis] = factor;
          setText(axis === 0 ? 'mc-mt-val-sx' : 'mc-mt-val-sy', `${Math.round(percent)} px`);
        }
        announceChange();
      },
    });
  }

  function wireScale(data, values, setText) {
    if (view.linkedScale) {
      scaleSpinner(data, { ...values, scale: [values.scale[0], values.scale[0]] }, setText, 'mc-mt-scale-spinner', null);
      return;
    }
    scaleSpinner(data, values, setText, 'mc-mt-scale-w-spinner', 0);
    scaleSpinner(data, values, setText, 'mc-mt-scale-h-spinner', 1);
  }

  function wireSkew(data, values, setText) {
    const axes = [
      ['mc-mt-skew-x-spinner', 0, 'mc-mt-val-skewx'],
      ['mc-mt-skew-y-spinner', 1, 'mc-mt-val-skewy'],
    ];
    for (const [canvasId, axis, readoutId] of axes) {
      const canvas = host.querySelector(`#${canvasId}`);
      if (!canvas) continue;
      createValueSpinner(canvas, {
        min: -180,
        max: 180,
        step: 0.5,
        isAngle: true,
        getVal: () => Math.round((values.skew[axis] || 0) * 10) / 10,
        setVal: (degrees) => {
          data.skew ||= { value: [0, 0], keyframes: [] };
          data.skew.value[axis] = degrees;
          setText(readoutId, `${degrees.toFixed(1)}°`);
          announceChange();
        },
      });
    }
  }

  draw();
}

export { renderMoveTransform };
