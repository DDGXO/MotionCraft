import {
  channelTimeSeconds,
  evaluateScalarChannel,
} from '../../../core/geometry/geometry.js';

export const mediaTrackingMethods = {
  setImages(images) {
    this.images = images;
    const currentVideos = new Set();
    for (const media of images.values()) {
      if (media && media.tagName === 'VIDEO') {
        currentVideos.add(media);
        this.attachVideoElement(media);
      }
    }
    for (const video of [...this.trackedVideos]) {
      if (!currentVideos.has(video)) this.detachVideoElement(video);
    }
    for (const [video, textureEntry] of [...this.videoTextures]) {
      if (!currentVideos.has(video)) {
        if (typeof this.gl.deleteTexture === 'function') {
          try {
            this.gl.deleteTexture(textureEntry.tex);
          } catch {}
        }
        this.videoTextures.delete(video);
      }
    }
  },

  attachVideoElement(video) {
    if (!video || video.tagName !== 'VIDEO') return;
    this.trackedVideos.add(video);
    if (typeof video.requestVideoFrameCallback !== 'function') return;
    let state = this.videoFrameCallbackStates.get(video);
    if (!state) {
      state = { active: true, callbackId: 0 };
      this.videoFrameCallbackStates.set(video, state);
    }
    if (!state.callbackId) this.scheduleVideoFrameCallback(video, state);
  },

  scheduleVideoFrameCallback(video, state) {
    if (!state.active) return;
    try {
      state.callbackId = video.requestVideoFrameCallback((_now, metadata) => {
        if (!state.active) return;
        state.callbackId = 0;
        this.videoFramePending = true;
        this.videoFramesSeen += 1;
        if (!video.paused && metadata && Number.isFinite(metadata.mediaTime)) {
          const previousMediaTime = video.lastPresentedMediaTime;
          if (Number.isFinite(previousMediaTime) && metadata.mediaTime > previousMediaTime) {
            const frameInterval = metadata.mediaTime - previousMediaTime;
            if (frameInterval > 0.001 && frameInterval < 1) {
              const knownInterval = video.frameIntervalSec;
              video.frameIntervalSec =
                Number.isFinite(knownInterval) && knownInterval > 0
                  ? Math.min(knownInterval, frameInterval)
                  : frameInterval;
            }
          }
          video.lastPresentedMediaTime = metadata.mediaTime;
        }
        if (!video.paused) this.scheduleVideoFrameCallback(video, state);
      });
    } catch {
      state.active = false;
      this.videoFrameCallbackStates.delete(video);
    }
  },

  disposeLayerResources(video) {
    const state = this.videoFrameCallbackStates.get(video);
    if (!state) return;
    if (typeof video.cancelVideoFrameCallback === 'function' && state.callbackId) {
      try {
        video.cancelVideoFrameCallback(state.callbackId);
      } catch {}
    }
    state.callbackId = 0;
  },

  detachVideoElement(video) {
    this.trackedVideos.delete(video);
    const state = this.videoFrameCallbackStates.get(video);
    if (!state) return;
    state.active = false;
    this.videoFrameCallbackStates.delete(video);
    if (typeof video.cancelVideoFrameCallback === 'function' && state.callbackId) {
      try {
        video.cancelVideoFrameCallback(state.callbackId);
      } catch {}
    }
  },

  consumeVideoFrame() {
    const wasPending = this.videoFramePending;
    this.videoFramePending = false;
    return wasPending;
  },

  setMediaMode(mode) {
    this.mediaMode = mode === 'export' ? 'export' : 'preview';
  },

  collectSceneVideos() {
    const videos = new Set();
    for (const media of this.images.values()) {
      if (media && media.tagName === 'VIDEO') videos.add(media);
    }
    return videos;
  },

  resolveLayerMedia(layer) {
    const fillKey = layer.fillVideoRef || layer.fillImageRef;
    return (
      this.images.get(fillKey) ||
      (layer.fillVideoRef && this.images.get(layer.fillVideoRef)) ||
      (layer.fillImageRef && this.images.get(layer.fillImageRef)) ||
      undefined
    );
  },

  collectActiveVideos(timeMs) {
    const activeVideos = new Set();
    const collectFromScene = (scene, sceneTimeMs) => {
      if (!scene || !scene.layers) return;
      for (const layer of scene.layers) {
        if (layer.tag === 'composition' && layer.scene) {
          collectFromScene(layer.scene, sceneTimeMs - layer.startMs);
          continue;
        }
        if (layer.fillKind !== 'media') continue;
        const media = this.resolveLayerMedia(layer);
        if (!media || media.tagName !== 'VIDEO') continue;
        if (layer.hidden || layer.hiddenFlag) continue;
        if (this.hiddenLayers && this.hiddenLayers.has(layer.id)) continue;
        const layerTime = this.layerProgressAtTime(layer, sceneTimeMs);
        if (layerTime === null) continue;
        if (evaluateScalarChannel(
          layer.transform.opacity, channelTimeSeconds(layer, layerTime),
        ) <= 0.002) continue;
        if (this.combinedAncestorAlpha(layer, (sceneTimeMs - layer.startMs) / 1000) <= 0.002) continue;
        activeVideos.add(media);
      }
    };
    collectFromScene(this.scene, timeMs);
    return activeVideos;
  },
};
