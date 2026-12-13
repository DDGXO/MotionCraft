import { escapeHtml } from '../shared/dom-formatting.js';
import { createValueSpinner } from '../editor/live-shape.js';
import { hexToRgba, rgbaToHex } from '../../catalog/effects/effects-catalog.js';
import { repaint, snapshotForUndo, beginUndoGesture, freshParameter, recordValueAtPlayhead } from './inspector-effects-model.js';

export function parameterCard(app, effect, definition, layer, options = {}) {
  if (definition.kind === 'note') {
    const tip = document.createElement('div');
    tip.className = 'mc-fx-tip-card';
    tip.textContent = definition.value || definition.label || '';
    return tip;
  }

  let parameter = effect.params.find((entry) => entry.id === definition.key);
  if (!parameter) {
    parameter = freshParameter(definition);
    effect.params.push(parameter);
  }

  const card = document.createElement('div');
  card.className = 'mc-fx-param-card';
  if (options.enabled === false) {
    card.style.opacity = '0.45';
    card.style.pointerEvents = 'none';
    card.setAttribute('aria-disabled', 'true');
  }
  const title = escapeHtml(definition.label || definition.key);

  if (definition.valueKind === 'bool' || definition.kind === 'toggle') {
    const on = Boolean(parameter.channel.value?.[0]);
    card.innerHTML = `<div class="mc-fx-switch-row">
      <span class="mc-fx-param-title">${title}</span>
      <label class="mc-switch" style="position:relative;display:inline-block;width:38px;height:22px;margin:0;">
        <input type="checkbox" ${on ? 'checked' : ''} style="opacity:0;width:0;height:0;">
        <span class="mc-switch-slider" style="position:absolute;cursor:pointer;inset:0;background:${on ? 'var(--mc-accent-gray)' : '#252a3b'};border-radius:22px;transition:0.2s;"></span>
      </label>
    </div>`;
    const checkbox = card.querySelector('input[type="checkbox"]');
    const track = card.querySelector('.mc-switch-slider');
    checkbox.onchange = () => {
      snapshotForUndo(app);
      const value = checkbox.checked ? 1 : 0;
      track.style.background = checkbox.checked ? 'var(--mc-accent-gray)' : '#252a3b';
      parameter.channel.value = [value];
      recordValueAtPlayhead(app, parameter, [value], layer);
      repaint(app);
      if (definition.activates?.length) options.onStructuralChange?.();
    };
    return card;
  }

  if (definition.valueKind === 'color' || definition.kind === 'color') {
    const currentHex = rgbaToHex(parameter.channel.value);
    const presets = ['#ffffff', '#000000', '#ff3b30', '#34c759', '#007aff', '#5856d6', '#ff9500', '#1fc8ee'];
    card.innerHTML = `<div class="mc-fx-color-row">
        <span class="mc-fx-param-title">${title}</span>
        <div class="mc-fx-color-preview-box">
          <input type="color" class="mc-fx-native-color" value="${currentHex}" style="width:32px;height:32px;border:0;padding:0;background:transparent;cursor:pointer;">
          <span class="mc-fx-color-hex">${currentHex.toUpperCase()}</span>
        </div>
      </div>
      <div class="mc-fx-palette">${presets.map((hex) => `
        <div class="mc-fx-palette-chip" data-color="${hex}" style="background:${hex};"></div>`).join('')}
      </div>`;
    const picker = card.querySelector('.mc-fx-native-color');
    const readout = card.querySelector('.mc-fx-color-hex');
    const gesture = beginUndoGesture(app);
    const applyHex = (hex) => {
      gesture.capture();
      const rgba = hexToRgba(hex);
      parameter.channel.value = rgba;
      picker.value = hex;
      readout.textContent = hex.toUpperCase();
      recordValueAtPlayhead(app, parameter, rgba.slice(), layer);
      repaint(app);
    };
    picker.oninput = () => applyHex(picker.value);
    picker.onchange = () => gesture.commit();
    card.querySelectorAll('.mc-fx-palette-chip').forEach((chip) => {
      chip.onclick = () => {
        applyHex(chip.dataset.color);
        gesture.commit();
      };
    });
    return card;
  }

  if (definition.kind === 'rotation' || definition.valueKind === 'rotation') {
    const angles = [0, 1, 2].map((axis) =>
      Number(parameter.channel.value?.[axis]) || 0);
    card.innerHTML = `<div class="mc-fx-selector-row">
      <span class="mc-fx-param-title">${title}</span>
      ${['X', 'Y', 'Z'].map((axisLabel, axis) =>
        `<label>${axisLabel} <input type="number" step="1" min="-360" max="360" data-axis="${axis}" value="${angles[axis]}" style="width:64px"></label>`).join('')}
    </div>`;
    const gesture = beginUndoGesture(app);
    card.querySelectorAll('input[data-axis]').forEach((input) => {
      input.oninput = () => {
        gesture.capture();
        const next = [0, 1, 2].map((axis) =>
          Number(parameter.channel.value?.[axis]) || 0);
        next[Number(input.dataset.axis)] = Number(input.value) || 0;
        parameter.channel.value = next;
        recordValueAtPlayhead(app, parameter, next.slice(), layer);
        repaint(app);
      };
      input.onchange = () => gesture.commit();
    });
    return card;
  }

  if (definition.options?.length) {
    const current = parameter.channel.value?.[0] || 0;
    card.innerHTML = `<div class="mc-fx-selector-row">
      <span class="mc-fx-param-title">${title}</span>
      <select class="mc-fx-select">${definition.options.map((choice) => `
        <option value="${choice.value}" ${choice.value === current ? 'selected' : ''}>${escapeHtml(choice.label)}</option>`).join('')}
      </select>
    </div>`;
    const dropdown = card.querySelector('.mc-fx-select');
    dropdown.onchange = () => {
      snapshotForUndo(app);
      parameter.channel.value = [parseInt(dropdown.value) || 0];
      repaint(app);
      if (definition.options?.some((option) => option.activates?.length)) {
        options.onStructuralChange?.();
      }
    };
    return card;
  }

  const bounds = {
    min: definition.minimum !== undefined ? definition.minimum : 0,
    max: definition.maximum !== undefined ? definition.maximum : definition.percentage ? 1 : definition.degrees ? 360 : 10,
    step: definition.increment !== undefined ? definition.increment : 0.01,
  };
  const numericValue = () => {
    const value = Number(parameter.channel.value?.[0]);
    return Number.isFinite(value) ? value : Number(definition.value) || 0;
  };
  const format = (value) => {
    if (definition.percentage) return `${(value * 100).toFixed(0)}%`;
    if (definition.degrees) return `${value.toFixed(1)}°`;
    if (definition.valueKind === 'int') return `${Math.round(value)}`;
    return value.toFixed(2);
  };

  card.innerHTML = `<div class="mc-ls-row mc-ls-row-spinner" style="margin:0;padding:6px 0;">
    <span class="mc-ls-prop-label">${title}</span>
    <div class="mc-ls-spinner-wrap"><canvas class="mc-ls-spinner-canvas"></canvas></div>
    <div class="mc-ls-prop-value">${format(numericValue())}</div>
  </div>`;
  const readout = card.querySelector('.mc-ls-prop-value');
  const gesture = beginUndoGesture(app);
  createValueSpinner(card.querySelector('.mc-ls-spinner-canvas'), {
    ...bounds,
    getVal: numericValue,
    setVal: (next) => {
      gesture.capture();
      const clamped = Math.max(bounds.min, Math.min(bounds.max, next));
      readout.textContent = format(clamped);
      parameter.channel.value = [clamped];
      recordValueAtPlayhead(app, parameter, [clamped], layer);
      repaint(app);
    },
    onEnd: () => gesture.commit(),
  });
  return card;
}
