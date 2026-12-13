import { sharedRuntimeState } from '../state/runtime-shared.js';

export function initRuntimeRenderExportResult(ctx) {
  const runtime = sharedRuntimeState;
  const sparkCharacters = '▁▂▃▄▅▆▇█';

  function selectedExportFps() {
    if (runtime.exportFpsEl.value !== 'custom') {
      return Number(runtime.exportFpsEl.value) || 30;
    }
    const custom = Number(runtime.exportFpsCustomEl.value);
    if (!Number.isFinite(custom) || custom <= 0) return 30;
    return Math.min(120, Math.max(1, custom));
  }

  function selectedExportCodec() {
    const value = runtime.exportCodecEl ? runtime.exportCodecEl.value : 'h264';
    return value === 'h265' ? 'h265' : 'h264';
  }

  function clampOutputHeight(requestedHeight) {
    let height = Math.max(1, Math.round(Number(requestedHeight) || 0));
    const scene = runtime.activeScene;
    const aspect = scene && scene.height ? scene.width / scene.height : 1;
    const widthScale = Math.max(1, aspect);
    const limits = [];
    const gl = runtime.renderEngine.gl;
    if (gl && typeof gl.getParameter === 'function') {
      for (const name of ['MAX_TEXTURE_SIZE', 'MAX_RENDERBUFFER_SIZE']) {
        const value = gl[name] !== undefined ? gl.getParameter(gl[name]) : 0;
        if (Number.isFinite(value) && value > 0) limits.push(value);
      }
    }

    ctx.outputHeightLimitNote = '';
    if (limits.length) {
      const limit = Math.min(...limits);
      if (Math.round(height * widthScale) > limit) {
        height = Math.max(180, Math.floor(limit / widthScale));
        ctx.outputHeightLimitNote = `GPU only supports a longest side of ${limit}px`;
      }
    }
    if (height % 2) height -= 1;
    return Math.max(180, height);
  }

  function formatDurationMs(ms) {
    if (!Number.isFinite(ms) || ms < 0) return '-';
    const totalSeconds = Math.round(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return minutes ? `${minutes}m ${String(seconds).padStart(2, '0')}s` : `${seconds}s`;
  }

  function sparkline(values) {
    if (!values.length) return '';
    const highest = Math.max(...values);
    const lowest = Math.min(...values);
    const span = Math.max(1, highest - lowest);
    return values
      .map((value) => sparkCharacters[Math.min(7, Math.round(((value - lowest) / span) * 7))])
      .join('');
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 MB';
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
  }

  function setExportStatus(text) {
    runtime.exportStatsEl.textContent = text;
  }

  function finishExportEarly(status, message) {
    runtime.exportStateText = status;
    if (message !== undefined) runtime.exportErrorMessage = message;
    runtime.exportRunning = false;
    runtime.finishBusyTask('export');
    runtime.exportStartEl.disabled = false;
  }

  function presentExportResult(result, filename, elapsedMs, frameTimes, requestedWidth, requestedHeight, range = null) {
    runtime.exportResultUrl = URL.createObjectURL(result.blob);

    const downloadLink = document.createElement('a');
    downloadLink.href = runtime.exportResultUrl;
    downloadLink.download = filename;
    downloadLink.className = 'btn primary block';
    downloadLink.innerHTML = `${runtime.iconSvg('download', 'sm')}<span></span>`;
    downloadLink.lastChild.textContent = `Download ${filename} (${formatBytes(result.blob.size)})`;
    runtime.exportResultEl.textContent = '';

    if (result.audio) {
      const preview = document.createElement('video');
      preview.controls = true;
      preview.playsInline = true;
      preview.preload = 'metadata';
      preview.load();
      preview.addEventListener('loadedmetadata', () => {
        runtime.appendLogMessage(`[PREVIEW] metadata: ${preview.videoWidth}x${preview.videoHeight}, ${preview.duration.toFixed(2)}s`);
      });
      preview.addEventListener('canplay', () => {
        runtime.appendLogMessage('[PREVIEW] canplay');
      });
      preview.addEventListener('error', () => {
        runtime.appendLogMessage(`[PREVIEW] ERROR code=${preview.error?.code} message=${preview.error?.message || '-'}`);
      });
      preview.style.touchAction = 'pan-y';
      preview.src = runtime.exportResultUrl;

      const caption = document.createElement('div');
      caption.className = 'mono';
      const codecLabel = result.codec === 'h265' ? 'H.265' : 'H.264';
      caption.textContent = `exported file preview (MP4/${codecLabel} + ${(result.audio.codec || 'aac').toUpperCase()}, ${result.audio.channels}ch ${result.audio.sampleRate}Hz)`;
      runtime.exportResultEl.appendChild(preview);
      runtime.exportResultEl.appendChild(caption);
    }

    runtime.exportResultEl.appendChild(downloadLink);
    runtime.exportStateText = 'success';

    let status = `done: ${result.frames} frames, ${formatBytes(result.blob.size)}, ${formatDurationMs(elapsedMs)}\n`
      + `file: ${result.width}x${result.height} @ ${result.fps}fps, ${result.bitrate ? `${(result.bitrate / 1000000).toFixed(1)} Mbps` : '-'} (requested ${requestedWidth}x${requestedHeight})`;
    if (result.profile) {
      status += `\nper frame: video seek ${result.profile.prepare.toFixed(0)} ms | render ${result.profile.render.toFixed(0)} | take+encode ${result.profile.encode.toFixed(0)} | queue ${result.profile.queue.toFixed(0)}`;
    }
    status += `\ntrack audio: ${result.audio ? `${(result.audio.codec || 'aac').toUpperCase()} ${result.audio.channels}ch ${result.audio.sampleRate}Hz` : 'none'}`
      + `\naverage ${(elapsedMs / result.frames).toFixed(1)} ms/frame (${(result.frames / (elapsedMs / 1000)).toFixed(1)} frames/second during export)\n`
      + sparkline(frameTimes);
    setExportStatus(status);

    if (result.profile) {
      const roundedProfile = JSON.stringify(result.profile, (key, value) => (
        typeof value === 'number' ? Math.round(value) : value
      ));
      runtime.appendLogMessage(`[EXPORT] Profile per frame (ms): ${roundedProfile}; file ${result.width}x${result.height}`);
    }
    runtime.appendLogMessage(`[EXPORT] Done: ${result.frames} frames, ${formatBytes(result.blob.size)}, codec ${result.codec}, mode ${result.mode}, audio ${result.audio ? (result.audio.codec || 'aac').toUpperCase() : 'none'}, ${formatDurationMs(elapsedMs)}.`);

    try {
      const detail = {
        blob: result.blob,
        url: runtime.exportResultUrl,
        filename,
        frames: result.frames,
        width: result.width,
        height: result.height,
        fps: result.fps,
        bitrate: result.bitrate,
        codec: result.codec,
        duration: range ? range.rangeMs / 1000 : (runtime.activeScene?.durationMs || 0) / 1000,
        rangeStartMs: range ? range.startMs : 0,
        rangeEndMs: range ? range.endMs : (runtime.activeScene?.durationMs || 0),
        isPartial: range ? range.isPartial : false,
      };
      if (window.__MC_INTERNAL) window.__MC_INTERNAL.lastExport = detail;
      window.dispatchEvent(new CustomEvent('mc-export-complete', { detail }));
    } catch {}
  }

  return {
    selectedExportFps,
    selectedExportCodec,
    clampOutputHeight,
    formatDurationMs,
    sparkline,
    formatBytes,
    setExportStatus,
    finishExportEarly,
    presentExportResult,
  };
}
