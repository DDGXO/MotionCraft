import { buildEncodeArguments } from "./ffmpeg-args.js";
import {
  discardFfmpeg,
  ensureFfmpegReady,
  makeAudioFailure,
  makeFfmpegFailure,
  reasonText
} from "./ffmpeg-runtime.js";
import {
  attachSessionListeners,
  cancelledOutcome,
  closeSession,
  executeUntilDoneOrCancelled,
  exitCodeFailure,
  prepareAudioTrack,
  readFinishedMp4
} from "./ffmpeg-session.js";
import { exportFrameCount, exportFrameTimeMs } from "../../core/export/export-range.js";

async function captureCanvasJpeg(canvas, quality = 0.85) {
  if (typeof canvas.toBlob === "function") {
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("toBlob returned null"))),
        "image/jpeg",
        quality
      );
    });
    return new Uint8Array(await blob.arrayBuffer());
  }
  if (typeof canvas.convertToBlob === "function") {
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
    return new Uint8Array(await blob.arrayBuffer());
  }
  throw new Error("Canvas does not support toBlob/convertToBlob for JPEG frames.");
}

function frameFileName(frameNumber) {
  return "frame" + String(frameNumber).padStart(6, "0") + ".jpg";
}

function averageStageTimings(timings, frameCount) {
  const divisor = Math.max(1, frameCount);
  return Object.fromEntries(Object.entries(timings).map(([stage, total]) => [stage, total / divisor]));
}

