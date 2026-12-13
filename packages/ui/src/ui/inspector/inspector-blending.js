import { callUiAction } from '../shared/ui-store.js';

const BLEND_GROUPS = [
  ['normal', 'Normal', [
    ['normal', 'Normal', 'normal'],
  ]],
  ['darken', 'Darken', [
    ['darken', 'Darken', 'darken'],
    ['multiply', 'Multiply', 'multiply'],
    ['color-burn', 'Color Burn', 'color-burn'],
    ['linear-burn', 'Linear Burn', 'multiply'],
    ['darker-color', 'Darker Color', 'darken'],
  ]],
  ['lighten', 'Lighten', [
    ['lighten', 'Lighten', 'lighten'],
    ['screen', 'Screen', 'screen'],
    ['color-dodge', 'Color Dodge', 'color-dodge'],
    ['linear-dodge', 'Linear Dodge', 'color-dodge'],
    ['lighter-color', 'Lighter Color', 'lighten'],
  ]],
  ['contrast', 'Contrast', [
    ['overlay', 'Overlay', 'overlay'],
    ['soft-light', 'Soft Light', 'soft-light'],
    ['hard-light', 'Hard Light', 'hard-light'],
    ['soft-overlay', 'Soft Overlay', 'overlay'],
    ['vivid-light', 'Vivid Light', 'hard-light'],
    ['linear-light', 'Linear Light', 'hard-light'],
    ['pin-light', 'Pin Light', 'hard-light'],
  ]],
  ['difference', 'Difference', [
    ['difference', 'Difference', 'difference'],
    ['exclusion', 'Exclusion', 'exclusion'],
    ['subtract', 'Subtract', 'difference'],
    ['divide', 'Divide', 'color-dodge'],
  ]],
  ['color', 'Color', [
    ['hue', 'Hue', 'hue'],
    ['saturation', 'Saturation', 'saturation'],
    ['color', 'Color', 'color'],
    ['luminance', 'Luminance', 'luminosity'],
  ]],
  ['mask', 'Mask', [
    ['mask', 'Mask', 'mask'],
    ['exclude', 'Exclude', 'exclude'],
  ]],
];

const KEYFRAME_TOLERANCE_SECONDS = 0.002;

function diamondMarkup(isActive) {
  const paint = isActive
    ? 'fill="#e5e5e5"'
    : 'fill="none" stroke="#fff" stroke-width="2"';
  return `<svg viewBox="0 0 24 24" width="20" height="20" ${paint}><path d="M12 2L4 12l8 10 8-10L12 2z"/></svg>`;
}

function previewMarkup(modeId, cssMode) {
  if (modeId === 'mask') {
    return `
      <div style="width:20px;height:20px;border-radius:50%;background:#00b4d8;position:absolute;left:7px;top:11px;opacity:0.4;"></div>
      <div style="width:20px;height:20px;border-radius:50%;background:#e5e5e5;position:absolute;left:14px;top:11px;"></div>`;
  }
  if (modeId === 'exclude') {
    return `
      <div style="width:20px;height:20px;border-radius:50%;background:#00b4d8;position:absolute;left:7px;top:11px;"></div>
      <div style="width:16px;height:16px;border-radius:50%;background:#181b28;position:absolute;left:17px;top:13px;"></div>`;
  }
  return `
    <div class="mc-blend-prev-c1"></div>
    <div class="mc-blend-prev-c2" style="mix-blend-mode:${cssMode};"></div>`;
}

