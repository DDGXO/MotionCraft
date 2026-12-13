import { canvasMediaMethods } from './webgl-layer-draw-canvas-media.js';
import { canvasPathMethods } from './webgl-layer-draw-canvas-path.js';

export const canvasDrawingMethods = {
  ...canvasMediaMethods,
  ...canvasPathMethods,
};