async function exportFramesWithFfmpeg({
  canvas,
  snapshot,
  renderFrame,
  prepareFrame = null,
  startMs = 0,
  endMs,
  fps = 30,
  bitrate = 6000000,
  codec = "h264",
  crf = null,
  jpegQuality = 0.85,
  renderAudio = null,
  audioRequested = false,
  onProgress = () => {},
  isCancelled = () => false
}) {
  const width = canvas.width - (canvas.width % 2);
  const height = canvas.height - (canvas.height % 2);
  // End time is exclusive, matching the WebCodecs path.
  const totalFrames = exportFrameCount(endMs - startMs, fps);
  const exportStartedAt = performance.now();
  const reportProgress = (info) =>
    onProgress({ total: totalFrames, elapsedMs: performance.now() - exportStartedAt, ...info });

  const ffmpeg = await ensureFfmpegReady({ onProgress: (info) => reportProgress(info) });
  onProgress({
    phase: "fallback",
    stage: "ffmpeg",
    message: "Using FFmpeg WASM as audio/video fallback."
  });

  const listeners = attachSessionListeners(ffmpeg, onProgress, (percent, event) => {
    const elapsedSeconds = event && typeof event.time === "number" ? (event.time / 1000000).toFixed(1) : null;
    if (percent == null) return "Encoding video…";
    return "Encoding video… " + percent + "%" + (elapsedSeconds ? " (" + elapsedSeconds + "s)" : "");
  });
  const temporaryFiles = [];

  try {
    let audioInfo = null;
    if (audioRequested) {
      if (typeof renderAudio !== "function") {
        throw makeAudioFailure("Audio was requested but there is no audio mix source for FFmpeg.");
      }
      reportProgress({ phase: "fallback", stage: "audio", message: "Preparing audio PCM…" });
      audioInfo = await prepareAudioTrack(
        ffmpeg,
        renderAudio,
        {
          missingSource: "Audio was requested but there is no audio mix source for FFmpeg.",
          renderFailed: "Audio mix failed to prepare for FFmpeg: ",
          emptyMix: "Audio mix is empty; export cancelled to avoid producing a video without sound.",
          keepCause: true
        },
        (fileName) => temporaryFiles.push(fileName)
      );
      reportProgress({ phase: "audio", stage: "ok", ...audioInfo });
    }
    const hasAudio = audioInfo !== null;

    const recentFrameDurations = [];
    const stageTimings = { prepare: 0, render: 0, encode: 0, queue: 0 };
    let stoppedDuringFrames = false;

    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      if (isCancelled()) {
        stoppedDuringFrames = true;
        break;
      }
      const frameStartedAt = performance.now();
      const frameTimeMs = exportFrameTimeMs(startMs, frameIndex, fps);
      if (prepareFrame) await prepareFrame(frameTimeMs);

      const renderStartedAt = performance.now();
      renderFrame(frameTimeMs);
      if (snapshot && snapshot.ctx && snapshot.canvas && snapshot.canvas !== canvas) {
        snapshot.ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height);
      }

      const jpegStartedAt = performance.now();
      const jpegBytes = await captureCanvasJpeg(
        snapshot && snapshot.canvas ? snapshot.canvas : canvas,
        jpegQuality
      );
      const fileName = frameFileName(frameIndex + 1);
      await ffmpeg.writeFile(fileName, jpegBytes);
      temporaryFiles.push(fileName);
      const jpegFinishedAt = performance.now();

      stageTimings.prepare += renderStartedAt - frameStartedAt;
      stageTimings.render += jpegStartedAt - renderStartedAt;
      stageTimings.encode += jpegFinishedAt - jpegStartedAt;

      const wholeFrameMs = performance.now() - frameStartedAt;
      recentFrameDurations.push(wholeFrameMs);
      if (recentFrameDurations.length > 60) recentFrameDurations.shift();
      const averageFrameMs =
        recentFrameDurations.reduce((sum, duration) => sum + duration, 0) / recentFrameDurations.length;

      reportProgress({
        phase: "render",
        frame: frameIndex + 1,
        msPerFrame: wholeFrameMs,
        avgMs: averageFrameMs,
        minMs: Math.min(...recentFrameDurations),
        maxMs: Math.max(...recentFrameDurations),
        renderFps: 1000 / averageFrameMs,
        etaMs: averageFrameMs * (totalFrames - frameIndex - 1),
        encodedBytes: jpegBytes.byteLength
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    if (stoppedDuringFrames || isCancelled()) {
      try {
        ffmpeg.terminate();
      } catch {}
      discardFfmpeg();
      const cancelled = cancelledOutcome({
        codec,
        width,
        height,
        fps,
        frames: temporaryFiles.filter((fileName) => fileName.endsWith(".jpg")).length,
        mode: "ffmpeg"
      });
      reportProgress({ phase: "cancel", ...cancelled });
      return cancelled;
    }

    reportProgress({ phase: "fallback", stage: "encode", message: "Encoding…" });
    const encodeArguments = buildEncodeArguments({
      fps,
      hasAudio,
      codec,
      crf: crf || (codec === "h265" ? 30 : 26)
    });

    const encodeStartedAt = performance.now();
    let outcome;
    try {
      outcome = await executeUntilDoneOrCancelled(ffmpeg, encodeArguments, isCancelled);
    } catch (reason) {
      const failure = makeFfmpegFailure("FFmpeg encoding failed: " + reasonText(reason), reason);
      if (hasAudio) failure.audioFailure = true;
      throw failure;
    }
    if (outcome.cancelled) {
      const cancelled = cancelledOutcome({ codec, width, height, fps, frames: totalFrames, mode: "ffmpeg" });
      reportProgress({ phase: "cancel", ...cancelled });
      return cancelled;
    }
    stageTimings.queue += performance.now() - encodeStartedAt;

    if (outcome.exitCode !== 0) {
      const failure = exitCodeFailure(outcome.exitCode, listeners.recentLogLines);
      if (hasAudio) failure.audioFailure = true;
      throw failure;
    }

    const blob = await readFinishedMp4(ffmpeg, {
      missingOutput: "FFmpeg produced no output file: ",
      emptyOutput: "FFmpeg produced an empty MP4 file."
    });
    const result = {
      status: "success",
      cancelled: false,
      blob,
      codec,
      width,
      height,
      fps,
      frames: totalFrames,
      mode: "ffmpeg",
      bitrate,
      audio: audioInfo,
      audioError: null,
      profile: averageStageTimings(stageTimings, totalFrames)
    };
    reportProgress({ phase: "done", ...result, bytes: blob.size });
    return result;
  } finally {
    await closeSession(ffmpeg, listeners, temporaryFiles);
  }
}

export {
  captureCanvasJpeg,
  exportFramesWithFfmpeg
};
