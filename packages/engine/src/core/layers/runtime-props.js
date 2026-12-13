import { registerRuntimeExports, defineRuntimeProperty } from '../state/runtime-shared.js';
import { initRuntimePropsState } from './runtime-props-state.js';
import { initRuntimePropsFonts } from './runtime-props-fonts.js';
import { initRuntimePropsFields } from './runtime-props-fields.js';
import { initRuntimePropsBindings } from './runtime-props-bindings.js';
import { initRuntimePropsPanel } from './runtime-props-panel.js';
import { initRuntimePropsHooks } from './runtime-props-hooks.js';

export function initRuntimeProps() {
  const ctx = {
    selectedLayerId: null,
  };

  Object.assign(ctx, initRuntimePropsState(ctx));
  Object.assign(ctx, initRuntimePropsFonts(ctx));
  Object.assign(ctx, initRuntimePropsFields(ctx));
  Object.assign(ctx, initRuntimePropsBindings(ctx));
  Object.assign(ctx, initRuntimePropsPanel(ctx));
  Object.assign(ctx, initRuntimePropsHooks(ctx));

  defineRuntimeProperty(
    'selectedLayerId',
    () => ctx.selectedLayerId,
    (value) => { ctx.selectedLayerId = value; },
  );
  registerRuntimeExports({
    resolveLayer: ctx.resolveLayer,
    setKeyableValue: ctx.setKeyableValue,
    getFontList: ctx.getFontList,
    ensureGoogleFont: ctx.ensureGoogleFont,
    importFontFile: ctx.importFontFile,
    refreshPropsPanel: ctx.refreshPropsPanel,
  });
}
