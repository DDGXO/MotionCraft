// Audio easing: an audio envelope drives the interpolation progress
// between two existing keyframes of one channel interval. No keyframes
// are added; the values at both interval ends stay exactly the
// keyframe values.
//
// This module is the pure core of the bundled audio-easing addon
// (addon/preset/audio-easing). It has no DOM or Web Audio dependency:
// the editor decodes project audio with Web Audio and hands the PCM
// samples to analyzeAudioSamples, and node tests drive the same code
// with synthetic signals. Channel evaluation (scene-channels.js) asks
// audioEasingBlend for the driven progress of a bound interval.
//
// Project metadata lives in the native document under
// addons["audio-easing"] = { version, analyses, bindings } and in the
// runtime scene as scene.addonData["audio-easing"]. An analysis holds
// the envelope bands; a binding names one layer, one channel path, and
// one keyframe interval (layer-relative seconds) plus the affine map
// from channel time to audio source time captured when it was applied:
//
//   sourceSec = sourceOffsetSec + channelTimeSec * rate
//
// attachAudioEasingToScene resolves bindings onto the channel objects
// as a non-enumerable `audioEasing` property, so undo snapshots and
// JSON serialization never duplicate the envelope, and removing every
// binding restores plain easing exactly.

export const AUDIO_EASING_ADDON_ID = 'audio-easing';
export const AUDIO_EASING_BANDS = ['full', 'low', 'mid', 'high'];
export const AUDIO_EASING_MODES = ['cumulative', 'level'];

// Frequency bands in Hz for the FFT envelopes. "full" is the plain
// time-domain RMS of the frame, the other three are band RMS values
// from the magnitude spectrum of the same frame.
const BAND_RANGES_HZ = {
  low: [20, 250],
  mid: [250, 4000],
  high: [4000, 16000],
};

const DEFAULT_HOP_SEC = 0.01;
const DEFAULT_FRAME_SIZE = 1024;

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

// Iterative radix-2 FFT magnitude spectrum. `input` is a real signal
// whose length is a power of two; the result has length input.length/2
// with magnitudes scaled so a full-scale sine peaks near its amplitude.
export function fftMagnitudes(input) {
  const size = input.length;
  const real = new Float64Array(size);
  const imag = new Float64Array(size);
  for (let i = 0; i < size; i += 1) {
    // Bit-reversed copy.
    let reversed = 0;
    let value = i;
    for (let bit = 1; bit < size; bit <<= 1) {
      reversed = (reversed << 1) | (value & 1);
      value >>= 1;
    }
    real[reversed] = input[i];
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = (-2 * Math.PI) / length;
    const stepReal = Math.cos(angle);
    const stepImag = Math.sin(angle);
    const half = length / 2;
    for (let start = 0; start < size; start += length) {
      let twiddleReal = 1;
      let twiddleImag = 0;
      for (let offset = 0; offset < half; offset += 1) {
        const evenIndex = start + offset;
        const oddIndex = start + offset + half;
        const oddReal = real[oddIndex] * twiddleReal - imag[oddIndex] * twiddleImag;
        const oddImag = real[oddIndex] * twiddleImag + imag[oddIndex] * twiddleReal;
        real[oddIndex] = real[evenIndex] - oddReal;
        imag[oddIndex] = imag[evenIndex] - oddImag;
        real[evenIndex] += oddReal;
        imag[evenIndex] += oddImag;
        const nextReal = twiddleReal * stepReal - twiddleImag * stepImag;
        twiddleImag = twiddleReal * stepImag + twiddleImag * stepReal;
        twiddleReal = nextReal;
      }
    }
  }
  const magnitudes = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i += 1) {
    magnitudes[i] = (2 / size) * Math.hypot(real[i], imag[i]);
  }
  return magnitudes;
}

