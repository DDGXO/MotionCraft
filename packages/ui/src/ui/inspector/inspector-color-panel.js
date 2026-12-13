import { callUiAction } from '../shared/ui-store.js';
import { readColor, writeHex, cssColor, normalized } from './inspector-color-model.js';
import { bodyMarkup } from './inspector-color-views.js';

export function renderColorFill(host, layer) {
  const app = window.__MC_INTERNAL || {};
  const gradient = layer.gradient || null;
  let mode = 'solid';
  if (layer.fillKind === 'media') mode = 'media';
  else if (layer.fillKind === 'gradient') mode = gradient?.type === 'radial' ? 'radial' : 'linear';

  const state = {
    solid: readColor(layer.color || layer.fillColor || '#2fbf71'),
    startPoint: gradient?.start ? [...gradient.start] : mode === 'radial' ? [0.5, 0.5] : [0, 0.5],
    endPoint: gradient?.end ? [...gradient.end] : [1, 0.5],
    mediaScale: layer.mediaScaleMode || 'fill',
    editingStop: 1,
  };
  state.stopColors = [
    gradient?.startColor ? readColor(gradient.startColor) : { ...state.solid },
    gradient?.endColor ? readColor(gradient.endColor) : { r: 0, g: 85, b: 255, a: 1 },
  ];

  const editedColor = () => (mode === 'solid' ? state.solid : state.stopColors[state.editingStop - 1]);
  const isGradient = () => mode === 'linear' || mode === 'radial';

  // Snapshot before the first edit of a gesture, pushed to undo on
  // that first mutation; the next pointerdown starts a new gesture.
  let snapshotBeforeEdit = null;
  if (host._mcUndoPointerHook) host.removeEventListener('pointerdown', host._mcUndoPointerHook, true);
  host._mcUndoPointerHook = () => {
    if (!snapshotBeforeEdit && app.sceneSnapshot) snapshotBeforeEdit = app.sceneSnapshot();
  };
  host.addEventListener('pointerdown', host._mcUndoPointerHook, true);
  host.addEventListener('focusin', host._mcUndoPointerHook, true);

  function refresh() {
    if (snapshotBeforeEdit && app.pushUndo) {
      app.pushUndo(snapshotBeforeEdit);
      snapshotBeforeEdit = null;
    }
    app.isDirty = true;
    app.renderEngine?.renderAt?.(app.playheadTimeMs);
    app.scheduleProjectSave?.();
  }

  function pushSolid() {
    layer.fillKind = 'color';
    layer.color = writeHex(state.solid);
    layer.fillColor = normalized(state.solid);
    refresh();
  }

  function pushGradient() {
    const [first, second] = state.stopColors.map(normalized);
    layer.fillKind = 'gradient';
    layer.gradient = {
      type: mode === 'radial' ? 'radial' : 'linear',
      start: [...state.startPoint],
      end: [...state.endPoint],
      startColor: first,
      endColor: second,
      stops: [{ t: 0, color: first }, { t: 1, color: second }],
    };
    refresh();
  }

  function pushEdited() {
    if (mode === 'solid') pushSolid();
    else pushGradient();
  }

  function replaceEdited(next) {
    if (mode === 'solid') state.solid = next;
    else state.stopColors[state.editingStop - 1] = next;
    pushEdited();
    draw();
  }

  function keyframeHere() {
    const track = layer.fillColorKeyable || layer.transform?.fillColor;
    const seconds = (app.playheadTimeMs || 0) / 1000 - (layer.startMs || 0) / 1000;
    return Boolean(track?.keyframes?.some((frame) => Math.abs(Number(frame.timeSec) - seconds) < 0.002));
  }

  function mediaSource() {
    if (layer.mediaUrl) return layer.mediaUrl;
    const key = layer.fillImageRef || layer.fillVideoRef || layer.src;
    return (key && app.renderEngine?.images?.get(key)?.src) || '';
  }

  function draw() {
    const marked = keyframeHere();
    const tab = (id, value, icon, alt, title, active) => `
      <button type="button" class="mc-cf-tab-btn ${active ? 'active' : ''}" id="${id}" data-tab="${value}" title="${title}">
        <img src="./icons/${icon}" alt="${alt}">
      </button>`;
    const notNone = layer.fillKind !== 'none';
    host.innerHTML = `<div class="mc-cf-root">
      <div class="mc-cf-sidebar-left">
        <button type="button" id="mc-cf-btn-back" class="mc-vol-side-btn" title="Back">
          <img src="./icons/icon-031.svg" alt="Back">
        </button>
        <button type="button" id="mc-cf-btn-kf" class="mc-vol-side-btn ${marked ? 'active' : ''}" title="${marked ? 'Delete Keyframe' : 'Add Keyframe'}">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="${marked ? '#e5e5e5' : 'none'}" stroke="${marked ? '#e5e5e5' : '#fff'}" stroke-width="2"><path d="M12 2L4 12l8 10 8-10L12 2z"/></svg>
        </button>
        <button type="button" id="mc-cf-btn-curve" class="mc-vol-side-btn" title="Easing Curve">
          <img src="./icons/icon-028.svg" alt="Curve">
        </button>
        <div style="flex:1;"></div>
      </div>
      <div class="mc-cf-center">
        <div class="mc-cf-tab-holder" id="tab_holder">
          ${tab('btn_none', 'none', 'icon-101.svg', 'None', 'No Fill', !notNone)}
          ${tab('btn_fill', 'solid', 'icon-147.svg', 'Solid', 'Solid Color', mode === 'solid' && notNone)}
          ${tab('btnGradation', 'linear', 'icon-148.svg', 'Gradient', 'Gradient', isGradient() && notNone)}
          ${tab('btn_media', 'media', 'icon-149.svg', 'Media', 'Media / Image / Video', mode === 'media' && notNone)}
          ${tab('btn_intrinsic', 'intrinsic', 'icon-080.svg', 'Intrinsic', 'Original Color', mode === 'intrinsic' && notNone)}
        </div>
        ${bodyMarkup({ layer, state, mode, editedColor, mediaSource })}
      </div>
    </div>`;
    wire();
  }

  async function pickFromScreen(done) {
    if (!window.EyeDropper) {
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.onchange = (event) => done(event.target.value);
      picker.click();
      return;
    }
    try {
      const result = await new window.EyeDropper().open();
      if (result?.sRGBHex) done(result.sRGBHex);
    } catch {}
  }

  function wire() {
    const find = (selector) => host.querySelector(selector);

    find('#mc-cf-btn-back').onclick = () => {
      document.getElementById('mc-subpanel-container')?.classList.remove('open');
      const panel = document.getElementById('mc-element-edit-panel');
      if (panel) panel.style.display = 'flex';
    };

    find('#mc-cf-btn-kf').onclick = () => {
      const action = keyframeHere() ? 'removeKeyframeAtPlayhead' : 'insertKeyframe';
      if (app[action]) app[action]('color', layer);
      else if (typeof window[action] === 'function') window[action]('color', layer);
      draw();
    };

    find('#mc-cf-btn-curve').onclick = () => {
      window.openAnimationCurvePanel?.({
        prop: 'color',
        layer,
        title: 'FILL STYLE',
        onBack: () => callUiAction('openSubpanel', 'Fill Style', renderColorFill),
      });
    };

    host.querySelectorAll('.mc-cf-tab-btn').forEach((button) => {
      button.addEventListener('click', () => {
        const chosen = button.dataset.tab;
        if (chosen === 'none') {
          layer.fillKind = 'none';
          refresh();
          draw();
          return;
        }
        if (layer.fillKind === 'none') {
          layer.fillKind = chosen === 'media' ? 'media' : chosen === 'linear' || chosen === 'radial' ? 'gradient' : 'color';
        }
        mode = chosen;
        if (mode === 'solid') {
          if (!state.solid.a) state.solid.a = 1;
          pushSolid();
        }
        else if (isGradient()) pushGradient();
        else {
          layer.fillKind = mode;
          refresh();
        }
        draw();
      });
    });

    const hexField = find('#mc-cf-hex-input');
    hexField?.addEventListener('change', (event) => replaceEdited(readColor(event.target.value.trim())));
    find('#mc-cf-eyedropper-btn')?.addEventListener('click', () => {
      pickFromScreen((hex) => replaceEdited(readColor(hex)));
    });

    host.querySelectorAll('#mc-cf-swatches .mc-palette-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const picked = readColor(chip.dataset.color);
        Object.assign(editedColor(), { r: picked.r, g: picked.g, b: picked.b, a: picked.a });
        pushEdited();
        draw();
      });
    });

    const sliders = Object.fromEntries(['r', 'g', 'b', 'a'].map((key) => [key, find(`#mc-cf-${key}`)]));
    const syncFromSliders = () => {
      const color = editedColor();
      if (sliders.r) color.r = parseInt(sliders.r.value, 10);
      if (sliders.g) color.g = parseInt(sliders.g.value, 10);
      if (sliders.b) color.b = parseInt(sliders.b.value, 10);
      if (sliders.a) color.a = parseInt(sliders.a.value, 10) / 100;
      const shown = { r: color.r, g: color.g, b: color.b, a: `${Math.round(color.a * 100)}%` };
      for (const key of Object.keys(shown)) {
        const label = find(`#mc-cf-${key}-val`);
        if (label) label.textContent = shown[key];
      }
      const preview = find('.mc-cf-color-preview');
      if (preview) preview.style.background = cssColor(color);
      if (hexField) hexField.value = writeHex(color);
      pushEdited();
      if (isGradient()) {
        const bar = find('.mc-cf-bar-preview');
        if (bar) {
          bar.style.background = mode === 'radial'
            ? `radial-gradient(circle, ${cssColor(state.stopColors[0])} 0%, ${cssColor(state.stopColors[1])} 100%)`
            : `linear-gradient(to right, ${cssColor(state.stopColors[0])}, ${cssColor(state.stopColors[1])})`;
        }
        state.stopColors.forEach((stop, index) => {
          const chip = find(`#mc-cf-stop-${index + 1} .mc-cf-stop-chip`);
          if (chip) chip.style.background = cssColor(stop);
        });
      }
    };
    Object.values(sliders).forEach((slider) => slider?.addEventListener('input', syncFromSliders));

    [1, 2].forEach((index) => {
      find(`#mc-cf-stop-${index}`)?.addEventListener('click', () => {
        state.editingStop = index;
        draw();
      });
    });

    find('#mc-cf-swap-btn')?.addEventListener('click', () => {
      state.stopColors = [{ ...state.stopColors[1] }, { ...state.stopColors[0] }];
      pushGradient();
      draw();
    });

    host.querySelectorAll('.mc-cf-dir-btn').forEach((button) => {
      button.addEventListener('click', () => {
        state.startPoint = [parseFloat(button.dataset.sx), parseFloat(button.dataset.sy)];
        state.endPoint = [parseFloat(button.dataset.ex), parseFloat(button.dataset.ey)];
        pushGradient();
        draw();
      });
    });

    const pointSlider = (id, apply) => {
      find(`#mc-cf-${id}`)?.addEventListener('input', (event) => {
        apply(parseInt(event.target.value, 10) / 100);
        const label = find(`#mc-cf-${id}-val`);
        if (label) label.textContent = `${event.target.value}%`;
        pushGradient();
      });
    };
    pointSlider('sx', (value) => { state.startPoint[0] = value; });
    pointSlider('ex', (value) => { state.endPoint[0] = value; });
    pointSlider('cx', (value) => { state.startPoint[0] = value; });
    pointSlider('cy', (value) => { state.startPoint[1] = value; });
    pointSlider('rad', (value) => { state.endPoint = [state.startPoint[0] + value, state.startPoint[1]]; });

    find('#mc-cf-change-media-btn')?.addEventListener('click', () => {
      const chooser = document.createElement('input');
      chooser.type = 'file';
      chooser.accept = 'image/*,video/*';
      chooser.onchange = async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        if (app.replaceLayerMedia) {
          await app.replaceLayerMedia(layer, file);
        } else {
          layer.fillKind = 'media';
          layer.mediaUrl = URL.createObjectURL(file);
          layer.fillImageRef = file.name;
          app.isDirty = true;
        }
        mode = 'media';
        refresh();
        draw();
      };
      chooser.click();
    });

    host.querySelectorAll('.mc-cf-crop-btn').forEach((button) => {
      button.addEventListener('click', () => {
        state.mediaScale = button.dataset.mode;
        layer.mediaScaleMode = state.mediaScale;
        refresh();
        draw();
      });
    });
  }

  draw();
}
