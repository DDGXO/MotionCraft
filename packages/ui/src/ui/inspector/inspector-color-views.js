import { writeHex, cssColor, channelRows, hexBar, presetGrid } from './inspector-color-model.js';

function stopCards(view, firstLabel, secondLabel) {
  const { state } = view;
  const card = (index, label) => `
      <div class="mc-cf-stop-card ${state.editingStop === index ? 'active' : ''}" id="mc-cf-stop-${index}">
        <div class="mc-cf-stop-chip" style="background:${cssColor(state.stopColors[index - 1])};"></div>
        <div class="mc-cf-stop-info">
          <span class="mc-cf-stop-title">${label}</span>
          <span class="mc-cf-stop-hex">${writeHex(state.stopColors[index - 1])}</span>
        </div>
      </div>`;
  return `<div class="mc-cf-stops-container">${card(1, firstLabel)}
      <button id="mc-cf-swap-btn" class="mc-cf-swap-btn" title="Swap Colors">⇄</button>${card(2, secondLabel)}</div>`;
}

function percentSlider(id, label, value, extra = '') {
  return `<div style="flex:1;display:flex;flex-direction:column;gap:4px;">
      <div style="display:flex;justify-content:space-between;">
        <span style="font-size:10px;font-weight:700;color:#8c93a7;">${label}</span>
        <span id="mc-cf-${id}-val" style="font-size:11px;color:var(--mc-accent-gray);font-family:monospace;">${value}%</span>
      </div>
      <input type="range" id="mc-cf-${id}" min="0" max="100" value="${value}" class="mc-cf-range" ${extra}>
    </div>`;
}

function solidBody(view) {
  const color = view.state.solid;
  return `<div style="display:flex;flex-direction:column;gap:12px;">
      ${hexBar(color)}
      <div style="font-size:11px;font-weight:700;color:var(--mc-text-secondary);text-transform:uppercase;">Color Palette</div>
      ${presetGrid(color)}
      ${channelRows(color, 10)}
    </div>`;
}

function linearBody(view) {
  const { state } = view;
  const color = view.editedColor();
  const directions = [
    ['Horizontal →', 0, 0.5, 1, 0.5],
    ['Vertical ↓', 0.5, 0, 0.5, 1],
    ['Diagonal ↘', 0, 0, 1, 1],
    ['Diagonal ↗', 0, 1, 1, 0],
  ];
  return `<div style="display:flex;flex-direction:column;gap:12px;">
      ${stopCards(view, 'Point 1 (Start)', 'Point 2 (End)')}
      <div class="mc-cf-bar-preview" style="background:linear-gradient(to right, ${cssColor(state.stopColors[0])}, ${cssColor(state.stopColors[1])});"></div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        <span style="font-size:11px;font-weight:700;color:var(--mc-text-secondary);text-transform:uppercase;">Direction Gradien</span>
        <div style="display:flex;gap:6px;">${directions.map(([label, sx, sy, ex, ey]) => `
          <button class="mc-crop-btn mc-cf-dir-btn" data-sx="${sx}" data-sy="${sy}" data-ex="${ex}" data-ey="${ey}" style="flex:1;padding:6px;font-size:11px;background:#181b2a;color:#fff;border:1px solid rgba(255,255,255,0.08);border-radius:6px;cursor:pointer;">${label}</button>`).join('')}
        </div>
      </div>
      <div style="display:flex;gap:10px;">
        ${percentSlider('sx', 'POSITION X (START)', Math.round(state.startPoint[0] * 100))}
        ${percentSlider('ex', 'POSITION X (END)', Math.round(state.endPoint[0] * 100))}
      </div>
      <div style="font-size:11px;font-weight:700;color:var(--mc-text-secondary);text-transform:uppercase;margin-top:4px;">Stop Color ${state.editingStop}</div>
      ${hexBar(color)}
      ${presetGrid(color)}
      ${channelRows(color, 8)}
    </div>`;
}

