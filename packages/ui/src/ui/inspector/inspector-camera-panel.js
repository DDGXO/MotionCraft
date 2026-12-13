import { hexToRgba } from '../../catalog/effects/effects-catalog.js';
import { drawFrustumCanvas, prepareCameraLayer } from './inspector-camera-frustum.js';
import { viewMarkup, focusBlurMarkup, fogMarkup } from './inspector-camera-views.js';

export function renderCameraOptions(panel, layer) {
  if (!layer) return;
  const host = window.__MC_INTERNAL || {};
  prepareCameraLayer(layer);
  let activeTab = 'view';

  let snapshotBeforeEdit = null;
  if (panel._mcUndoPointerHook) panel.removeEventListener('pointerdown', panel._mcUndoPointerHook, true);
  panel._mcUndoPointerHook = () => {
    if (!snapshotBeforeEdit && host.sceneSnapshot) snapshotBeforeEdit = host.sceneSnapshot();
  };
  panel.addEventListener('pointerdown', panel._mcUndoPointerHook, true);

  const commit = (writeZoomToLocation = false) => {
    if (snapshotBeforeEdit && host.pushUndo) {
      host.pushUndo(snapshotBeforeEdit);
      snapshotBeforeEdit = null;
    }
    const location = layer.transform?.location;
    if (writeZoomToLocation && location) {
      if (Array.isArray(location.value)) location.value[2] = layer.cameraZoom;
      else if (Array.isArray(location)) location[2] = layer.cameraZoom;
    }
    host.isDirty = true;
    host.renderEngine?.renderAt?.(host.playheadTimeMs || 0);
    host.scheduleProjectSave?.();
  };

  function wireSteppedRange(ids, settings) {
    const slider = panel.querySelector(`#${ids.slider}`);
    const readout = panel.querySelector(`#${ids.readout}`);
    const apply = (rawValue) => {
      const value = settings.normalize(rawValue);
      settings.write(value);
      if (slider) slider.value = value;
      if (readout) readout.textContent = settings.format(value);
      settings.afterChange?.();
      commit(Boolean(settings.writesZoom));
    };
    slider?.addEventListener('input', () => apply(parseFloat(slider.value)));
    panel.querySelector(`#${ids.decrease}`)?.addEventListener('click', () => {
      apply(settings.read() - settings.buttonStep);
    });
    panel.querySelector(`#${ids.increase}`)?.addEventListener('click', () => {
      apply(settings.read() + settings.buttonStep);
    });
  }

  const wholeNumberInRange = (min, max) => (value) => Math.max(min, Math.min(max, Math.round(value)));

  function paint() {
    const tabButtons = [
      ['view', 'icon-037.svg', 'View', 'Camera View', 'View'],
      ['focus_blur', 'icon-040.svg', 'Focus Blur', 'Focus Blur', 'Focus Blur'],
      ['fog', 'icon-041.svg', 'Fog', 'Fog', 'Fog'],
    ].map(([tab, icon, alt, title, label]) => `
      <button type="button" class="mc-camera-tab-btn${activeTab === tab ? ' active' : ''}" data-tab="${tab}" title="${title}">
        <img src="./icons/${icon}" alt="${alt}">
        <span>${label}</span>
      </button>`).join('');
    const tabBody = activeTab === 'view' ? viewMarkup(layer)
      : activeTab === 'focus_blur' ? focusBlurMarkup(layer)
        : fogMarkup(layer);
    panel.innerHTML = `
      <div class="mc-camera-options-container">
        <div class="mc-camera-tabs">${tabButtons}</div>
        <div id="mc-camera-tab-content">${tabBody}</div>
      </div>`;

    panel.querySelectorAll('.mc-camera-tab-btn').forEach((button) => {
      button.addEventListener('click', () => {
        activeTab = button.dataset.tab;
        paint();
      });
    });

    if (activeTab === 'view') {
      const preview = panel.querySelector('#cameraLineView');
      if (preview) requestAnimationFrame(() => drawFrustumCanvas(preview, layer));
      panel.querySelector('#mc-camera-perspective-btn')?.addEventListener('click', () => {
        layer.cameraType = layer.cameraType === 'orthographic' ? 'perspective' : 'orthographic';
        commit();
        paint();
      });
      const redrawPreview = () => { if (preview) drawFrustumCanvas(preview, layer); };
      wireSteppedRange(
        { slider: 'mc-camera-angle-slider', readout: 'mc-cam-fov-text', decrease: 'mc-cam-fov-dec', increase: 'mc-cam-fov-inc' },
        {
          normalize: wholeNumberInRange(10, 120),
          read: () => layer.fov || 60,
          write: (value) => { layer.fov = value; },
          format: (value) => `${value}°`,
          buttonStep: 5,
          afterChange: redrawPreview,
        },
      );
      wireSteppedRange(
        { slider: 'cameraZoomSpinner', readout: 'mc-cam-zoom-text', decrease: 'mc-cam-zoom-dec', increase: 'mc-cam-zoom-inc' },
        {
          normalize: wholeNumberInRange(100, 3000),
          read: () => layer.cameraZoom || 500,
          write: (value) => { layer.cameraZoom = value; },
          format: (value) => `${value} px`,
          buttonStep: 50,
          afterChange: redrawPreview,
          writesZoom: true,
        },
      );
    }

    if (activeTab === 'focus_blur') {
      const focus = layer.focusBlur;
      const toggle = panel.querySelector('#focusBlurSwitch');
      toggle?.addEventListener('change', () => {
        focus.enabled = toggle.checked;
        commit();
        paint();
      });
      wireSteppedRange(
        { slider: 'mc-fb-dist-slider', readout: 'mc-fb-dist-text', decrease: 'mc-fb-dist-dec', increase: 'mc-fb-dist-inc' },
        {
          normalize: wholeNumberInRange(50, 3000),
          read: () => focus.distance || 500,
          write: (value) => { focus.distance = value; },
          format: (value) => `${value} px`,
          buttonStep: 50,
        },
      );
      wireSteppedRange(
        { slider: 'mc-fb-dof-slider', readout: 'mc-fb-dof-text', decrease: 'mc-fb-dof-dec', increase: 'mc-fb-dof-inc' },
        {
          normalize: wholeNumberInRange(10, 1000),
          read: () => focus.depthOfField || 100,
          write: (value) => { focus.depthOfField = value; },
          format: (value) => `${value} px`,
          buttonStep: 10,
        },
      );
      wireSteppedRange(
        { slider: 'mc-fb-strength-slider', readout: 'mc-fb-strength-text', decrease: 'mc-fb-strength-dec', increase: 'mc-fb-strength-inc' },
        {
          normalize: (value) => Math.max(0, Math.min(2, Math.round(value * 20) / 20)),
          read: () => focus.strength || 0.5,
          write: (value) => { focus.strength = value; },
          format: (value) => `${value.toFixed(2)}x`,
          buttonStep: 0.1,
        },
      );
    }

    if (activeTab === 'fog') {
      const fog = layer.fog;
      const toggle = panel.querySelector('#fogSwitch');
      toggle?.addEventListener('change', () => {
        fog.enabled = toggle.checked;
        commit();
        paint();
      });
      const colorInput = panel.querySelector('#mc-fog-color-native');
      const colorReadout = panel.querySelector('#mc-fog-color-text');
      const applyFogColor = (hex) => {
        fog.color = hexToRgba(hex);
        if (colorInput) colorInput.value = hex;
        if (colorReadout) colorReadout.textContent = hex.toUpperCase();
        panel.querySelectorAll('.mc-palette-chip').forEach((chip) => {
          chip.classList.toggle('active', chip.dataset.color.toLowerCase() === hex.toLowerCase());
        });
        commit();
      };
      colorInput?.addEventListener('input', () => applyFogColor(colorInput.value));
      panel.querySelectorAll('.mc-palette-chip').forEach((chip) => {
        chip.addEventListener('click', () => applyFogColor(chip.dataset.color));
      });
      wireSteppedRange(
        { slider: 'mc-fog-near-slider', readout: 'mc-fog-near-text', decrease: 'mc-fog-near-dec', increase: 'mc-fog-near-inc' },
        {
          normalize: wholeNumberInRange(0, 2000),
          read: () => fog.nearZ || 0,
          write: (value) => { fog.nearZ = value; },
          format: (value) => `${value} px`,
          buttonStep: 25,
        },
      );
      wireSteppedRange(
        { slider: 'mc-fog-far-slider', readout: 'mc-fog-far-text', decrease: 'mc-fog-far-dec', increase: 'mc-fog-far-inc' },
        {
          normalize: wholeNumberInRange(100, 5000),
          read: () => fog.farZ || 1500,
          write: (value) => { fog.farZ = value; },
          format: (value) => `${value} px`,
          buttonStep: 50,
        },
      );
    }
  }

  paint();
}
