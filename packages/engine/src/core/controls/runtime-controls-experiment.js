import { sharedRuntimeState as state } from '../state/runtime-shared.js';
import { EFFECT_CATEGORY_IDS, saveExpConfig, compileExpProfile, DEFAULT_EXP_CONFIG, EXP_CONFIG_FIELDS, EXP_CONFIG_PRESETS } from '../geometry/geometry.js';

export function initRuntimeControlsExperiment(ctx) {
  const escapeHtml = (value) => state.escapeHtml(value);
  const log = (message) => state.appendLogMessage(message);
  const markDirty = () => { state.isDirty = true; };
  const byId = (id) => document.getElementById(id);
  const buildSettingRow = (...args) => ctx.buildSettingRow(...args);
  const clampNumber = (...args) => ctx.clampNumber(...args);
  const renderEngineHint = (...args) => ctx.renderEngineHint(...args);
  const buildEngineRows = (...args) => ctx.buildEngineRows(...args);

  const experimentRowsEl = byId('expRows');
  const experimentCategoriesEl = byId('expCats');
  const experimentHintEl = byId('expHint');
  const experimentEnabledEl = byId('exp-enabled');
  const fidelityLabels = {
    identical: 'identik',
    edges: 'differs at the edges',
    visible: 'changes the view',
  };

  function applyExperimentConfig() {
    saveExpConfig(state.experimentConfig);
    if (state.renderEngine) {
      state.renderEngine.setExperimental(compileExpProfile(state.experimentConfig));
    }
    markDirty();
    renderExperimentHint();
    renderEngineHint();
  }

  function renderExperimentHint() {
    if (!experimentHintEl) return;
    const experiment = state.renderEngine && state.renderEngine.exp;
    experimentHintEl.textContent = experiment
      ? `EXPERIMENT ACTIVE: ${experiment.active.join(' | ')} - effect skipped: ${state.renderEngine.frameStats ? state.renderEngine.frameStats.skipped : 0}`
      : 'Experiment mati (perilaku normal)';
  }

  function applyExperimentField(field, control) {
    if (field.kind === 'bool') {
      state.experimentConfig[field.key] = control.checked;
    } else if (field.kind === 'num') {
      const value = clampNumber(
        Number(control.value),
        field,
        DEFAULT_EXP_CONFIG[field.key],
      );
      control.value = String(value);
      state.experimentConfig[field.key] = value;
    } else {
      state.experimentConfig[field.key] = control.value;
    }
    applyExperimentConfig();
  }

  function buildExperimentRows() {
    if (!experimentRowsEl) return;
    experimentRowsEl.innerHTML = '';
    for (const field of EXP_CONFIG_FIELDS) {
      const fidelity = fidelityLabels[field.fidelity] || field.fidelity;
      const hint = field.hint ? `<small>${escapeHtml(field.hint)}</small>` : '';
      const labelHtml = `<b>${escapeHtml(field.label)} <small>[${escapeHtml(fidelity)}]</small></b>${hint}`;
      experimentRowsEl.appendChild(
        buildSettingRow(field, 'exp-', labelHtml, 'decimal', applyExperimentField),
      );
    }
  }

  function countProgramsByCategory() {
    const counts = {};
    if (state.renderEngine && state.renderEngine.programs) {
      for (const program of state.renderEngine.programs.values()) {
        const category = (program.definition && program.definition.category) || 'utility';
        counts[category] = (counts[category] || 0) + 1;
      }
    }
    return counts;
  }

  function buildExperimentCategories() {
    if (!experimentCategoriesEl) return;
    const counts = countProgramsByCategory();
    experimentCategoriesEl.innerHTML = '';
    for (const category of EFFECT_CATEGORY_IDS) {
      const row = document.createElement('label');
      row.className = 'check';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.id = `exp-cat-${category}`;
      checkbox.checked = state.experimentConfig.categorySet.includes(category);
      checkbox.addEventListener('change', () => {
        const selected = new Set(state.experimentConfig.categorySet);
        if (checkbox.checked) selected.add(category);
        else selected.delete(category);
        state.experimentConfig.categorySet = [...selected];
        applyExperimentConfig();
      });
      const caption = document.createElement('span');
      const note = category === 'matte' || category === 'opacity'
        ? ' <small>(changes composition)</small>'
        : '';
      caption.innerHTML = `<b>${escapeHtml(category)} (${counts[category] || 0})</b>${note}`;
      row.appendChild(checkbox);
      row.appendChild(caption);
      experimentCategoriesEl.appendChild(row);
    }
  }

  function refreshExperimentControls() {
    if (experimentEnabledEl) {
      experimentEnabledEl.checked = Boolean(state.experimentConfig.enabled);
    }
    for (const field of EXP_CONFIG_FIELDS) {
      const control = byId(`exp-${field.key}`);
      if (!control) continue;
      if (field.kind === 'bool') {
        control.checked = Boolean(state.experimentConfig[field.key]);
      } else {
        control.value = String(state.experimentConfig[field.key]);
      }
    }
    buildExperimentCategories();
    renderExperimentHint();
  }

  experimentEnabledEl?.addEventListener('change', () => {
    state.experimentConfig.enabled = experimentEnabledEl.checked;
    applyExperimentConfig();
  });

  const experimentPresets = [
    ['expPresetSafe', 'safe'],
    ['expPresetFast', 'fast'],
    ['expPresetExtreme', 'extreme'],
    ['expPresetProfile', 'profile'],
  ];
  for (const [buttonId, presetName] of experimentPresets) {
    byId(buttonId)?.addEventListener('click', () => {
      const preset = EXP_CONFIG_PRESETS[presetName];
      state.experimentConfig = {
        ...DEFAULT_EXP_CONFIG,
        ...preset,
        categorySet: [...(preset.categorySet || [])],
        enabled: true,
      };
      refreshExperimentControls();
      applyExperimentConfig();
      log(`[EXP] Preset ${presetName} applied.`);
    });
  }

  byId('expReset')?.addEventListener('click', () => {
    state.experimentConfig = { ...DEFAULT_EXP_CONFIG, categorySet: [] };
    refreshExperimentControls();
    applyExperimentConfig();
    log('[EXP] Experiment reset (mati).');
  });
  byId('expProfReset')?.addEventListener('click', () => {
    if (state.renderEngine) state.renderEngine.resetProfile();
    log('[EXP] Profile reset.');
  });
  byId('expProfCopy')?.addEventListener('click', async () => {
    const summary = state.renderEngine ? state.renderEngine.profileSummary() : null;
    if (!summary) {
      log('[EXP] No profile yet: enable the Profiler, then play/export a few frames.');
      return;
    }
    const text = JSON.stringify(summary, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      log('[EXP] Profile copied to clipboard.');
    } catch {
      log(`[EXP] Clipboard rejected, profile:\n${text}`);
    }
  });

  buildEngineRows();
  buildExperimentRows();
  refreshExperimentControls();
  state.bindTimelineControls();
  document.addEventListener('input', (event) => {
    if (event.target && event.target.type === 'range') {
      state.syncRangeFill(event.target);
    }
  });
  document.querySelectorAll('input[type=range]').forEach(state.syncRangeFill);

  return { refreshExperimentControls };
}
