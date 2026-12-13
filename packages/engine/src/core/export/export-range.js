// Partial render range math, shared by the export sheet, the video
// export runner, the image sequence export, and the audio mix.
//
// A range is a half-open window [startMs, endMs) on the scene
// timeline. The first exported frame is rendered exactly at startMs,
// frame timestamps in the output file start at zero, and the frame
// count is the range duration times the frame rate (rounded), so a
// 3000 ms range at 30 fps is 90 frames and the last one starts at
// startMs + 2966.7 ms. The full timeline is the range
// [0, durationMs) and stays the default everywhere.

export const MIN_EXPORT_RANGE_MS = 100;

// An end this close to the scene end counts as the scene end. The
// desktop range sliders already behaved this way, so a slider parked
// at the far right never leaves a few stray milliseconds unexported.
export const RANGE_END_SNAP_MS = 50;

function finiteOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

// Lenient resolution for the export runner: inputs come from slider
// fields or sheet inputs and are clamped into the scene instead of
// failing the export. endMs may be null/undefined/<= 0 for "scene
// end". A range that collapses after clamping is widened to the
// minimum range, matching the previous runner behavior.
export function resolveExportRangeMs({ startMs = 0, endMs = null, durationMs = 0 } = {}) {
  const duration = Math.max(0, finiteOr(durationMs, 0));
  const start = Math.min(duration, Math.max(0, finiteOr(startMs, 0)));
  let end = endMs == null || !(Number(endMs) > 0)
    ? duration
    : Math.min(duration, Math.max(0, finiteOr(endMs, duration)));
  if (end >= duration - RANGE_END_SNAP_MS) end = duration;
  if (end <= start) {
    end = Math.min(duration, start + MIN_EXPORT_RANGE_MS);
  }
  const rangeMs = Math.max(0, end - start);
  const isPartial = start > 0 || end < duration;
  return {
    startMs: start,
    endMs: end,
    durationMs: duration,
    rangeMs,
    isPartial,
    isFull: !isPartial,
  };
}

// Strict validation for the export sheet inputs, in seconds. Returns
// an error message, or null when the range can be exported.
export function validateExportRangeSeconds({ startSec, endSec, durationSec } = {}) {
  const duration = finiteOr(durationSec, 0);
  if (!(duration > 0)) return 'No scene duration available yet.';
  const start = startSec === '' || startSec == null ? NaN : Number(startSec);
  const end = endSec === '' || endSec == null ? NaN : Number(endSec);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return 'Enter start and end times in seconds.';
  }
  if (start < 0) return 'Start time cannot be below 0s.';
  if (end > duration) return `End time cannot exceed the scene duration (${formatSeconds(duration)}s).`;
  if (start >= duration) return 'Start time must be inside the scene duration.';
  if (end <= start) return 'End time must be after the start time.';
  if ((end - start) * 1000 < MIN_EXPORT_RANGE_MS) {
    return `Export range must be at least ${(MIN_EXPORT_RANGE_MS / 1000).toFixed(1)}s long.`;
  }
  return null;
}

export function exportFrameCount(rangeMs, fps) {
  const rate = finiteOr(fps, 30) > 0 ? finiteOr(fps, 30) : 30;
  return Math.max(1, Math.round(Math.max(0, finiteOr(rangeMs, 0)) / (1000 / rate)));
}

// Scene time of an exported frame. Frame 0 is exactly the range
// start; output timestamps are frameIndex / fps, independent of the
// range start, which is what keeps audio in sync from frame one.
export function exportFrameTimeMs(startMs, frameIndex, fps) {
  const rate = finiteOr(fps, 30) > 0 ? finiteOr(fps, 30) : 30;
  return finiteOr(startMs, 0) + frameIndex * (1000 / rate);
}

export function formatSeconds(seconds) {
  const value = Math.max(0, finiteOr(seconds, 0));
  return value.toFixed(3).replace(/\.?0+$/, '') || '0';
}

export function formatRangeLabel(range) {
  if (!range || !range.isPartial) return 'full timeline';
  return `${formatSeconds(range.startMs / 1000)}s-${formatSeconds(range.endMs / 1000)}s`;
}

// Filename suffix for a partial export, empty for a full export so
// full-export filenames stay exactly as before.
export function rangeFileSuffix(range) {
  if (!range || !range.isPartial) return '';
  return `_${formatSeconds(range.startMs / 1000)}s-${formatSeconds(range.endMs / 1000)}s`;
}

// Where one audio track lands inside an export range. The audible
// window is the track layer clipped to the range; the source offset
// advances by however much of the layer the range start skipped, so
// the first exported frame hears the audio at the range start.
// Returns null when the track is not audible inside the range.
export function audioClipForRange({
  rangeStartMs = 0,
  rangeEndMs = 0,
  layerStartMs = 0,
  layerEndMs = 0,
  offsetMs = 0,
  inTimeMs = 0,
  playbackRate = 1,
} = {}) {
  const rate = finiteOr(playbackRate, 1) > 0 ? finiteOr(playbackRate, 1) : 1;
  const audibleStartMs = Math.max(rangeStartMs, layerStartMs);
  const audibleEndMs = Math.min(rangeEndMs, layerEndMs);
  if (audibleEndMs <= audibleStartMs) return null;

  let scheduleStartMs = audibleStartMs;
  let sourceStartMs = Math.max(0, finiteOr(inTimeMs, 0))
    + (scheduleStartMs - finiteOr(offsetMs, 0) - layerStartMs) * rate;
  if (sourceStartMs < 0) {
    scheduleStartMs += -sourceStartMs / rate;
    sourceStartMs = 0;
  }
  if (scheduleStartMs >= audibleEndMs) return null;

  return {
    audibleStartMs,
    audibleEndMs,
    scheduleStartMs,
    sourceStartMs,
    // Delay from the first exported frame to this track's first
    // audible sample; zero when the track covers the range start.
    startOffsetMs: scheduleStartMs - rangeStartMs,
    durationMs: audibleEndMs - scheduleStartMs,
  };
}
