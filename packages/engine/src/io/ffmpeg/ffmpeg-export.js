export {
  defaultEndpoints as DEFAULT_FFMPEG_CONFIG,
  coreRelease as FFMPEG_CORE_VERSION,
  wrapperRelease as FFMPEG_WRAPPER_VERSION,
  resolvePublicConfig as ffmpegConfig
} from "./ffmpeg-config.js";

export {
  hasLoadedFfmpeg as isFFmpegLoaded,
  ensureFfmpegReady as loadFFmpeg,
  discardFfmpeg as resetFFmpeg,
  replaceConfigForTests as setFFmpegConfigForTests,
  replaceModuleLoaderForTests as setFFmpegModuleLoaderForTests,
  ffmpegAssetsAvailable
} from "./ffmpeg-runtime.js";

export {
  downloadAssetAsBlobUrl as preloadToBlobURL
} from "./ffmpeg-download.js";

export {
  buildEncodeArguments as buildFFmpegArgs
} from "./ffmpeg-args.js";

export {
  encodeAudioBufferAsWav as audioBufferToWav
} from "./ffmpeg-wav.js";

export {
  combineVideoAndAudio as muxVideoWithAudioFFmpeg
} from "./ffmpeg-mux.js";

export {
  captureCanvasJpeg as canvasToJpegBytes,
  exportFramesWithFfmpeg as runFFmpegFrameExport
} from "./ffmpeg-frame-export.js";
