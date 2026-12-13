import { profilerMethods } from './webgl-programs-profiler.js';
import { programResourceMethods } from './webgl-programs-resources.js';
import { renderTargetMethods } from './webgl-programs-targets.js';
import { sceneSizingMethods } from './webgl-programs-scene.js';
import { mediaTrackingMethods } from './webgl-programs-media.js';

export function installProgramMethods(WebGLRenderEngine, getFetcher) {
  Object.assign(
    WebGLRenderEngine.prototype,
    profilerMethods,
    programResourceMethods,
    renderTargetMethods,
    sceneSizingMethods,
    mediaTrackingMethods,
  );
}
