import { sharedRuntimeState as state } from '../state/runtime-shared.js';
import { effectThumbnail } from '../../catalog/effects/effect-artwork.js';

export function initRuntimeEffectsPicker(ctx) {
  const escapeHtml = (value) => state.escapeHtml(value);
  const log = (message) => state.appendLogMessage(message);
  const markDirty = () => { state.isDirty = true; };
  const fetchEffectDefinition = (...args) => ctx.fetchEffectDefinition(...args);
  const inspectLayerDetails = (...args) => ctx.inspectLayerDetails(...args);

  function collectEffectIds(scene, into = new Set()) {
    for (const layer of scene.layers || []) {
      for (const effect of layer.effects || []) into.add(effect.id);
      if (layer.children?.length) collectEffectIds({ layers: layer.children }, into);
      if (layer.scene) collectEffectIds(layer.scene, into);
    }
    return into;
  }

  function collectShapeIds(scene, into = new Set()) {
    for (const layer of scene.layers || []) {
      if (layer.shapeType && layer.shapeType.startsWith('motioncraft.shape.')) into.add(layer.shapeType);
      if (layer.children?.length) collectShapeIds({ layers: layer.children }, into);
      if (layer.scene) collectShapeIds(layer.scene, into);
    }
    return into;
  }

  async function loadEffectIndexForPicker() {
    if (state.effectIndexPromise) {
      try {
        const index = await state.effectIndexPromise;
        if (index) return index;
      } catch {}
    }
    try {
      return await (await fetch('./effect-index.json')).json();
    } catch {
      return null;
    }
  }

  // Thumbnails are generated in code from each effect identity and
  // category, so the picker only reads the catalog for the category
  // of each effect and never loads a bundled image asset.
  async function loadEffectThumbnails() {
    try {
      const catalog = await (await fetch('./effects-catalog.json')).json();
      const thumbnails = new Map();
      for (const effect of Array.isArray(catalog) ? catalog : []) {
        if (!effect || (!effect.id && !effect.file)) continue;
        const thumbnail = effectThumbnail(effect);
        if (effect.id) thumbnails.set(effect.id, thumbnail);
        if (effect.file) thumbnails.set(effect.file, thumbnail);
      }
      return thumbnails;
    } catch {
      return new Map();
    }
  }

  function buildEffectPickerCard(effectId, fileName, thumbnail, layer, layerIndex, timeOffsetMs, closePicker) {
    const card = document.createElement('div');
    card.style.cssText = 'background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.08);border-radius:8px;padding:8px;display:flex;flex-direction:column;align-items:center;cursor:pointer;text-align:center;transition:background 0.15s;';
    card.onmouseenter = () => { card.style.background = 'rgba(255,255,255,0.12)'; };
    card.onmouseleave = () => { card.style.background = 'rgba(255,255,255,0.05)'; };

    const image = document.createElement('img');
    image.style.cssText = 'width:64px;height:64px;object-fit:cover;border-radius:6px;background:#000;margin-bottom:6px;';
    image.src = thumbnail || effectThumbnail({ id: effectId, file: fileName });
    image.onerror = () => { image.style.display = 'none'; };

    const caption = document.createElement('span');
    caption.style.cssText = 'font-size:11px;color:#ddd;line-height:1.2;word-break:break-word;';
    caption.textContent = effectId.split('.').pop();
    card.appendChild(image);
    card.appendChild(caption);

    card.onclick = async () => {
      closePicker();
      state.startBusyTask('fx', `Adding effect ${effectId}…`);
      try {
        const snapshot = state.sceneSnapshot ? state.sceneSnapshot() : null;
        if (!layer.effects) layer.effects = [];
        layer.effects.push({
          id: effectId,
          params: [],
          hidden: false,
          disabled: false,
        });
        const neededIds = collectEffectIds(state.activeScene, new Set());
        await state.renderEngine.loadEffectLibrary(
          [...neededIds],
          (id) => fetchEffectDefinition(id),
        );
        const definition = state.renderEngine.programs.get(effectId)?.definition;
        if (definition && definition.name) {
          ctx.effectDefinitionCache.set(effectId, definition);
        }
        if (snapshot && state.pushUndo) state.pushUndo(snapshot);
        markDirty();
        log(`[FX] Effect "${effectId}" added to layer "${layer.label || layer.id}".`);
        inspectLayerDetails(layer, layerIndex, timeOffsetMs);
      } catch (error) {
        log(`[FX] Failed to add effect: ${error.message}`);
        state.showBusyError(`Failed to add effect: ${error.message}`);
      } finally {
        state.finishBusyTask('fx');
      }
    };
    return card;
  }

  async function openAddEffectModal(layer, layerIndex, timeOffsetMs) {
    const [effectIndex, thumbnails] = await Promise.all([
      loadEffectIndexForPicker(),
      loadEffectThumbnails(),
    ]);
    if (!effectIndex) {
      log('[FX PICKER] Failed to load effect-index.json');
      return;
    }

    const backdrop = document.createElement('div');
    backdrop.className = 'lightbox-bg';
    backdrop.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.8);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';

    const dialog = document.createElement('div');
    dialog.style.cssText = 'background:#1a1d24;border-radius:12px;width:100%;max-width:540px;max-height:80vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,0.5);border:1px solid rgba(255,255,255,0.1);';

    const header = document.createElement('div');
    header.style.cssText = 'padding:14px 16px;border-bottom:1px solid rgba(255,255,255,0.1);display:flex;justify-content:space-between;align-items:center;';
    header.innerHTML = `<strong style="font-size:16px;color:#fff;">Add Effect to ${escapeHtml(layer.label || layer.id)}</strong><button type="button" class="btn sm" style="min-width:32px;">✕</button>`;
    header.querySelector('button').onclick = () => backdrop.remove();

    const grid = document.createElement('div');
    grid.style.cssText = 'padding:12px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px;flex:1;';
    for (const [effectId, fileName] of Object.entries(effectIndex)) {
      grid.appendChild(buildEffectPickerCard(
        effectId,
        fileName,
        thumbnails.get(effectId) || thumbnails.get(fileName) || null,
        layer,
        layerIndex,
        timeOffsetMs,
        () => backdrop.remove(),
      ));
    }

    dialog.appendChild(header);
    dialog.appendChild(grid);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
  }

  return { collectEffectIds, collectShapeIds, openAddEffectModal };
}
