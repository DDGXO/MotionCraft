import {
  discardFfmpeg,
  makeAudioFailure,
  makeFfmpegFailure,
  reasonText
} from "./ffmpeg-runtime.js";
import { encodeAudioBufferAsWav } from "./ffmpeg-wav.js";

const LOG_TAIL_LIMIT = 40;
const CANCEL_POLL_INTERVAL_MS = 100;

function attachSessionListeners(ffmpeg, onProgress, progressMessage) {
  const recentLogLines = [];
  const handleLog = (event) => {
    recentLogLines.push(event && event.message ? String(event.message) : String(event || ""));
    if (recentLogLines.length > LOG_TAIL_LIMIT) recentLogLines.shift();
  };
  try {
    ffmpeg.on("log", handleLog);
  } catch {}

  const handleProgress = (event) => {
    const fraction = event && typeof event.progress === "number" ? event.progress : null;
    const percent = fraction != null ? Math.min(100, Math.max(0, Math.round(fraction * 100))) : null;
    onProgress({
      phase: "fallback",
      stage: "encode-progress",
      progress: fraction,
      message: progressMessage(percent, event)
    });
  };
  try {
    ffmpeg.on("progress", handleProgress);
  } catch {}

  return { recentLogLines, handleLog, handleProgress };
}

async function closeSession(ffmpeg, listeners, temporaryFiles) {
  try {
    ffmpeg.off("log", listeners.handleLog);
  } catch {}
  try {
    ffmpeg.off("progress", listeners.handleProgress);
  } catch {}
  for (const fileName of [...temporaryFiles, "out.mp4"]) {
    try {
      await ffmpeg.deleteFile(fileName);
    } catch {}
  }
}

async function executeUntilDoneOrCancelled(ffmpeg, args, isCancelled) {
  const abortController = new AbortController();
  const cancelTimer = setInterval(() => {
    if (isCancelled()) abortController.abort();
  }, CANCEL_POLL_INTERVAL_MS);
  try {
    const exitCode = await ffmpeg.exec(args, -1, { signal: abortController.signal });
    return { cancelled: false, exitCode };
  } catch (reason) {
    if (isCancelled() || (reason && reason.name === "AbortError")) {
      try {
        ffmpeg.terminate();
      } catch {}
      discardFfmpeg();
      return { cancelled: true, exitCode: null };
    }
    throw reason;
  } finally {
    clearInterval(cancelTimer);
  }
}

function describePreparedAudio(audioBuffer, wavBytes) {
  return {
    packets: null,
    sampleRate: audioBuffer.sampleRate,
    channels: audioBuffer.numberOfChannels,
    seconds: audioBuffer.length / audioBuffer.sampleRate,
    bytes: wavBytes.byteLength
  };
}

async function prepareAudioTrack(ffmpeg, renderAudio, wording, registerTemporaryFile) {
  if (typeof renderAudio !== "function") throw makeAudioFailure(wording.missingSource);

  let audioBuffer;
  try {
    audioBuffer = await renderAudio();
  } catch (reason) {
    throw makeAudioFailure(wording.renderFailed + reasonText(reason), wording.keepCause ? reason : null);
  }
  if (!audioBuffer || !audioBuffer.length) throw makeAudioFailure(wording.emptyMix);

  const wavBytes = encodeAudioBufferAsWav(audioBuffer);
  await ffmpeg.writeFile("audio.wav", wavBytes);
  registerTemporaryFile("audio.wav");
  return describePreparedAudio(audioBuffer, wavBytes);
}

async function readFinishedMp4(ffmpeg, wording) {
  let rawOutput;
  try {
    rawOutput = await ffmpeg.readFile("out.mp4");
  } catch (reason) {
    throw makeFfmpegFailure(wording.missingOutput + reasonText(reason), reason);
  }
  const outputBytes = rawOutput instanceof Uint8Array ? rawOutput : new Uint8Array(rawOutput);
  if (!outputBytes || !outputBytes.byteLength) throw makeFfmpegFailure(wording.emptyOutput);
  return new Blob([outputBytes], { type: "video/mp4" });
}

function cancelledOutcome({ codec, width, height, fps, frames, mode }) {
  return {
    status: "cancelled",
    cancelled: true,
    blob: null,
    codec,
    width,
    height,
    fps,
    frames,
    mode,
    audio: null
  };
}

function exitCodeFailure(exitCode, recentLogLines) {
  return makeFfmpegFailure(
    "FFmpeg exited with code " + exitCode + ". " + recentLogLines.slice(-4).join(" | ")
  );
}

export {
  attachSessionListeners,
  closeSession,
  executeUntilDoneOrCancelled,
  prepareAudioTrack,
  readFinishedMp4,
  cancelledOutcome,
  exitCodeFailure
};