// Analyze decoded PCM into envelope bands. channelData is an array of
// per-channel sample arrays (Float32Array from Web Audio, plain arrays
// in tests); channels are mixed down to mono. One envelope value is
// produced per hop (10ms by default) from a Hann-windowed frame.
// yieldControl, when given, is awaited periodically so the editor UI
// stays responsive on long audio; onProgress receives 0..1.
export async function analyzeAudioSamples({
  channelData,
  sampleRate,
  hopSec = DEFAULT_HOP_SEC,
  frameSize = DEFAULT_FRAME_SIZE,
  yieldControl = null,
  onProgress = null,
} = {}) {
  const channels = (channelData || []).filter((channel) => channel && channel.length);
  if (!channels.length || !(sampleRate > 0)) {
    throw new Error('analyzeAudioSamples needs samples and a sample rate');
  }
  const sampleCount = Math.min(...channels.map((channel) => channel.length));
  const hopSamples = Math.max(1, Math.round(sampleRate * hopSec));
  const frameCount = Math.max(1, Math.ceil(sampleCount / hopSamples));
  const bands = { full: [], low: [], mid: [], high: [] };
  const windowed = new Float64Array(frameSize);
  const binHz = sampleRate / frameSize;
  const bandBins = {};
  for (const [band, [lowHz, highHz]] of Object.entries(BAND_RANGES_HZ)) {
    bandBins[band] = [
      Math.max(1, Math.floor(lowHz / binHz)),
      Math.min(frameSize / 2 - 1, Math.ceil(highHz / binHz)),
    ];
  }

  for (let frame = 0; frame < frameCount; frame += 1) {
    const center = frame * hopSamples;
    const start = center - Math.floor(frameSize / 2);
    let squareSum = 0;
    let counted = 0;
    for (let i = 0; i < frameSize; i += 1) {
      const index = start + i;
      let sample = 0;
      if (index >= 0 && index < sampleCount) {
        for (const channel of channels) sample += channel[index];
        sample /= channels.length;
        squareSum += sample * sample;
        counted += 1;
      }
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frameSize - 1));
      windowed[i] = sample * hann;
    }
    bands.full.push(round4(counted ? Math.sqrt(squareSum / counted) : 0));
    const magnitudes = fftMagnitudes(windowed);
    for (const band of ['low', 'mid', 'high']) {
      const [firstBin, lastBin] = bandBins[band];
      let power = 0;
      for (let bin = firstBin; bin <= lastBin; bin += 1) {
        power += magnitudes[bin] * magnitudes[bin];
      }
      // The factor compensates Hann window power loss, so a sine
      // inside one band reads close to its time-domain RMS value.
      bands[band].push(round4(Math.sqrt(power * (4 / 3))));
    }
    if (yieldControl && frame > 0 && frame % 400 === 0) {
      if (onProgress) onProgress(frame / frameCount);
      await yieldControl();
    }
  }
  if (onProgress) onProgress(1);
  return {
    sampleRate,
    hopSec: hopSamples / sampleRate,
    frameSize,
    durationSec: sampleCount / sampleRate,
    bands,
  };
}

// Envelope value at a source time, linearly interpolated between hops.
// Outside the analyzed range the envelope is silent (0), except that a
// time before the first hop reads the first value when it is within
// half a hop of zero, so an interval starting at the audio start does
// not begin with an artificial dip.
export function envelopeValueAt(values, hopSec, timeSec) {
  if (!values?.length || !(hopSec > 0)) return 0;
  if (timeSec <= 0) return timeSec >= -hopSec / 2 ? values[0] : 0;
  const position = timeSec / hopSec;
  const index = Math.floor(position);
  if (index >= values.length - 1) {
    return position <= values.length - 1 + 0.5 ? values[values.length - 1] : 0;
  }
  const fraction = position - index;
  return values[index] + (values[index + 1] - values[index]) * fraction;
}