function renderBlendingOpacity(panel, layer) {
  const host = window.__MC_INTERNAL || {};
  const storedOpacity = layer.transform?.opacity ?? layer.opacity;
  let opacityPercent = 100;
  if (Array.isArray(storedOpacity?.value)) {
    opacityPercent = Math.round(storedOpacity.value[0] * 100);
  } else if (typeof storedOpacity === 'number') {
    opacityPercent = Math.round(storedOpacity * 100);
  }
  let selectedModeId = (layer.blendMode || 'normal').toLowerCase();
  if (selectedModeId === 'diff') selectedModeId = 'difference';

  panel.innerHTML = `
    <div class="mc-opacity-row">
      <img src="./icons/icon-105.svg" class="mc-opacity-icon" alt="Opacity">
      <button id="mc-opacity-kf-btn" class="mc-opacity-kf-btn" title="Toggle Opacity Keyframe"></button>
      <button id="mc-opacity-curve-btn" class="mc-opacity-curve-btn" title="Opacity Easing Curve">
        <img src="./icons/icon-028.svg" alt="Easing">
      </button>
      <input type="range" class="mc-opacity-slider" id="mc-opacity-slider" min="0" max="100" value="${opacityPercent}">
      <div class="mc-opacity-box" id="mc-opacity-val">${opacityPercent}%</div>
    </div>
    <div class="mc-blend-categories" id="mc-blend-categories"></div>`;

  const slider = panel.querySelector('#mc-opacity-slider');
  const valueBox = panel.querySelector('#mc-opacity-val');
  const keyframeButton = panel.querySelector('#mc-opacity-kf-btn');
  const groupsRoot = panel.querySelector('#mc-blend-categories');

  // Keyframe time is seconds relative to the layer start.
  const playheadSeconds = () => (host.playheadTimeMs || 0) / 1000
    - (layer.startMs || 0) / 1000;
  const opacityProperty = () => layer.transform?.opacity;
  const keyframeIndexAtPlayhead = () => {
    const frames = opacityProperty()?.keyframes;
    if (!frames) return -1;
    const now = playheadSeconds();
    return frames.findIndex((frame) => Math.abs(Number(frame.timeSec) - now) < KEYFRAME_TOLERANCE_SECONDS);
  };
  let snapshotBeforeEdit = null;
  if (panel._mcUndoPointerHook) panel.removeEventListener('pointerdown', panel._mcUndoPointerHook, true);
  panel._mcUndoPointerHook = () => {
    if (!snapshotBeforeEdit && host.sceneSnapshot) snapshotBeforeEdit = host.sceneSnapshot();
  };
  panel.addEventListener('pointerdown', panel._mcUndoPointerHook, true);
  const redrawPreview = () => {
    if (snapshotBeforeEdit && host.pushUndo) {
      host.pushUndo(snapshotBeforeEdit);
      snapshotBeforeEdit = null;
    }
    host.isDirty = true;
    host.renderEngine?.renderAt(host.playheadTimeMs);
  };
  const ensureOpacityProperty = (fraction) => {
    layer.transform ??= {};
    if (!layer.transform.opacity || typeof layer.transform.opacity !== 'object') {
      layer.transform.opacity = { value: [fraction], keyframes: [] };
    }
    return layer.transform.opacity;
  };
  const writeKeyframeValue = (property, fraction) => {
    property.keyframes ??= [];
    const index = keyframeIndexAtPlayhead();
    if (index >= 0) {
      property.keyframes[index].value = [fraction];
    } else {
      property.keyframes.push({ timeSec: playheadSeconds(), value: [fraction], easing: null, easingCurve: null });
      property.keyframes.sort((left, right) => left.timeSec - right.timeSec);
    }
  };
  const syncKeyframeButton = () => {
    const hasKeyframe = keyframeIndexAtPlayhead() >= 0;
    keyframeButton.classList.toggle('active', hasKeyframe);
    keyframeButton.title = hasKeyframe ? 'Delete Opacity Keyframe' : 'Add Opacity Keyframe';
    keyframeButton.innerHTML = diamondMarkup(hasKeyframe);
  };

  panel.querySelector('#mc-opacity-curve-btn')?.addEventListener('click', () => {
    window.openAnimationCurvePanel?.({
      prop: 'op',
      layer,
      title: 'Opacity',
      onBack: () => callUiAction('openSubpanel', 'Blend & Transparency', renderBlendingOpacity),
    });
  });

  keyframeButton.addEventListener('click', () => {
    const index = keyframeIndexAtPlayhead();
    if (index >= 0) {
      if (host.removeKeyframeAtPlayhead) host.removeKeyframeAtPlayhead('op', layer);
      else opacityProperty().keyframes.splice(index, 1);
    } else if (host.insertKeyframe) {
      host.insertKeyframe('op', layer);
    } else {
      const fraction = Number(slider.value) / 100;
      const property = ensureOpacityProperty(fraction);
      property.value = [fraction];
      writeKeyframeValue(property, fraction);
    }
    layer.opacity = layer.transform?.opacity;
    layer.userTouched = true;
    redrawPreview();
    syncKeyframeButton();
  });

  slider.addEventListener('input', () => {
    const percent = Number(slider.value);
    const fraction = percent / 100;
    valueBox.textContent = `${percent}%`;
    const property = ensureOpacityProperty(fraction);
    if (host.setKeyableValue) {
      host.setKeyableValue(property, fraction, layer);
    } else {
      property.value = [fraction];
      if (property.keyframes?.length) writeKeyframeValue(property, fraction);
    }
    layer.opacity = property;
    layer.userTouched = true;
    redrawPreview();
    syncKeyframeButton();
  });

  syncKeyframeButton();

  for (const [groupId, groupLabel, modes] of BLEND_GROUPS) {
    const selectedMode = modes.find(([modeId]) => modeId === selectedModeId);
    const card = document.createElement('div');
    card.className = 'mc-blend-cat-card';
    card.dataset.groupId = groupId;
    if (selectedMode) card.classList.add('open', 'active-cat');

    const header = document.createElement('div');
    header.className = 'mc-blend-cat-header';
    header.innerHTML = `
      <span class="mc-blend-expand-icon">
        <svg viewBox="0 0 80 80" width="12" height="12" fill="#fff"><path d="M56.63 42.79L26.71 64.45C25.31 65.46 23.42 65.04 22.5 63.49C22.17 62.95 22 62.31 22 61.66L22 18.34C22 16.5 23.36 15 25.04 15C25.63 15 26.21 15.19 26.71 15.55L56.63 37.21C58.03 38.22 58.42 40.29 57.5 41.84C57.27 42.22 56.98 42.54 56.63 42.79Z"/></svg>
      </span>
      <span class="mc-blend-cat-title">${groupLabel}</span>
      <span class="mc-blend-cat-selected">${selectedMode ? selectedMode[1] : ''}</span>
      <span class="mc-blend-cat-check" style="${selectedMode ? '' : 'display:none;'}">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="#e5e5e5"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
      </span>`;
    header.addEventListener('click', () => card.classList.toggle('open'));

    const modeList = document.createElement('div');
    modeList.className = 'mc-blend-mode-list';

    for (const [modeId, modeLabel, cssMode] of modes) {
      const item = document.createElement('div');
      item.className = `mc-blend-mode-item${modeId === selectedModeId ? ' active' : ''}`;
      item.dataset.blendId = modeId;
      item.innerHTML = `
        <div class="mc-blend-mode-thumb">${previewMarkup(modeId, cssMode)}</div>
        <div class="mc-blend-mode-label">${modeLabel}</div>`;
      item.addEventListener('click', (event) => {
        event.stopPropagation();
        selectedModeId = modeId;
        layer.blendMode = modeId;
        layer.userTouched = true;
        panel.querySelectorAll('.mc-blend-mode-item').forEach((node) => {
          node.classList.toggle('active', node === item);
        });
        groupsRoot.querySelectorAll('.mc-blend-cat-card').forEach((groupCard) => {
          const isChosenGroup = groupCard === card;
          groupCard.classList.toggle('active-cat', isChosenGroup);
          const labelNode = groupCard.querySelector('.mc-blend-cat-selected');
          if (labelNode) labelNode.textContent = isChosenGroup ? modeLabel : '';
          const checkNode = groupCard.querySelector('.mc-blend-cat-check');
          if (checkNode) checkNode.style.display = isChosenGroup ? '' : 'none';
        });
        redrawPreview();
        host.renderTimeline?.();
        host.scheduleProjectSave?.();
      });
      modeList.appendChild(item);
    }

    card.append(header, modeList);
    groupsRoot.appendChild(card);
  }
}

export { renderBlendingOpacity };
