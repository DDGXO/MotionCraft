import { sharedRuntimeState as state } from '../state/runtime-shared.js';

export function initRuntimeControlsDebug(ctx) {
  const escapeHtml = (value) => state.escapeHtml(value);
  const log = (message) => state.appendLogMessage(message);
  const markDirty = () => { state.isDirty = true; };
  const byId = (id) => document.getElementById(id);

  function clearDebugCanvas() {
    if (!state.debugCanvasEl) return;
    const context = state.debugCanvasEl.getContext('2d');
    if (context) {
      context.clearRect(0, 0, state.debugCanvasEl.width, state.debugCanvasEl.height);
    }
  }

  byId('debugModeToggle')?.addEventListener('change', (event) => {
    if (!state.renderEngine) return;
    state.renderEngine.debugMode = event.target.checked;
    if (!event.target.checked) clearDebugCanvas();
    markDirty();
    log(`[DEBUG] Mode Debug Visual: ${state.renderEngine.debugMode ? 'ACTIVE (border green/red)' : 'INACTIVE'}`);
  });

  function applyFrameRateSelection(keepCustomValue) {
    state.targetFpsValue = state.targetFps();
    if (state.fpsTargetEl.value === 'custom' && !keepCustomValue) {
      state.fpsCustomEl.value = String(state.targetFpsValue);
    }
    state.smoothedFrameMs = 0;
    state.recentFrameTimestamps.length = 0;
    const suffix = state.fpsTargetEl.value === 'custom' ? ' (custom)' : '';
    log(`[PERF] Target FPS: ${state.targetFpsValue}${suffix}`);
  }

  state.fpsTargetEl.addEventListener('change', () => {
    state.fpsCustomRowEl.style.display = state.fpsTargetEl.value === 'custom' ? '' : 'none';
    applyFrameRateSelection(false);
  });
  state.fpsCustomEl.addEventListener('input', () => {
    state.targetFpsValue = state.targetFps();
  });
  state.fpsCustomEl.addEventListener('change', () => applyFrameRateSelection(true));
  state.effectsToggleEl.addEventListener('change', () => {
    state.renderEngine.effectsEnabled = state.effectsToggleEl.checked;
    log(`[PERF] Effect chain: ${state.effectsToggleEl.checked ? 'ON' : 'OFF'}`);
    markDirty();
  });

  let debugToggle = byId('debugModeToggle');
  const debugToggleMirror = byId('debugModeToggle2');
  if (debugToggleMirror && debugToggle) {
    debugToggleMirror.addEventListener('change', () => {
      debugToggle.checked = debugToggleMirror.checked;
      debugToggle.dispatchEvent(new Event('change'));
    });
    debugToggle.addEventListener('change', () => {
      debugToggleMirror.checked = debugToggle.checked;
    });
  }

  function isDebugInspectorEnabled() {
    return Boolean(debugToggle && debugToggle.checked);
  }

  ctx.debugOverlayEl = byId('debugOverlay');
  const debugContentEl = byId('dbgContent');
  byId('dbgCloseBtn')?.addEventListener('click', () => {
    if (debugToggle) debugToggle.checked = false;
    if (ctx.debugOverlayEl) ctx.debugOverlayEl.style.display = 'none';
  });

  function effectIsOff(effect) {
    return effect.disabled || effect.hidden === true || effect.hidden === 'true';
  }

  function renderDebugInspector(layer) {
    if (!debugToggle || !debugToggle.checked || !ctx.debugOverlayEl || !debugContentEl) {
      if (ctx.debugOverlayEl) ctx.debugOverlayEl.style.display = 'none';
      return;
    }
    ctx.debugOverlayEl.style.display = 'block';
    if (!layer || !state.renderEngine) {
      debugContentEl.innerHTML = '<div>Choose a layer in the timeline to inspect effects & transform.</div>';
      return;
    }

    let evaluated;
    let contentSize;
    try {
      const localTimeMs = Math.max(0, state.playheadTimeMs - (layer.timelineOffsetMs || 0));
      const progress = state.renderEngine.layerProgressAtTime(layer, localTimeMs);
      evaluated = state.renderEngine.evaluateLayerTransform(layer, progress ?? 0, localTimeMs / 1000);
      const sceneState = state.renderEngine.measureLayerSize(layer, layer.ownerScene || state.activeScene);
      contentSize = state.renderEngine.scaleSizeToWorkHeight(layer, sceneState);
    } catch (error) {
      debugContentEl.innerHTML = `<div style="color:#ff8a8a;">Failed to read layer state: ${escapeHtml(String(error.message || error))}</div>`;
      return;
    }

    const transform = evaluated.transform || {};
    const location = transform.location || { x: 0, y: 0 };
    const scale = transform.scale || { x: 1, y: 1 };
    const angle = transform.angle ?? 0;
    const alpha = evaluated.alpha ?? 1;
    const width = contentSize?.[0] ?? '?';
    const height = contentSize?.[1] ?? '?';

    let html = `<div style="border-bottom:1px solid rgba(255,255,255,0.15); padding-bottom:4px;">
        <strong style="color:var(--accent);">${escapeHtml(layer.label || layer.id)}</strong> (${escapeHtml(layer.tag || 'layer')})
        <br><span style="color:#aaa;">Size Content:</span> ${width}x${height} px
        <br><span style="color:#aaa;">Opacity:</span> ${(alpha * 100).toFixed(0)}%
        <br><span style="color:#aaa;">Position:</span> (${location.x.toFixed(1)}, ${location.y.toFixed(1)}) | Rotation: ${angle.toFixed(1)}°
        <br><span style="color:#aaa;">Scale:</span> (${scale.x.toFixed(2)}, ${scale.y.toFixed(2)})
    </div>`;
    html += '<div style="font-weight:bold; margin-top:4px; color:#2FBF71;">Effect Chain & Status:</div>';

    if (!layer.effects || !layer.effects.length) {
      html += '<div style="color:#888;">(This layer has no effects)</div>';
    } else {
      layer.effects.forEach((effect, index) => {
        const definition = state.effectDefinitionCache.get(effect.id);
        const off = effectIsOff(effect);
        const name = (definition && definition.name) || effect.id;
        html += `<div style="background:rgba(255,255,255,0.06); padding:4px 6px; border-radius:4px; margin-top:2px; display:flex; justify-content:space-between; align-items:center;">
                <div>
                    <span style="color:${off ? '#ff8a8a' : '#2FBF71'};">${off ? 'OFF' : 'ON'}</span>
                    <strong>#${index + 1} ${escapeHtml(name)}</strong>
                </div>
                <button type="button" class="btn sm dbg-fx-btn" data-effect-index="${index}" style="min-height:22px; padding:0 6px; font-size:10px;">${off ? 'Enable' : 'Turn off'}</button>
            </div>`;
      });
    }

    debugContentEl.innerHTML = html;
    debugContentEl.querySelectorAll('.dbg-fx-btn').forEach((button) => {
      button.addEventListener('click', (event) => {
        const index = Number(event.target.dataset.effectIndex);
        if (!layer.effects || !layer.effects[index]) return;
        const nextOff = !effectIsOff(layer.effects[index]);
        layer.effects[index].disabled = nextOff;
        layer.effects[index].hidden = nextOff;
        markDirty();
        renderDebugInspector(layer);
        state.inspectLayerDetails(layer, state.inspectedLayerIndex || 0, layer.timelineOffsetMs || 0);
      });
    });
  }

  debugToggle?.addEventListener('change', () => {
    log(`[DEBUG] Mode Debug Visual & Inspector: ${debugToggle.checked ? 'ON' : 'OFF'}`);
    if (state.renderEngine) state.renderEngine.debugMode = debugToggle.checked;
    if (!debugToggle.checked) clearDebugCanvas();
    markDirty();
    if (state.inspectedLayer) {
      renderDebugInspector(state.inspectedLayer);
      state.inspectLayerDetails(
        state.inspectedLayer,
        state.inspectedLayerIndex,
        state.inspectedLayer.timelineOffsetMs || 0,
      );
    } else if (ctx.debugOverlayEl) {
      ctx.debugOverlayEl.style.display = debugToggle.checked ? 'block' : 'none';
    }
  });

  state.qualityEl.addEventListener('change', () => {
    state.renderEngine.setResolution(Number(state.qualityEl.value));
    state.resolutionLabelEl.textContent = `${state.renderEngine.workWidth}x${state.renderEngine.workHeight} (canvas ${state.viewCanvasEl.width}x${state.viewCanvasEl.height})`;
    state.fitPreviewStage();
    markDirty();
  });

  return { isDebugInspectorEnabled, renderDebugInspector };
}
