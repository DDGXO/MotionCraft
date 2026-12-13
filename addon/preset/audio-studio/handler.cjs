"use strict";

// Bundled Audio Studio addon. It ships with the MotionCraft
// repository in addon/preset/audio-studio.
//
// The manifest (schemaVersion 1) declares one panel contribution in
// the editor/audio slot and asks for two granular permissions:
// "contributions" for the panel and "storage" for the per-addon
// JSON storage quota, where the addon keeps its panel defaults.
// Per-layer settings themselves live in project addon metadata, so
// they travel with the project file.
//
// Contributions are declarative placements, so the panel UI and the
// Web Audio playback chains live in the core as a minimal
// integration, following the audio-easing precedent:
//
//   packages/engine/src/core/audio-studio/runtime-audio-studio.js
//   packages/format/src/core/scene/audio-studio.js (settings model)
//   packages/engine/src/core/media/runtime-media-audiotracks.js
//   packages/engine/src/core/effects/runtime-effects-video.js
//   packages/engine/src/core/export/runtime-export-audio-mix.js
//
// The panel only appears while this addon's contribution is
// registered, which requires install, permission approval, and
// enable; disabling the addon hides the panel and returns every
// playback chain to neutral settings.
//
// It deliberately does NOT declare import-file or export-file: the
// client picks the first addon with those capabilities for preset
// XML translation, and hijacking them would break preset support.
//
// The implementation is MotionCraft's own (own granular pitch
// shifter worklet, own echo and low-pass chain); the control list
// is standard audio editor vocabulary and no third-party addon
// code or text is used.

const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

function clockTime(date = new Date()) {
  const pad = (value, width = 2) => String(value).padStart(width, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:`
    + `${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

const PANEL_CONTRIBUTION = {
  kind: "panel",
  id: "audio-studio-panel",
  slot: "editor/audio",
  priority: 20,
  label: "Audio Studio",
};

const DEFAULTS_STORAGE_KEY = "panel-defaults";

let coreModulePromise = null;
let activeApi = null;
let disposePanel = null;

// The pure settings model lives in the format package. The relative
// path resolves the same from addon/preset/audio-studio and from
// addon/installed/audio-studio, because both sit three levels below
// the repository root.
function loadCore() {
  if (!coreModulePromise) {
    // Installed and preset folders both sit three levels below the
    // repository root. A custom addon directory (MC_ADDON_DIR) can
    // live elsewhere, so fall back to searching upward from the
    // server working directory for the same core module.
    const relative = path.join(
      "packages", "format", "src", "core", "scene", "audio-studio.js");
    const candidates = [
      path.join(__dirname, "..", "..", "..", relative),
      path.join(process.cwd(), relative),
    ];
    let folder = process.cwd();
    for (let depth = 0; depth < 6; depth += 1) {
      candidates.push(path.join(folder, relative));
      folder = path.dirname(folder);
    }
    const corePath = candidates.find((candidate) => fs.existsSync(candidate))
      || candidates[0];
    coreModulePromise = import(pathToFileURL(corePath).href);
  }
  return coreModulePromise;
}

function cleanupActivation() {
  if (disposePanel) disposePanel();
  disposePanel = null;
  activeApi = null;
}

module.exports = {
  describe() {
    return {
      id: "audio-studio",
      name: "Audio Studio",
      capabilities: [],
      contribution: { ...PANEL_CONTRIBUTION },
      panelHostedByCore: true,
      controls: [
        "followSpeed", "preservePitch", "volume", "pitchSemitones",
        "echoMix", "echoTimeMs", "echoFeedback", "lowPassHz",
      ],
    };
  },

  // The host registers the manifest panel contribution before
  // activate() runs, so only register it here when the activation
  // API has no such registration yet (registering twice is rejected
  // by the host). Either way the registration is removed by the
  // host scope on disable; onDispose also drops our own references.
  // Storage holds the panel defaults under the quota; a missing or
  // unapproved storage permission is logged, never fatal, because
  // approval can be partial.
  async activate(api) {
    activeApi = api || null;
    const registered = typeof api?.contributions?.list === "function"
      ? api.contributions.list() : [];
    const alreadyRegistered = registered.some(
      (entry) => entry.id === PANEL_CONTRIBUTION.id);
    if (!alreadyRegistered
        && typeof api?.contributions?.register === "function") {
      disposePanel = api.contributions.register({ ...PANEL_CONTRIBUTION });
    }
    if (typeof api?.onDispose === "function") {
      api.onDispose(cleanupActivation);
    }
    const log = typeof api?.log === "function"
      ? (message) => api.log(message)
      : (message) => console.log(`[AUDIO-STUDIO] ${clockTime()} ${message}`);
    log(`panel contribution ${PANEL_CONTRIBUTION.id} `
      + `slot ${PANEL_CONTRIBUTION.slot} `
      + (alreadyRegistered ? "(manifest)" : "(runtime)"));
    try {
      const core = await loadCore();
      const stored = api.storage.get(DEFAULTS_STORAGE_KEY);
      if (!stored) {
        api.storage.set(DEFAULTS_STORAGE_KEY,
          { ...core.AUDIO_STUDIO_DEFAULTS });
        log(`storage defaults written under "${DEFAULTS_STORAGE_KEY}"`);
      } else {
        const normalized = core.normalizeAudioStudioSettings(stored);
        log(`storage defaults loaded: volume ${normalized.volume}, `
          + `pitch ${normalized.pitchSemitones}st, `
          + `echo ${normalized.echoMix}, `
          + `lowPass ${normalized.lowPassHz}Hz`);
      }
      const usage = api.storage.usage();
      log(`storage usage ${usage.bytes}/${usage.quotaBytes} bytes, `
        + `${usage.keys} key(s)`);
    } catch (error) {
      log(`storage unavailable (${error.message}); `
        + "panel runs with built-in defaults");
    }
  },

  deactivate() {
    cleanupActivation();
  },

  // Normalize a settings object through the shared core model, for
  // node-side tooling and tests.
  async normalizeSettings(settings) {
    const core = await loadCore();
    return core.normalizeAudioStudioSettings(settings);
  },

  async playbackRate({ layerSpeed, globalRate, settings } = {}) {
    const core = await loadCore();
    return core.audioStudioPlaybackRate(layerSpeed, globalRate, settings);
  },
};