// Precompute how one binding turns channel time into progress.
//
// mode "cumulative" (default): progress is the share of the envelope
// integral inside the interval that has elapsed, so loud passages move
// the interpolation faster, progress is monotonic, and both ends are
// exactly 0 and 1. mode "level": progress follows the normalized
// envelope level inside the interval and may move backwards; the exact
// interval ends still return 0 and 1. strength mixes the driven
// progress with plain linear progress (1 = fully driven).
export function prepareBindingProgress({
  values,
  hopSec,
  startSec,
  endSec,
  sourceOffsetSec = 0,
  rate = 1,
  mode = 'cumulative',
  strength = 1,
} = {}) {
  const span = endSec - startSec;
  const mix = Math.max(0, Math.min(1, Number(strength ?? 1)));
  const sourceAt = (channelTimeSec) => sourceOffsetSec + channelTimeSec * rate;
  const levelAt = (channelTimeSec) => envelopeValueAt(values, hopSec, sourceAt(channelTimeSec));

  // Sample the envelope on the hop grid across the interval once, so
  // evaluation during rendering is a lookup, not an integration.
  const stepSec = Math.max(0.001, Math.abs(hopSec / (rate || 1)));
  const steps = Math.max(2, Math.min(20000, Math.ceil(span / stepSec)));
  const levels = new Float64Array(steps + 1);
  let minLevel = Infinity;
  let maxLevel = -Infinity;
  for (let i = 0; i <= steps; i += 1) {
    levels[i] = levelAt(startSec + (span * i) / steps);
    if (levels[i] < minLevel) minLevel = levels[i];
    if (levels[i] > maxLevel) maxLevel = levels[i];
  }
  const cumulative = new Float64Array(steps + 1);
  for (let i = 1; i <= steps; i += 1) {
    cumulative[i] = cumulative[i - 1] + ((levels[i - 1] + levels[i]) / 2) * (span / steps);
  }
  const totalIntegral = cumulative[steps];

  function drivenProgress(channelTimeSec) {
    if (channelTimeSec <= startSec) return 0;
    if (channelTimeSec >= endSec) return 1;
    const position = ((channelTimeSec - startSec) / span) * steps;
    const index = Math.min(steps - 1, Math.floor(position));
    const fraction = position - index;
    if (mode === 'level') {
      if (!(maxLevel > minLevel)) return (channelTimeSec - startSec) / span;
      const level = levels[index] + (levels[index + 1] - levels[index]) * fraction;
      return Math.max(0, Math.min(1, (level - minLevel) / (maxLevel - minLevel)));
    }
    if (!(totalIntegral > 1e-12)) return (channelTimeSec - startSec) / span;
    const integral = cumulative[index]
      + (cumulative[index + 1] - cumulative[index]) * fraction;
    return Math.max(0, Math.min(1, integral / totalIntegral));
  }

  return {
    startSec,
    endSec,
    mode,
    strength: mix,
    totalIntegral,
    minLevel: Number.isFinite(minLevel) ? minLevel : 0,
    maxLevel: Number.isFinite(maxLevel) ? maxLevel : 0,
    progressAt(channelTimeSec, linearBlend) {
      const driven = drivenProgress(channelTimeSec);
      return linearBlend + (driven - linearBlend) * mix;
    },
  };
}

// Driven blend for one channel segment, or null when no binding covers
// exactly this keyframe interval (then plain easing applies). The
// interval is matched by its end keyframe times, so moving a keyframe
// detaches the binding instead of silently retiming it.
export function audioEasingBlend(channel, startFrame, endFrame, timeSec, linearBlend) {
  const bindings = channel?.audioEasing;
  if (!bindings?.length) return null;
  for (const binding of bindings) {
    if (Math.abs(binding.startSec - startFrame.timeSec) < 1e-6
      && Math.abs(binding.endSec - endFrame.timeSec) < 1e-6) {
      return binding.progressAt(timeSec, linearBlend);
    }
  }
  return null;
}

// Channel paths a binding can target, with editor labels. Paths use
// runtime layer field names; effect parameters and shape properties
// are intentionally not offered yet (see addon README).
export const AUDIO_EASING_CHANNEL_PATHS = [
  { path: 'transform.location', label: 'Position' },
  { path: 'transform.scale', label: 'Scale' },
  { path: 'transform.rotation', label: 'Rotation' },
  { path: 'transform.opacity', label: 'Opacity' },
  { path: 'transform.pivot', label: 'Pivot' },
  { path: 'transform.skew', label: 'Skew' },
  { path: 'size', label: 'Size' },
  { path: 'gain', label: 'Gain' },
];

export function channelAtPath(layer, path) {
  if (!layer || !path) return null;
  let node = layer;
  for (const part of String(path).split('.')) {
    node = node?.[part];
    if (!node) return null;
  }
  return Array.isArray(node.keyframes) ? node : null;
}

