import { compositorContentMethods } from './webgl-compositor-content.js';
import { compositorSizeMethods } from './webgl-compositor-size.js';
import { compositorEmbeddedMethods } from './webgl-compositor-embedded.js';
import { compositorUniformMethods } from './webgl-compositor-uniforms.js';

export function installCompositorMethods(WebGLRenderEngine) {
  Object.assign(
    WebGLRenderEngine.prototype,
    compositorContentMethods,
    compositorSizeMethods,
    compositorEmbeddedMethods,
    compositorUniformMethods,
  );
}
