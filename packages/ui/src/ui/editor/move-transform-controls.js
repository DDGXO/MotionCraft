import { guidePad, rotationWheel, pill, toggleButton } from './move-transform-panel.js';

export function createMoveTransformControls(context) {
  const {
    view,
    snapshot,
    currentLayer,
    ensureTransform,
    writeProperty,
    commitChange,
    switchTab
  } = context;

  function refreshCenter() {
    const center = document.getElementById('mcMtCenter');
    if (!center) return;
    center.replaceChildren();
    const layer = currentLayer();
    if (!layer) return;
    const transform = ensureTransform(layer);

    if (view.tab === 'pos' || view.tab === 'pivot') {
      const pivotMode = view.tab === 'pivot';
      center.appendChild(guidePad(
        pivotMode ? './icons/icon-097.svg' : './icons/icon-096.svg',
        pivotMode ? 'Drag to move the anchor point (pivot)' : 'Drag anywhere to move the layer',
        (deltaX, deltaY) => {
          const before = snapshot();
          if (pivotMode) {
            const point = transform.pivot.value || [0, 0];
            writeProperty(layer, 'pivot', [Math.round(point[0] + deltaX), Math.round(point[1] + deltaY)]);
          } else {
            const point = transform.location.value || [0, 0, 0];
            writeProperty(layer, 'location', [
              Math.round(point[0] + deltaX),
              Math.round(point[1] + deltaY),
              point[2] || 0
            ]);
          }
          commitChange(layer, before);
        }
      ));
    } else if (view.tab === 'rot') {
      center.appendChild(rotationWheel(transform, (angle) => {
        const before = snapshot();
        writeProperty(layer, 'rotation', [Math.round(angle * 10) / 10]);
        commitChange(layer, before);
      }));
    } else if (view.tab === 'scale') {
      center.appendChild(guidePad(
        './icons/icon-132.svg',
        'Drag up/right to enlarge, down/left to shrink',
        (deltaX, deltaY) => {
          const before = snapshot();
          const current = transform.scale.value || [1, 1];
          const factor = (deltaX - deltaY) / 120;
          const nextX = Math.max(0.01, Math.round((current[0] + factor) * 100) / 100);
          const nextY = Math.max(
            0.01,
            Math.round((current[1] + (view.linkAspect ? factor : -deltaY / 120)) * 100) / 100
          );
          writeProperty(layer, 'scale', [nextX, nextY]);
          commitChange(layer, before);
        }
      ));
    } else if (view.tab === 'skew') {
      center.appendChild(guidePad(
        './icons/icon-142.svg',
        'Drag horizontally for Skew X, vertically for Skew Y',
        (deltaX, deltaY) => {
          const before = snapshot();
          const current = transform.skew.value || [0, 0];
          writeProperty(layer, 'skew', [
            Math.round((current[0] + deltaX * 0.2) * 10) / 10,
            Math.round((current[1] + deltaY * 0.2) * 10) / 10
          ]);
          commitChange(layer, before);
        }
      ));
    }
  }

  function bindPill(id, apply) {
    const input = document.getElementById(id);
    if (!input) return;
    input.addEventListener('change', () => {
      const value = Number(input.value) || 0;
      const before = snapshot();
      apply(value);
      commitChange(currentLayer(), before);
    });
  }

  function refreshReadout() {
    const readout = document.getElementById('mcMtReadout');
    if (!readout) return;
    const layer = currentLayer();
    if (!layer) return;
    const transform = ensureTransform(layer);
    readout.replaceChildren();

    if (view.tab === 'pos') {
      const location = transform.location.value || [0, 0, 0];
      const pivotButton = toggleButton('mcMtTogglePivotBtn', 'Anchor Point (Pivot)', false);
      readout.append(
        pill('mcMtInpX', 'X', Math.round(location[0]), 'px'),
        pill('mcMtInpY', 'Y', Math.round(location[1]), 'px'),
        pill('mcMtInpZ', 'Z', Math.round(location[2] || 0)),
        pivotButton
      );
      bindPill('mcMtInpX', (value) => writeProperty(layer, 'location', [value, location[1], location[2] || 0]));
      bindPill('mcMtInpY', (value) => writeProperty(layer, 'location', [location[0], value, location[2] || 0]));
      bindPill('mcMtInpZ', (value) => writeProperty(layer, 'location', [location[0], location[1], value]));
      pivotButton.addEventListener('click', () => switchTab('pivot'));
    } else if (view.tab === 'pivot') {
      const point = transform.pivot.value || [0, 0];
      const backButton = toggleButton('mcMtBackPosBtn', 'Back to Position', true);
      readout.append(
        pill('mcMtInpPX', 'Anchor X', Math.round(point[0]), 'px'),
        pill('mcMtInpPY', 'Anchor Y', Math.round(point[1]), 'px'),
        backButton
      );
      bindPill('mcMtInpPX', (value) => writeProperty(layer, 'pivot', [value, point[1]]));
      bindPill('mcMtInpPY', (value) => writeProperty(layer, 'pivot', [point[0], value]));
      backButton.addEventListener('click', () => switchTab('pos'));
    } else if (view.tab === 'rot') {
      const degrees = Number(transform.rotation.value ? transform.rotation.value[0] : 0);
      const resetButton = toggleButton('mcMtResetRot', 'Reset 0°', false);
      readout.append(pill('mcMtInpRot', 'Corner', degrees, '°', 0.5), resetButton);
      bindPill('mcMtInpRot', (value) => writeProperty(layer, 'rotation', [value]));
      resetButton.addEventListener('click', () => {
        writeProperty(layer, 'rotation', [0]);
        commitChange(layer, snapshot());
        refreshCenter();
      });
    } else if (view.tab === 'scale') {
      const scale = transform.scale.value || [1, 1];
      const linkButton = toggleButton(
        'mcMtLinkAspect',
        view.linkAspect ? '🔗 Locked' : '🔓 Unlocked',
        view.linkAspect,
        'Lock aspect ratio'
      );
      readout.append(
        pill('mcMtInpSX', 'Scale X', scale[0], '', 0.1),
        linkButton,
        pill('mcMtInpSY', 'Scale Y', scale[1], '', 0.1)
      );
      bindPill('mcMtInpSX', (value) => writeProperty(layer, 'scale', [value, view.linkAspect ? value : scale[1]]));
      bindPill('mcMtInpSY', (value) => writeProperty(layer, 'scale', [view.linkAspect ? value : scale[0], value]));
      linkButton.addEventListener('click', () => {
        view.linkAspect = !view.linkAspect;
        refreshReadout();
      });
    } else if (view.tab === 'skew') {
      const skew = transform.skew.value || [0, 0];
      const resetButton = toggleButton('mcMtResetSkew', 'Reset 0°', false);
      readout.append(
        pill('mcMtInpSKX', 'Skew X', skew[0], '°', 0.5),
        pill('mcMtInpSKY', 'Skew Y', skew[1], '°', 0.5),
        resetButton
      );
      bindPill('mcMtInpSKX', (value) => writeProperty(layer, 'skew', [value, skew[1]]));
      bindPill('mcMtInpSKY', (value) => writeProperty(layer, 'skew', [skew[0], value]));
      resetButton.addEventListener('click', () => {
        writeProperty(layer, 'skew', [0, 0]);
        commitChange(layer, snapshot());
        refreshCenter();
      });
    }
  }

  return { refreshCenter, refreshReadout };
}
