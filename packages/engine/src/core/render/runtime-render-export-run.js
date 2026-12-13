import { sharedRuntimeState } from '../state/runtime-shared.js';
import { probeExportCapabilities } from '../../effects/webgl/engine/webgl-engine.js';
import { ffmpegAssetsAvailable } from '../../io/ffmpeg/ffmpeg-export.js';
import { createExportProgressHandler } from './runtime-render-export-progress.js';
import {
  resolveExportRangeMs,
  exportFrameCount,
  rangeFileSuffix,
  formatRangeLabel,
} from '../export/export-range.js';

export function initRuntimeRenderExportRun(ctx) {
  const runtime = sharedRuntimeState;
  const setPlaying = (...args) => ctx.setPlaying(...args);
  const selectedExportFps = (...args) => ctx.selectedExportFps(...args);
  const selectedExportCodec = (...args) => ctx.selectedExportCodec(...args);
  const clampOutputHeight = (...args) => ctx.clampOutputHeight(...args);
  const formatDurationMs = (...args) => ctx.formatDurationMs(...args);
  const sparkline = (...args) => ctx.sparkline(...args);
  const formatBytes = (...args) => ctx.formatBytes(...args);
  const setExportStatus = (...args) => ctx.setExportStatus(...args);
  const finishExportEarly = (...args) => ctx.finishExportEarly(...args);
  const presentExportResult = (...args) => ctx.presentExportResult(...args);

  async function runExport() {
    if (runtime.exportRunning || runtime.busyActive || !runtime.renderEngine || !runtime.activeScene) return;

    runtime.exportRunning = true;
    runtime.exportCancelRequested = false;
    runtime.exportStateText = 'running';
    runtime.exportErrorMessage = '';
    runtime.exportStartEl.disabled = true;
    runtime.isDirty = false;
    if (runtime.isPlayingState) setPlaying(false);
    if (runtime.mainAudioEl && !runtime.mainAudioEl.paused) runtime.mainAudioEl.pause();
    runtime.exportResultEl.textContent = '';
    if (runtime.exportResultUrl) {
      URL.revokeObjectURL(runtime.exportResultUrl);
      runtime.exportResultUrl = null;
    }
    runtime.startBusyTask('export', 'Exporting video…');

    const previousWorkHeight = runtime.renderEngine.workHeight;
    const fps = selectedExportFps();
    const resolutionChoice = runtime.exportResolutionEl.value;
    const aspect = runtime.activeScene.height
      ? runtime.activeScene.width / runtime.activeScene.height
      : 1;
    let requestedHeight;
    if (resolutionChoice === 'same') requestedHeight = previousWorkHeight;
    else if (aspect < 1) requestedHeight = Number(resolutionChoice) / aspect;
    else requestedHeight = Number(resolutionChoice);
    const outputHeight = clampOutputHeight(requestedHeight);
    if (outputHeight !== requestedHeight) {
      runtime.appendLogMessage(`[EXPORT] Resolution downgraded to height ${outputHeight}px: ${ctx.outputHeightLimitNote}`);
    }
    const bitrateFactor = Number(runtime.exportBitrateEl.value) || 0.08;
    const outputWidth = Math.round(outputHeight * aspect);
    const collectedTracks = runtime.collectExportAudioTracks();
    runtime.appendLogMessage(`[EXPORT][AUDIO] ${collectedTracks ? collectedTracks.length : 0} audio tracks collected`);
    if (runtime.renderEngine.exp) {
      runtime.appendLogMessage(`[EXPORT][EXP] EXPERIMENT ACTIVE: ${runtime.renderEngine.exp.active.join(' | ')}`);
    }
    try {
      runtime.logVideoAudioState('export');
    } catch (error) {
      runtime.appendLogMessage(`[AUDIO][diag] error: ${error && error.message}`);
    }

    const wantsAudio = Boolean(collectedTracks || runtime.mainAudioEl || runtime.mainAudioUrl);
    setExportStatus('checking device encoder support…');
    const codec = selectedExportCodec();
    const probe = await probeExportCapabilities({
      width: outputWidth,
      height: outputHeight,
      bitrate: 6000000,
      fps,
      needAudio: wantsAudio,
      codec,
    });
    runtime.appendLogMessage(`[EXPORT] Probe: mode=${probe.mode}, video.ok=${probe.video.ok}${probe.video.reason ? ` (${probe.video.reason})` : ''}, audio.requested=${wantsAudio}, audio.ok=${probe.audio.ok}${probe.audio.reason ? ` (${probe.audio.reason})` : ''}`);

    // FFmpeg WASM is only a real fallback when its deployment assets
    // exist on this server. Without them, deciding "fall back to
    // FFmpeg" for missing AAC/H.264 just renders frames into a dead
    // end; treat it as unavailable so the user is asked up front.
    const ffmpegDecisionNeeded = codec === 'h265'
      || probe.mode === 'none'
      || (wantsAudio && (probe.mode !== 'webcodecs' || !probe.audio.ok));
    const ffmpegAllowed = globalThis.MC_DISABLE_FFMPEG_FALLBACK !== true
      && (!ffmpegDecisionNeeded || await ffmpegAssetsAvailable());
    if (ffmpegDecisionNeeded && !ffmpegAllowed) {
      runtime.appendLogMessage('[EXPORT] FFmpeg WASM assets not available on this server; not using it as fallback.');
    }
    let useFfmpeg = false;
    let includeAudio = wantsAudio && probe.audio.ok;

    if (codec === 'h265') {
      if (!ffmpegAllowed) {
        const reason = 'H.265 export needs the FFmpeg WASM assets, which are not available on this server. Choose H.264 instead.';
        runtime.appendLogMessage(`[EXPORT] Cannot export: ${reason}`);
        setExportStatus(`FAILED: ${reason}`);
        runtime.showBusyError(`Export is not supported on this device: ${reason}`);
        finishExportEarly('failed', reason);
        return;
      }
      runtime.appendLogMessage('[EXPORT] H.265 codec selected: using FFmpeg WASM (fallback).');
      useFfmpeg = true;
    }
    if (probe.mode === 'none') {
      if (ffmpegAllowed) {
        runtime.appendLogMessage(`[EXPORT] No primary export path (${probe.reason || 'not supported'}); using FFmpeg WASM.`);
        useFfmpeg = true;
      } else {
        const reason = probe.reason || 'this device has no supported export path';
        runtime.appendLogMessage(`[EXPORT] Cannot export: ${reason}`);
        setExportStatus(`FAILED: ${reason}`);
        runtime.showBusyError(`Export is not supported on this device: ${reason}`);
        finishExportEarly('failed', reason);
        return;
      }
    } else if (probe.mode !== 'webcodecs' && wantsAudio && ffmpegAllowed) {
      runtime.appendLogMessage('[EXPORT] WebCodecs is not available for audio; using FFmpeg WASM.');
      useFfmpeg = true;
    }

    if (wantsAudio && !probe.audio.ok) {
      if (ffmpegAllowed) {
        runtime.appendLogMessage(`[EXPORT] WebCodecs audio failed: ${probe.audio.reason || 'audio encoder not ready'}`);
        runtime.appendLogMessage('[EXPORT] Falling back to FFmpeg WASM');
        if (probe.mode !== 'webcodecs') useFfmpeg = true;
        includeAudio = wantsAudio;
      } else {
        const reason = probe.audio.reason || 'audio encoder not ready';
        runtime.appendLogMessage(`[EXPORT] Audio requested but not supported: ${reason}`);
        const choice = await runtime.askAudioProblem({
          intro: 'The audio encoder (AAC) is not supported on this device. The video can still be exported without sound.',
          lines: [reason],
          canPartial: false,
        });
        if (choice !== 'noaudio') {
          setExportStatus(`cancelled: audio not supported (${reason})`);
          runtime.appendLogMessage('[EXPORT] Cancelled by user: audio not supported.');
          finishExportEarly('cancelled', 'cancelled by user: audio not supported');
          return;
        }
        includeAudio = false;
        setExportStatus('audio not supported - export without audio');
      }
    }

    let tracksForExport = collectedTracks;
    if (includeAudio) {
      setExportStatus('check file audio…');
      const sources = collectedTracks
        ? collectedTracks.map((track) => ({ url: track.url, label: track.label || 'layer audio' }))
        : [{ url: runtime.mainAudioUrl, label: 'Audio project' }];
      let report = { ok: [], failed: [] };
      try {
        report = await runtime.preflightAudioSources(sources, {
          sampleRate: 48000,
          onProgress: (progress) => {
            if (progress.message) setExportStatus(progress.message);
          },
          isCancelled: () => runtime.exportCancelRequested,
        });
      } catch (error) {
        runtime.appendLogMessage(`[EXPORT][AUDIO] Preflight error (skipped): ${error && error.message}`);
      }
      if (runtime.exportCancelRequested) {
        setExportStatus('cancelled while checking audio');
        runtime.clearAudioCache();
        finishExportEarly('cancelled');
        return;
      }
      if (report.failed.length) {
        const allFailed = report.ok.length === 0;
        runtime.appendLogMessage(`[EXPORT][AUDIO] Preflight: ${report.failed.length} source failed, ${report.ok.length} ok`);
        for (const failed of report.failed) {
          runtime.appendLogMessage(`[EXPORT][AUDIO] Failed: ${failed.label}: ${failed.reason}`);
        }
        const choice = await runtime.askAudioProblem({
          intro: allFailed
            ? 'All audio sources failed to decode on this device, so the video will have no sound if you continue. No frames have been rendered yet.'
            : `${report.failed.length} from ${report.failed.length + report.ok.length} audio sources failed to decode. No frames have been rendered yet.`,
          lines: report.failed.map((failed) => `• ${failed.label}: ${failed.reason}`),
          canPartial: !allFailed,
        });
        if (choice === 'cancel') {
          setExportStatus('cancelled: audio failed to decode');
          runtime.appendLogMessage('[EXPORT] Cancelled by user: audio failed to decode.');
          runtime.clearAudioCache();
          finishExportEarly('cancelled', 'cancelled by user: audio failed to decode');
          return;
        }
        if (choice === 'noaudio' || allFailed) {
          includeAudio = false;
          // Without audio the FFmpeg fallback is no longer needed when
          // a native recorder path exists; forcing it made video-only
          // export depend on the FFmpeg WASM assets being present.
          if (probe.mode === 'mediarecorder' && codec !== 'h265') useFfmpeg = false;
          runtime.clearAudioCache();
          setExportStatus('export without audio');
          runtime.appendLogMessage('[EXPORT][AUDIO] User chose to export without audio.');
        } else {
          const okUrls = new Set(report.ok.map((item) => item.url));
          tracksForExport = collectedTracks && collectedTracks.filter((track) => okUrls.has(track.url));
          runtime.appendLogMessage(`[EXPORT][AUDIO] Continuing with ${report.ok.length} sources; ${report.failed.length} skipped.`);
        }
      }
    }

    const modeLabel = useFfmpeg
      ? 'FFmpeg WASM (fallback)'
      : probe.mode === 'webcodecs' ? 'WebCodecs' : 'MediaRecorder (real-time)';
    runtime.appendLogMessage(`[EXPORT] Start: ${outputWidth}x${outputHeight} @ ${fps}fps, codec ${codec.toUpperCase()}, mode ${modeLabel}`);
    if (includeAudio && runtime.audioRate !== 1) {
      runtime.appendLogMessage(runtime.pitchKeepEl.checked
        ? `[EXPORT] Audio speed ${runtime.audioRate.toFixed(3)}x: preview pitch is preserved, but in the exported file it drops as well (no time-stretch yet).`
        : `[EXPORT] Audio speed ${runtime.audioRate.toFixed(3)}x applied to the exported audio track.`);
    }
    runtime.renderEngine.setResolution(outputHeight);
    runtime.fitPreviewStage();

    const actualWidth = runtime.renderEngine.workWidth;
    const actualHeight = runtime.renderEngine.workHeight;
    const bitrate = Math.min(80000000, Math.round(actualWidth * actualHeight * fps * bitrateFactor));
    const startInputSec = Math.max(0, Number(document.getElementById('expStartSec')?.value) || 0);
    const endInputSec = Number(document.getElementById('expEndSec')?.value);
    const range = resolveExportRangeMs({
      startMs: startInputSec * 1000,
      endMs: endInputSec > 0 ? endInputSec * 1000 : null,
      durationMs: runtime.activeScene.durationMs || 0,
    });
    const { startMs, endMs, rangeMs } = range;
    const totalFrames = exportFrameCount(rangeMs, fps);
    runtime.appendLogMessage(
      `[EXPORT] Range ${formatRangeLabel(range)}: ${Math.round(startMs)}ms-${Math.round(endMs)}ms `
      + `of ${Math.round(range.durationMs)}ms (${Math.round(rangeMs)}ms, ${totalFrames} frames `
      + `@ ${fps}fps, first frame at ${Math.round(startMs)}ms)`,
    );
    if (includeAudio) {
      runtime.appendLogMessage(
        `[EXPORT][AUDIO] Audio trimmed to range ${Math.round(startMs)}ms-${Math.round(endMs)}ms `
        + `(${Math.round(rangeMs)}ms), synced to first frame at ${Math.round(startMs)}ms`,
      );
    }
    const frameTimes = [];
    runtime.exportBarEl.value = 0;
    runtime.exportBarEl.max = totalFrames;

    const startedAt = performance.now();
    const realtimeCapture = probe.mode !== 'webcodecs' && !useFfmpeg;
    runtime.renderEngine.setMediaMode(realtimeCapture ? 'preview' : 'export');
    const previousDirectVideo = runtime.renderEngine.directVideoEnabled;
    if (realtimeCapture) runtime.renderEngine.playMedia(1);
    else runtime.renderEngine.pauseMedia();

    const handleExportProgress = createExportProgressHandler({
      runtime,
      setExportStatus,
      formatDurationMs,
      sparkline,
      formatBytes,
      frameTimes,
    });

    function selectedAudioSampleRate() {
      const select = document.getElementById('expAudioSr');
      const value = select ? select.value : 'auto';
      return value === 'auto' ? 44100 : Number(value) || 44100;
    }

    try {
      const exportOptions = {
        canvas: runtime.viewCanvasEl,
        prepareFrame: realtimeCapture
          ? null
          : (timeMs) => runtime.renderEngine.prepareMedia(Math.min(timeMs, runtime.activeScene.durationMs)),
        renderFrame: (timeMs) => runtime.renderEngine.renderAt(Math.min(timeMs, runtime.activeScene.durationMs)),
        startMs,
        endMs,
        range,
        fps,
        bitrate,
        codec,
        forceFFmpeg: useFfmpeg,
        audio: includeAudio ? {
          tracks: tracksForExport,
          url: tracksForExport ? '' : runtime.mainAudioUrl,
          rate: runtime.audioRate,
          offsetMs: runtime.audioOffsetMs,
          inTimeMs: runtime.firstAudioInTimeMs(),
          sampleRate: selectedAudioSampleRate(),
          bitrate: 128000,
        } : null,
        isCancelled: () => runtime.exportCancelRequested,
        onProgress: handleExportProgress,
      };

      let result;
      try {
        result = await runtime.exportVideo(exportOptions);
      } catch (error) {
        let retryWithoutAudio = false;
        if (error.audioFailure && !runtime.exportCancelRequested) {
          const choice = await runtime.askAudioProblem({
            intro: 'Audio processing failed during export. The export can be retried without sound.',
            lines: [error.message],
            canPartial: false,
          });
          retryWithoutAudio = choice === 'noaudio';
        }
        if (!retryWithoutAudio) throw error;
        runtime.appendLogMessage('[EXPORT] Audio failed; user chose to continue without audio.');
        includeAudio = false;
        setExportStatus('audio failed - continue without audio');
        result = await runtime.exportVideo({ ...exportOptions, audio: null, forceFFmpeg: false });
      }

      const elapsedMs = performance.now() - startedAt;
      // MediaRecorder fallback produces WebM; the file name must match
      // the actual container, not always claim MP4.
      const extension = result.blob && /webm/i.test(result.blob.type || '')
        ? 'webm' : 'mp4';
      const filename = `${(runtime.activeScene.title || 'preset').replace(/[^\w.-]+/g, '_')}-${actualHeight}p${fps}fps${rangeFileSuffix(range)}.${extension}`;
      runtime.appendLogMessage(
        `[EXPORT] File ${filename}: range ${formatRangeLabel(range)} (${Math.round(rangeMs)}ms)`,
      );

      if (runtime.exportCancelRequested || result.status === 'cancelled' || result.cancelled) {
        runtime.exportStateText = 'cancelled';
        setExportStatus(`cancelled at frame ${result.frames} (${formatDurationMs(elapsedMs)})`);
        runtime.appendLogMessage(`[EXPORT] Cancelled after ${result.frames} frame.`);
        try { window.dispatchEvent(new CustomEvent('mc-export-cancelled')); } catch {}
      } else {
        if (result.status !== 'success' || !result.blob) {
          throw new Error(`Export did not complete correctly (status: ${result.status || 'unknown'}).`);
        }
        presentExportResult(result, filename, elapsedMs, frameTimes, actualWidth, actualHeight, range);
      }
    } catch (error) {
      runtime.exportStateText = runtime.exportCancelRequested ? 'cancelled' : 'failed';
      runtime.exportErrorMessage = error.message;
      if (error.audioFailure) {
        setExportStatus(`FAILED (audio): ${error.message}`);
        runtime.appendLogMessage(`[EXPORT] Audio failed -> export cancelled: ${error.message}`);
        runtime.showBusyError(`Audio was requested but processing failed. Export cancelled to avoid producing a video without sound.\n\n${error.message}`);
      } else if (runtime.exportCancelRequested) {
        setExportStatus(`cancelled: ${error.message}`);
        runtime.appendLogMessage(`[EXPORT] Cancelled: ${error.message}`);
      } else {
        setExportStatus(`FAILED: ${error.message}`);
        runtime.appendLogMessage(`[EXPORT] Failed: ${error.message}`);
        runtime.showBusyError(`Export failed: ${error.message}`);
      }
      try {
        window.dispatchEvent(new CustomEvent('mc-export-error', {
          detail: { message: error.message || String(error) },
        }));
      } catch {}
    } finally {
      runtime.clearAudioCache();
      runtime.exportRunning = false;
      runtime.finishBusyTask('export');
      runtime.exportStartEl.disabled = false;
      runtime.renderEngine.directVideoEnabled = previousDirectVideo;
      runtime.renderEngine.setMediaMode('preview');
      runtime.renderEngine.pauseMedia();
      runtime.renderEngine.setResolution(previousWorkHeight);
      runtime.fitPreviewStage();
      runtime.isDirty = true;
      runtime.resolutionLabelEl.textContent = `${runtime.renderEngine.workWidth}x${runtime.renderEngine.workHeight} (canvas ${runtime.viewCanvasEl.width}x${runtime.viewCanvasEl.height})`;
    }
  }

  return {
    runExport,
  };
}
