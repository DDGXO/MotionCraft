import { callUiAction } from '../shared/ui-store.js';
import { createValueSpinner } from '../editor/live-shape.js';
import { outlineMarkup, shadowMarkup } from './inspector-border-shadow-markup.js';
import { adoptLegacyOutlineAndShadow, publishBorderShadow } from './inspector-border-shadow-model.js';

export function renderBorderShadow(panel, layer) {
  if (!layer) return;
  const host = window.__MC_INTERNAL || {};
  adoptLegacyOutlineAndShadow(layer, host);

  let activeTab = 'border';
  let snapshotBeforeEdit = null;

  const beginEdit = () => {
    if (!snapshotBeforeEdit && host.sceneSnapshot) snapshotBeforeEdit = host.sceneSnapshot();
  };
  const finishEdit = () => {
    if (snapshotBeforeEdit && host.pushUndo) {
      host.pushUndo(snapshotBeforeEdit);
      snapshotBeforeEdit = null;
    }
    host.scheduleProjectSave?.();
  };
  const publishToLayer = () => publishBorderShadow(layer, host);
  const propertyName = () => (activeTab === 'border' ? 'stroke' : 'shadow');
  const hasKeyframeHere = () => {
    const keyable = activeTab === 'border' ? layer.strokeKeyable : layer.shadowKeyable;
    const now = (host.playheadTimeMs || 0) / 1000 - (layer.startMs || 0) / 1000;
    return Boolean(keyable?.keyframes?.some((frame) => Math.abs(Number(frame.timeSec) - now) < 0.002));
  };

  function paint() {
    const keyframed = hasKeyframeHere();
    panel.innerHTML = `
      <div class="mc-bs-root">
        <div class="mc-bs-sidebar-left">
          <button type="button" id="mc-bs-btn-back" class="mc-vol-side-btn" title="Back">
            <img src="./icons/icon-031.svg" alt="Back">
          </button>
          <button type="button" id="mc-bs-btn-kf" class="mc-vol-side-btn${keyframed ? ' active' : ''}" title="${keyframed ? 'Delete Keyframe' : 'Add Keyframe'}">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="${keyframed ? '#e5e5e5' : 'none'}" stroke="${keyframed ? '#e5e5e5' : '#fff'}" stroke-width="2">
              <path d="M12 2L4 12l8 10 8-10L12 2z"/>
            </svg>
          </button>
          <button type="button" id="mc-bs-btn-curve" class="mc-vol-side-btn" title="Easing Curve">
            <img src="./icons/icon-028.svg" alt="Curve">
          </button>
          <div style="flex:1;"></div>
        </div>
        <div class="mc-bs-center">${activeTab === 'border' ? outlineMarkup(layer) : shadowMarkup(layer)}</div>
        <div class="mc-bs-sidebar-right">
          <button type="button" id="mc-bs-tab-border" class="mc-bs-tab-btn${activeTab === 'border' ? ' active' : ''}" title="Outline (Stroke)">
            <svg viewBox="0 0 95 95" width="22" height="22" fill="none">
              <path d="M16.5,4.5 L78.5,4.5 A12,12 0 0 1 90.5,16.5 L90.5,78.5 A12,12 0 0 1 78.5,90.5 L16.5,90.5 A12,12 0 0 1 4.5,78.5 L4.5,16.5 A12,12 0 0 1 16.5,4.5 Z" stroke="currentColor" stroke-width="9"/>
              <path d="M22,15 L73,15 A7,7 0 0 1 80,22 L80,73 A7,7 0 0 1 73,80 L22,80 A7,7 0 0 1 15,73 L15,22 A7,7 0 0 1 22,15 Z" stroke="currentColor" stroke-width="4" stroke-opacity="0.35"/>
            </svg>
          </button>
          <button type="button" id="mc-bs-tab-shadow" class="mc-bs-tab-btn${activeTab === 'shadow' ? ' active' : ''}" title="Shadow">
            <svg viewBox="0 0 95 95" width="22" height="22" fill="none">
              <path d="M94.16,15.88 C94.16,7.11 87.05,0 78.28,0 L15.88,0 C7.11,0 0,7.11 0,15.88 L0,76.45 C0,85.22 7.11,92.33 15.88,92.33 L38.37,94.33 L18.25,73.94 C16.99,72.66 18.1,70.07 18.1,68.14 L18.1,24.2 C18.1,20.32 21.24,17.18 25.11,17.18 L69.05,17.18 C71.17,17.18 73.75,18.26 75.07,17.39 L94.16,36.42 Z" fill="currentColor" fill-opacity="0.35"/>
              <path d="M25,17 L69,17 A7,7 0 0 1 76,24 L76,68 A7,7 0 0 1 69,75 L25,75 A7,7 0 0 1 18,68 L18,24 A7,7 0 0 1 25,17 Z" stroke="currentColor" stroke-width="4"/>
            </svg>
          </button>
        </div>
      </div>`;
    wireControls(keyframed);
  }

  function applyAndRepaint(change) {
    beginEdit();
    change();
    publishToLayer();
    finishEdit();
    paint();
  }

  function wireColorInput(selector, assignColor) {
    const input = panel.querySelector(selector);
    if (!input) return;
    input.addEventListener('input', () => {
      beginEdit();
      assignColor(input.value);
      const swatch = panel.querySelector('#color_view');
      if (swatch) swatch.style.background = input.value;
      publishToLayer();
    });
    input.addEventListener('change', () => {
      finishEdit();
      paint();
    });
  }

  function wireChoiceButtons(selector, readValue, assignValue) {
    panel.querySelectorAll(selector).forEach((button) => {
      button.addEventListener('click', () => applyAndRepaint(() => assignValue(readValue(button))));
    });
  }

  function wireShadowRange(selector, valueSelector, suffix, assignValue) {
    const input = panel.querySelector(selector);
    if (!input) return;
    input.addEventListener('pointerdown', beginEdit);
    input.addEventListener('input', () => {
      beginEdit();
      assignValue(Number(input.value));
      const readout = panel.querySelector(valueSelector);
      if (readout) readout.textContent = `${input.value}${suffix}`;
      publishToLayer();
    });
    input.addEventListener('change', finishEdit);
  }

  function wireControls(keyframed) {
    panel.querySelector('#mc-bs-btn-back')?.addEventListener('click', () => {
      document.getElementById('mc-subpanel-container')?.classList.remove('open');
      const editorPanel = document.getElementById('mc-element-edit-panel');
      if (editorPanel) editorPanel.style.display = 'flex';
    });

    panel.querySelector('#mc-bs-btn-kf')?.addEventListener('click', () => {
      const name = propertyName();
      if (keyframed) {
        if (host.removeKeyframeAtPlayhead) host.removeKeyframeAtPlayhead(name, layer);
        else window.removeKeyframeAtPlayhead?.(name, layer);
      } else if (host.insertKeyframe) {
        host.insertKeyframe(name, layer);
      } else {
        window.insertKeyframe?.(name, layer);
      }
      paint();
    });

    panel.querySelector('#mc-bs-btn-curve')?.addEventListener('click', () => {
      window.openAnimationCurvePanel?.({
        prop: propertyName(),
        layer,
        title: activeTab === 'border' ? 'BORDER LINE' : 'SHADOW',
        onBack: () => callUiAction('openSubpanel', 'Outline & Shadow', renderBorderShadow),
      });
    });

    panel.querySelector('#mc-bs-tab-border')?.addEventListener('click', () => { activeTab = 'border'; paint(); });
    panel.querySelector('#mc-bs-tab-shadow')?.addEventListener('click', () => { activeTab = 'shadow'; paint(); });

    const toggle = panel.querySelector('#color_switch');
    toggle?.addEventListener('change', () => applyAndRepaint(() => {
      if (activeTab === 'border') {
        layer.strokeEnabled = toggle.checked;
        if (toggle.checked && !(layer.strokeWidth > 0)) layer.strokeWidth = 10;
      } else {
        layer.shadowEnabled = toggle.checked;
        if (toggle.checked && !(layer.shadowRadius > 0)) layer.shadowRadius = 25;
      }
    }));

    wireColorInput('.mc-color-view-input', (color) => {
      if (activeTab === 'border') layer.strokeColor = color;
      else layer.shadowColor = color;
    });
    wireColorInput('#mc-bs-stroke-color-picker', (color) => { layer.strokeColor = color; });
    wireColorInput('#mc-bs-shadow-color-picker', (color) => { layer.shadowColor = color; });

    const widthSpinner = panel.querySelector('#mc-stroke-width-spinner');
    if (widthSpinner) {
      createValueSpinner(widthSpinner, {
        min: 0,
        max: 200,
        step: 0.5,
        getVal: () => Number(layer.strokeWidth ?? 10),
        setVal: (value) => {
          beginEdit();
          layer.strokeWidth = Math.round(value * 10) / 10;
          const readout = panel.querySelector('#strokeWidthValue');
          if (readout) readout.textContent = `${layer.strokeWidth} px`;
          publishToLayer();
        },
        onChange: finishEdit,
      });
    }

    wireChoiceButtons('#capSelector button', (button) => button.dataset.cap, (value) => { layer.strokeCap = value; });
    wireChoiceButtons('#joinSelector button', (button) => button.dataset.join, (value) => { layer.strokeJoin = value; });
    wireChoiceButtons('.mc-pos-btn', (button) => button.dataset.pos, (value) => { layer.strokePosition = value; });

    const radiusSpinner = panel.querySelector('#mc-bs-shadow-r');
    if (radiusSpinner) {
      createValueSpinner(radiusSpinner, {
        min: 0,
        max: 200,
        step: 1,
        getVal: () => Number(layer.shadowRadius ?? 25),
        setVal: (value) => {
          beginEdit();
          layer.shadowRadius = Math.round(value);
          const readout = panel.querySelector('#mc-bs-shadow-r-val');
          if (readout) readout.textContent = `${layer.shadowRadius} px`;
          publishToLayer();
        },
        onChange: finishEdit,
      });
    }

    wireShadowRange('#mc-bs-shadow-a', '#mc-bs-shadow-a-val', '%', (value) => { layer.shadowAlpha = value; });
    wireShadowRange('#mc-bs-shadow-x', '#mc-bs-shadow-x-val', ' px', (value) => { layer.shadowX = value; });
    wireShadowRange('#mc-bs-shadow-y', '#mc-bs-shadow-y-val', ' px', (value) => { layer.shadowY = value; });

    panel.querySelectorAll('.mc-bs-palette-chip').forEach((chip) => {
      chip.addEventListener('click', () => applyAndRepaint(() => {
        if (activeTab === 'border') layer.strokeColor = chip.dataset.color;
        else layer.shadowColor = chip.dataset.color;
      }));
    });
  }

  paint();
}
