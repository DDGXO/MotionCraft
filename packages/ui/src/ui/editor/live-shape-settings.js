import { createValueSpinner } from './live-shape-widgets.js';
import { shapeDefinition } from './live-shape-definitions.js';
import {
  readParam, writeParam, keyableFor, hasKeyframeHere, toggleKeyframe
} from './live-shape-params.js';

const byId = (id) => document.getElementById(id);

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function labelButton(param, selected, hasKeyframe) {
  const button = makeElement('button', `mc-ls-prop-label${selected ? ' active' : ''}`);
  button.type = 'button';
  const marker = makeElement('img', `mc-ls-kf-indicator${hasKeyframe ? ' has-kf' : ''}`);
  marker.src = './icons/icon-087.svg';
  marker.alt = 'KF';
  button.append(marker, makeElement('span', '', param.label || param.key));
  return button;
}

function spinnerSlot() {
  const wrap = makeElement('div', 'mc-ls-spinner-wrap');
  const canvas = makeElement('canvas', 'mc-ls-spinner-canvas');
  wrap.appendChild(canvas);
  return { wrap, canvas };
}

export function createLiveShapeSettings(context) {
  const { editor, closeLiveShape, markChanged, log } = context;

  function renderLiveShapeSettings(container, layer) {
    if (!container || !layer) return;
    container.replaceChildren();

    const params = shapeDefinition(layer).settings || [];
    if (!editor.selectedParam || !params.some((param) => param.key === editor.selectedParam)) {
      editor.selectedParam = params[0] ? params[0].key : 'dimensions';
    }

    const railBack = byId('mc-btn-liveshape-panel-back');
    const railKeyframe = byId('mc-btn-liveshape-kf');
    const railCurve = byId('mc-btn-liveshape-curve');
    const railOverflow = byId('mc-btn-liveshape-overflow');
    const railKeyframeImage = byId('mc-img-liveshape-kf');

    const targetParam = () => {
      const selected = editor.selectedParam;
      if (selected === 'dimensions' || selected === 'dimensionsX' || selected === 'dimensionsY') {
        return editor.selectedAxis === 'y' ? 'dimensions.y' : 'dimensions.x';
      }
      return selected;
    };

    const syncSelection = () => {
      const activeHasKeyframe = hasKeyframeHere(layer, targetParam());
      if (railKeyframe) railKeyframe.classList.toggle('active', activeHasKeyframe);
      if (railKeyframeImage) {
        railKeyframeImage.src = activeHasKeyframe ? './icons/icon-050.svg' : './icons/icon-007.svg';
      }
      container.querySelectorAll('.mc-ls-row').forEach((row) => {
        const selected = row.dataset.paramId === editor.selectedParam;
        row.classList.toggle('selected', selected);
        const label = row.querySelector('.mc-ls-prop-label');
        if (label) label.classList.toggle('active', selected);
        const marker = row.querySelector('.mc-ls-kf-indicator');
        if (marker) marker.classList.toggle('has-kf', hasKeyframeHere(layer, row.dataset.paramId));
      });
    };

    const select = (paramId) => {
      editor.selectedParam = paramId;
      syncSelection();
    };

    if (railBack) railBack.onclick = () => closeLiveShape(true);
    if (railKeyframe) {
      railKeyframe.onclick = () => {
        markChanged();
        toggleKeyframe(layer, targetParam());
        syncSelection();
      };
    }
    if (railCurve) {
      railCurve.onclick = () => {
        if (typeof window.openAnimationCurvePanel !== 'function') return;
        const paramId = targetParam();
        window.openAnimationCurvePanel({
          prop: `shape:${paramId}`,
          layer,
          keyable: keyableFor(layer, paramId),
          title: 'SHAPE SETTINGS',
          onBack: () => {
            const panel = byId('mc-liveshape-panel');
            if (panel) panel.classList.add('open');
            syncSelection();
          }
        });
      };
    }
    if (railOverflow) {
      railOverflow.onclick = () => log('[SHAPE] Options: Reset Parameter Values');
    }

    const axisParamId = (param, axis) => `${param.key}.${axis}`;

    const buildPointRow = (param, selected) => {
      const row = makeElement('div', `mc-ls-row mc-ls-row-pos${selected ? ' selected' : ''}`);
      row.dataset.paramId = param.key;

      const heading = labelButton(
        { ...param, label: param.label || 'Size' },
        selected,
        hasKeyframeHere(layer, param.key === 'dimensions' ? 'dimensions.x' : param.key)
      );
      const { wrap, canvas } = spinnerSlot();

      const values = makeElement('div', 'mc-pos-vals');
      const axisButtons = {};
      for (const axis of ['x', 'y']) {
        const line = makeElement('div', 'mc-pos-axis-row');
        const caption = makeElement('span', 'mc-pos-axis-lbl', `${axis.toUpperCase()}:`);
        const fallback = param.value ? param.value[axis === 'x' ? 0 : 1] : 100;
        const current = Math.round(readParam(layer, axisParamId(param, axis), fallback));
        const button = makeElement(
          'div',
          `mc-pos-val-btn${editor.selectedAxis === axis ? ' selected' : ''}`,
          `${current} px`
        );
        button.dataset.axis = axis;
        axisButtons[axis] = button;
        line.append(caption, button);
        values.appendChild(line);
      }

      const chooseAxis = (axis) => {
        editor.selectedParam = param.key;
        editor.selectedAxis = axis;
        axisButtons.x.classList.toggle('selected', axis === 'x');
        axisButtons.y.classList.toggle('selected', axis === 'y');
        syncSelection();
      };

      heading.addEventListener('click', () => chooseAxis(editor.selectedAxis));
      axisButtons.x.addEventListener('click', (event) => {
        event.stopPropagation();
        chooseAxis('x');
      });
      axisButtons.y.addEventListener('click', (event) => {
        event.stopPropagation();
        chooseAxis('y');
      });
      row.addEventListener('click', () => chooseAxis(editor.selectedAxis));

      createValueSpinner(canvas, {
        min: 1,
        max: 4000,
        step: 1,
        getVal: () => Math.round(readParam(layer, axisParamId(param, editor.selectedAxis), 100)),
        setVal: (value) => {
          markChanged();
          const axis = editor.selectedAxis;
          const otherAxis = axis === 'x' ? 'y' : 'x';
          const previous = readParam(layer, axisParamId(param, axis), 100);
          const ratio = previous > 0 ? value / previous : 1;

          writeParam(layer, axisParamId(param, axis), value);
          axisButtons[axis].textContent = `${Math.round(value)} px`;

          if (editor.lockRatio) {
            const scaled = Math.round(readParam(layer, axisParamId(param, otherAxis), 100) * ratio);
            writeParam(layer, axisParamId(param, otherAxis), Math.max(1, scaled));
            axisButtons[otherAxis].textContent = `${scaled} px`;
          }
        },
        onChange: syncSelection
      });

      row.append(heading, wrap, values);
      return row;
    };

    const buildSpinnerRow = (param, selected) => {
      const unit = param.unit || (param.degrees ? '°' : 'px');
      const current = Math.round(readParam(layer, param.key, param.value !== undefined ? Number(param.value) : 100));

      const row = makeElement('div', `mc-ls-row mc-ls-row-spinner${selected ? ' selected' : ''}`);
      row.dataset.paramId = param.key;
      const heading = labelButton(param, selected, hasKeyframeHere(layer, param.key));
      const { wrap, canvas } = spinnerSlot();
      const valueBox = makeElement('div', 'mc-ls-prop-value', `${current}${unit ? ` ${unit}` : ''}`);

      heading.addEventListener('click', () => select(param.key));
      row.addEventListener('click', () => select(param.key));

      createValueSpinner(canvas, {
        min: param.minimum !== undefined ? Number(param.minimum) : 0,
        max: param.maximum !== undefined ? Number(param.maximum) : 3600,
        step: param.increment ? Number(param.increment) : 1,
        isAngle: Boolean(param.degrees),
        getVal: () => Math.round(readParam(layer, param.key, Number(param.value || 0))),
        setVal: (value) => {
          markChanged();
          writeParam(layer, param.key, value);
          valueBox.textContent = `${value}${unit ? ` ${unit}` : ''}`;
        },
        onChange: syncSelection
      });

      row.append(heading, wrap, valueBox);
      return row;
    };

    const buildSliderRow = (param, selected) => {
      const current = Math.round(readParam(layer, param.key, param.value ? Number(param.value) : 5));
      const row = makeElement('div', `mc-ls-row mc-ls-row-slider${selected ? ' selected' : ''}`);
      row.dataset.paramId = param.key;

      const heading = labelButton(param, selected, hasKeyframeHere(layer, param.key));
      const sliderWrap = makeElement('div', 'mc-ls-slider-wrap');
      const slider = makeElement('input', 'mc-ls-slider');
      slider.type = 'range';
      slider.min = param.minimum !== undefined ? Number(param.minimum) : 3;
      slider.max = param.maximum !== undefined ? Number(param.maximum) : 32;
      slider.step = param.increment || 1;
      slider.value = current;
      sliderWrap.appendChild(slider);
      const valueBox = makeElement('div', 'mc-ls-prop-value', String(current));

      heading.addEventListener('click', () => select(param.key));
      row.addEventListener('click', (event) => {
        if (event.target !== slider) select(param.key);
      });
      slider.addEventListener('input', () => {
        editor.selectedParam = param.key;
        markChanged();
        const value = Number(slider.value);
        valueBox.textContent = value;
        writeParam(layer, param.key, value);
        syncSelection();
      });

      row.append(heading, sliderWrap, valueBox);
      return row;
    };

    const buildSwitchRow = (param, selected) => {
      const checked = Boolean(readParam(layer, param.key, param.value === 'true' || param.value === true));
      const row = makeElement('div', `mc-ls-row mc-ls-row-switch${selected ? ' selected' : ''}`);
      row.dataset.paramId = param.key;

      const heading = makeElement('div', `mc-ls-prop-label${selected ? ' active' : ''}`);
      heading.appendChild(makeElement('span', '', param.label || param.key));
      const switchWrap = makeElement('div', 'mc-ls-switch-wrap');
      const input = makeElement('input', 'mc-ls-switch');
      input.type = 'checkbox';
      input.checked = checked;
      input.addEventListener('change', () => { markChanged(); writeParam(layer, param.key, input.checked); });
      switchWrap.appendChild(input);

      row.append(heading, switchWrap);
      return row;
    };

    for (const param of params) {
      const selected = param.key === editor.selectedParam;
      if (param.kind === 'vector2' || param.valueKind === 'dimensions') container.appendChild(buildPointRow(param, selected));
      else if (param.kind === 'numeric' || param.degrees) container.appendChild(buildSpinnerRow(param, selected));
      else if (param.kind === 'range' || param.valueKind === 'wholeNumber') container.appendChild(buildSliderRow(param, selected));
      else if (param.kind === 'toggle') container.appendChild(buildSwitchRow(param, selected));
    }

    syncSelection();
  }

  return { renderLiveShapeSettings };
}
