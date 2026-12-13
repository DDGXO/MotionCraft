import {
  detectExportApis,
  probeVideoEncoderProfile,
  Mp4PacketMuxer,
  MAX_VIDEO_PACKET_QUEUE,
} from '../../effects/webgl/engine/webgl-engine.js';
import { exportFrameCount, exportFrameTimeMs } from './export-range.js';

export function initRuntimeExportWebCodecs(ctx) {
  const DEFAULT_SAMPLE_RATE = ctx.DEFAULT_SAMPLE_RATE;
  const waitMs = ctx.waitMs;
  const hasAudioRequest = ctx.hasAudioRequest;
  const encodeMixedAudio = (...args) => ctx.encodeMixedAudio(...args);
  const exportWithMediaRecorder = (...args) => ctx.exportWithMediaRecorder(...args);

  function createSnapshotCanvas(width, height, fallbackCanvas) {
    if (typeof document === 'undefined' || !document.createElement) {
      return { canvas: fallbackCanvas, ctx: null };
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof ctx.drawImage !== 'function') {
      return { canvas: fallbackCanvas, ctx: null };
    }
    return { canvas, ctx };
  }

  function drawSnapshot(snapshot, sourceCanvas, width, height) {
    // Tile-based mobile GPUs may hand drawImage an unfinished WebGL
    // buffer; finish the frame before capturing it.
    try {
      const gl = sourceCanvas.getContext('webgl2') || sourceCanvas.getContext('webgl');
      if (gl && typeof gl.finish === 'function') gl.finish();
    } catch {}
    if (snapshot.ctx) {
      // The snapshot must be fully opaque. A transparent snapshot
      // reaches hardware H.264 encoders as zeroed YUV planes, which
      // decode as solid green, so paint an opaque base first and let
      // the rendered frame cover it.
      snapshot.ctx.globalCompositeOperation = 'source-over';
      snapshot.ctx.fillStyle = '#000';
      snapshot.ctx.fillRect(0, 0, width, height);
      snapshot.ctx.drawImage(sourceCanvas, 0, 0, width, height);
    }
    return snapshot.canvas;
  }

  function classifyExportFailure(error) {
    if (!error) return 'unknown';
    if (error.cancelled || error.name === 'AbortError' || error.name === 'CancelledError') {
      return 'cancelled';
    }
    if (error.audioFailure) return 'audio';
    if (error.codecFailure) return 'codec';
    if (error.muxFailure) return 'mux';
    if (error.ffmpegFailure) return 'ffmpeg';
    if (error.renderFailure) return 'renderer';
    return 'unknown';
  }

  function shouldFallbackToFfmpeg(error) {
    const kind = classifyExportFailure(error);
    return kind === 'audio' || kind === 'codec' || kind === 'mux';
  }

  function markAsCodecFailure(error) {
    if (error && typeof error === 'object'
      && !error.codecFailure && !error.audioFailure && !error.muxFailure) {
      try {
        error.codecFailure = true;
      } catch {}
    }
    return error;
  }

  const evenDimension = (value) => value - (value % 2);

  async function exportWithWebCodecs({
    canvas,
    renderFrame,
    prepareFrame = null,
    startMs = 0,
    endMs,
    fps = 30,
    bitrate = 6000000,
    onProgress = () => {},
    isCancelled = () => false,
    keyFrameEverySec = 2,
    audio = null,
  }) {
    const width = evenDimension(canvas.width);
    const height = evenDimension(canvas.height);
    const frameIntervalMs = 1000 / fps;
    // End time is exclusive: a 3000ms range at 30fps is 90 frames,
    // the last one starting at 2966.7ms, not a 91st frame at 3000ms.
    const totalFrames = exportFrameCount(endMs - startMs, fps);
    const exportApis = detectExportApis();
    const snapshot = createSnapshotCanvas(width, height, canvas);
    const audioRequested = hasAudioRequest(audio);
    const startedAt = performance.now();
    const report = (update) => onProgress({
      total: totalFrames,
      elapsedMs: performance.now() - startedAt,
      ...update,
    });

    if (!exportApis.webcodecs) {
      if (audioRequested) {
        throw new Error('Audio export requires WebCodecs (VideoEncoder + AudioEncoder). This browser has no WebCodecs, and MediaRecorder mode cannot include audio. Choose video-only export, or use a browser that supports WebCodecs.');
      }
      report({
        phase: 'prepare',
        stage: 'fallback',
        message: 'WebCodecs unavailable: using MediaRecorder (real-time, no audio)',
      });
      const recorded = await exportWithMediaRecorder({
        canvas,
        snapshot,
        renderFrame,
        startMs,
        intervalMs: frameIntervalMs,
        totalFrames,
        fps,
        report,
        isCancelled,
      });
      recorded.status = recorded.cancelled ? 'cancelled' : 'success';
      recorded.audio = null;
      report({ phase: 'done', ...recorded, bytes: recorded.blob.size });
      return recorded;
    }

    const videoProfile = await probeVideoEncoderProfile({ width, height, bitrate, fps });
    if (!videoProfile) {
      if (!audioRequested) {
        // WebCodecs exists but has no H.264 profile on this device;
        // MediaRecorder still produces a video-only file, so do not
        // force the FFmpeg WASM fallback for a silent export.
        report({
          phase: 'prepare',
          stage: 'fallback',
          message: 'No H.264 encoder profile: using MediaRecorder (real-time, no audio)',
        });
        const recorded = await exportWithMediaRecorder({
          canvas,
          snapshot,
          renderFrame,
          startMs,
          intervalMs: frameIntervalMs,
          totalFrames,
          fps,
          report,
          isCancelled,
        });
        recorded.status = recorded.cancelled ? 'cancelled' : 'success';
        recorded.audio = null;
        report({ phase: 'done', ...recorded, bytes: recorded.blob.size });
        return recorded;
      }
      const error = new Error('No video codec (H.264) is supported by this browser encoder.');
      error.codecFailure = true;
      throw error;
    }

    onProgress({
      phase: 'start',
      total: totalFrames,
      codec: videoProfile.id,
      width,
      height,
      bitrate,
      fps,
    });

    let encodedAudio = null;
    let audioSummary = null;
    if (audioRequested) {
      report({ phase: 'audio', stage: 'prepare' });
      try {
        encodedAudio = await encodeMixedAudio({
          url: audio.url,
          tracks: audio.tracks || null,
          startMs,
          endMs,
          rate: audio.rate,
          offsetMs: audio.offsetMs,
          inTimeMs: audio.inTimeMs || 0,
          sampleRate: audio.sampleRate || DEFAULT_SAMPLE_RATE,
          bitrate: audio.bitrate || 128000,
          onProgress: (update) => report(update),
        });
      } catch (error) {
        report({ phase: 'audio', stage: 'failed', message: error.message });
        const wrapped = new Error(
          `Export cancelled: the requested audio track failed to prepare (${error.message}).`,
        );
        wrapped.audioFailure = true;
        throw wrapped;
      }
    }

    report({ phase: 'mux', stage: 'open' });
    let muxer;
    try {
      muxer = await Mp4PacketMuxer.create({ fps });
    } catch (error) {
      if (audioRequested) {
        const wrapped = error && typeof error === 'object' ? error : new Error(String(error));
        wrapped.muxFailure = true;
        throw wrapped;
      }
      // Muxer module unreachable (offline/CDN blocked): a silent export
      // can still finish through MediaRecorder instead of dying on the
      // FFmpeg WASM fallback, whose assets may also be absent.
      report({
        phase: 'prepare',
        stage: 'fallback',
        message: 'MP4 muxer unavailable: using MediaRecorder (real-time, no audio)',
      });
      const recorded = await exportWithMediaRecorder({
        canvas,
        snapshot,
        renderFrame,
        startMs,
        intervalMs: frameIntervalMs,
        totalFrames,
        fps,
        report,
        isCancelled,
      });
      recorded.status = recorded.cancelled ? 'cancelled' : 'success';
      recorded.audio = null;
      report({ phase: 'done', ...recorded, bytes: recorded.blob.size });
      return recorded;
    }
    muxer.addVideoTrack();
    if (encodedAudio) muxer.addAudioTrack(encodedAudio.codec || 'aac');
    await muxer.start();

    if (encodedAudio) {
      for (const packet of encodedAudio.packets) {
        await muxer.queueAudioPacket(packet.chunk, packet.metadata);
      }
      audioSummary = {
        codec: encodedAudio.codec || 'aac',
        packets: encodedAudio.packets.length,
        sampleRate: encodedAudio.sampleRate,
        channels: encodedAudio.channels,
        seconds: encodedAudio.seconds,
        bytes: muxer.audioByteLength,
      };
      report({ phase: 'audio', stage: 'ok', ...encodedAudio });
    }

    let encoderError = null;
    const frameStartedAt = new Map();
    const encoderStats = {
      outputCount: 0,
      totalLatency: 0,
      minLatency: Infinity,
      maxLatency: 0,
      maxQueue: 0,
    };
    const encoder = new VideoEncoder({
      output: (chunk, metadata) => {
        const queuedAt = frameStartedAt.get(chunk.timestamp);
        if (queuedAt !== undefined) {
          const latency = performance.now() - queuedAt;
          frameStartedAt.delete(chunk.timestamp);
          encoderStats.outputCount += 1;
          encoderStats.totalLatency += latency;
          encoderStats.minLatency = Math.min(encoderStats.minLatency, latency);
          encoderStats.maxLatency = Math.max(encoderStats.maxLatency, latency);
        }
        muxer.queueFrame(chunk, metadata);
      },
      error: (error) => { encoderError = error; },
    });

    try {
      encoder.configure(videoProfile.config);
    } catch (error) {
      try {
        encoder.close();
      } catch {}
      const wrapped = new Error(
        `VideoEncoder rejected configuration ${videoProfile.id} ${width}x${height}: ${error.message}`,
      );
      wrapped.codecFailure = true;
      throw wrapped;
    }

    const keyFrameInterval = Math.max(1, Math.round(fps * keyFrameEverySec));
    const recentFrameTimes = [];
    let fastestFrameMs = Infinity;
    let slowestFrameMs = 0;
    let cancelled = false;
    const stageTotals = { prepare: 0, render: 0, encode: 0, queue: 0 };

    try {
      for (let frameIndex = 0; frameIndex < totalFrames; frameIndex += 1) {
        if (isCancelled()) {
          cancelled = true;
          break;
        }
        if (encoderError) throw markAsCodecFailure(encoderError);

        const frameStarted = performance.now();
        const frameTimeMs = exportFrameTimeMs(startMs, frameIndex, fps);
        if (prepareFrame) await prepareFrame(frameTimeMs);
        const preparedAt = performance.now();
        renderFrame(frameTimeMs);
        const renderedAt = performance.now();

        drawSnapshot(snapshot, canvas, width, height);
        // Hand the encoder an explicit RGBA pixel buffer, never the
        // snapshot canvas itself. A VideoFrame built from a canvas is
        // backed by that canvas texture, and this loop redraws the
        // same snapshot canvas for the next frame while hardware
        // encoders are still reading queued frames asynchronously;
        // the encoder then reads a cleared texture and emits zeroed
        // YUV planes, which decode as solid green. Software encoders
        // copy synchronously, which hid this in headless tests. The
        // opaque snapshot also keeps alpha at 255 everywhere.
        const timestamp = Math.round(frameIndex * frameIntervalMs * 1000);
        const duration = Math.round(frameIntervalMs * 1000);
        const videoFrame = snapshot.ctx
          ? new VideoFrame(snapshot.ctx.getImageData(0, 0, width, height).data, {
            format: 'RGBA',
            codedWidth: width,
            codedHeight: height,
            timestamp,
            duration,
            colorSpace: {
              primaries: 'bt709',
              transfer: 'iec61966-2-1',
              matrix: 'rgb',
              fullRange: true,
            },
          })
          : new VideoFrame(snapshot.canvas, { timestamp, duration, alpha: 'discard' });
        frameStartedAt.set(videoFrame.timestamp, performance.now());
        encoder.encode(videoFrame, { keyFrame: frameIndex % keyFrameInterval === 0 });
        encoderStats.maxQueue = Math.max(encoderStats.maxQueue, encoder.encodeQueueSize);
        videoFrame.close();
        const encodedAt = performance.now();

        while (encoder.encodeQueueSize > MAX_VIDEO_PACKET_QUEUE) {
          await waitMs(2);
          if (encoderError) throw markAsCodecFailure(encoderError);
        }
        const queueWaitedAt = performance.now();

        stageTotals.prepare += preparedAt - frameStarted;
        stageTotals.render += renderedAt - preparedAt;
        stageTotals.encode += encodedAt - renderedAt;
        stageTotals.queue += queueWaitedAt - encodedAt;

        const frameDurationMs = performance.now() - frameStarted;
        recentFrameTimes.push(frameDurationMs);
        if (recentFrameTimes.length > 60) recentFrameTimes.shift();
        fastestFrameMs = Math.min(fastestFrameMs, frameDurationMs);
        slowestFrameMs = Math.max(slowestFrameMs, frameDurationMs);
        const averageFrameMs = recentFrameTimes.reduce((sum, value) => sum + value, 0)
          / recentFrameTimes.length;

        report({
          phase: 'render',
          frame: frameIndex + 1,
          msPerFrame: frameDurationMs,
          avgMs: averageFrameMs,
          minMs: fastestFrameMs,
          maxMs: slowestFrameMs,
          renderFps: 1000 / averageFrameMs,
          etaMs: averageFrameMs * (totalFrames - frameIndex - 1),
          encodedBytes: muxer.byteLength,
        });
        await waitMs(0);
      }

      if (!cancelled) {
        report({
          phase: 'encode',
          stage: 'flush',
          frame: muxer.frameCount,
          encodedBytes: muxer.byteLength,
        });
        try {
          await encoder.flush();
        } catch (error) {
          throw markAsCodecFailure(error);
        }
        const averageLatency = encoderStats.outputCount
          ? encoderStats.totalLatency / encoderStats.outputCount
          : 0;
        console.log('[VideoEncoder]', {
          outputCount: encoderStats.outputCount,
          avgLatencyMs: Math.round(averageLatency * 10) / 10,
          minLatencyMs: Math.round(encoderStats.minLatency * 10) / 10,
          maxLatencyMs: Math.round(encoderStats.maxLatency * 10) / 10,
          maxQueue: encoderStats.maxQueue,
        });
      }
    } catch (error) {
      try {
        muxer.cancel();
      } catch {}
      throw error;
    } finally {
      try {
        encoder.close();
      } catch {}
    }

    if (cancelled) {
      try {
        muxer.cancel();
      } catch {}
      const cancelledResult = {
        status: 'cancelled',
        cancelled: true,
        blob: null,
        codec: videoProfile.id,
        width,
        height,
        fps,
        frames: muxer.frameCount,
        mode: 'webcodecs',
        audio: null,
      };
      report({ phase: 'cancel', ...cancelledResult });
      return cancelledResult;
    }

    report({ phase: 'finalize' });
    let mp4Bytes;
    try {
      mp4Bytes = await muxer.finish();
    } catch (error) {
      const wrapped = error && typeof error === 'object' ? error : new Error(String(error));
      wrapped.muxFailure = true;
      throw wrapped;
    }

    const result = {
      status: 'success',
      cancelled: false,
      blob: new Blob([mp4Bytes], { type: 'video/mp4' }),
      codec: videoProfile.id,
      width,
      height,
      fps,
      frames: muxer.frameCount,
      mode: 'webcodecs',
      bitrate,
      audio: audioSummary,
      audioError: null,
      profile: Object.fromEntries(
        Object.entries(stageTotals).map(([stage, total]) => [
          stage,
          total / Math.max(1, muxer.frameCount),
        ]),
      ),
    };
    report({ phase: 'done', ...result, bytes: result.blob.size });
    return result;
  }

  return {
    createSnapshotCanvas,
    drawSnapshot,
    classifyExportFailure,
    shouldFallbackToFfmpeg,
    evenDimension,
    exportWithWebCodecs,
  };
}
