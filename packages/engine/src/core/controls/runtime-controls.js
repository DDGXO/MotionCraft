import { registerRuntimeExports, defineRuntimeProperty } from '../state/runtime-shared.js';
import { initRuntimeControlsPlayback } from './runtime-controls-playback.js';
import { initRuntimeControlsDebug } from './runtime-controls-debug.js';
import { initRuntimeControlsEngine } from './runtime-controls-engine.js';
import { initRuntimeControlsExperiment } from './runtime-controls-experiment.js';
import { initRuntimeControlsShell } from './runtime-controls-shell.js';

export function initRuntimeControls() {
  const ctx = {
    debugOverlayEl: null,
    settingsDialogEl: null,
    inspectorToggleValue: 0,
    engineRowsEl: null,
  };

  Object.assign(ctx, initRuntimeControlsPlayback());
  Object.assign(ctx, initRuntimeControlsDebug(ctx));
  Object.assign(ctx, initRuntimeControlsEngine(ctx));
  Object.assign(ctx, initRuntimeControlsExperiment(ctx));
  Object.assign(ctx, initRuntimeControlsShell(ctx));

  defineRuntimeProperty('debugOverlayEl', () => ctx.debugOverlayEl, (value) => { ctx.debugOverlayEl = value; });
  defineRuntimeProperty('settingsDialogEl', () => ctx.settingsDialogEl, (value) => { ctx.settingsDialogEl = value; });
  defineRuntimeProperty('inspectorToggleValue', () => ctx.inspectorToggleValue, (value) => { ctx.inspectorToggleValue = value; });
  registerRuntimeExports({
    isDebugInspectorEnabled: ctx.isDebugInspectorEnabled,
    renderDebugInspector: ctx.renderDebugInspector,
    refreshEngineControls: ctx.refreshEngineControls,
  });
  defineRuntimeProperty('engineRowsEl', () => ctx.engineRowsEl, (value) => { ctx.engineRowsEl = value; });
}
