import { resolvePublicConfig } from "./ffmpeg-config.js";
import { fetchCoreAssets, revokeBlobUrls } from "./ffmpeg-download.js";

const runtime = {
  instance: null,
  pendingLoad: null,
  moduleLoader: (url) => import(url),
  testConfig: null
};

function replaceModuleLoaderForTests(loader) {
  runtime.moduleLoader = typeof loader === "function" ? loader : (url) => import(url);
}

function replaceConfigForTests(config) {
  runtime.testConfig = config || null;
}

function hasLoadedFfmpeg() {
  return !!(runtime.instance && runtime.instance.loaded);
}

let assetsAvailablePromise = null;

// The FFmpeg WASM assets are deployment files, not bundled code: on a
// server without them every FFmpeg fallback is doomed, but the export
// flow only found out after rendering. Probe once so callers can pick
// a working path (or ask the user) before any frame is rendered.
function ffmpegAssetsAvailable() {
  if (hasLoadedFfmpeg()) return Promise.resolve(true);
  if (!assetsAvailablePromise) {
    const config = { ...resolvePublicConfig(), ...(runtime.testConfig || {}) };
    const headOk = (url) => fetch(url, { method: 'HEAD' })
      .then((response) => response.ok)
      .catch(() => false);
    assetsAvailablePromise = Promise.all([headOk(config.moduleURL), headOk(config.wasmURL)])
      .then(([moduleOk, wasmOk]) => moduleOk && wasmOk)
      .catch(() => false);
  }
  return assetsAvailablePromise;
}

function discardFfmpeg() {
  if (runtime.instance) {
    try {
      runtime.instance.terminate();
    } catch {}
  }
  runtime.instance = null;
  runtime.pendingLoad = null;
}

function makeFfmpegFailure(message, cause) {
  const failure = new Error(message);
  failure.ffmpegFailure = true;
  if (cause) failure.cause = cause;
  return failure;
}

function makeAudioFailure(message, cause) {
  const failure = new Error(message);
  failure.audioFailure = true;
  if (cause) failure.cause = cause;
  return failure;
}

function reasonText(reason) {
  return (reason && reason.message) || reason;
}

async function startFfmpegInstance(onProgress) {
  const config = { ...resolvePublicConfig(), ...(runtime.testConfig || {}) };
  onProgress({ phase: "fallback", stage: "ffmpeg-load", message: "Loading FFmpeg WASM..." });

  let loadedModule;
  try {
    loadedModule = await runtime.moduleLoader(config.moduleURL);
  } catch (reason) {
    runtime.pendingLoad = null;
    throw makeFfmpegFailure(
      "Failed to load FFmpeg module (" + config.moduleURL + "): " + reasonText(reason),
      reason
    );
  }

  const FfmpegConstructor =
    loadedModule && (loadedModule.FFmpeg || (loadedModule.default && loadedModule.default.FFmpeg) || loadedModule.default);
  if (typeof FfmpegConstructor !== "function") {
    runtime.pendingLoad = null;
    throw makeFfmpegFailure("FFmpeg module does not export the FFmpeg class.");
  }

  const instance = new FfmpegConstructor();
  let assets = null;
  try {
    assets = await fetchCoreAssets(config, onProgress);
    await instance.load({ coreURL: assets.coreURL, wasmURL: assets.wasmURL });
  } catch (reason) {
    runtime.pendingLoad = null;
    throw makeFfmpegFailure("Failed to initialize FFmpeg WASM: " + reasonText(reason), reason);
  } finally {
    if (assets) revokeBlobUrls(assets.blobUrls);
  }

  runtime.instance = instance;
  onProgress({ phase: "fallback", stage: "ffmpeg-ready", message: "FFmpeg ready" });
  return instance;
}

function ensureFfmpegReady({ onProgress = () => {} } = {}) {
  if (!runtime.pendingLoad) runtime.pendingLoad = startFfmpegInstance(onProgress);
  return runtime.pendingLoad;
}

export {
  replaceModuleLoaderForTests,
  replaceConfigForTests,
  hasLoadedFfmpeg,
  discardFfmpeg,
  makeFfmpegFailure,
  makeAudioFailure,
  reasonText,
  ensureFfmpegReady,
  ffmpegAssetsAvailable
};
