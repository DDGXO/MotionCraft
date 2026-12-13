import { indexSceneHierarchy } from '../../../core/geometry/geometry.js';

export function clamp01(value) {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function parentOf(engine, layer, allowIndexing) {
  let parent = layer.parentLayer;
  if (!parent && layer.parentId && engine.scene) {
    if (allowIndexing && !engine.scene.layerById) {
      indexSceneHierarchy(engine.scene);
    }
    parent = engine.scene.layerById
      ? engine.scene.layerById.get(layer.parentId)
      : null;
    if (parent) layer.parentLayer = parent;
  }
  return parent;
}
