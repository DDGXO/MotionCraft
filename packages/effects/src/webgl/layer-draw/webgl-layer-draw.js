import { mediaControlMethods } from './webgl-layer-draw-media-control.js';
import { createLibraryLoadingMethods } from './webgl-layer-draw-library-loading.js';
import { canvasDrawingMethods } from './webgl-layer-draw-canvas-drawing.js';
import { directVideoMethods } from './webgl-layer-draw-direct-video.js';
import { borderShadowPassMethods } from './webgl-layer-draw-border-shadow.js';
import { layerFinishingMethods } from './webgl-layer-draw-layer-finishing.js';

export function installLayerDrawMethods(WebGLRenderEngine, getFetcher) {
  Object.assign(
    WebGLRenderEngine.prototype,
    mediaControlMethods,
    createLibraryLoadingMethods(getFetcher),
    canvasDrawingMethods,
    directVideoMethods,
    borderShadowPassMethods,
    layerFinishingMethods,
  );
}
