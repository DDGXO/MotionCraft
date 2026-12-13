"use strict";

// Bundled audio easing addon. It ships with the MotionCraft repository
// in addon/preset/audio-easing.
//
// The manifest (schemaVersion 1) declares one panel contribution in
// the editor/audio slot and asks only for the "contributions"
// permission: the envelope lives in project addon metadata, not in
// per-addon storage, so no "storage" permission is declared.
// Contributions are declarative placements, so the panel UI plus the
// evaluation hook still live in the core as a minimal integration:
//
//   packages/engine/src/core/audio-easing/runtime-audio-easing.js
//   packages/format/src/core/scene/audio-easing.js
//   packages/format/src/core/scene/scene-channels.js (blend hook)
//   packages/format/src/core/native/native-project.js (metadata)
//
// It deliberately does NOT declare import-file or export-file: the
// client picks the first addon with those capabilities for preset XML
// translation, and hijacking them would break preset support.
//
// This handler exposes the same pure analysis the editor uses, for
// node-side tooling and tests. The implementation is MotionCraft's
// own (Web Audio decode in the editor, own FFT/RMS envelope here);
// no third-party addon code is used.

const path = require("node:path");
const { pathToFileURL } = require("node:url");

function clockTime(date = new Date()) {
  const pad = (value, width = 2) => String(value).padStart(width, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:`
    + `${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

const PANEL_CONTRIBUTION = {
  kind: "panel",
  id: "audio-easing-panel",
  slot: "editor/audio",
  priority: 10,
  label: "Audio Easing",
};

let coreModulePromise = null;
let activeApi = null;
let disposePanel = null;

// The pure core module lives in the format package. The relative path
// resolves the same from addon/preset/audio-easing and from
// addon/installed/audio-easing, because both sit three levels below
// the repository root.
function loadCore() {
  if (!coreModulePromise) {
    const corePath = path.join(
      __dirname, "..", "..", "..",
      "packages", "format", "src", "core", "scene", "audio-easing.js",
    );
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
      id: "audio-easing",
      name: "Audio Easing",
      capabilities: [],
      contribution: { ...PANEL_CONTRIBUTION },
      panelHostedByCore: true,
      bands: ["full", "low", "mid", "high"],
      modes: ["cumulative", "level"],
    };
  },

  // The host registers the manifest panel contribution before
  // activate() runs, so only register it here when the activation
  // API has no such registration yet (registering twice is rejected
  // by the host). Either way the registration is removed by the
  // host scope on disable; onDispose also drops our own references.
  activate(api) {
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
    if (typeof api?.log === "function") {
      api.log(`panel contribution ${PANEL_CONTRIBUTION.id} `
        + `slot ${PANEL_CONTRIBUTION.slot} `
        + (alreadyRegistered ? "(manifest)" : "(runtime)"));
    }
  },

  deactivate() {
    cleanupActivation();
  },

  // Analyze decoded PCM samples into envelope bands.
  // channelData: array of per-channel sample arrays.
  async analyzeSamples({ channelData, sampleRate, hopSec, frameSize } = {}) {
    const startedAt = Date.now();
    console.log(
      `[AUDIO-EASING] ${clockTime()} analyze start: `
      + `${channelData?.length || 0} channel(s) @ ${sampleRate}Hz`,
    );
    const core = await loadCore();
    const result = await core.analyzeAudioSamples({
      channelData,
      sampleRate,
      hopSec,
      frameSize,
    });
    console.log(
      `[AUDIO-EASING] ${clockTime()} analyze done: `
      + `${result.bands.full.length} hops of ${(result.hopSec * 1000).toFixed(1)}ms, `
      + `${result.durationSec.toFixed(2)}s (${Date.now() - startedAt}ms)`,
    );
    return result;
  },
};
