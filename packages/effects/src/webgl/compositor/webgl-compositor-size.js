import { computeDrawingBounds } from '../../../core/geometry/geometry.js';

export const compositorSizeMethods = {
  measureLayerSize(layer, scene) {
    if (layer.cachedSizeFrame === this.frameCounter && layer.cachedSizeEvaluatedFrame === layer.sizeEvaluatedFrame) return layer.cachedLayerSize;
    const size = this.computeLayerSize(layer, scene);
    layer.cachedSizeFrame = this.frameCounter;
    layer.cachedSizeEvaluatedFrame = layer.sizeEvaluatedFrame;
    layer.cachedLayerSize = size;
    return size;
  },

  resolveBaseLayerSize(layer) {
    if (layer.evaluatedSize && layer.sizeEvaluatedFrame === this.frameCounter) return layer.evaluatedSize;
    return (layer.size && layer.size.value) || [0, 0];
  },

  computeLayerSize(layer, fallbackSize) {
    if (layer.tag === 'composition' && layer.scene) {
      return [layer.scene.width, layer.scene.height];
    }
    if (layer.path) {
      const bounds = layer.path.bounds;
      return [Math.max(1, bounds.w), Math.max(1, bounds.h)];
    }
    if (layer.tag === 'drawing') {
      const bounds = computeDrawingBounds(layer);
      return [Math.max(1, bounds.w), Math.max(1, bounds.h)];
    }
    if (layer.tag === 'text' && layer.wrapWidth > 0) {
      const lineCount = (layer.textContent || '').split('\n').length;
      return [layer.wrapWidth, Math.max(50, lineCount * (layer.fontSize || 18) * 1.2)];
    }
    const baseSize = this.resolveBaseLayerSize(layer);
    const scale = this.sizeScale || 1;
    let size = baseSize[0] > 0 && baseSize[1] > 0
      ? [baseSize[0] * scale, baseSize[1] * scale]
      : [fallbackSize.width, fallbackSize.height];
    if (this.mediaScale && this.mediaScale !== 1) {
      size = [size[0] * this.mediaScale, size[1] * this.mediaScale];
    }
    return size;
  },
};
