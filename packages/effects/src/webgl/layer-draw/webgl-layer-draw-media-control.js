import {
  channelTimeSeconds,
  evaluateMediaTimeSec,
  evaluateScalarChannel,
  isTimeSeekable,
  waitForMediaMetadata,
} from '../../../core/geometry/geometry.js';
import { waitForVideoSeekFrame } from '../engine/webgl-recorder.js';

export const mediaControlMethods = {
  syncActiveVideos(timeMs) {
    if (this.trackedVideos.size === 0) {
      this.stats.videoAudioOnly = 0;
      return;
    }
    const activeVideos = this.collectActiveVideos(timeMs);
    let detachedCount = 0;
    for (const video of this.trackedVideos) {
      if (activeVideos.has(video)) {
        this.attachVideoElement(video);
      } else {
        this.disposeLayerResources(video);
        detachedCount += 1;
      }
    }
    this.stats.videoAudioOnly = detachedCount;
  },

  playMedia(rate = 1) {
    this.mediaPlaying = true;
    this.mediaRate = Math.max(0.0625, Math.min(16, Number(rate) || 1));
    const activeVideos = this.collectActiveVideos(this.timeMs);
    for (const video of this.collectSceneVideos()) {
      video.preparedSeekSec = null;
      video.preparedRangeStartSec = undefined;
      if (activeVideos.has(video)) this.attachVideoElement(video);
      else this.disposeLayerResources(video);
      try {
        video.playbackRate = this.mediaRate;
        if (video.paused) video.play().catch(() => {});
      } catch {}
    }
  },

  pauseMedia() {
    this.mediaPlaying = false;
    for (const video of this.collectSceneVideos()) {
      this.disposeLayerResources(video);
      try {
        video.pause();
      } catch {}
    }
  },

  collectVideoSeekTargets(timeMs) {
    const targets = [];
    const visitScene = (scene, sceneTimeMs) => {
      if (!scene || !scene.layers) return;
      for (const layer of scene.layers) {
        if (layer.hidden || layer.hiddenFlag) continue;
        if (this.hiddenLayers && this.hiddenLayers.has(layer.id)) continue;
        const progress = this.layerProgressAtTime(layer, sceneTimeMs);
        if (progress === null) continue;
        const layerTimeMs = sceneTimeMs - layer.startMs;
        if (layer.tag === 'composition' && layer.scene) {
          visitScene(layer.scene, layerTimeMs);
          continue;
        }
        if (layer.fillKind !== 'media') continue;
        const media = this.resolveLayerMedia(layer);
        if (!media || media.tagName !== 'VIDEO') continue;
        if (evaluateScalarChannel(
          layer.transform.opacity, channelTimeSeconds(layer, progress),
        ) <= 0.002) continue;
        const targetSec = evaluateMediaTimeSec(layer, layerTimeMs, media.duration);
        if (targetSec !== null) targets.push({ layer, video: media, targetSec });
      }
    };
    visitScene(this.scene, timeMs);
    return targets;
  },

  isVideoFramePrepared(video, targetSec) {
    const preparedSec = video.preparedSeekSec;
    if (preparedSec == null) return false;
    const difference = Math.abs(targetSec - preparedSec);
    if (difference < 0.002) return true;
    if (targetSec < preparedSec) return false;
    const rangeStart = video.preparedRangeStartSec;
    const rangeLength = video.frameIntervalSec;
    if (!Number.isFinite(rangeStart) || !Number.isFinite(rangeLength) || rangeLength <= 0) {
      return difference < 0.004;
    }
    if (rangeStart > targetSec + 0.000001) return false;
    return targetSec < rangeStart + rangeLength - 0.002;
  },

  async prepareMedia(timeMs) {
    const targets = this.collectVideoSeekTargets(timeMs);
    if (targets.length === 0) return 0;
    const latestTargetByVideo = new Map();
    for (const target of targets) latestTargetByVideo.set(target.video, target.targetSec);
    let seekCount = 0;
    await Promise.all([...latestTargetByVideo].map(async ([video, targetSec]) => {
      await waitForMediaMetadata(video);
      if (!video || video.readyState < 2) return;
      if (this.isVideoFramePrepared(video, targetSec)) return;
      if (!isTimeSeekable(video, targetSec)) return;
      seekCount += 1;
      await waitForVideoSeekFrame(video, targetSec);
      video.preparedSeekSec = targetSec;
    }));
    return seekCount;
  },
};
