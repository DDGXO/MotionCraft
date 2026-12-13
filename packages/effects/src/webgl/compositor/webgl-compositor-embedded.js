import {
  CANVAS_BLEND_MODES,
  normalizeBlendMode,
  resolveSceneDimensions,
} from '../../../core/geometry/geometry.js';

export const compositorEmbeddedMethods = {
  renderEmbeddedScene(layer, scene, targetWidth, targetHeight, timeMs) {
    if (!(targetWidth > 0) || !(targetHeight > 0)) return null;
    const gl = this.gl;
    const targetKey = 'sub' + this.embeddedSceneLevel + ':' + (layer.id || 'scene') + ':';
    const target = this.acquireRenderTarget(targetWidth, targetHeight, targetKey, true).surfaceA;
    const saved = {
      scene: this.scene,
      sceneTarget: this.sceneTarget,
      surfWidth: this.surfWidth,
      surfHeight: this.surfHeight,
      workWidth: this.workWidth,
      workHeight: this.workHeight,
      padX: this.padX,
      padY: this.padY,
      raster: this.raster,
      rasterCtx: this.rasterCtx,
      cameraActive: this.cameraActive,
      activeCamera: this.activeCamera,
      cameraLocation: this.cameraLocation,
      cameraDistance: this.cameraDistance,
      cameraFov: this.cameraFov,
      // Per-call copy: a shared scratch was overwritten by a nested
      // embedded scene before the outer one restored it.
      cameraMatrix: new Float64Array(6),
      embeddedSceneLevel: this.embeddedSceneLevel,
      subSceneDepth: this.subSceneDepth,
    };
    for (let i = 0; i < 6; i++) saved.cameraMatrix[i] = this.cameraMatrix[i];

    const rasterSurface = this.getRasterSurface(targetWidth, targetHeight);
    const sceneSize = resolveSceneDimensions(scene);
    const fitScale = Math.min(targetWidth / sceneSize.w, targetHeight / sceneSize.h) || 0;

    this.scene = scene;
    this.sceneTarget = target;
    this.surfWidth = targetWidth;
    this.surfHeight = targetHeight;
    this.workWidth = sceneSize.w * fitScale;
    this.workHeight = sceneSize.h * fitScale;
    this.padX = (targetWidth - this.workWidth) / 2;
    this.padY = (targetHeight - this.workHeight) / 2;
    this.raster = rasterSurface.canvas;
    this.rasterCtx = rasterSurface.ctx;
    this.embeddedSceneLevel = saved.embeddedSceneLevel + 1;
    this.subSceneDepth = saved.subSceneDepth + 1;

    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, targetWidth, targetHeight);
      gl.disable(gl.BLEND);
      const background = scene.backgroundColor || [0, 0, 0, 0];
      gl.clearColor(background[0], background[1], background[2], background[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.updateActiveCamera(timeMs);
      for (const child of scene.layers || []) {
        if (child.hidden || child.hiddenFlag) continue;
        if (this.hiddenLayers && this.hiddenLayers.has(child.id)) continue;
        const evaluated = this.layerProgressAtTime(child, timeMs);
        if (evaluated === null) continue;
        this.stats.layers++;
        this.renderLayer(child, evaluated, (timeMs - child.startMs) / 1000);
      }
      return target;
    } catch (error) {
      this.log('[SCENE] Sub-scene ' + (layer.id || '')
        + ' failed to render to texture: ' + String(error.message).split('\n')[0]);
      return null;
    } finally {
      this.scene = saved.scene;
      this.sceneTarget = saved.sceneTarget;
      this.surfWidth = saved.surfWidth;
      this.surfHeight = saved.surfHeight;
      this.workWidth = saved.workWidth;
      this.workHeight = saved.workHeight;
      this.padX = saved.padX;
      this.padY = saved.padY;
      this.raster = saved.raster;
      this.rasterCtx = saved.rasterCtx;
      this.cameraActive = saved.cameraActive;
      this.activeCamera = saved.activeCamera;
      this.cameraLocation = saved.cameraLocation;
      this.cameraDistance = saved.cameraDistance;
      this.cameraFov = saved.cameraFov;
      for (let i = 0; i < 6; i++) this.cameraMatrix[i] = saved.cameraMatrix[i];
      this.embeddedSceneLevel = saved.embeddedSceneLevel;
      this.subSceneDepth = saved.subSceneDepth;
    }
  },

  drawEmbeddedScene2D(scene, ctx, width, height, timeMs) {
    const savedWorkWidth = this.workWidth;
    const savedWorkHeight = this.workHeight;
    const layerScale = height / scene.height;
    this.workWidth = width;
    this.workHeight = height;
    this.subSceneDepth++;
    // The 2D fallback has no WebGL border/shadow pass, so inner
    // layers keep their canvas border and shadow here.
    const savedSuppressed = this.canvasBorderShadowSuppressed;
    this.canvasBorderShadowSuppressed = false;
    for (const layer of scene.layers) layer.ownerScene = scene;
    ctx.save();
    try {
      for (const layer of scene.layers) {
        const atMs = timeMs !== undefined ? timeMs : 0;
        const evaluated = this.layerProgressAtTime(layer, atMs);
        if (evaluated === null) continue;
        const transform = this.evaluateLayerTransform(layer, evaluated, atMs / 1000);
        if (transform.alpha <= 0.002) continue;
        const size = this.measureLayerSize(layer, scene);
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, transform.alpha));
        ctx.globalCompositeOperation = CANVAS_BLEND_MODES[normalizeBlendMode(layer.blendMode)] || 'source-over';
        this.applyLayerChainTransform(ctx, layer, transform, layerScale, (atMs - layer.startMs) / 1000);
        layer.localTimeMs = Math.max(0, atMs - layer.startMs);
        layer.durationMs = layer.endMs - layer.startMs;
        this.drawLayerContent(layer, size, ctx);
        ctx.restore();
      }
      ctx.restore();
    } finally {
      this.subSceneDepth--;
      this.canvasBorderShadowSuppressed = savedSuppressed;
      this.workWidth = savedWorkWidth;
      this.workHeight = savedWorkHeight;
    }
  },
};
