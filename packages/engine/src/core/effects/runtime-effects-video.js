import { sharedRuntimeState as state } from '../state/runtime-shared.js';
import { evaluateMediaTimeSec } from '../geometry/geometry.js';

export function initRuntimeEffectsVideo(ctx) {
  const log = (message) => state.appendLogMessage(message);

  function findVideoElement(key) {
    const fromEngine = state.renderEngine && state.renderEngine.images
      ? state.renderEngine.images.get(key)
      : null;
    if (fromEngine && fromEngine.tagName === 'VIDEO') return fromEngine;

    const mediaEntry = state.lookupMedia(state.mediaChoiceByUri.get(key) || key)
      || state.lookupMedia(key);
    if (!mediaEntry) return null;
    const wantedSrc = new URL(mediaEntry.src || mediaEntry.url, location.href).href;
    for (const [, element] of state.mediaElementCache) {
      if (element && element.tagName === 'VIDEO' && element.src === wantedSrc) {
        return element;
      }
    }
    return null;
  }

  function listVideoElements() {
    const videos = [];
    if (!state.renderEngine || !state.renderEngine.images) return videos;
    for (const element of state.renderEngine.images.values()) {
      if (element && element.tagName === 'VIDEO') videos.push(element);
    }
    return videos;
  }

  function listPendingVideoElements() {
    if (state.skipVideoWait) return [];
    return listVideoElements().filter(
      (video) => video.readyState < 2 && !ctx.timedOutVideoElements.has(video),
    );
  }

  async function waitForVideosReady(videos, timeoutMs = 45000) {
    const pending = [...videos].filter((video) => video.readyState < 2);
    if (!pending.length) return 0;

    const runId = ++state.videoWaitRunId;
    const stillCurrent = () => runId === state.videoWaitRunId && !state.skipVideoWait;
    const startedAt = performance.now();
    let readyCount = 0;
    const reportProgress = (count) => {
      if (stillCurrent()) {
        state.updateBusyTask('video', 'Waiting for videos…', `${count}/${pending.length} video`);
      }
    };

    state.startBusyTask('video', 'Waiting for videos…');
    reportProgress(readyCount);
    try {
      await new Promise((resolve) => {
        let settled = false;
        let pollTimer = null;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearInterval(pollTimer);
          for (const video of pending) {
            video.removeEventListener('loadeddata', onVideoReady);
            video.removeEventListener('canplay', onVideoReady);
            video.removeEventListener('error', onVideoReady);
          }
          resolve();
        };
        const onVideoReady = () => {
          if (!stillCurrent()) {
            finish();
            return;
          }
          readyCount += 1;
          reportProgress(readyCount);
          if (readyCount >= pending.length) finish();
        };
        for (const video of pending) {
          video.addEventListener('loadeddata', onVideoReady, { once: true });
          video.addEventListener('canplay', onVideoReady, { once: true });
          video.addEventListener('error', onVideoReady, { once: true });
        }
        pollTimer = setInterval(() => {
          if (!stillCurrent()) {
            finish();
            return;
          }
          const allReady = pending.every((video) => video.readyState >= 2);
          if (allReady || performance.now() - startedAt > timeoutMs) finish();
        }, 300);
      });

      let stillPending = 0;
      for (const video of pending) {
        if (video.readyState < 2) {
          ctx.timedOutVideoElements.add(video);
          stillPending += 1;
        }
      }
      if (stillPending) {
        log(`[LOAD] ${stillPending} videos not ready after ${(timeoutMs / 1000).toFixed(0)}s; continuing as-is (black frames may appear).`);
      }
      return pending.length - stillPending;
    } finally {
      if (runId === state.videoWaitRunId) state.finishBusyTask('video');
    }
  }

  function cancelVideoWait() {
    state.videoWaitRunId += 1;
    state.finishBusyTask('video');
  }

  function videoSoundEnabled() {
    const checkbox = document.getElementById('videoAudioMute');
    return checkbox ? checkbox.checked : true;
  }

  function refreshVideoMuteState() {
    const soundOn = videoSoundEnabled();
    const audibleVideos = new Set(
      state.videoAudioEntries.map((entry) => findVideoElement(entry.key)).filter(Boolean),
    );
    for (const [, element] of state.mediaElementCache) {
      if (element && element.tagName === 'VIDEO') {
        element.muted = !(audibleVideos.has(element) && soundOn);
      }
    }
  }

  function syncVideoPlayback(timeMs, forceSeek = false) {
    if (!state.videoAudioEntries.length) return;
    const soundOn = videoSoundEnabled();
    const driftLimitSec = ((state.renderEngine && state.renderEngine.videoDriftMs) || 300) / 1000;
    const playbackByVideo = new Map();

    for (const entry of state.videoAudioEntries) {
      const video = entry.videoElement || (entry.videoElement = findVideoElement(entry.key));
      if (!video || video.tagName !== 'VIDEO') continue;
      const { start, end } = state.audioTrackWindow(entry);
      let playback = playbackByVideo.get(video);
      if (!playback) {
        playback = { active: false, volume: 0, driver: null };
        playbackByVideo.set(video, playback);
      }
      if (!soundOn || timeMs < start || timeMs >= end) continue;

      const gain = Math.max(0, Math.min(1, state.layerGainAt(
        entry.layer,
        Math.max(0, (timeMs - start) / 1000),
      )));
      if (!playback.active || gain > playback.volume) playback.volume = gain;
      if (!playback.driver) playback.driver = { entry, start };
      playback.active = true;
    }

    for (const [video, playback] of playbackByVideo) {
      const shouldMute = !playback.active || playback.volume <= 0;
      if (video.muted !== shouldMute) video.muted = shouldMute;
      if (Math.abs(video.volume - playback.volume) > 0.001) {
        video.volume = playback.volume;
      }
      if (!playback.active) {
        if (video.volume !== 0) video.volume = 0;
        continue;
      }
      if (video.readyState < 2 || !Number.isFinite(video.duration)) continue;

      const { entry, start } = playback.driver;
      const targetTime = evaluateMediaTimeSec(
        entry.layer,
        Math.max(0, timeMs - start),
        video.duration,
      );
      if (targetTime !== null
        && (forceSeek || Math.abs(video.currentTime - targetTime) > driftLimitSec)) {
        try {
          video.currentTime = targetTime;
        } catch {}
      }
      if (state.isPlayingState && video.paused) {
        try {
          video.play().catch(() => {});
        } catch {}
      }
    }
  }

  function logVideoAudioState(label = 'diag') {
    if (!state.videoAudioEntries.length) {
      log(`[AUDIO][${label}] no video layer sound source`);
      return;
    }
    const checkbox = document.getElementById('videoAudioMute');
    const optionValue = checkbox ? checkbox.checked : 'n/a';
    log(`[AUDIO][${label}] t=${(state.playheadTimeMs / 1000).toFixed(2)}s, option "Play sound from video layer"=${optionValue}`);

    for (const entry of state.videoAudioEntries) {
      const video = entry.videoElement || findVideoElement(entry.key);
      const { start, end } = state.audioTrackWindow(entry);
      const gainAtMiddle = state.layerGainAt(
        entry.layer,
        Math.max(0, (entry.layer.endMs - entry.layer.startMs) / 2000),
      );
      const layerName = entry.layer.label || entry.layer.id;
      if (!video) {
        log(`[AUDIO][${label}] "${layerName}": VIDEO ELEMENT NOT FOUND (key ${entry.key})`);
        continue;
      }
      if (video.tagName !== 'VIDEO') {
        log(`[AUDIO][${label}] "${layerName}": slot "${entry.key}" contains ${video.tagName} (image), not a video -> no sound`);
        continue;
      }
      const duration = Number.isFinite(video.duration) ? video.duration.toFixed(1) : '?';
      log(`[AUDIO][${label}] "${layerName}" win ${(start / 1000).toFixed(1)}-${(end / 1000).toFixed(1)}s, gain@0.5=${gainAtMiddle.toFixed(2)}, ready=${video.readyState}, paused=${video.paused}, muted=${video.muted}, vol=${video.volume.toFixed(2)}, t=${video.currentTime.toFixed(2)}, dur=${duration}`);
    }
  }

  return {
    findVideoElement,
    listVideoElements,
    listPendingVideoElements,
    waitForVideosReady,
    cancelVideoWait,
    refreshVideoMuteState,
    syncVideoPlayback,
    logVideoAudioState,
  };
}
