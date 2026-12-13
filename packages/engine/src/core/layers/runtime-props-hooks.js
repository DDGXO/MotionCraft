import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';

export function initRuntimePropsHooks(ctx) {
  const buildPropsPanel = (...args) => ctx.buildPropsPanel(...args);
  const refreshPropsPanel = (...args) => ctx.refreshPropsPanel(...args);

  buildPropsPanel();

  const previousSelectionHandler = runtime.selectLayer;
  runtime.selectLayer = function wrappedSelectionHandler(layer, secondArgument) {
    const result = previousSelectionHandler(layer, secondArgument);
    try {
      ctx.selectedLayerId = layer ? layer.id : null;
      runtime.selectedLayerObject = layer || null;
      refreshPropsPanel();
      if (typeof window.mcOnLayerSelected === 'function') window.mcOnLayerSelected(layer);
    } catch {}
    return result;
  };

  const previousRenderTimeline = runtime.renderTimeline;
  runtime.renderTimeline = function wrappedRenderTimeline(...args) {
    const result = previousRenderTimeline.apply(this, args);
    try {
      refreshPropsPanel();
    } catch {}
    return result;
  };

  return {};
}
