const SPEED_PRESETS = [
  ['1/4x', 0.25], ['1/2x', 0.5], ['1x', 1.0], ['1.5x', 1.5],
  ['2x', 2.0], ['4x', 4.0], ['8x', 8.0],
];
const SPEED_CURVES = [
  ['linear', 'Linier', 'M 4 28 L 36 4'],
  ['ease_in', 'Ease In', 'M 4 28 Q 28 28 36 4'],
  ['ease_out', 'Ease Out', 'M 4 28 Q 12 4 36 4'],
  ['ease_in_out', 'Ease In Out', 'M 4 28 C 20 28 20 4 36 4'],
  ['fast_start', 'Fast Start', 'M 4 28 C 4 8 20 4 36 4'],
  ['slow_motion', 'Slow Motion', 'M 4 28 C 16 16 24 16 36 4'],
  ['dramatic', 'Dramatic', 'M 4 28 C 28 28 32 16 36 4'],
];
const RETIME_ACTIONS = [
  ['extend_start', 'mc-retime-ext-start', 'left', 'icon-127.svg', 'Extend Start', 'Extend Start to Playhead', 'Extend Start'],
  ['reduce_start', 'mc-retime-red-start', 'center', 'icon-129.svg', 'Reduce Start', 'Shorten Start to Playhead', 'Shorten Start'],
  ['reduce_end', 'mc-retime-red-end', 'center', 'icon-128.svg', 'Reduce End', 'Shorten End to Playhead', 'Shorten End'],
  ['extend_end', 'mc-retime-ext-end', 'right', 'icon-126.svg', 'Extend End', 'Extend End to Playhead', 'Extend End'],
];

