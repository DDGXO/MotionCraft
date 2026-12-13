// Pure core of the bundled audio-studio addon
// (addon/preset/audio-studio). No DOM or Web Audio dependency: the
// editor panel and the playback chains live in
// packages/engine/src/core/audio-studio/runtime-audio-studio.js, and
// this module only owns the per-layer settings model so the addon
// handler, the editor, and tests share one definition.
//
// Settings live in project addon metadata:
//   addons["audio-studio"] = { version: 1, layers: { [layerId]: {...} } }
// in the native document and scene.addonData["audio-studio"] at
// runtime, so they roundtrip through save and reopen untouched by
// the core converter. A layer with no entry uses the defaults.
//
// This is MotionCraft's own design. The feature list (speed-follow,
// pitch preserve/follow, volume, semitone shift, echo, low-pass) is
// a set of standard audio-editor controls; no third-party addon code
// or text is used.

export const AUDIO_STUDIO_ADDON_ID = 'audio-studio';

export const AUDIO_STUDIO_LIMITS = {
  volume: { min: 0, max: 2 },
  pitchSemitones: { min: -12, max: 12 },
  echoMix: { min: 0, max: 0.8 },
  echoTimeMs: { min: 30, max: 1000 },
  echoFeedback: { min: 0, max: 0.85 },
  lowPassHz: { min: 120, max: 20000 },
};

export const AUDIO_STUDIO_DEFAULTS = Object.freeze({
  // Playback rate follows the layer speed (including speed keyframe
  // maps) on top of the global audio rate.
  followSpeed: true,
  // true: pitch stays put while speed changes (preservesPitch).
  // false: pitch rises and falls with the playback rate.
  preservePitch: true,
  volume: 1,
  pitchSemitones: 0,
  echoMix: 0,
  echoTimeMs: 280,
  echoFeedback: 0.35,
  lowPassHz: 20000,
});

function clampNumber(value, { min, max }, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

// Normalize any stored or user-supplied settings object into the
// full shape with every value inside its limits. Unknown fields are
// dropped so stale metadata can never smuggle extra state in.
export function normalizeAudioStudioSettings(input) {
  const source = input && typeof input === 'object' ? input : {};
  return {
    followSpeed: source.followSpeed === undefined
      ? AUDIO_STUDIO_DEFAULTS.followSpeed : Boolean(source.followSpeed),
    preservePitch: source.preservePitch === undefined
      ? AUDIO_STUDIO_DEFAULTS.preservePitch : Boolean(source.preservePitch),
    volume: clampNumber(source.volume, AUDIO_STUDIO_LIMITS.volume,
      AUDIO_STUDIO_DEFAULTS.volume),
    pitchSemitones: clampNumber(source.pitchSemitones,
      AUDIO_STUDIO_LIMITS.pitchSemitones,
      AUDIO_STUDIO_DEFAULTS.pitchSemitones),
    echoMix: clampNumber(source.echoMix, AUDIO_STUDIO_LIMITS.echoMix,
      AUDIO_STUDIO_DEFAULTS.echoMix),
    echoTimeMs: clampNumber(source.echoTimeMs,
      AUDIO_STUDIO_LIMITS.echoTimeMs, AUDIO_STUDIO_DEFAULTS.echoTimeMs),
    echoFeedback: clampNumber(source.echoFeedback,
      AUDIO_STUDIO_LIMITS.echoFeedback,
      AUDIO_STUDIO_DEFAULTS.echoFeedback),
    lowPassHz: clampNumber(source.lowPassHz,
      AUDIO_STUDIO_LIMITS.lowPassHz, AUDIO_STUDIO_DEFAULTS.lowPassHz),
  };
}

export function isDefaultAudioStudioSettings(settings) {
  const normalized = normalizeAudioStudioSettings(settings);
  return Object.keys(AUDIO_STUDIO_DEFAULTS)
    .every((key) => normalized[key] === AUDIO_STUDIO_DEFAULTS[key]);
}

export function semitonesToRatio(semitones) {
  const value = clampNumber(semitones,
    AUDIO_STUDIO_LIMITS.pitchSemitones, 0);
  return Math.pow(2, value / 12);
}

// Playback rate for one layer: layer speed (already resolved through
// any speed keyframe map by the caller) times the global audio rate,
// clamped to what media elements accept smoothly. With followSpeed
// off the layer speed is ignored and only the global rate applies.
export function audioStudioPlaybackRate(layerSpeed, globalRate, settings) {
  const normalized = normalizeAudioStudioSettings(settings);
  const speed = normalized.followSpeed
    && Number.isFinite(layerSpeed) && layerSpeed > 0 ? layerSpeed : 1;
  const global = Number.isFinite(globalRate) && globalRate > 0
    ? globalRate : 1;
  return Math.min(4, Math.max(0.0625, speed * global));
}

export function audioStudioData(scene, create = false) {
  if (!scene) return null;
  if (!scene.addonData || typeof scene.addonData !== 'object') {
    if (!create) return null;
    scene.addonData = {};
  }
  let data = scene.addonData[AUDIO_STUDIO_ADDON_ID];
  if (!data || typeof data !== 'object') {
    if (!create) return null;
    data = { version: 1, layers: {} };
    scene.addonData[AUDIO_STUDIO_ADDON_ID] = data;
  }
  if (!data.layers || typeof data.layers !== 'object'
      || Array.isArray(data.layers)) {
    data.layers = {};
  }
  return data;
}

// Settings for one layer id, always the full normalized shape.
export function audioStudioSettingsForLayer(scene, layerId) {
  const data = audioStudioData(scene);
  return normalizeAudioStudioSettings(
    data && layerId ? data.layers[layerId] : null);
}

// Store settings for one layer. Default settings remove the entry
// again so untouched projects stay free of addon metadata noise.
// Returns the normalized settings that now apply.
export function setAudioStudioSettingsForLayer(scene, layerId, settings) {
  const normalized = normalizeAudioStudioSettings(settings);
  if (!scene || !layerId) return normalized;
  if (isDefaultAudioStudioSettings(normalized)) {
    const data = audioStudioData(scene);
    if (data) delete data.layers[layerId];
    return normalized;
  }
  const data = audioStudioData(scene, true);
  data.layers[layerId] = { ...normalized };
  return normalized;
}
