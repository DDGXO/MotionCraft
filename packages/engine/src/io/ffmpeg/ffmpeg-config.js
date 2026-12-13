const wrapperRelease = "0.12.10";
const coreRelease = "0.12.6";

const defaultEndpoints = {
  moduleURL: "/ffmpeg/index.js?v=" + wrapperRelease,
  coreURL: "/ffmpeg-core/ffmpeg-core.js?v=" + coreRelease,
  wasmURL: "/ffmpeg-core/ffmpeg-core.wasm?v=" + coreRelease
};

function resolvePublicConfig() {
  const pageOverrides = (typeof globalThis !== "undefined" && globalThis.MC_FFMPEG_CONFIG) || {};
  return { ...defaultEndpoints, ...pageOverrides };
}

export {
  wrapperRelease,
  coreRelease,
  defaultEndpoints,
  resolvePublicConfig
};
