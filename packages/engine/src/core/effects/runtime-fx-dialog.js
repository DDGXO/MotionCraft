import { sharedRuntimeState as state } from '../state/runtime-shared.js';
import { parseHexColor } from '../easing/easing.js';

export function initRuntimeFxDialog(ctx) {
  const log = (message) => state.appendLogMessage(message);
  const markDirty = () => { state.isDirty = true; };
  const renderPreview = (...args) => ctx.renderPreview(...args);
  const loadEffectCatalog = (...args) => ctx.loadEffectCatalog(...args);
  const readParamDefinition = (...args) => ctx.readParamDefinition(...args);
  const writeChannelValue = (...args) => ctx.writeChannelValue(...args);
  const addEffectToLayer = (...args) => ctx.addEffectToLayer(...args);

  function effectParamAt(effectIndex, paramIndex) {
    const layer = ctx.dialogLayer;
    const effect = layer && layer.effects && layer.effects[effectIndex];
    const param = effect && effect.params && effect.params[paramIndex];
    return { layer, effect, param };
  }

  function openEffectDialog() {
    const layer = state.currentLayer();
    if (!layer || document.getElementById('mc-fx-back')) return;
    ctx.dialogLayer = layer;

    const backdrop = document.createElement('div');
    backdrop.id = 'mc-fx-back';
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:100004;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px';
    backdrop.innerHTML = '<div class="mc-dialog" style="max-width:560px;min-width:min(92vw,560px)"><h2>Effects — <span id="mc-fx-layer">'
      + (layer.label || layer.id) + '</span></h2>'
      + '<div class="mc-fx-tabs"><button type="button" class="mc-chip on" data-tab="browse">Add Effect</button><button type="button" class="mc-chip" data-tab="set">Active Effects ('
      + (layer.effects ? layer.effects.length : 0) + ')</button></div>'
      + '<div id="mc-fx-browse"><input type="search" id="mc-fx-q" placeholder="Search effects…" style="width:100%;background:var(--card);border:1px solid var(--line2);border-radius:8px;color:var(--text);padding:9px 10px;margin:8px 0"><div id="mc-fx-cats" style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px"></div><div id="mc-fx-list" style="max-height:46vh;overflow:auto"></div></div>'
      + '<div id="mc-fx-set" style="display:none;max-height:52vh;overflow:auto"></div></div>';
    document.body.appendChild(backdrop);

    backdrop.addEventListener('pointerdown', (event) => {
      if (event.target === backdrop) backdrop.remove();
    });

    backdrop.querySelector('.mc-fx-tabs').addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      backdrop.querySelectorAll('.mc-fx-tabs button').forEach((tab) => {
        tab.classList.toggle('on', tab === button);
      });
      const tabName = button.dataset.tab;
      backdrop.querySelector('#mc-fx-browse').style.display = tabName === 'browse' ? '' : 'none';
      backdrop.querySelector('#mc-fx-set').style.display = tabName === 'set' ? '' : 'none';
      if (tabName === 'set') renderActiveEffects();
    });

    const searchInput = backdrop.querySelector('#mc-fx-q');
    searchInput.addEventListener('input', () => renderEffectBrowser(searchInput.value));

    backdrop.querySelector('#mc-fx-list').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-effect-id]');
      if (!button) return;
      const entry = ctx.effectCatalogCache.byId.get(button.dataset.effectId);
      if (!entry) return;
      addEffectToLayer(ctx.dialogLayer, entry).then(() => {
        const activeTab = backdrop.querySelector(".mc-fx-tabs button[data-tab='set']");
        const count = ctx.dialogLayer.effects ? ctx.dialogLayer.effects.length : 0;
        activeTab.textContent = `Active Effects (${count})`;
        renderActiveEffects();
      });
    });

    const activeList = backdrop.querySelector('#mc-fx-set');

    activeList.addEventListener('click', (event) => {
      const removeButton = event.target.closest('button[data-fxrm]');
      if (!removeButton) {
        const toggle = event.target.closest('input[data-fxtg]');
        if (!toggle) return;
        const effectIndex = Number(toggle.dataset.fxtg);
        const currentLayer = ctx.dialogLayer;
        if (currentLayer && currentLayer.effects && currentLayer.effects[effectIndex]) {
          const snapshot = state.sceneSnapshot();
          currentLayer.effects[effectIndex].hidden = !toggle.checked;
          state.pushUndo(snapshot);
          markDirty();
          renderPreview();
        }
        return;
      }

      const effectIndex = Number(removeButton.dataset.fxrm);
      const currentLayer = ctx.dialogLayer;
      if (!currentLayer || !currentLayer.effects) return;
      const snapshot = state.sceneSnapshot();
      currentLayer.effects.splice(effectIndex, 1);
      state.pushUndo(snapshot);
      markDirty();
      log(`[FX] Effect removed from "${currentLayer.label || currentLayer.id}"`);
      try {
        state.renderEngine.renderAt(state.playheadTimeMs);
      } catch {}
      renderActiveEffects();
    });

    activeList.addEventListener('input', (event) => {
      const wrapper = event.target.closest('[data-pi]');
      if (!wrapper) return;
      const [effectIndex, paramIndex] = String(wrapper.dataset.pi).split(':').map(Number);
      const { layer: paramLayer, param } = effectParamAt(effectIndex, paramIndex);
      if (!param) return;
      if (!wrapper.pendingSnapshot) {
        wrapper.pendingSnapshot = state.sceneSnapshot();
      }

      let value;
      if (param.dataType === 'rotation') {
        value = [0, 1, 2].map((axis) =>
          Number(param.channel.value?.[axis]) || 0);
        value[Number(event.target.dataset.axis) || 0] =
          Number(event.target.value) || 0;
      } else if (param.dataType === 'bool') value = event.target.checked ? 1 : 0;
      else if (param.dataType === 'color') value = parseHexColor(String(event.target.value));
      else if (param.dataType === 'int') value = parseInt(event.target.value) || 0;
      else value = Number(event.target.value) || 0;

      writeChannelValue(param.channel, value, Boolean(param.channel.keyframes.length), paramLayer);
      markDirty();
      renderPreview();
      if (param.dataType === 'bool' || param.dataType === 'int') {
        const { effect } = effectParamAt(effectIndex, paramIndex);
        const entry = effect && ctx.effectCatalogCache
          && ctx.effectCatalogCache.byId.get(effect.id);
        const definition = entry && readParamDefinition(entry, param.id);
        if (definition && (definition.activates.length
          || definition.choiceActivates.some((keys) => keys.length))) {
          renderActiveEffects();
        }
      }
    });

    activeList.addEventListener('change', (event) => {
      const wrapper = event.target.closest('[data-pi]');
      if (!wrapper) return;
      if (wrapper.pendingSnapshot) {
        state.pushUndo(wrapper.pendingSnapshot);
        wrapper.pendingSnapshot = null;
      }
      markDirty();
      renderPreview();
    });

    activeList.addEventListener('click', (event) => {
      const curveButton = event.target.closest('button[data-fxcurve]');
      if (curveButton) {
        const [effectIndex, paramIndex] = String(curveButton.dataset.fxcurve).split(':').map(Number);
        const { layer: currentLayer, effect, param } = effectParamAt(effectIndex, paramIndex);
        if (param && param.channel && typeof window.openAnimationCurvePanel === 'function') {
          window.openAnimationCurvePanel({
            layer: currentLayer,
            channel: param.channel,
            title: `${effect.name || effect.id} - ${param.id}`,
          });
        }
        return;
      }

      const keyframeButton = event.target.closest('button[data-fxkf]');
      if (!keyframeButton) return;
      const [effectIndex, paramIndex] = String(keyframeButton.dataset.fxkf).split(':').map(Number);
      const { layer: paramLayer, param } = effectParamAt(effectIndex, paramIndex);
      if (!param) return;
      const snapshot = state.sceneSnapshot();
      writeChannelValue(param.channel, param.channel.value || [0], true, paramLayer);
      state.pushUndo(snapshot);
      markDirty();
      renderPreview();
      renderActiveEffects();
    });

    openEffectBrowser();
  }

  function openEffectBrowser() {
    const list = document.getElementById('mc-fx-list');
    if (!list) return;
    list.innerHTML = '<div class="hint">Preparing effect catalog…</div>';
    loadEffectCatalog().then((catalog) => {
      const categoriesEl = document.getElementById('mc-fx-cats');
      const categories = [...new Set(catalog.list.map((entry) => entry.category))].sort();

      const allButton = document.createElement('button');
      allButton.type = 'button';
      allButton.className = 'mc-chip on';
      allButton.textContent = `All (${catalog.list.length})`;
      allButton.addEventListener('click', () => {
        categoriesEl.querySelectorAll('button').forEach((button) => {
          button.classList.toggle('on', button === allButton);
        });
        renderEffectBrowser('');
      });
      categoriesEl.appendChild(allButton);

      categories.forEach((category) => {
        const count = catalog.list.filter((entry) => entry.category === category).length;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'mc-chip';
        button.dataset.category = category;
        button.textContent = `${category} (${count})`;
        button.addEventListener('click', () => {
          categoriesEl.querySelectorAll('button').forEach((chip) => {
            chip.classList.toggle('on', chip === button);
          });
          renderEffectBrowser(document.getElementById('mc-fx-q').value);
        });
        categoriesEl.appendChild(button);
      });

      renderEffectBrowser('');
    }).catch((error) => {
      list.innerHTML = `<div class="hint">Failed to load catalog: ${error.message}</div>`;
    });
  }

  function renderEffectBrowser(query) {
    const list = document.getElementById('mc-fx-list');
    if (!list || !ctx.effectCatalogCache) return;
    const activeCategory = document.querySelector('#mc-fx-cats .mc-chip.on');
    const category = activeCategory && activeCategory.dataset.category;
    const needle = (query || '').toLowerCase().trim();
    const items = ctx.effectCatalogCache.list.filter((entry) => {
      if (category && entry.category !== category) return false;
      if (!needle) return true;
      return entry.name.toLowerCase().includes(needle)
        || entry.id.toLowerCase().includes(needle);
    });
    list.innerHTML = items.length
      ? items.map((entry) => `<button type="button" class="btn sm" data-effect-id="${entry.id}" style="width:100%;text-align:left;margin-bottom:5px">${entry.name} <span style="opacity:.6;font-size:.68rem">${entry.category}</span></button>`).join('')
      : '<div class="hint">Effect not found</div>';
  }

  function buildParamWidget(param, entry, effectIndex, paramIndex) {
    const channel = param.channel || { value: [0], keyframes: [] };
    param.channel = channel;
    const firstValue = channel.value[0];
    const fieldKey = `${effectIndex}:${paramIndex}`;

    if (param.dataType === 'bool') {
      return `<label class="check"><input type="checkbox" data-pi="${fieldKey}"${firstValue ? ' checked' : ''}><span>active</span></label>`;
    }
    if (param.dataType === 'color') {
      const hex = state.colorChannelToHex(channel.value);
      return `<div class="mc-props-row"><input type="color" data-pi="${fieldKey}" value="${hex}" title="Color"></div>`;
    }
    if (param.dataType === 'rotation') {
      return ['X', 'Y', 'Z'].map((axisLabel, axis) =>
        `<label>${axisLabel} <input type="number" data-pi="${fieldKey}" data-axis="${axis}" step="1" min="-360" max="360" value="${Number(channel.value[axis]) || 0}" style="width:64px"></label>`).join('');
    }
    if (param.dataType === 'int') {
      const definition = readParamDefinition(entry, param.id);
      if (definition && definition.choices && definition.choices.length) {
        const options = definition.choices.map((choice, choiceIndex) => {
          const selected = Math.round(Number(channel.value[0])) === choiceIndex ? ' selected' : '';
          return `<option value="${choiceIndex}"${selected}>${choice}</option>`;
        }).join('');
        return `<select data-pi="${fieldKey}">${options}</select>`;
      }
      return `<input type="number" data-pi="${fieldKey}" step="1" value="${Number(channel.value[0])}">`;
    }

    const definition = readParamDefinition(entry, param.id) || {};
    const step = definition.step || 0.01;
    const current = Number(channel.value[0]);
    return `<input type="range" data-pi="${fieldKey}" min="${definition.min}" max="${definition.max}" step="${step}" value="${current}"> <b data-v="${fieldKey}">${current.toFixed(2)}</b>`;
  }

  function renderActiveEffects() {
    const box = document.getElementById('mc-fx-set');
    const layer = ctx.dialogLayer;
    if (!box || !layer) return;
    box.innerHTML = '';

    (layer.effects || []).forEach((effect, effectIndex) => {
      const entry = ctx.effectCatalogCache && ctx.effectCatalogCache.byId.get(effect.id);
      const row = document.createElement('div');
      row.style.cssText = 'border:1px solid var(--line2);border-radius:10px;padding:8px;margin-bottom:8px';
      const title = entry ? entry.name : effect.shortId || effect.id;
      const checked = effect.hidden === true || effect.hidden === 'true' ? '' : ' checked';
      row.innerHTML = `<div class="mc-props-row" style="justify-content:space-between"><span style="font-weight:600;font-size:.82rem">${title}</span><span class="mc-props-row"><label class="check"><input type="checkbox" data-fxtg="${effectIndex}"${checked}><span>on</span></label><button type="button" class="btn sm" data-fxrm="${effectIndex}">✕ Delete</button></span></div>`;

      const activated = new Set();
      for (const param of effect.params || []) {
        const definition = entry && readParamDefinition(entry, param.id);
        if (!definition) continue;
        const value = param.channel?.value?.[0];
        if (param.dataType === 'bool' && value) {
          for (const key of definition.activates) activated.add(key);
        }
        const choiceKeys = definition.choiceActivates[Math.round(Number(value)) || 0] || [];
        for (const key of choiceKeys) activated.add(key);
      }

      (effect.params || []).forEach((param, paramIndex) => {
        if (param.dataType === 'texture') return;
        const paramRow = document.createElement('div');
        paramRow.className = 'mc-props-row';
        paramRow.style.cssText = 'margin-top:6px;gap:6px';
        const definition = entry && readParamDefinition(entry, param.id);
        if (definition && definition.initiallyEnabled === false
          && !activated.has(param.id)) {
          paramRow.style.opacity = '0.45';
          paramRow.style.pointerEvents = 'none';
          paramRow.setAttribute('aria-disabled', 'true');
        }
        const hasCurve = param.channel && param.channel.keyframes && param.channel.keyframes.length >= 2;
        const keyframeStyle = param.channel.keyframes && param.channel.keyframes.length
          ? 'style="height:26px;border-color:var(--accent)"'
          : '';
        const curveButton = hasCurve
          ? `<button type="button" class="btn sm icon" style="height:26px;padding:0 6px;margin-left:2px" data-fxcurve="${effectIndex}:${paramIndex}" title="Easing Curve Animation"><img src="./icons/icon-028.svg" style="width:14px;height:14px;filter:brightness(0) invert(1);"></button>`
          : '';
        paramRow.innerHTML = `<span style="font-size:.72rem;min-width:80px;color:var(--muted)">${param.id}</span>`
          + buildParamWidget(param, entry, effectIndex, paramIndex)
          + `<button type="button" class="btn sm icon" style="height:26px;padding:0 6px" data-fxkf="${effectIndex}:${paramIndex}" title="Add keyframe" ${keyframeStyle}>◇</button>`
          + curveButton;
        if (!paramRow.querySelector('[data-v]')) {
          paramRow.addEventListener('input', (event) => {
            const valueLabel = paramRow.querySelector(`[data-v="${effectIndex}:${paramIndex}"]`);
            if (valueLabel) valueLabel.textContent = Number(event.target.value).toFixed(2);
          });
        }
        row.appendChild(paramRow);
      });

      box.appendChild(row);
    });

    if (!layer.effects || !layer.effects.length) {
      box.innerHTML = '<div class="hint">No effects yet. Open the Add Effect tab.</div>';
    }
  }

  const elementBar = document.getElementById('mc-elembar');
  if (elementBar) {
    const effectButton = [...document.querySelectorAll('#mc-elembar button')]
      .find((button) => button.dataset.role === 'Effects');
    if (effectButton) {
      effectButton.disabled = false;
      effectButton.title = 'Effects browser';
      effectButton.onclick = openEffectDialog;
    }
  }

  return { openEffectDialog };
}
