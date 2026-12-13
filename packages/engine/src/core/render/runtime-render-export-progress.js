export function createExportProgressHandler({
  runtime,
  setExportStatus,
  formatDurationMs,
  sparkline,
  formatBytes,
  frameTimes,
}) {
    const phaseLabels = {
      prepare: 'Preparing project',
      assets: 'Loading assets',
      media: 'Loading media',
      start: 'Starting encoding',
      render: 'Rendering frames',
      encode: 'Encoding video',
      audio: 'Processing audio',
      mux: 'Muxing',
      finalize: 'Finalizing file',
      fallback: 'Fallback FFmpeg',
      done: 'Done',
      cancel: 'Cancelled',
      failed: 'Failed',
    };

    function handleExportProgress(progress) {
      const phaseLabel = phaseLabels[progress.phase] || progress.phase;
      try {
        const percent = progress.total && progress.frame
          ? Math.min(100, Math.round((progress.frame / progress.total) * 100))
          : progress.phase === 'done' ? 100 : 0;
        const etaMs = progress.avgMs && progress.total && progress.frame
          ? Math.max(0, progress.avgMs * (progress.total - progress.frame))
          : 0;
        window.dispatchEvent(new CustomEvent('mc-export-progress', {
          detail: {
            phase: progress.phase,
            frame: progress.frame || 0,
            total: progress.total || 0,
            pct: percent,
            etaMs,
            avgMs: progress.avgMs || 0,
            status: phaseLabel,
            message: progress.message || '',
          },
        }));
      } catch {}

      if (progress.phase !== 'render') {
        runtime.updateBusyTask('export', 'Exporting video…', phaseLabel);
      }
      if (['prepare', 'mux', 'finalize', 'encode'].includes(progress.phase)) {
        if (progress.message) {
          runtime.appendLogMessage(`[EXPORT] ${phaseLabel}: ${progress.message}`);
        }
        setExportStatus(`${phaseLabel}${progress.message ? ` - ${progress.message}` : ''}`);
        return;
      }
      if (progress.phase === 'fallback') {
        const detail = progress.message || (progress.stage ? `(${progress.stage})` : '');
        runtime.updateBusyTask('export', 'Exporting video…', `${phaseLabel}${detail ? ` - ${detail}` : ''}`);
        if (!['ffmpeg-core', 'ffmpeg-wasm', 'encode-progress'].includes(progress.stage)) {
          runtime.appendLogMessage(`[EXPORT] ${detail || phaseLabel}`);
        }
        setExportStatus(`${phaseLabel}${detail ? ` - ${detail}` : ''}`);
        return;
      }
      if (progress.phase === 'start') {
        runtime.updateBusyTask('export', 'Exporting video…', `codec ${progress.codec.toUpperCase()} | ${progress.total} frame`);
        setExportStatus(`codec ${progress.codec.toUpperCase()} | ${progress.width}x${progress.height} | ${(progress.bitrate / 1000000).toFixed(1)} Mbps | ${progress.total} frame`);
        return;
      }
      if (progress.phase === 'render') {
        runtime.updateBusyTask('export', 'Exporting video…', `frame ${progress.frame}/${progress.total} (${(progress.frame / progress.total * 100).toFixed(0)}%)`);
        frameTimes.push(progress.msPerFrame);
        if (frameTimes.length > 48) frameTimes.shift();
        runtime.exportBarEl.value = progress.frame;
        const etaMs = progress.avgMs * (progress.total - progress.frame);
        const percent = progress.frame / progress.total * 100;
        setExportStatus(`frame ${progress.frame}/${progress.total} (${percent.toFixed(1)}%)  ${progress.msPerFrame.toFixed(1)} ms/frame  | total ${(progress.elapsedMs / 1000).toFixed(1)}s  (avg ${progress.avgMs.toFixed(1)}, min ${progress.minMs.toFixed(1)}, max ${progress.maxMs.toFixed(1)})\nrender ${progress.renderFps.toFixed(1)} fps | ${formatBytes(progress.encodedBytes)} | ETA ${progress.realtime ? 'real-time' : formatDurationMs(etaMs)}\n${sparkline(frameTimes)}`);
        return;
      }
      if (progress.phase === 'audio') {
        runtime.updateBusyTask('export', 'Preparing audio track (AAC)…', progress.stage || '');
        if (['skip', 'fallback', 'failed', 'info'].includes(progress.stage)) {
          runtime.appendLogMessage(`[EXPORT][AUDIO] ${progress.stage}: ${progress.message || progress.error || ''}`);
        }
        const percentText = progress.total
          ? ` (${((progress.frames || 0) / progress.total * 100).toFixed(0)}%)`
          : '';
        const stageLabels = {
          prepare: 'preparing audio',
          decode: 'reading audio file',
          render: 'trimming audio to the project time grid',
          encode: 'encode AAC',
          ok: 'audio ready',
          failed: 'audio FAILED',
        };
        const stageLabel = stageLabels[progress.stage] || progress.stage;
        let status = `audio: ${stageLabel}${percentText}`;
        if (progress.packets) status += `  | ${progress.packets} packets`;
        if (progress.stage === 'ok') {
          status += `  | ${progress.channels}ch ${progress.sampleRate}Hz, ${progress.seconds.toFixed(2)}s, ${formatBytes(progress.bytes)}`;
        }
        if (progress.message) status += `\n${progress.message}`;
        setExportStatus(status);
      }
    }

    return handleExportProgress;
}
