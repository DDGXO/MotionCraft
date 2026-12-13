const BYTES_PER_MEGABYTE = 1048576;

function absoluteAssetUrl(url) {
  try {
    const base = typeof location !== "undefined" && location.href ? location.href : "http://localhost/";
    return new URL(url, base).href;
  } catch {
    return url;
  }
}

function browserCanStreamDownload() {
  return (
    typeof fetch === "function" &&
    typeof Blob !== "undefined" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  );
}

function downloadProgressMessage(label, receivedBytes, totalBytes) {
  if (!totalBytes) return label;
  const percent = Math.round((receivedBytes / totalBytes) * 100);
  const receivedMb = (receivedBytes / BYTES_PER_MEGABYTE).toFixed(1);
  const totalMb = (totalBytes / BYTES_PER_MEGABYTE).toFixed(1);
  return label + " " + percent + "% (" + receivedMb + "/" + totalMb + " MB)";
}

async function downloadAssetAsBlobUrl(url, { onProgress = () => {}, stage = "ffmpeg-download", label = "Download FFmpeg" } = {}) {
  if (!browserCanStreamDownload()) return url;
  try {
    const response = await fetch(url, { cache: "force-cache" });
    if (!response.ok || !response.body || typeof response.body.getReader !== "function") return url;

    const totalBytes = Number(response.headers.get("content-length")) || 0;
    const reader = response.body.getReader();
    const chunks = [];
    let receivedBytes = 0;
    let lastReportedBytes = 0;
    let lastReportAt = 0;

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      receivedBytes += value.length;

      const now = Date.now();
      const reportThreshold = totalBytes ? Math.max(1, totalBytes / 100) : 4 * BYTES_PER_MEGABYTE;
      const tooSoon = receivedBytes - lastReportedBytes < reportThreshold && now - lastReportAt < 300;
      if (tooSoon) continue;

      lastReportedBytes = receivedBytes;
      lastReportAt = now;
      onProgress({
        phase: "fallback",
        stage,
        loaded: receivedBytes,
        total: totalBytes,
        message: downloadProgressMessage(label, receivedBytes, totalBytes)
      });
    }

    const mimeType = stage === "ffmpeg-wasm" ? "application/wasm" : "text/javascript";
    return URL.createObjectURL(new Blob(chunks, { type: mimeType }));
  } catch {
    return url;
  }
}

async function fetchCoreAssets(config, onProgress) {
  const blobUrls = [];
  try {
    const coreURL = await downloadAssetAsBlobUrl(absoluteAssetUrl(config.coreURL), {
      onProgress,
      stage: "ffmpeg-core",
      label: "Downloading FFmpeg core"
    });
    if (coreURL.startsWith("blob:")) blobUrls.push(coreURL);

    const wasmURL = await downloadAssetAsBlobUrl(absoluteAssetUrl(config.wasmURL), {
      onProgress,
      stage: "ffmpeg-wasm",
      label: "Download WASM FFmpeg"
    });
    if (wasmURL.startsWith("blob:")) blobUrls.push(wasmURL);

    return { coreURL, wasmURL, blobUrls };
  } catch (reason) {
    for (const blobUrl of blobUrls) {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {}
    }
    throw reason;
  }
}

function revokeBlobUrls(blobUrls) {
  for (const blobUrl of blobUrls) {
    try {
      URL.revokeObjectURL(blobUrl);
    } catch {}
  }
}

export {
  downloadAssetAsBlobUrl,
  fetchCoreAssets,
  revokeBlobUrls
};
