import {
  ensureFfmpegReady,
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

async function combineVideoAndAudio({
  videoBytes,
  videoCodec = "h264",
  width,
  height,
  fps = 30,
  frames = null,
  renderAudio,
  onProgress = () => {},
  isCancelled = () => false
}) {
  const ffmpeg = await ensureFfmpegReady({ onProgress: (info) => onProgress(info) });
  const listeners = attachSessionListeners(ffmpeg, onProgress, (percent) =>
    percent != null ? "Merge audio… " + percent + "%" : "Merge audio…"
  );
  const temporaryFiles = [];

  try {
    onProgress({
      phase: "fallback",
      stage: "hybrid",
      message: "Muxing WebCodecs video + FFmpeg audio (fast mode)…"
    });
    await ffmpeg.writeFile("video.mp4", videoBytes instanceof Uint8Array ? videoBytes : new Uint8Array(videoBytes));
    temporaryFiles.push("video.mp4");

    const audioInfo = await prepareAudioTrack(
      ffmpeg,
      renderAudio,
      {
        missingSource: "Audio was requested but there is no audio mix source.",
        renderFailed: "Audio mix failed to prepare: ",
        emptyMix: "Audio mix is empty; export cancelled to avoid producing a video without sound.",
        keepCause: false
      },
      (fileName) => temporaryFiles.push(fileName)
    );
    onProgress({ phase: "audio", stage: "ok", ...audioInfo });

    const muxArguments = [
      "-hide_banner", "-loglevel", "error",
      "-i", "video.mp4",
      "-i", "audio.wav",
      "-map", "0:v:0",
      "-map", "1:a:0",
      "-c:v", "copy",
      "-c:a", "aac",
      "-b:a", "128k",
      "-shortest",
      "-movflags", "+faststart",
      "out.mp4"
    ];

    let outcome;
    try {
      outcome = await executeUntilDoneOrCancelled(ffmpeg, muxArguments, isCancelled);
    } catch (reason) {
      const failure = makeFfmpegFailure("FFmpeg failed to mux audio: " + reasonText(reason), reason);
      failure.audioFailure = true;
      throw failure;
    }
    if (outcome.cancelled) {
      const cancelled = cancelledOutcome({ codec: videoCodec, width, height, fps, frames, mode: "hybrid" });
      onProgress({ phase: "cancel", ...cancelled });
      return cancelled;
    }
    if (outcome.exitCode !== 0) {
      const failure = exitCodeFailure(outcome.exitCode, listeners.recentLogLines);
      failure.audioFailure = true;
      throw failure;
    }

    const blob = await readFinishedMp4(ffmpeg, {
      missingOutput: "FFmpeg produced no output: ",
      emptyOutput: "FFmpeg produced an empty MP4."
    });
    const result = {
      status: "success",
      cancelled: false,
      blob,
      codec: videoCodec,
      width,
      height,
      fps,
      frames,
      mode: "hybrid",
      bitrate: null,
      audio: audioInfo,
      audioError: null
    };
    onProgress({ phase: "done", ...result, bytes: blob.size });
    return result;
  } finally {
    await closeSession(ffmpeg, listeners, temporaryFiles);
  }
}

export { combineVideoAndAudio };
