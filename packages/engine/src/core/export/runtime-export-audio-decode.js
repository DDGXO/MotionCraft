import { loadMediaMuxer } from '../../effects/webgl/engine/webgl-engine.js';

export function initRuntimeExportAudioDecode(ctx) {
  const DEFAULT_SAMPLE_RATE = 48000;
  const MAX_CACHED_AUDIO_BYTES = 96 * 1024 * 1024;
  const decodedAudioCache = new Map();

  const waitMs = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
  const errorMessage = (error) => String((error && error.message) || error);
  const hasAudioRequest = (audio) => Boolean(
    audio && (audio.url || (Array.isArray(audio.tracks) && audio.tracks.length)),
  );

  ctx.DEFAULT_SAMPLE_RATE = DEFAULT_SAMPLE_RATE;
  ctx.decodedAudioCache = decodedAudioCache;
  ctx.waitMs = waitMs;
  ctx.errorMessage = errorMessage;
  ctx.hasAudioRequest = hasAudioRequest;

  function clearAudioCache() {
    decodedAudioCache.clear();
    ctx.cachedAudioBytes = 0;
  }

  async function decodeWithMediaLibrary(context, bytes, probeOnly, originalError) {
    const mediaLibrary = await loadMediaMuxer();
    const input = new mediaLibrary.Input({
      source: new mediaLibrary.BlobSource(new Blob([bytes])),
      formats: mediaLibrary.ALL_FORMATS,
    });
    const audioTrack = await input.getPrimaryAudioTrack();
    if (!audioTrack) throw new Error('this file has no audio track');

    if (probeOnly) {
      if (typeof audioTrack.canDecode === 'function' && !(await audioTrack.canDecode())) {
        throw new Error(
          `audio codec "${audioTrack.codec || '?'}" is not supported by this device decoder (${errorMessage(originalError)})`,
        );
      }
      const sink = new mediaLibrary.AudioBufferSink(audioTrack);
      for await (const chunk of sink.buffers()) {
        if (chunk && chunk.buffer) break;
      }
      return null;
    }

    const sink = new mediaLibrary.AudioBufferSink(audioTrack);
    const chunks = [];
    let totalFrames = 0;
    let sampleRate = 0;
    let channelCount = 0;
    for await (const chunk of sink.buffers()) {
      const buffer = chunk.buffer;
      if (!sampleRate) {
        sampleRate = buffer.sampleRate;
        channelCount = buffer.numberOfChannels;
      }
      chunks.push(buffer);
      totalFrames += buffer.length;
    }
    if (!totalFrames) throw new Error('audio track is empty');

    const combined = context.createBuffer(channelCount, totalFrames, sampleRate);
    let writeOffset = 0;
    for (const chunk of chunks) {
      for (let channel = 0; channel < channelCount; channel += 1) {
        const sourceChannel = Math.min(channel, chunk.numberOfChannels - 1);
        combined.copyToChannel(chunk.getChannelData(sourceChannel), channel, writeOffset);
      }
      writeOffset += chunk.length;
    }
    return combined;
  }

  async function decodeAudioSource(context, url, onProgress = () => {}, { probeOnly = false } = {}) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`failed to load audio: HTTP ${response.status}`);
    const bytes = await response.arrayBuffer();
    onProgress({ phase: 'audio', stage: 'decode', bytes: bytes.byteLength });

    const headerPreview = Array.from(new Uint8Array(bytes.slice(0, 12)))
      .map((byte) => (byte >= 32 && byte < 127 ? String.fromCharCode(byte) : '.'))
      .join('');
    onProgress({
      phase: 'audio',
      stage: 'fallback',
      message: `source ${String(url).slice(-60)} | ${response.headers.get('content-type') || '?'} | ${bytes.byteLength} B | header "${headerPreview}"`,
    });

    try {
      return await context.decodeAudioData(bytes.slice(0));
    } catch (decodeError) {
      onProgress({
        phase: 'audio',
        stage: 'fallback',
        message: `decodeAudioData failed, trying Mediabunny demux: ${errorMessage(decodeError)}`,
      });
      return decodeWithMediaLibrary(context, bytes, probeOnly, decodeError);
    }
  }

  async function preflightAudioSources(sources, {
    sampleRate = DEFAULT_SAMPLE_RATE,
    onProgress = () => {},
    isCancelled = () => false,
  } = {}) {
    const result = { ok: [], failed: [] };
    const checkedByUrl = new Map();
    const requested = (sources || []).filter((source) => source && source.url);

    if (typeof globalThis.OfflineAudioContext !== 'function') {
      for (const source of requested) {
        result.failed.push({
          url: source.url,
          label: source.label || 'audio',
          reason: 'OfflineAudioContext is not available in this browser',
        });
      }
      return result;
    }

    const probeContext = new OfflineAudioContext(2, 1, sampleRate);
    let checkedCount = 0;

    for (const source of requested) {
      if (isCancelled()) break;
      checkedCount += 1;
      const label = source.label || 'audio';

      if (checkedByUrl.has(source.url)) {
        const previous = checkedByUrl.get(source.url);
        if (previous.error) {
          result.failed.push({ url: source.url, label, reason: previous.error });
        } else {
          result.ok.push({ url: source.url, label });
        }
        continue;
      }

      const startedAt = performance.now();
      const reportWaiting = () => onProgress({
        phase: 'audio',
        stage: 'preflight',
        message: `Check audio ${checkedCount}/${requested.length}: ${label} (${Math.round((performance.now() - startedAt) / 1000)} dtk)`,
      });
      reportWaiting();
      const waitingTimer = setInterval(reportWaiting, 1000);

      try {
        const decoded = await decodeAudioSource(probeContext, source.url, () => {}, { probeOnly: true });
        if (decoded) {
          const decodedBytes = decoded.length * decoded.numberOfChannels * 4;
          if (ctx.cachedAudioBytes + decodedBytes <= MAX_CACHED_AUDIO_BYTES) {
            decodedAudioCache.set(source.url, decoded);
            ctx.cachedAudioBytes += decodedBytes;
          }
        }
        checkedByUrl.set(source.url, {});
        result.ok.push({ url: source.url, label });
      } catch (error) {
        const reason = errorMessage(error);
        checkedByUrl.set(source.url, { error: reason });
        result.failed.push({ url: source.url, label, reason });
      } finally {
        clearInterval(waitingTimer);
      }
    }

    return result;
  }

  return {
    DEFAULT_SAMPLE_RATE,
    decodedAudioCache,
    waitMs,
    errorMessage,
    decodeAudioSource,
    clearAudioCache,
    preflightAudioSources,
  };
}
