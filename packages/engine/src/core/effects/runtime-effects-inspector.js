import { sharedRuntimeState as state } from '../state/runtime-shared.js';

export function initRuntimeEffectsInspector(ctx) {
  const escapeHtml = (value) => state.escapeHtml(value);
  const log = (message) => state.appendLogMessage(message);
  const markDirty = () => { state.isDirty = true; };
  const openAddEffectModal = (...args) => ctx.openAddEffectModal(...args);

  function effectIsOff(effect) {
    return Boolean(effect && (effect.disabled || effect.hidden === true || effect.hidden === 'true'));
  }

  function refreshLiveInspectorText() {
    for (const binding of state.liveInspectorBindings) {
      const text = binding.text();
      if (text && binding.element.textContent !== text) binding.element.textContent = text;
    }
  }

  function describeLayer(layer, layerIndex, timeOffsetMs) {
    const view = state.currentSceneContext();
    const sceneDurationMs = view.scene && view.scene.durationMs
      ? view.scene.durationMs
      : state.activeScene.durationMs || 1;
    const startMs = layer.startMs || 0;
    const endMs = layer.endMs || sceneDurationMs;
    const fillUri = layer.fillVideoRef || layer.fillImageRef || '';
    const mediaEntry = fillUri
      ? state.lookupMedia(state.mediaChoiceByUri.get(fillUri) || fillUri)
      : null;
    const mediaName = fillUri
      ? (state.mediaChoiceByUri.get(fillUri) || (mediaEntry && mediaEntry.name) || '')
      : '';
    const localTimes = timeOffsetMs > 0 || state.groupStack.length > 0;
    const localSuffix = localTimes ? ' (lokal)' : '';
    const groupSuffix = state.groupStack.length ? ` (scene ${state.groupStack.length})` : '';

    const rows = [
      ['Order', `${layerIndex + 1} from ${view.layers.length}${groupSuffix}`],
      ['Type', layer.tag || '-'],
      ['Fill', layer.fillKind || '-'],
      ['Start', `${(startMs / 1000).toFixed(2)}s${localSuffix}`],
      ['End', `${(endMs / 1000).toFixed(2)}s${localSuffix}`],
      ['Duration', `${((endMs - startMs) / 1000).toFixed(2)}s`],
      ['Blend', layer.blendMode && layer.blendMode !== 'normal' ? layer.blendMode : 'normal'],
    ];
    if (layer.shapeType && layer.shapeType !== 'motioncraft.shape.rectangle') {
      rows.push(['Shape', layer.shapeType]);
    }
    if (layer.tag === 'text') {
      rows.push(['Text', (layer.textContent || '').slice(0, 140) || '-']);
    }
    if (layer.trimStartMs || layer.trimEndMs) {
      rows.push(['Source Trim', `${(layer.trimStartMs || 0) / 1000}s - ${(layer.trimEndMs || 0) / 1000}s`]);
    }
    if (fillUri) {
      rows.push([layer.fillVideoRef ? 'Video' : 'Image', mediaName || fillUri]);
    }
    if (layer.fillAudio) rows.push(['Audio', layer.fillAudio]);
    if (layer.tag === 'audio') {
      const sourceName = (layer.src || '')
        .replace(/^content:\/\/.*\//, '')
        .replace(/^mc:/, 'mc:')
        .slice(0, 60);
      rows.push(['Audio Source', sourceName || '-']);
      if (layer.trimStartMs || layer.trimEndMs) {
        rows.push(['Potong audio', `${(layer.trimStartMs || 0) / 1000}s → ${(layer.trimEndMs || 0) / 1000}s`]);
      }
    }

    let customFontName = null;
    let customFontLoaded = false;
    if (layer.tag === 'text') {
      const fontValue = layer.font || '';
      if (fontValue.includes('imported?name=')) {
        const match = fontValue.match(/name=([^&]+)/);
        if (match) {
          customFontName = decodeURIComponent(match[1]).replace(/\.[^/.]+$/, '');
          const fonts = state.renderEngine && state.renderEngine.customFonts;
          customFontLoaded = Boolean(fonts
            && (fonts.has(customFontName) || fonts.has(match[1])));
          rows.push([
            'Font',
            `"${customFontName}" ${customFontLoaded ? '(Custom font active)' : '(custom font — needs import)'}`,
          ]);
        }
      } else if (fontValue) {
        rows.push(['Font', fontValue]);
      }
    }

    return {
      view,
      startMs,
      endMs,
      fillUri,
      mediaName,
      rows,
      customFontName,
      customFontLoaded,
    };
  }

  function inspectLayerDetails(layer, layerIndex, timeOffsetMs = 0) {
    const panel = document.getElementById('layer-info');
    if (!panel || !state.activeScene) return;
    state.liveInspectorBindings = [];
    state.inspectedLayer = layer;
    state.inspectedLayerIndex = layerIndex;

    const info = describeLayer(layer, layerIndex, timeOffsetMs);
    const previewStyle = state.colorForLayer(layer);
    const hidden = state.isLayerHidden(layer);
    const effectSummaries = state.collectLayerEffectSummaries(layer);
    const advanced = state.isDebugInspectorEnabled();

    const groupHtml = state.isGroupLayer(layer)
      ? `<div class="li-group"><div class="li-group-head"><span>Group Contents</span><b>${layer.scene.layers.length} layer</b></div></div>`
      : '';

    const effectsHtml = effectSummaries.length
      ? `<div class="li-fx">${effectSummaries.map((summary, effectIndex) => `
              <div class="li-fx-item" data-fx-idx="${effectIndex}">
                <div class="li-fx-name">
                  <label class="check" style="margin:0;font-size:inherit;display:inline-flex;align-items:center;gap:4px">
                    <input type="checkbox" class="fx-toggle-cb" data-fx-i="${effectIndex}" ${effectIsOff(layer.effects[effectIndex]) ? '' : 'checked'}>
                    <span>${escapeHtml(summary.name)}</span>
                  </label>
                  <span class="li-fx-state" data-state="${effectIndex}"></span>
                </div>
                ${summary.params.length
                  ? `<div class="li-fx-params">${summary.params.map((param, paramIndex) => `<span data-pi="${effectIndex}:${paramIndex}"></span>`).join(' · ')}</div>`
                  : ''}
              </div>`).join('')}</div>`
      : '';

    const fontButton = info.customFontName
      ? `<button type="button" class="btn sm primary" data-act="uploadFont" data-font="${escapeHtml(info.customFontName)}">${info.customFontLoaded ? 'Replace Font' : 'Import Font (.ttf/.otf)'}</button>`
      : '';

    panel.innerHTML = `
        <div class="li-head"><span class="li-dot" style="background:${previewStyle.bg}"></span><strong>${escapeHtml(layer.label || layer.id || 'Layer')}</strong></div>
        <div class="li-thumb"></div>
        <table class="li-table">${info.rows.map(([label, value]) => `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`).join('')}</table>
        ${groupHtml}
        ${effectsHtml}
        <div class="li-actions">
            ${advanced ? '<button type="button" class="btn sm primary" data-act="addFx">+ Add Effect</button>' : ''}
            <button type="button" class="btn sm" data-act="seek">To start layer</button>
            <button type="button" class="btn sm" data-act="toggle">${hidden ? 'Show layer' : 'Hide layer'}</button>
            ${info.fillUri ? '<button type="button" class="btn sm" data-act="replaceMedia">Replace media</button>' : ''}
            ${advanced ? '<button type="button" class="btn sm" data-act="viewLayer">View layer</button>' : ''}
            ${fontButton}
            ${state.isGroupLayer(layer) ? '<button type="button" class="btn sm" data-act="open">Open group</button>' : ''}
        </div>`;

    const action = (name) => panel.querySelector(`[data-act="${name}"]`);

    const addEffectButton = action('addFx');
    if (addEffectButton) {
      addEffectButton.addEventListener('click', () => {
        openAddEffectModal(layer, layerIndex, timeOffsetMs);
      });
    }

    const thumbnailSlot = panel.querySelector('.li-thumb');
    if (info.mediaName) {
      thumbnailSlot.appendChild(state.createMediaThumbnail(info.mediaName, 'thumb lg'));
    } else {
      thumbnailSlot.remove();
    }

    action('seek').addEventListener('click', () => {
      state.seekTo(timeOffsetMs + info.startMs);
    });
    action('toggle').addEventListener('click', () => state.toggleLayerVisibility(layer));

    const openButton = action('open');
    if (openButton) {
      openButton.addEventListener('click', () => state.enterGroupScene(layer));
    }

    const replaceButton = action('replaceMedia');
    if (replaceButton) {
      replaceButton.addEventListener('click', () => {
        const currentName = state.mediaChoiceByUri.get(info.fillUri) || info.fillUri;
        state.openMediaPicker(currentName, (chosenName) => {
          const newUri = `motioncraft-media:user-${Date.now()}-${Math.floor(Math.random() * 1e5)}`;
          state.mediaChoiceByUri.set(newUri, chosenName);
          if (!state.activeScene.media) state.activeScene.media = [];
          state.activeScene.media.push({
            uri: newUri,
            filename: chosenName,
            title: chosenName,
            type: 'image/png',
          });
          if (layer.fillVideoRef) {
            layer.fillVideoRef = newUri;
            layer.fillImageRef = '';
          } else {
            layer.fillImageRef = newUri;
            layer.fillVideoRef = '';
          }
          if (state.renderEngine) {
            state.renderEngine.setImages(state.buildImageMediaMap());
          }
          markDirty();
          log(`[MEDIA] Layer "${layer.label || layer.id}" uses media "${chosenName}" (for this group/layer only).`);
          inspectLayerDetails(layer, layerIndex, timeOffsetMs);
        }, `Replace media — ${layer.label || layer.id || 'layer'}`);
      });
    }

    const viewLayerButton = action('viewLayer');
    if (viewLayerButton) {
      viewLayerButton.addEventListener('click', () => {
        const dialog = document.getElementById('layerDetailsDlg');
        const body = document.getElementById('layerDetailsBody');
        const title = document.getElementById('layerDetailsTitle');
        if (title) title.textContent = `Layer — ${layer.label || layer.id || layer.tag}`;
        if (body) {
          const { parentLayer, shapeParamCache, ...serializable } = layer;
          body.textContent = JSON.stringify(serializable, null, 2);
        }
        if (dialog && dialog.showModal) dialog.showModal();
      });
    }

    panel.querySelectorAll('.fx-toggle-cb').forEach((checkbox) => {
      checkbox.addEventListener('change', (event) => {
        const effectIndex = Number(event.target.dataset.fxI);
        if (!layer.effects || !layer.effects[effectIndex]) return;
        const off = !event.target.checked;
        layer.effects[effectIndex].disabled = off;
        layer.effects[effectIndex].hidden = off;
        markDirty();
        const effectName = effectSummaries[effectIndex]
          ? effectSummaries[effectIndex].name
          : effectIndex;
        log(`[DEBUG FX] Effect "${effectName}" on layer "${layer.id}" ${off ? 'TURNED OFF' : 'REGISTERED/ENABLED'}.`);
        if (typeof state.renderDebugInspector === 'function') state.renderDebugInspector(layer);
      });
    });
    if (typeof state.renderDebugInspector === 'function') state.renderDebugInspector(layer);

    const uploadFontButton = action('uploadFont');
    if (uploadFontButton) {
      uploadFontButton.addEventListener('click', () => {
        const fontName = uploadFontButton.dataset.font;
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = '.ttf,.otf,.woff,.woff2';
        fileInput.onchange = async (event) => {
          const file = event.target.files[0];
          if (!file) return;
          try {
            await window.MC.loadFont(fontName, file);
            alert(`Font "${fontName}" uploaded and applied successfully.`);
            inspectLayerDetails(layer, layerIndex, timeOffsetMs);
          } catch (error) {
            console.error(error);
            alert(`Failed to upload font: ${error.message}`);
          }
        };
        fileInput.click();
      });
    }

    effectSummaries.forEach((summary, effectIndex) => {
      const stateSlot = panel.querySelector(`[data-state="${effectIndex}"]`);
      if (stateSlot) {
        state.liveInspectorBindings.push({
          element: stateSlot,
          text: () => summary.state || (
            state.playheadTimeMs - timeOffsetMs >= info.startMs
            && state.playheadTimeMs - timeOffsetMs < info.endMs
              ? 'active'
              : 'outside time'
          ),
        });
      }
      summary.params.forEach((param, paramIndex) => {
        const paramSlot = panel.querySelector(`[data-pi="${effectIndex}:${paramIndex}"]`);
        if (!paramSlot) return;
        state.liveInspectorBindings.push({
          element: paramSlot,
          text: () => state.describeEffectParam(
            param,
            summary.definition,
            Math.max(0, (state.playheadTimeMs - timeOffsetMs - (layer.startMs || 0)) / 1000),
          ),
        });
      });
    });

    refreshLiveInspectorText();
  }

  return { inspectLayerDetails, refreshLiveInspectorText };
}