function radialBody(view) {
  const { state } = view;
  const color = view.editedColor();
  const radius = Math.round(Math.hypot(state.endPoint[0] - state.startPoint[0], state.endPoint[1] - state.startPoint[1]) * 100) || 50;
  return `<div style="display:flex;flex-direction:column;gap:12px;">
      ${stopCards(view, 'Center (Inner)', 'Edge (Outer)')}
      <div class="mc-cf-bar-preview" style="background:radial-gradient(circle, ${cssColor(state.stopColors[0])} 0%, ${cssColor(state.stopColors[1])} 100%);"></div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;gap:10px;">
          ${percentSlider('cx', 'PUSAT X', Math.round(state.startPoint[0] * 100))}
          ${percentSlider('cy', 'PUSAT Y', Math.round(state.startPoint[1] * 100))}
        </div>
        <div class="mc-cf-slider-row">
          <div class="mc-cf-slider-header"><span>Jari-jari (Radius)</span><span id="mc-cf-rad-val" class="mc-cf-slider-val">${radius}%</span></div>
          <input type="range" id="mc-cf-rad" min="10" max="150" value="${radius}" class="mc-cf-range">
        </div>
      </div>
      <div style="font-size:11px;font-weight:700;color:var(--mc-text-secondary);text-transform:uppercase;margin-top:4px;">Stop Color ${state.editingStop === 1 ? 'Center' : 'Edge'}</div>
      ${hexBar(color)}
      ${presetGrid(color)}
      ${channelRows(color, 8)}
    </div>`;
}

function mediaBody(view) {
  const { layer, state } = view;
  const source = view.mediaSource();
  const video = Boolean(layer.fillVideoRef || (layer.mediaUrl && /\.(mp4|webm|mov)$/i.test(layer.mediaUrl)));
  const present = Boolean(source || layer.fillImageRef || layer.fillVideoRef);
  if (!present) {
    return `<div class="mc-cf-media-box">
        <div style="background:#181b2a;border:2px dashed rgba(255,255,255,0.1);border-radius:12px;padding:30px 20px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:12px;">
          <img src="./icons/icon-149.svg" style="width:40px;height:40px;opacity:0.6;">
          <div style="font-size:13px;font-weight:600;color:#fff;">No Media Selected Yet</div>
          <div style="font-size:11px;color:#8c93a7;">Choose an image or video from your device to fill this layer.</div>
          <button id="mc-cf-change-media-btn" class="mc-grid-btn" style="flex-direction:row;justify-content:center;height:42px;width:100%;max-width:240px;margin-top:6px;">
            <img src="./icons/icon-149.svg" style="width:18px;height:18px;"><span>Choose Photo / Video</span>
          </button>
        </div>
      </div>`;
  }
  const title = layer.fillImageRef || layer.fillVideoRef || layer.label || 'Local media';
  const scales = [['fill', 'Fill'], ['fit', 'Fit'], ['stretch', 'Stretch']];
  return `<div class="mc-cf-media-box">
      <div class="mc-cf-media-preview-card">
        ${video
          ? `<video src="${source}" autoplay muted loop style="max-height:100%;max-width:100%;object-fit:contain;"></video>`
          : `<img src="${source}" style="max-height:100%;max-width:100%;object-fit:contain;" onerror="this.style.display='none'">`}
        <div style="position:absolute;bottom:0;left:0;right:0;background:linear-gradient(transparent, rgba(0,0,0,0.85));padding:8px 10px;display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:11px;font-weight:600;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:200px;">${title}</span>
          <span style="font-size:10px;padding:2px 6px;border-radius:4px;background:rgba(255,255,255,0.14);color:var(--mc-accent-gray);font-weight:700;">${video ? 'VIDEO' : 'IMAGE'}</span>
        </div>
      </div>
      <div style="display:flex;gap:8px;">
        <button id="mc-cf-change-media-btn" class="mc-grid-btn" style="flex:1;flex-direction:row;justify-content:center;height:42px;">
          <img src="./icons/icon-149.svg" style="width:18px;height:18px;"><span>Change Media</span>
        </button>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        <span style="font-size:11px;font-weight:700;color:var(--mc-text-secondary);text-transform:uppercase;">Scale Media</span>
        <div class="mc-cf-media-actions">${scales.map(([value, label]) => `
          <button class="mc-cf-crop-btn ${state.mediaScale === value ? 'active' : ''}" data-mode="${value}">${label}</button>`).join('')}
        </div>
      </div>
    </div>`;
}

function emptyBody(icon, text, opacity) {
  return `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:36px 16px;color:#8c93a7;">
      <img src="./icons/${icon}" style="width:48px;height:48px;opacity:${opacity};">
      <span style="font-size:13px;font-weight:600;">${text}</span>
    </div>`;
}

export function bodyMarkup(view) {
  if (view.layer.fillKind === 'none') return emptyBody('icon-101.svg', 'No Fill (Transparent)', 0.35);
  if (view.mode === 'solid') return solidBody(view);
  if (view.mode === 'linear') return linearBody(view);
  if (view.mode === 'radial') return radialBody(view);
  if (view.mode === 'intrinsic') return emptyBody('icon-080.svg', 'Original Element Color', 0.4);
  return mediaBody(view);
}
