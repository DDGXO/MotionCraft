import { indexSceneHierarchy, resolveAutoLayerSizeScale } from '../../../core/geometry/geometry.js';

export const sceneSizingMethods = {
  setScene(scene) {
    if (scene) indexSceneHierarchy(scene);
    this.scene = scene;
    this.autoSizeScale = resolveAutoLayerSizeScale(scene);
    this.sizeScale = this.autoSizeScale;
    this.log(
      '[SCENE] Layer size unit: x' +
        this.sizeScale +
        (this.sizeScale === 2 ? ' (MotionCraft stores sizes in 1/2 proxy units)' : '')
    );
    this.setResolution(this.workHeight);
  },

  setResolution(workHeight) {
    this.workHeight = Math.max(180, Math.round(workHeight));
    this.workWidth = this.scene
      ? Math.max(2, Math.round((this.scene.width / this.scene.height) * this.workHeight))
      : this.workHeight;
    this.canvas.width = this.workWidth;
    this.canvas.height = this.workHeight;
    this.baseWidth = this.workWidth;
    this.baseHeight = this.workHeight;
    this.applyOverscanSurfaceSize();
    this.log('[SCENE] Resolution render: ' + this.workWidth + 'x' + this.workHeight);
  },

  applyOverscanSurfaceSize() {
    const overscan = Math.max(0, this.overscan || 0);
    this.padX = overscan > 0 ? Math.round(this.baseWidth * overscan) : 0;
    this.padY = overscan > 0 ? Math.round(this.baseHeight * overscan) : 0;
    this.surfWidth = this.baseWidth + 2 * this.padX;
    this.surfHeight = this.baseHeight + 2 * this.padY;
    this.raster.width = this.surfWidth;
    this.raster.height = this.surfHeight;
    if (this.targets) this.disposeRenderTargets();
    this.rasterCache = new Map();
    this.rasterCache.set(this.surfWidth + 'x' + this.surfHeight, {
      canvas: this.raster,
      ctx: this.rasterCtx
    });
    this.compRegion = {
      origin: [-this.padX / this.baseWidth, -this.padY / this.baseHeight],
      size: [this.surfWidth / this.baseWidth, this.surfHeight / this.baseHeight]
    };
    this.shadowCanvas = null;
    this.shadowCanvasCtx = null;
  },

  updateOverscanForScene() {
    const scene = this.scene;
    const hiddenCount = this.hiddenLayers ? this.hiddenLayers.size : 0;
    if (this.overscanSceneCache !== scene || this.overscanHiddenCountCache !== hiddenCount || this.overscanExperimentalVersionCache !== this.experimentalVersion) {
      this.overscanSceneCache = scene;
      this.overscanHiddenCountCache = hiddenCount;
      this.overscanExperimentalVersionCache = this.experimentalVersion;
      this.cachedRequiredOverscan = this.computeRequiredOverscan(scene);
    }
    const requiredOverscan = this.cachedRequiredOverscan;
    if (requiredOverscan !== this.overscan) {
      this.overscan = requiredOverscan;
      this.applyOverscanSurfaceSize();
      this.log(
        '[SCENE] Overscan ' +
          (requiredOverscan ? Math.round(requiredOverscan * 100) + '%' : 'mati') +
          ': surface ' +
          this.surfWidth +
          'x' +
          this.surfHeight
      );
    }
  },

  computeRequiredOverscan(scene) {
    let required = 0;
    for (const layer of scene.layers) {
      if (this.hiddenLayers && this.hiddenLayers.has(layer.id)) continue;
      const layerReach = this.layerOverdrawReach(layer);
      if (!(layerReach > 0)) continue;
      const layerSize = this.scaleSizeToWorkHeight(layer, this.measureLayerSize(layer, scene));
      const sizeRatio = Math.max(layerSize[0] / this.baseWidth, layerSize[1] / this.baseHeight, 0.5);
      required = Math.max(required, layerReach * sizeRatio);
    }
    const rounded = Math.ceil(required * 20) / 20;
    if (this.experimentalProfile && this.experimentalProfile.overdrawCap < this.overscanMax) {
      return Math.min(this.overscanMax, this.experimentalProfile.overdrawCap, rounded);
    }
    return Math.min(this.overscanMax, rounded);
  },
};
