import { runFFmpegFrameExport, muxVideoWithAudioFFmpeg } from '../../io/ffmpeg/ffmpeg-export.js';

export function initRuntimeExportOrchestrate(ctx) {
  const DEFAULT_SAMPLE_RATE = ctx.DEFAULT_SAMPLE_RATE;
  const waitMs = ctx.waitMs;
  const errorMessage = ctx.errorMessage;
  const hasAudioRequest = ctx.hasAudioRequest;
  const mixAudioTracks = (...args) => ctx.mixAudioTracks(...args);
  const createSnapshotCanvas = (...args) => ctx.createSnapshotCanvas(...args);
  const drawSnapshot = (...args) => ctx.drawSnapshot(...args);
  const classifyExportFailure = (...args) => ctx.classifyExportFailure(...args);
  const shouldFallbackToFfmpeg = (...args) => ctx.shouldFallbackToFfmpeg(...args);
  const evenDimension = (...args) => ctx.evenDimension(...args);
  const exportWithWebCodecs = (...args) => ctx.exportWithWebCodecs(...args);

  function buildAudioMixRequest(audio, startMs, endMs) {
    return {
      url: audio.url,
      tracks: audio.tracks || null,
      startMs,
      endMs,
      rate: audio.rate,
      offsetMs: audio.offsetMs,
      inTimeMs: audio.inTimeMs || 0,
      sampleRate: audio.sampleRate || DEFAULT_SAMPLE_RATE,
      channels: 2,
    };
  }

  function announceFfmpegFallback(onProgress) {
    onProgress({
      phase: 'fallback',
      stage: 'fallback-select',
      message: 'Using FFmpeg WASM (software encoding, may be slow) as audio/video fallback.',
    });
  }

  async function exportVideo(options = {}) {
    const {
      onProgress = () => {},
      isCancelled = () => false,
      audio = null,
      forceFFmpeg = false,
      codec = 'h264',
    } = options;
    const audioRequested = hasAudioRequest(audio);

    if (forceFFmpeg) {
      console.warn(`[Export] Falling back to FFmpeg WASM${audioRequested ? ' (audio requested)' : ''}`);
      onProgress({
        phase: 'fallback',
        stage: 'select',
        message: audioRequested ? 'WebCodecs audio failed' : 'WebCodecs video not used',
      });
      announceFfmpegFallback(onProgress);
    } else {
      try {
        return await exportWithWebCodecs(options);
      } catch (error) {
        const failureKind = classifyExportFailure(error);
        if (failureKind === 'cancelled' || isCancelled() || !shouldFallbackToFfmpeg(error)) {
          throw error;
        }

        console.warn(
          `[Export] WebCodecs ${failureKind === 'audio' ? 'audio' : 'codec'} failed: ${error.message}`,
        );
        console.warn('[Export] Falling back to FFmpeg WASM');
        onProgress({
          phase: 'fallback',
          stage: 'select',
          message: `${failureKind === 'audio' ? 'WebCodecs audio failed' : 'WebCodecs video codec failed'}: ${error.message || ''}`.trim(),
        });

        if (failureKind === 'audio' && audioRequested) {
          const hybridResult = await tryHybridExport(options);
          if (hybridResult) return hybridResult;
        }
        announceFfmpegFallback(onProgress);
      }
    }

    return exportWithFfmpeg(options, { audioRequested, codec });
  }

  async function tryHybridExport(options) {
    const {
      onProgress = () => {},
      isCancelled = () => false,
      audio = null,
      startMs = 0,
      endMs,
    } = options;

    onProgress({
      phase: 'fallback',
      stage: 'hybrid',
      message: 'Preparing audio (fast mode)…',
    });

    let mixedAudio;
    try {
      mixedAudio = await mixAudioTracks({
        ...buildAudioMixRequest(audio, startMs, endMs),
        onProgress,
      });
    } catch (error) {
      const wrapped = new Error(`Audio mix failed to prepare: ${errorMessage(error)}`);
      wrapped.audioFailure = true;
      wrapped.cause = error;
      throw wrapped;
    }

    if (!mixedAudio || !mixedAudio.length) {
      const error = new Error(
        'Audio mix is empty; export cancelled to avoid producing a video without sound.',
      );
      error.audioFailure = true;
      throw error;
    }

    onProgress({
      phase: 'fallback',
      stage: 'hybrid',
      message: 'WebCodecs video + FFmpeg audio (fast mode).',
    });

    let videoResult;
    try {
      videoResult = await exportWithWebCodecs({ ...options, audio: null, forceFFmpeg: undefined });
    } catch (error) {
      const failureKind = classifyExportFailure(error);
      if (isCancelled() || failureKind === 'cancelled' || failureKind === 'renderer') throw error;
      onProgress({
        phase: 'fallback',
        stage: 'hybrid-fail',
        message: `WebCodecs video unavailable: ${errorMessage(error)}`,
      });
      return null;
    }

    if (!videoResult) return null;
    if (videoResult.cancelled || videoResult.status === 'cancelled') return videoResult;
    if (videoResult.status !== 'success' || !videoResult.blob) return null;
    if (isCancelled()) return videoResult;

    try {
      const videoBytes = new Uint8Array(await videoResult.blob.arrayBuffer());
      const muxedResult = await muxVideoWithAudioFFmpeg({
        videoBytes,
        videoCodec: videoResult.codec,
        width: videoResult.width,
        height: videoResult.height,
        fps: videoResult.fps,
        frames: videoResult.frames,
        renderAudio: async () => mixedAudio,
        onProgress,
        isCancelled,
      });
      muxedResult.profile = videoResult.profile;
      muxedResult.bitrate = videoResult.bitrate;
      return muxedResult;
    } catch (error) {
      if (error && error.ffmpegFailure) throw error;
      onProgress({
        phase: 'fallback',
        stage: 'hybrid-fail',
        message: `FFmpeg audio mux failed: ${errorMessage(error)}`,
      });
      return null;
    }
  }

  async function exportWithFfmpeg(options, { audioRequested, codec }) {
    const {
      canvas,
      renderFrame,
      prepareFrame = null,
      startMs = 0,
      endMs,
      fps = 30,
      bitrate = 6000000,
      onProgress = () => {},
      isCancelled = () => false,
      audio = null,
    } = options;

    console.log('[Export] Loading FFmpeg WASM...');
    onProgress({
      phase: 'fallback',
      stage: 'ffmpeg-load',
      message: 'Loading FFmpeg WASM...',
    });

    const snapshot = createSnapshotCanvas(
      evenDimension(canvas.width),
      evenDimension(canvas.height),
      canvas,
    );
    return runFFmpegFrameExport({
      canvas,
      snapshot,
      renderFrame,
      prepareFrame,
      startMs,
      endMs,
      fps,
      bitrate,
      codec,
      audioRequested,
      renderAudio: audioRequested
        ? () => mixAudioTracks({
          ...buildAudioMixRequest(audio, startMs, endMs),
          onProgress,
        })
        : null,
      onProgress,
      isCancelled,
    });
  }

  async function exportWithMediaRecorder({
    canvas,
    snapshot,
    renderFrame,
    startMs,
    intervalMs,
    totalFrames,
    fps,
    report,
    isCancelled,
  }) {
    const captureCanvas = snapshot && snapshot.canvas
      && typeof snapshot.canvas.captureStream === 'function'
      ? snapshot.canvas
      : canvas;
    if (typeof captureCanvas.captureStream !== 'function') {
      throw new Error('This browser supports neither WebCodecs nor captureStream.');
    }

    const stream = captureCanvas.captureStream(0);
    const videoTrack = stream.getVideoTracks()[0];
    // Prefer an MP4/H.264 recording when the browser offers one: this
    // fallback runs when WebCodecs has no H.264, and the user asked for
    // MP4, so a WebM file should be the last resort, not the default.
    const mimeType = [
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ].find((candidate) => MediaRecorder.isTypeSupported(candidate)) || 'video/webm';
    const recordedChunks = [];
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 6000000,
    });
    recorder.ondataavailable = (event) => {
      if (event.data.size) recordedChunks.push(event.data);
    };
    const stopped = new Promise((resolve) => {
      recorder.onstop = resolve;
    });

    recorder.start();
    const startedAt = performance.now();
    const recentFrameTimes = [];
    let renderedFrames = 0;

    for (let frameIndex = 0; frameIndex < totalFrames && !isCancelled(); frameIndex += 1) {
      const frameStarted = performance.now();
      renderFrame(startMs + frameIndex * intervalMs);
      drawSnapshot(snapshot, canvas, canvas.width, canvas.height);
      videoTrack.requestFrame();
      renderedFrames += 1;

      const frameDurationMs = performance.now() - frameStarted;
      recentFrameTimes.push(frameDurationMs);
      if (recentFrameTimes.length > 60) recentFrameTimes.shift();
      const averageFrameMs = recentFrameTimes.reduce((sum, value) => sum + value, 0)
        / recentFrameTimes.length;

      report({
        phase: 'render',
        frame: frameIndex + 1,
        msPerFrame: frameDurationMs,
        avgMs: averageFrameMs,
        minMs: Math.min(...recentFrameTimes),
        maxMs: Math.max(...recentFrameTimes),
        renderFps: 1000 / averageFrameMs,
        etaMs: 0,
        encodedBytes: 0,
        realtime: true,
      });

      await waitMs(Math.max(0, intervalMs - (performance.now() - frameStarted)));
    }

    recorder.stop();
    await stopped;

    const cancelled = isCancelled();
    if (cancelled) {
      try {
        videoTrack.stop();
      } catch {}
    }

    // Blob type must name the real container so the saved file extension
    // (derived from blob.type) matches the bytes.
    const blob = new Blob(recordedChunks, { type: mimeType.split(';')[0] });
    const result = {
      status: cancelled ? 'cancelled' : 'success',
      blob,
      codec: mimeType,
      width: canvas.width,
      height: canvas.height,
      fps,
      frames: renderedFrames,
      mode: 'mediarecorder',
      realtime: true,
      cancelled,
      elapsedMs: performance.now() - startedAt,
    };
    report({ phase: 'done', ...result, bytes: blob.size });
    return result;
  }

  return {
    exportVideo,
    exportWithMediaRecorder,
  };
}
