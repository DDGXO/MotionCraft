import { sharedRuntimeState as state } from '../state/runtime-shared.js';

export function initRuntimeControlsEngine(ctx) {
  const escapeHtml = (value) => state.escapeHtml(value);
  const log = (message) => state.appendLogMessage(message);
  const markDirty = () => { state.isDirty = true; };
  const byId = (id) => document.getElementById(id);
  const refreshExperimentControls = (...args) => ctx.refreshExperimentControls(...args);

  const engineHintEl = byId('engineHint');
  ctx.engineRowsEl = byId('engineRows');

  const engineSettings = [
    {
      key: 'directVideoEnabled', label: 'Video via GPU texture',
      hint: 'Off = force 2D canvas (fallback)', kind: 'bool', defaultValue: true,
      get: (engine) => engine.directVideoEnabled,
      set: (engine, value) => { engine.directVideoEnabled = value; },
    },
    {
      key: 'force2DSubScene', label: 'Force composition via 2D canvas',
      kind: 'bool', defaultValue: false,
      get: (engine) => engine.force2DSubScene,
      set: (engine, value) => { engine.force2DSubScene = value; },
    },
    {
      key: 'effectsEnabled', label: 'Run shader effects',
      kind: 'bool', defaultValue: true,
      get: (engine) => engine.effectsEnabled,
      set: (engine, value) => { engine.effectsEnabled = value; },
    },
    {
      key: 'overscanMax', label: 'Effect overscan limit',
      hint: '0-2; larger values cost more', kind: 'num',
      min: 0, max: 2, step: 0.05, defaultValue: 0.5,
      get: (engine) => engine.overscanMax,
      set: (engine, value) => { engine.overscanMax = value; },
    },
    {
      key: 'mediaScale', label: 'Scale media global', kind: 'num',
      min: 0.1, max: 4, step: 0.05, defaultValue: 1,
      get: (engine) => engine.mediaScale,
      set: (engine, value) => { engine.mediaScale = value; },
    },
    {
      key: 'videoDriftMs', label: 'Koreksi drift video (ms)', kind: 'num',
      min: 10, max: 2000, step: 10, defaultValue: 300,
      get: (engine) => engine.videoDriftMs,
      set: (engine, value) => { engine.videoDriftMs = value; },
    },
    {
      key: 'targetBudgetMB', label: 'FBO cache limit (MB)', kind: 'num',
      min: 32, max: 1024, step: 16, defaultValue: 192,
      get: (engine) => Math.round((engine.targetBudget || 0) / 1048576),
      set: (engine, value) => { engine.targetBudget = value * 1048576; },
    },
    {
      key: 'forceWebGL1', label: 'Paksa WebGL1 (GLSL ES 1.00)',
      kind: 'bool', storageKey: 'mc.forceWebGL1', defaultValue: false, reload: true,
    },
    {
      key: 'engineAntialias', label: 'Canvas antialiasing',
      kind: 'bool', storageKey: 'mc.engineAntialias', defaultValue: false, reload: true,
    },
    {
      key: 'engineOpaque', label: 'Opaque canvas (no alpha)',
      kind: 'bool', storageKey: 'mc.engineOpaque', defaultValue: false, reload: true,
    },
    {
      key: 'enginePower', label: 'Power preference GPU', kind: 'select',
      storageKey: 'mc.enginePower',
      options: ['high-performance', 'low-power', 'default'],
      defaultValue: 'high-performance', reload: true,
    },
  ];

  function readStoredSetting(setting) {
    try {
      return localStorage.getItem(setting.storageKey);
    } catch {
      return null;
    }
  }

  function writeStoredSetting(setting, value) {
    try {
      localStorage.setItem(setting.storageKey, value);
    } catch {
      return;
    }
  }

  function currentEngineValue(setting) {
    if (setting.storageKey) {
      const stored = readStoredSetting(setting);
      if (stored === null) return setting.defaultValue;
      return setting.kind === 'bool' ? stored === '1' : stored;
    }
    return state.renderEngine ? setting.get(state.renderEngine) : setting.defaultValue;
  }

  function buildSettingRow(setting, idPrefix, labelHtml, inputMode, onChange) {
    const row = document.createElement('label');
    row.className = setting.kind === 'bool' ? 'check' : 'field';

    let control;
    if (setting.kind === 'select') {
      control = document.createElement('select');
      for (const optionValue of setting.options) {
        const option = document.createElement('option');
        option.value = optionValue;
        option.textContent = optionValue;
        control.appendChild(option);
      }
    } else {
      control = document.createElement('input');
      control.type = setting.kind === 'bool' ? 'checkbox' : 'number';
      if (setting.kind === 'num') {
        control.inputMode = inputMode;
        control.min = String(setting.min);
        control.max = String(setting.max);
        control.step = String(setting.step);
      }
    }
    control.id = `${idPrefix}${setting.key}`;

    const caption = document.createElement('span');
    caption.innerHTML = labelHtml;
    if (setting.kind === 'bool') row.appendChild(control);
    row.appendChild(caption);
    if (setting.kind !== 'bool') row.appendChild(control);
    control.addEventListener('change', () => onChange(setting, control));
    return row;
  }

  function clampNumber(value, setting, fallback) {
    const parsed = Number.isFinite(value) ? value : fallback;
    return Math.max(setting.min, Math.min(setting.max, parsed));
  }

  function renderEngineHint() {
    if (!engineHintEl || !state.renderEngine) return;
    const engine = state.renderEngine;
    const parts = [
      `WebGL${engine.webglVersion}`,
      `effect ${engine.effectsEnabled ? 'ON' : 'OFF'}`,
      `video ${engine.directVideoEnabled ? 'GPU texture' : '2D canvas (fallback)'}`,
      `composition ${engine.force2DSubScene ? '2D canvas (fallback)' : 'GPU'}`,
      `overscan ${engine.overscanMax}`,
      `media ${engine.mediaScale}x`,
      `drift ${engine.videoDriftMs}ms`,
      `cache FBO ${Math.round((engine.targetBudget || 0) / 1048576)} MB`,
    ];
    if (engine.exp) parts.push(`EXPERIMENT: ${engine.exp.active.length}`);
    engineHintEl.textContent = parts.join(' - ');
  }

  function applyEngineSetting(setting, control) {
    if (setting.storageKey) {
      const storedValue = setting.kind === 'bool'
        ? (control.checked ? '1' : '0')
        : control.value;
      writeStoredSetting(setting, storedValue);
      const shown = setting.kind === 'bool'
        ? (control.checked ? 'ON' : 'OFF')
        : control.value;
      const suffix = setting.reload ? ' (reload the page to apply)' : '';
      log(`[ENGINE] ${setting.label}: ${shown}${suffix}`);
      return;
    }
    if (!state.renderEngine) return;

    let value = setting.kind === 'bool' ? control.checked : Number(control.value);
    if (setting.kind === 'num') {
      value = clampNumber(value, setting, setting.defaultValue);
      control.value = String(value);
    }
    setting.set(state.renderEngine, value);
    if (setting.key === 'mediaScale' && state.scaleEl) {
      state.scaleEl.value = String(value);
      state.syncRangeFill(state.scaleEl);
    }
    const shown = setting.kind === 'bool' ? (value ? 'ON' : 'OFF') : value;
    log(`[ENGINE] ${setting.label}: ${shown}`);
    renderEngineHint();
    markDirty();
  }

  function buildEngineRows() {
    if (!ctx.engineRowsEl) return;
    ctx.engineRowsEl.innerHTML = '';
    for (const setting of engineSettings) {
      const reloadNote = setting.reload ? ' <small>(reload required)</small>' : '';
      const hint = setting.hint ? `<small>${escapeHtml(setting.hint)}</small>` : '';
      const labelHtml = `<b>${escapeHtml(setting.label)}${reloadNote}</b>${hint}`;
      ctx.engineRowsEl.appendChild(
        buildSettingRow(setting, 'eng-', labelHtml, 'numeric', applyEngineSetting),
      );
    }
  }

  function refreshEngineControls() {
    for (const setting of engineSettings) {
      const control = byId(`eng-${setting.key}`);
      if (!control) continue;
      const value = currentEngineValue(setting);
      if (setting.kind === 'bool') control.checked = Boolean(value);
      else control.value = String(value);
    }
    renderEngineHint();
    refreshExperimentControls();
  }

  byId('engineReset')?.addEventListener('click', () => {
    for (const setting of engineSettings) {
      if (setting.storageKey) {
        const value = setting.kind === 'bool'
          ? (setting.defaultValue ? '1' : '0')
          : setting.defaultValue;
        writeStoredSetting(setting, value);
      } else if (state.renderEngine) {
        setting.set(state.renderEngine, setting.defaultValue);
      }
    }
    refreshEngineControls();
    log('[ENGINE] Renderer configuration reset to defaults.');
    markDirty();
  });

  return {
    buildSettingRow,
    clampNumber,
    renderEngineHint,
    buildEngineRows,
    refreshEngineControls,
  };
}
