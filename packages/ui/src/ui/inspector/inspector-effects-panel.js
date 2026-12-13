import { callUiAction } from '../shared/ui-store.js';
import { escapeHtml } from '../shared/dom-formatting.js';
import { loadEffectCatalog } from '../../catalog/effects/effects-catalog.js';
import {
  appState,
  playheadSeconds,
  layerLocalSeconds,
  isEffectOff,
  repaint,
  snapshotForUndo,
  ensureEffectLoaded,
} from './inspector-effects-model.js';
import { parameterCard } from './inspector-effects-parameter.js';

// Which effect inspector is open, so a panel re-render after undo/redo
// (which swaps in cloned layer/effect objects) lands back on the same
// effect instead of dropping to the list. Cleared by Back and Delete.
let openInspector = null;

// Undo/redo clones every layer; follow the restored object so the open
// inspector survives, while a genuinely different selected layer (even
// one sharing an id) does not inherit it.
window.addEventListener('mc-scene-restored', (event) => {
  const layer = event.detail?.layer;
  if (openInspector && layer && layer.id === openInspector.layerId) {
    openInspector.layer = layer;
  }
});

// Human title from the definition; imported effects often carry their
// raw identifier in name, which must never reach the panel.
export function effectTitle(effect, catalog = []) {
  const definition = effect._meta || catalog.find((entry) => entry.id === effect.id);
  if (definition?.name) return definition.name;
  const raw = effect.name && effect.name !== effect.id ? effect.name : effect.id || '';
  const segment = String(raw).split('.').pop() || 'Effect';
  return segment.replace(/[-_]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export async function renderEffects(host, layer, selectedEffect = null) {
  const app = appState();
  layer.effects = layer.effects || [];
  if (!selectedEffect && openInspector && openInspector.layer === layer) {
    selectedEffect = layer.effects[openInspector.index]
      || layer.effects.find((effect) => effect.id === openInspector.effectId)
      || null;
    if (!selectedEffect) openInspector = null;
  }
  if (selectedEffect) {
    renderEffectInspector(host, layer, selectedEffect);
    return;
  }

  const catalog = await loadEffectCatalog();

  host.innerHTML = `<div style="display:flex;flex-direction:column;gap:12px;">
    <button id="mc-btn-add-fx" class="mc-btn-add-fx">
      <img src="./icons/icon-009.svg" style="width:18px;height:18px;filter:brightness(0) invert(1);" alt="+">
      <span>ADD EFFECT</span>
    </button>
    <div id="mc-fx-list-container" class="mc-fx-list"></div>
  </div>`;

  const list = host.querySelector('#mc-fx-list-container');
  if (!layer.effects.length) {
    list.innerHTML = '<div style="text-align:center;color:#8c93a7;padding:24px 16px;font-size:12px;">No effects added to this layer yet</div>';
  }

  layer.effects.forEach((effect, index) => {
    const row = document.createElement('div');
    row.className = 'mc-fx-item';
    row.style.cursor = 'pointer';
    row.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;flex:1;overflow:hidden;">
        <button class="mc-fx-toggle" style="background:transparent;border:0;cursor:pointer;padding:4px;display:flex;align-items:center;">
          <img src="./icons/icon-168.svg" style="width:18px;height:18px;filter:brightness(0) invert(${isEffectOff(effect) ? '0.4' : '1'});">
        </button>
        <div style="display:flex;flex-direction:column;gap:2px;overflow:hidden;">
          <span class="mc-fx-name" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(effectTitle(effect, catalog))}</span>
          <span style="font-size:10px;color:#8c93a7;">${(effect.params || []).length} parameters</span>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <button class="mc-fx-del" data-idx="${index}" style="background:transparent;border:0;cursor:pointer;padding:4px;">
          <img src="./icons/icon-049.svg" alt="Delete">
        </button>
      </div>`;

    row.querySelector('.mc-fx-toggle').addEventListener('click', (event) => {
      event.stopPropagation();
      snapshotForUndo(app);
      const nextOff = !isEffectOff(effect);
      effect.disabled = nextOff;
      effect.hidden = nextOff;
      renderEffects(host, layer);
      repaint(app);
    });
    row.querySelector('.mc-fx-del').addEventListener('click', (event) => {
      event.stopPropagation();
      snapshotForUndo(app);
      layer.effects.splice(index, 1);
      renderEffects(host, layer);
      repaint(app);
    });
    row.addEventListener('click', () => renderEffects(host, layer, effect));
    list.appendChild(row);
  });

  host.querySelector('#mc-btn-add-fx').addEventListener('click', () => {
    callUiAction('openMobileEffectPicker', layer, (created) => renderEffects(host, layer, created));
  });
}

export async function renderEffectInspector(host, layer, effect) {
  openInspector = {
    layer,
    layerId: layer.id,
    effectId: effect.id,
    index: (layer.effects || []).indexOf(effect),
  };
  const app = appState();
  const catalog = await loadEffectCatalog();
  const definition = effect._meta || catalog.find((entry) => entry.id === effect.id) || {
    id: effect.id,
    name: effect.name || effect.id.split('.').pop(),
    settings: [],
  };
  await ensureEffectLoaded(app, effect.id);

  const seconds = playheadSeconds(app);
  const localSeconds = layerLocalSeconds(app, layer);
  const markedHere = (effect.params || []).some((parameter) =>
    parameter.channel?.keyframes?.some((frame) => Math.abs(Number(frame.timeSec) - localSeconds) < 0.002));

  host.innerHTML = `<div class="mc-fx-inspector">
    <div class="mc-fx-inspector-header">
      <button id="mc-fx-insp-back" class="mc-fx-inspector-back">
        <span>←</span><span>${escapeHtml(effectTitle(effect, catalog))}</span>
      </button>
      <div class="mc-fx-inspector-actions">
        <button id="mc-fx-insp-toggle" class="mc-fx-inspector-btn" title="Toggle Effect">
          <img src="./icons/icon-168.svg" style="filter:brightness(0) invert(${isEffectOff(effect) ? '0.4' : '1'});">
        </button>
        <button id="mc-fx-insp-delete" class="mc-fx-inspector-btn" title="Delete Effect">
          <img src="./icons/icon-049.svg" alt="Delete">
        </button>
      </div>
    </div>
    <div class="mc-fx-kf-toolbar">
      <div style="font-size:11px;font-weight:600;color:#8c93a7;">Playhead: <span style="color:#fff;">${seconds.toFixed(2)}s</span></div>
      <button id="mc-fx-insp-kf-btn" class="mc-fx-kf-btn ${markedHere ? 'active' : ''}">
        <span>${markedHere ? '◆− Delete Keyframe' : '◆+ Add Keyframe'}</span>
      </button>
    </div>
    <div id="mc-fx-params-box" class="mc-fx-param-list"></div>
  </div>`;

  host.querySelector('#mc-fx-insp-back').onclick = () => {
    openInspector = null;
    renderEffects(host, layer, null);
  };
  host.querySelector('#mc-fx-insp-toggle').onclick = () => {
    snapshotForUndo(app);
    const nextOff = !isEffectOff(effect);
    effect.disabled = nextOff;
    effect.hidden = nextOff;
    repaint(app);
    renderEffectInspector(host, layer, effect);
  };
  host.querySelector('#mc-fx-insp-delete').onclick = () => {
    const index = layer.effects.indexOf(effect);
    if (index >= 0) snapshotForUndo(app);
    if (index >= 0) layer.effects.splice(index, 1);
    openInspector = null;
    repaint(app);
    renderEffects(host, layer, null);
  };
  host.querySelector('#mc-fx-insp-kf-btn').onclick = () => {
    snapshotForUndo(app);
    const at = layerLocalSeconds(app, layer);
    for (const parameter of effect.params || []) {
      if (!parameter.channel) continue;
      parameter.channel.keyframes = parameter.channel.keyframes || [];
      const frames = parameter.channel.keyframes;
      const found = frames.findIndex((frame) => Math.abs(Number(frame.timeSec) - at) < 0.002);
      if (found >= 0) frames.splice(found, 1);
      else {
        frames.push({ timeSec: at, value: parameter.channel.value.slice(), easing: null, easingCurve: null });
        frames.sort((left, right) => left.timeSec - right.timeSec);
      }
    }
    repaint(app);
    renderEffectInspector(host, layer, effect);
  };

  const box = host.querySelector('#mc-fx-params-box');
  const definitions = definition.settings || [];
  if (!definitions.length && !effect.params?.length) {
    box.innerHTML = '<div style="text-align:center;color:#8c93a7;padding:16px;font-size:12px;">This effect has no editable parameters</div>';
    return;
  }

  effect.params = effect.params || [];
  const activated = new Set();
  for (const parameterDefinition of definitions) {
    const parameter = effect.params.find((entry) => entry.id === parameterDefinition.key);
    const value = parameter?.channel?.value?.[0];
    if (parameterDefinition.kind === 'toggle' && value) {
      for (const key of parameterDefinition.activates || []) activated.add(key);
    }
    const choice = parameterDefinition.options?.find((option) => option.value === value);
    for (const key of choice?.activates || []) activated.add(key);
  }
  const refresh = () => renderEffectInspector(host, layer, effect);
  for (const parameterDefinition of definitions) {
    const enabled = parameterDefinition.initiallyEnabled !== false
      || activated.has(parameterDefinition.key);
    box.appendChild(parameterCard(app, effect, parameterDefinition, layer, {
      enabled,
      onStructuralChange: refresh,
    }));
  }
}
