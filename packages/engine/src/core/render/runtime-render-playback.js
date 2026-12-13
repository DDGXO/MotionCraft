import { sharedRuntimeState } from '../state/runtime-shared.js';

export function initRuntimeRenderPlayback(ctx) {
  const runtime = sharedRuntimeState;
  const qualitySteps = [960, 640, 480, 360, 270];
  let lastCursorMs = 0;
  let seekToken = 0;

  function updatePlayheadCursor(timeMs) {
    lastCursorMs = timeMs;
    ctx.renderLoopIdle = false;
  }

  function setPlaying(shouldPlay) {
    if (shouldPlay && runtime.busyActive) {
      runtime.resumePlaybackAfterBusy = true;
      runtime.appendLogMessage('[LOAD] Play button is still locked until loading finishes.');
      return;
    }
    if (shouldPlay && (!runtime.activeScene || !runtime.renderEngine)) {
      runtime.appendLogMessage('[LOAD] Player not ready yet: scene/renderer not created yet.');
      return;
    }
    if (shouldPlay) {
      const blockers = runtime.listPendingVideoElements();
      if (blockers.length) {
        runtime.resumePlaybackAfterBusy = true;
        if (!runtime.busyTasks.has('video')) runtime.waitForVideosReady(blockers);
        return;
      }
    }

    runtime.isPlayingState = shouldPlay;
    if (shouldPlay) {
      setTimeout(() => {
        if (!runtime.isPlayingState) return;
        try {
          runtime.logVideoAudioState('play');
        } catch (error) {
          runtime.appendLogMessage(`[AUDIO][diag] error: ${error && error.message}`);
        }
      }, 900);
    }
    runtime.stageEl.classList.toggle('is-playing', shouldPlay);
    runtime.isDirty = true;
    runtime.playEl.innerHTML = shouldPlay
      ? `${runtime.iconMarkup.pause}Pause`
      : `${runtime.iconMarkup.play}Play`;
    if (runtime.renderEngine) {
      if (shouldPlay) runtime.renderEngine.playMedia(runtime.audioRate);
      else runtime.renderEngine.pauseMedia();
    }

    if (runtime.activeScene) {
      if (shouldPlay) {
        if (runtime.playheadTimeMs >= runtime.activeScene.durationMs - 5) runtime.playheadTimeMs = 0;
        updatePlayheadCursor(runtime.playheadTimeMs);
        runtime.syncAllAudio({ force: true });
      } else {
        for (const item of runtime.audioTracks) {
          try { item.audioElement.pause(); } catch {}
        }
        if (runtime.mainAudioEl && !runtime.mainAudioBlocked) runtime.mainAudioEl.pause();
      }
    }
    if (typeof window.mcOnPlayStateChanged === 'function') {
      window.mcOnPlayStateChanged(runtime.isPlayingState);
    }
  }

  async function seekTo(timeMs) {
    if (!runtime.activeScene || runtime.busyActive) return;
    runtime.playheadTimeMs = Math.max(0, Math.min(runtime.activeScene.durationMs, timeMs));
    updatePlayheadCursor(runtime.playheadTimeMs);
    runtime.syncAllAudio({ force: true });
    runtime.isDirty = true;
    runtime.updatePlayheadPosition();
    if (runtime.isPlayingState || !runtime.renderEngine) return;

    if (typeof window.mcOnTimeUpdate === 'function') {
      window.mcOnTimeUpdate(runtime.playheadTimeMs, runtime.activeScene.durationMs, runtime.activeScene.fps || 30);
    }
    const token = ++seekToken;
    const prepared = await runtime.renderEngine.prepareMedia(runtime.playheadTimeMs);
    if (token === seekToken && !runtime.isPlayingState && prepared) {
      runtime.renderEngine.renderAt(runtime.playheadTimeMs);
    }
  }

  function tick(timestamp) {
    const deltaMs = runtime.lastFrameTimestamp
      ? Math.min(100, timestamp - runtime.lastFrameTimestamp)
      : 0;
    runtime.lastFrameTimestamp = timestamp;

    if (runtime.isPlayingState && runtime.activeScene) {
      ctx.renderLoopIdle = false;
      runtime.renderErrorCount = 0;
      runtime.playheadTimeMs += deltaMs * (runtime.audioRate || 1);
      if (runtime.playheadTimeMs >= runtime.activeScene.durationMs) {
        runtime.playheadTimeMs = runtime.isLoopEnabled
          ? runtime.playheadTimeMs % runtime.activeScene.durationMs
          : runtime.activeScene.durationMs;
        updatePlayheadCursor(runtime.playheadTimeMs);
        if (runtime.isLoopEnabled) runtime.syncAllAudio({ force: true });
        else setPlaying(false);
      }
      if (runtime.isPlayingState) runtime.syncAllAudio();
    }

    if (!runtime.isScrubbingSeek) {
      const rounded = String(Math.round(runtime.playheadTimeMs));
      if (runtime.seekEl.value !== rounded) {
        runtime.seekEl.value = rounded;
        runtime.syncRangeFill(runtime.seekEl);
      }
    }

    const frameBudgetMs = 1000 / runtime.targetFpsValue;
    const videoFramePending = Boolean(runtime.renderEngine && runtime.renderEngine.videoFramePending);
    const shouldRender = runtime.renderEngine && !runtime.exportRunning && !runtime.busyActive
      && (runtime.isPlayingState || runtime.isDirty || videoFramePending)
      && timestamp - runtime.lastRenderTimestamp >= frameBudgetMs - 1;

    if (shouldRender) {
      runtime.lastRenderTimestamp = timestamp;
      runtime.isDirty = false;
      if (typeof runtime.renderEngine.consumeVideoFrame === 'function') {
        runtime.renderEngine.consumeVideoFrame();
      }
      const renderStartedAt = performance.now();
      try {
        runtime.renderEngine.renderAt(runtime.playheadTimeMs);
        const stats = runtime.renderEngine.stats;
        let statsText = `${stats.layers} layer - ${stats.passes} pass`;
        if (stats.videoPasses) statsText += ` - ${stats.videoPasses} video (${stats.videoUploads} upload)`;
        if (stats.videoAudioOnly) statsText += ` - ${stats.videoAudioOnly} audio-only`;
        if (runtime.statusEl.textContent !== statsText) {
          runtime.statusEl.textContent = statsText;
        }
        if (runtime.statusEl.style.color !== 'rgb(143, 216, 160)') {
          runtime.statusEl.style.color = '#2FBF71';
        }
      } catch (error) {
        if (error.message !== runtime.lastRenderErrorMessage) {
          runtime.lastRenderErrorMessage = error.message;
          runtime.appendLogMessage(`[ERROR] Render: ${error.message}`);
          runtime.showBusyError(`Render failed: ${error.message}`);
        }
        runtime.statusEl.textContent = error.message.slice(0, 60);
        runtime.statusEl.style.color = '#ff8888';
        if (runtime.isPlayingState) setPlaying(false);
      }

      const renderMs = performance.now() - renderStartedAt;
      runtime.smoothedFrameMs = runtime.smoothedFrameMs
        ? runtime.smoothedFrameMs * 0.8 + renderMs * 0.2
        : renderMs;
      runtime.recentFrameTimestamps.push(timestamp);
      while (runtime.recentFrameTimestamps.length && timestamp - runtime.recentFrameTimestamps[0] > 1000) {
        runtime.recentFrameTimestamps.shift();
      }
      runtime.performanceText = `fps ${runtime.recentFrameTimestamps.length} (target ${runtime.targetFpsValue}) | frame ${runtime.smoothedFrameMs.toFixed(0)}ms | budget ${frameBudgetMs.toFixed(0)}ms`;
      maybeLowerQuality(timestamp, frameBudgetMs);
    }

    if (timestamp - runtime.lastStatusUpdateAt >= 250) {
      runtime.lastStatusUpdateAt = timestamp;
      const totalMs = runtime.activeScene ? runtime.activeScene.durationMs : 0;
      runtime.timeLabelEl.textContent = `${(runtime.playheadTimeMs / 1000).toFixed(2)}s / ${(totalMs / 1000).toFixed(2)}s`;
      runtime.audioStateEl.textContent = runtime.describeAudioState();
      runtime.performanceLabelEl.textContent = runtime.isPlayingState
        ? `${runtime.performanceText} | drift ${runtime.renderErrorCount.toFixed(0)}ms`
        : runtime.performanceText;
      runtime.refreshLiveInspectorText();
    }

    if ((runtime.isPlayingState || runtime.isDirty) && typeof window.mcOnTimeUpdate === 'function') {
      window.mcOnTimeUpdate(
        runtime.playheadTimeMs,
        runtime.activeScene ? runtime.activeScene.durationMs : 0,
        runtime.activeScene ? runtime.activeScene.fps || 30 : 30,
      );
    }
    if (runtime.isPlayingState || runtime.isDirty) runtime.updatePlayheadPosition();
    requestAnimationFrame(tick);
  }

  function maybeLowerQuality(now, frameBudgetMs) {
    if (!runtime.autoQualityEl.checked || !runtime.renderEngine) return;
    if (now - runtime.lastQualityDropAt < 2000) return;
    if (runtime.smoothedFrameMs <= frameBudgetMs * 1.25) return;
    const stepIndex = qualitySteps.indexOf(runtime.renderEngine.workHeight);
    if (stepIndex < 0 || stepIndex >= qualitySteps.length - 1) return;

    const nextHeight = qualitySteps[stepIndex + 1];
    const smoothedFrameMs = runtime.smoothedFrameMs;
    runtime.lastQualityDropAt = now;
    runtime.smoothedFrameMs = 0;
    runtime.renderEngine.setResolution(nextHeight);
    runtime.qualityEl.value = String(nextHeight);
    runtime.resolutionLabelEl.textContent = `${runtime.renderEngine.workWidth}x${runtime.renderEngine.workHeight} (canvas ${runtime.viewCanvasEl.width}x${runtime.viewCanvasEl.height})`;
    runtime.fitPreviewStage();
    runtime.appendLogMessage(`[PERF] Lagging (frame ${smoothedFrameMs.toFixed(0)}ms > budget ${frameBudgetMs.toFixed(0)}ms), quality downgraded to ${nextHeight}p.`);
  }

  return {
    updatePlayheadCursor,
    setPlaying,
    seekTo,
    tick,
  };
}
