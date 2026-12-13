import { effectChainMethods } from './webgl-passes-effect-chain.js';
import { blendingMethods } from './webgl-passes-blending.js';
import { scriptStateMethods } from './webgl-passes-script-state.js';
import { layerTimingMethods } from './webgl-passes-layer-timing.js';
import { layerRenderingMethods } from './webgl-passes-layer-rendering.js';
import { frameRenderingMethods } from './webgl-passes-frame-rendering.js';

export function installPassMethods(WebGLRenderEngine) {
  Object.assign(
    WebGLRenderEngine.prototype,
    effectChainMethods,
    blendingMethods,
    scriptStateMethods,
    layerTimingMethods,
    layerRenderingMethods,
    frameRenderingMethods,
  );
}