function renderSpeedControl(panel, layer) {
  if (!layer) return;
  const host = window.__MC_INTERNAL || {};
  const state = {
    speed: typeof layer.speed === 'number' && layer.speed > 0
      ? layer.speed
      : typeof layer.timeScale === 'number' && layer.timeScale > 0 ? layer.timeScale : 1,
    stretchMode: layer.timeStretchMode || 'stretch',
    reversed: Boolean(layer.reversed),
    frozen: layer.freezeTime != null || Boolean(layer.freezeFrame),
    curve: layer.speedCurve?.type || layer.speedCurvePreset || 'linear',
    curvePanelOpen: false,
  };

  const layerDurationMs = () => {
    const start = layer.startMs || 0;
    const end = layer.endMs ?? host.activeScene?.durationMs ?? 0;
    return Math.max(0, end - start);
  };
  const applySpeed = () => {
    host.setLayerSpeed?.(layer, state.speed, state.stretchMode === 'stretch');
  };

  function paint() {
    const durationSeconds = (layerDurationMs() / 1000).toFixed(2);
    const originalSeconds = layer._origDuration
      ? (layer._origDuration / 1000).toFixed(2)
      : durationSeconds;
    const retimeButtons = RETIME_ACTIONS.map(
      ([action, elementId, position, icon, alt, title, label]) => `
        <button type="button" id="${elementId}" class="mc-retime-btn ${position}" data-retime="${action}" title="${title}">
          <img src="./icons/${icon}" alt="${alt}">
          <span>${label}</span>
        </button>`,
    ).join('');
    const presetButtons = SPEED_PRESETS.map(([label, value]) => `
      <button type="button" class="mc-speed-pbtn${Math.abs(state.speed - value) < 0.02 ? ' active' : ''}"
        data-speed="${value}">${label}</button>`).join('');
    const curveButtons = SPEED_CURVES.map(([curveId, label, path]) => `
      <button type="button" class="mc-speed-curve-item${state.curve === curveId ? ' active' : ''}" data-curve="${curveId}">
        <svg viewBox="0 0 40 32" class="mc-speed-curve-thumb">
          <path d="${path}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
        </svg>
        <span>${label}</span>
      </button>`).join('');

    panel.innerHTML = `
      <div class="mc-speed-container">
        <div class="mc-retime-section">
          <div class="mc-retime-label-row">
            <span class="mc-speed-sec-label">Fit to Playhead</span>
            <span class="mc-retime-ph-val">${(Math.round(host.playheadTimeMs || 0) / 1000).toFixed(2)}s</span>
          </div>
          <div class="mc-retime-button-group">${retimeButtons}</div>
        </div>

        <div class="mc-speed-badge-card">
          <div class="mc-speed-badge-main">
            <span class="mc-speed-sec-label">Playback Speed</span>
            <div class="mc-speed-badge-val-row">
              <span id="mc-speed-num" class="mc-speed-number">${state.speed.toFixed(2)}x</span>
              <button type="button" id="mc-speed-reset-btn" class="mc-speed-reset" title="Kembalikan to 1.00x">Reset</button>
            </div>
          </div>
          <div class="mc-speed-duration-info">
            <span>Duration: <strong>${durationSeconds}s</strong></span>
            ${layer._origDuration && Math.abs(state.speed - 1) > 0.01
              ? `<span class="mc-speed-orig-dur">Original: ${originalSeconds}s</span>` : ''}
          </div>
        </div>

        <div class="mc-speed-slider-card">
          <div class="mc-speed-slider-row">
            <div class="mc-speed-slider-icon" title="Slow">
              <img src="./icons/icon-145.svg" alt="Slow">
            </div>
            <div class="mc-speed-slider-wrap">
              <input type="range" id="mc-speed-slider" min="10" max="1600"
                value="${Math.round(state.speed * 100)}" class="mc-speed-range-input">
              <div class="mc-speed-ticks">
                <span>0.25x</span><span>0.5x</span><span>1x</span><span>2x</span>
                <span>4x</span><span>8x</span><span>16x</span>
              </div>
            </div>
            <div class="mc-speed-slider-icon" title="Fast">
              <img src="./icons/icon-144.svg" alt="Fast">
            </div>
          </div>
        </div>

        <div class="mc-speed-presets-section">
          <div class="mc-speed-sec-label">Speed Presets</div>
          <div class="mc-speed-presets-grid">${presetButtons}</div>
        </div>

        <div class="mc-speed-mode-section">
          <div class="mc-speed-sec-label">Time-Stretch Mode</div>
          <div class="mc-speed-mode-tabs">
            <button type="button" class="mc-speed-mode-btn${state.stretchMode === 'stretch' ? ' active' : ''}" data-mode="stretch">
              <span>Change Layer Duration</span>
              <small>Layer shorten/memanjang in timeline</small>
            </button>
            <button type="button" class="mc-speed-mode-btn${state.stretchMode === 'keep' ? ' active' : ''}" data-mode="keep">
              <span>Pertahankan Duration</span>
              <small>Layer length stays fixed in the timeline</small>
            </button>
          </div>
        </div>

        <div class="mc-speed-actions-section">
          <div class="mc-speed-sec-label">Timing Controls</div>
          <div class="mc-speed-actions-grid">
            <button type="button" id="mc-speed-freeze-btn" class="mc-speed-act-btn${state.frozen ? ' active' : ''}">
              <div class="mc-speed-act-icon">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                  <path d="M12 2L15 8L21 9L17 14L18 20L12 17L6 20L7 14L3 9L9 8L12 2Z"/>
                </svg>
              </div>
              <div class="mc-speed-act-text">
                <span class="mc-speed-act-title">Bekukan Frame (Freeze)</span>
                <span class="mc-speed-act-status">${state.frozen
                  ? `Beku in ${((layer.freezeTime ?? 0) * 100).toFixed(0)}%` : 'Inactive'}</span>
              </div>
            </button>
            <button type="button" id="mc-speed-reverse-btn" class="mc-speed-act-btn${state.reversed ? ' active' : ''}">
              <div class="mc-speed-act-icon">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                  <path d="M11 5V1L4 8L11 15V11C16.5 11 20 12.5 22 17C21 12 18 7 11 5Z"/>
                </svg>
              </div>
              <div class="mc-speed-act-text">
                <span class="mc-speed-act-title">Play in Reverse</span>
                <span class="mc-speed-act-status">${state.reversed ? 'Reverse Active' : 'Normal'}</span>
              </div>
            </button>
          </div>
        </div>

        <div class="mc-speed-curve-section">
          <div class="mc-speed-curve-header" id="mc-speed-curve-toggle">
            <div class="mc-speed-curve-header-left">
              <img src="./icons/icon-028.svg" class="mc-speed-curve-ic" alt="Curve">
              <span class="mc-speed-sec-label" style="margin:0;">Speed Curve</span>
            </div>
            <div class="mc-speed-curve-current-badge">${state.curve.replace('_', ' ').toUpperCase()}</div>
          </div>
          <div id="mc-speed-curve-panel" class="mc-speed-curve-panel${state.curvePanelOpen ? ' open' : ''}">
            <div class="mc-speed-curves-grid">${curveButtons}</div>
          </div>
        </div>
      </div>`;

    wireControls();
  }

  function wireControls() {
    panel.querySelectorAll('[data-retime]').forEach((button) => {
      button.addEventListener('click', () => {
        host.retimeLayer?.(button.dataset.retime, layer);
        state.speed = layer.speed || 1;
        paint();
      });
    });

    const slider = panel.querySelector('#mc-speed-slider');
    const speedReadout = panel.querySelector('#mc-speed-num');
    const snapPoints = [0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0, 8.0, 16.0];
    slider?.addEventListener('input', () => {
      const requested = Number(slider.value) / 100;
      state.speed = snapPoints.find((point) => Math.abs(requested - point) <= 0.04) ?? requested;
      if (speedReadout) speedReadout.textContent = `${state.speed.toFixed(2)}x`;
      applySpeed();
    });
    slider?.addEventListener('change', paint);

    panel.querySelector('#mc-speed-reset-btn')?.addEventListener('click', () => {
      state.speed = 1.0;
      applySpeed();
      paint();
    });

    panel.querySelectorAll('.mc-speed-pbtn').forEach((button) => {
      button.addEventListener('click', () => {
        state.speed = Number(button.dataset.speed) || 1;
        applySpeed();
        paint();
      });
    });

    panel.querySelectorAll('.mc-speed-mode-btn').forEach((button) => {
      button.addEventListener('click', () => {
        state.stretchMode = button.dataset.mode;
        layer.timeStretchMode = state.stretchMode;
        applySpeed();
        paint();
      });
    });

    panel.querySelector('#mc-speed-freeze-btn')?.addEventListener('click', () => {
      host.toggleFreezeFrame?.(layer);
      state.frozen = layer.freezeTime != null || Boolean(layer.freezeFrame);
      paint();
    });
    panel.querySelector('#mc-speed-reverse-btn')?.addEventListener('click', () => {
      host.toggleReverse?.(layer);
      state.reversed = Boolean(layer.reversed);
      paint();
    });

    panel.querySelector('#mc-speed-curve-toggle')?.addEventListener('click', () => {
      state.curvePanelOpen = !state.curvePanelOpen;
      panel.querySelector('#mc-speed-curve-panel')
        ?.classList.toggle('open', state.curvePanelOpen);
    });
    panel.querySelectorAll('.mc-speed-curve-item').forEach((item) => {
      item.addEventListener('click', () => {
        state.curve = item.dataset.curve;
        host.setSpeedCurve?.(layer, state.curve);
        paint();
      });
    });
  }

  paint();
}

export { renderSpeedControl };