// Keyframe intervals of a channel, in time order, duplicates removed.
export function channelIntervals(channel) {
  const times = [...new Set((channel?.keyframes || []).map((frame) => frame.timeSec))]
    .sort((a, b) => a - b);
  const intervals = [];
  for (let i = 1; i < times.length; i += 1) {
    if (times[i] - times[i - 1] > 1e-9) {
      intervals.push({ startSec: times[i - 1], endSec: times[i] });
    }
  }
  return intervals;
}

export function listBindableChannels(layer) {
  return AUDIO_EASING_CHANNEL_PATHS
    .map(({ path, label }) => {
      const channel = channelAtPath(layer, path);
      return channel ? { path, label, channel, intervals: channelIntervals(channel) } : null;
    })
    .filter((entry) => entry && entry.intervals.length);
}

// Layers of a scene in timeline order with their accumulated start
// offset. Group children are included; composition scenes carry their
// own addon metadata and are resolved when that scene is converted.
export function walkSceneLayers(scene, offsetMs = 0, output = []) {
  for (const layer of scene?.layers || []) {
    output.push({ layer, offsetMs });
    if (layer.children?.length) {
      walkSceneLayers({ layers: layer.children }, offsetMs + (layer.startMs || 0), output);
    }
  }
  return output;
}

export function audioEasingData(scene, create = false) {
  if (!scene) return null;
  if (!scene.addonData || typeof scene.addonData !== 'object') {
    if (!create) return null;
    scene.addonData = {};
  }
  let data = scene.addonData[AUDIO_EASING_ADDON_ID];
  if (!data || typeof data !== 'object') {
    if (!create) return null;
    data = { version: 1, analyses: [], bindings: [] };
    scene.addonData[AUDIO_EASING_ADDON_ID] = data;
  }
  if (!Array.isArray(data.analyses)) data.analyses = [];
  if (!Array.isArray(data.bindings)) data.bindings = [];
  return data;
}

function clearAttachments(scene) {
  for (const { layer } of walkSceneLayers(scene)) {
    for (const { path } of AUDIO_EASING_CHANNEL_PATHS) {
      const channel = channelAtPath(layer, path);
      if (channel && 'audioEasing' in channel) delete channel.audioEasing;
    }
  }
}

// Resolve every stored binding onto its channel. Safe to call after
// load, after undo restore, and after apply/remove in the editor.
// Returns counts so callers can log what actually attached; bindings
// whose layer, channel, interval, or analysis no longer exists are
// reported as skipped and left in the metadata untouched.
export function attachAudioEasingToScene(scene) {
  const stats = { attached: 0, skipped: 0 };
  if (!scene) return stats;
  clearAttachments(scene);
  const data = audioEasingData(scene);
  if (!data?.bindings.length) return stats;
  const analysesById = new Map(data.analyses.map((analysis) => [analysis.id, analysis]));
  const layersById = new Map(
    walkSceneLayers(scene).map(({ layer }) => [layer.id, layer]),
  );
  const preparedByChannel = new Map();
  for (const binding of data.bindings) {
    const analysis = analysesById.get(binding.analysisId);
    const layer = layersById.get(binding.layerId);
    const channel = layer ? channelAtPath(layer, binding.channelPath) : null;
    const values = analysis?.bands?.[binding.band];
    const intervalExists = channel && channelIntervals(channel).some(
      (interval) => Math.abs(interval.startSec - binding.startSec) < 1e-6
        && Math.abs(interval.endSec - binding.endSec) < 1e-6,
    );
    if (!analysis || !channel || !values?.length || !intervalExists) {
      stats.skipped += 1;
      continue;
    }
    const prepared = prepareBindingProgress({
      values,
      hopSec: analysis.hopSec,
      startSec: binding.startSec,
      endSec: binding.endSec,
      sourceOffsetSec: binding.sourceOffsetSec || 0,
      rate: binding.rate || 1,
      mode: AUDIO_EASING_MODES.includes(binding.mode) ? binding.mode : 'cumulative',
      strength: binding.strength ?? 1,
    });
    prepared.bindingId = binding.id;
    if (!preparedByChannel.has(channel)) preparedByChannel.set(channel, []);
    preparedByChannel.get(channel).push(prepared);
    stats.attached += 1;
  }
  for (const [channel, prepared] of preparedByChannel) {
    Object.defineProperty(channel, 'audioEasing', {
      value: prepared,
      enumerable: false,
      configurable: true,
      writable: true,
    });
  }
  return stats;
}
