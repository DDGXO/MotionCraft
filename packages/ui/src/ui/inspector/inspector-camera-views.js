import { rgbaToHex } from '../../catalog/effects/effects-catalog.js';
import { FOG_SWATCHES, steppedRangeMarkup } from './inspector-camera-frustum.js';

export function viewMarkup(layer) {
  const perspective = layer.cameraType !== 'orthographic';
  const fieldOfView = Math.round(layer.fov || 60);
  const zoom = Math.round(layer.cameraZoom || 500);
  const fieldOfViewControl = perspective ? steppedRangeMarkup({
    label: 'Field of View (FOV)',
    readoutId: 'mc-cam-fov-text',
    readout: `${fieldOfView}°`,
    decreaseId: 'mc-cam-fov-dec',
    sliderId: 'mc-camera-angle-slider',
    increaseId: 'mc-cam-fov-inc',
    min: 10, max: 120, step: 1, value: fieldOfView, topMargin: true,
  }) : '';
  const zoomControl = steppedRangeMarkup({
    label: 'Zoom',
    readoutId: 'mc-cam-zoom-text',
    readout: `${zoom} px`,
    decreaseId: 'mc-cam-zoom-dec',
    sliderId: 'cameraZoomSpinner',
    increaseId: 'mc-cam-zoom-inc',
    min: 100, max: 3000, step: 10, value: zoom, topMargin: true,
  });
  return `
      <div class="mc-camera-mode-card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
          <button type="button" id="mc-camera-perspective-btn" class="mc-perspective-btn" title="Switch Camera Type (Perspective / Parallel)">
            <img src="./icons/${perspective ? 'icon-037.svg' : 'icon-039.svg'}" alt="Perspective">
          </button>
          <span class="mc-badge-mode" style="${perspective ? '' : 'background:rgba(140,147,167,0.2);color:#8c93a7;'}">
            ${perspective ? 'PERSPECTIVE' : 'PARALLEL'}
          </span>
        </div>
        <div class="mc-frustum-preview-box">
          <canvas id="cameraLineView" class="mc-frustum-canvas"></canvas>
        </div>
        ${fieldOfViewControl}
        ${zoomControl}
      </div>`;
}

export function focusBlurMarkup(layer) {
  const focus = layer.focusBlur;
  const controls = focus.enabled ? `
      <div class="mc-cam-controls-group">
        ${steppedRangeMarkup({
          label: 'Focus Distance', readoutId: 'mc-fb-dist-text',
          readout: `${Math.round(focus.distance ?? 500)} px`,
          decreaseId: 'mc-fb-dist-dec', sliderId: 'mc-fb-dist-slider', increaseId: 'mc-fb-dist-inc',
          min: 50, max: 3000, step: 10, value: Math.round(focus.distance ?? 500),
        })}
        ${steppedRangeMarkup({
          label: 'Depth of Field (DoF)', readoutId: 'mc-fb-dof-text',
          readout: `${Math.round(focus.depthOfField ?? 100)} px`,
          decreaseId: 'mc-fb-dof-dec', sliderId: 'mc-fb-dof-slider', increaseId: 'mc-fb-dof-inc',
          min: 10, max: 1000, step: 10, value: Math.round(focus.depthOfField ?? 100),
        })}
        ${steppedRangeMarkup({
          label: 'Blur Strength', readoutId: 'mc-fb-strength-text',
          readout: `${Number(focus.strength ?? 0.5).toFixed(2)}x`,
          decreaseId: 'mc-fb-strength-dec', sliderId: 'mc-fb-strength-slider', increaseId: 'mc-fb-strength-inc',
          min: 0, max: 2, step: 0.05, value: Number(focus.strength ?? 0.5),
        })}
      </div>` : '';
  return `
      <div class="mc-camera-section-card">
        <div class="mc-switch-header">
          <div>
            <div style="font-size:13px;font-weight:700;color:#fff;">Focus Blur (Depth of Field)</div>
            <div style="font-size:10px;color:#8c93a7;margin-top:2px;">Blurs objects outside the focal plane</div>
          </div>
          <input type="checkbox" id="focusBlurSwitch" class="mc-cam-switch" ${focus.enabled ? 'checked' : ''}>
        </div>
        ${controls}
      </div>`;
}

export function fogMarkup(layer) {
  const fog = layer.fog;
  const fogHex = rgbaToHex(fog.color);
  const swatches = FOG_SWATCHES.map((color) => `
      <div class="mc-palette-chip${fogHex.toLowerCase() === color.toLowerCase() ? ' active' : ''}"
        data-color="${color}" style="background-color:${color};"></div>`).join('');
  const controls = fog.enabled ? `
      <div class="mc-cam-controls-group">
        <div class="mc-camera-param-block">
          <div class="mc-param-header">
            <span class="mc-param-label">Fog Color</span>
            <div style="display:flex;align-items:center;gap:8px;">
              <input type="color" id="mc-fog-color-native" value="${fogHex}" style="width:28px;height:24px;border:0;background:transparent;cursor:pointer;padding:0;">
              <span class="mc-val-readout" id="mc-fog-color-text">${fogHex.toUpperCase()}</span>
            </div>
          </div>
          <div class="mc-palette-grid" style="grid-template-columns:repeat(8, 1fr);gap:6px;margin-top:6px;">${swatches}</div>
        </div>
        ${steppedRangeMarkup({
          label: 'Distance Start Z (Near Z)', readoutId: 'mc-fog-near-text',
          readout: `${Math.round(fog.nearZ ?? 0)} px`,
          decreaseId: 'mc-fog-near-dec', sliderId: 'mc-fog-near-slider', increaseId: 'mc-fog-near-inc',
          min: 0, max: 2000, step: 25, value: Math.round(fog.nearZ ?? 0),
        })}
        ${steppedRangeMarkup({
          label: 'Distance End Z (Far Z)', readoutId: 'mc-fog-far-text',
          readout: `${Math.round(fog.farZ ?? 1500)} px`,
          decreaseId: 'mc-fog-far-dec', sliderId: 'mc-fog-far-slider', increaseId: 'mc-fog-far-inc',
          min: 100, max: 5000, step: 50, value: Math.round(fog.farZ ?? 1500),
        })}
      </div>` : '';
  return `
      <div class="mc-camera-section-card">
        <div class="mc-switch-header">
          <div>
            <div style="font-size:13px;font-weight:700;color:#fff;">Atmospheric Fog</div>
            <div style="font-size:10px;color:#8c93a7;margin-top:2px;">Add fog depth based on distance Z</div>
          </div>
          <input type="checkbox" id="fogSwitch" class="mc-cam-switch" ${fog.enabled ? 'checked' : ''}>
        </div>
        ${controls}
      </div>`;
}
