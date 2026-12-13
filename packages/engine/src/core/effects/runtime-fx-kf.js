import { registerRuntimeExports, defineRuntimeProperty } from '../state/runtime-shared.js';
import { initRuntimeFxCatalog } from './runtime-fx-catalog.js';
import { initRuntimeFxDialog } from './runtime-fx-dialog.js';
import { initRuntimeKf } from './runtime-kf.js';
import { initRuntimeKfCurve } from './runtime-kf-curve.js';

export function initRuntimeFxKf() {
  const ctx = {
    effectCatalogCache: null,
    dialogLayer: null,
    activeCurveProperty: 'loc',
  };

  Object.assign(ctx, initRuntimeFxCatalog(ctx));
  Object.assign(ctx, initRuntimeFxDialog(ctx));
  Object.assign(ctx, initRuntimeKf(ctx));
  Object.assign(ctx, initRuntimeKfCurve(ctx));

  defineRuntimeProperty('activeCurveProperty', () => ctx.activeCurveProperty, (value) => { ctx.activeCurveProperty = value; });
  registerRuntimeExports({
    buildEffectFromXml: ctx.buildEffectFromXml,
    readParamDefinition: ctx.readParamDefinition,
    writeChannelValue: ctx.writeChannelValue,
    addEffectToLayer: ctx.addEffectToLayer,
    keyableChannel: ctx.keyableChannel,
    refreshKeyframeButtons: ctx.refreshKeyframeButtons,
    insertKeyframe: ctx.insertKeyframe,
    removeKeyframeAtPlayhead: ctx.removeKeyframeAtPlayhead,
    copyKeyframeAtPlayhead: ctx.copyKeyframeAtPlayhead,
    pasteKeyframeAtPlayhead: ctx.pasteKeyframeAtPlayhead,
    setKeyframeEasing: ctx.setKeyframeEasing,
    openCurveEditor: ctx.openCurveEditor,
  });
}
