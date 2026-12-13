import { getActiveScene } from '../../core/state/engine-runtime.js';

export function createInternalSceneHelpers(live) {
  function setCanvasDimension(axis, value) {
    const scene = getActiveScene();
    if (!scene) return;
    const rounded = Math.round(value);
    if (axis === "width") {
      scene.width = rounded;
      scene.outputWidth = rounded;
      if (live.viewCanvasEl) live.viewCanvasEl.width = rounded;
      if (live.renderEngine && typeof live.renderEngine.setResolution === "function") {
        live.renderEngine.setResolution(scene.height || 720);
      }
    } else {
      scene.height = rounded;
      scene.outputHeight = rounded;
      if (live.viewCanvasEl) live.viewCanvasEl.height = rounded;
      if (live.renderEngine && typeof live.renderEngine.setResolution === "function") {
        live.renderEngine.setResolution(rounded);
      }
    }
  }

  function canvasDimension(axis) {
    const scene = getActiveScene();
    if (scene) return axis === "width" ? scene.width : scene.height;
    if (!live.viewCanvasEl) return 0;
    return axis === "width" ? live.viewCanvasEl.width : live.viewCanvasEl.height;
  }

  function syncBookmarksToScene() {
    live.normalizeBookmarks();
    live.isDirty = true;
    const scene = getActiveScene();
    if (scene) scene.bookmarks = live.bookmarkList.slice();
    live.renderBookmarkMarkers();
  }

  return { setCanvasDimension, canvasDimension, syncBookmarksToScene };
}
