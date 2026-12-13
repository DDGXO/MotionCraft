import { getActiveScene } from '../../core/state/engine-runtime.js';
import {
  resolveExportRangeMs,
  exportFrameCount,
  exportFrameTimeMs,
  formatRangeLabel,
} from '../../core/export/export-range.js';

export function createInternalExport(live) {
  async function exportFrameSequence(onProgress, isCancelled, rangeOptions = {}) {
    const scene = getActiveScene();
    if (!live.renderEngine || !scene) return null;
    const totalMs = scene.durationMs || 0;
    const fps = live.selectedExportFps() || 30;
    const range = resolveExportRangeMs({
      startMs: rangeOptions.startMs,
      endMs: rangeOptions.endMs,
      durationMs: totalMs,
    });
    const frameCount = exportFrameCount(range.rangeMs, fps);
    if (typeof live.appendLogMessage === "function") {
      live.appendLogMessage(
        `[EXPORT] Image sequence range ${formatRangeLabel(range)}: `
        + `${range.startMs}ms-${range.endMs}ms of ${totalMs}ms `
        + `(${range.rangeMs}ms, ${frameCount} frames @ ${fps}fps, first frame at ${range.startMs}ms)`
      );
    }
    const entries = [];
    const originalPlayhead = live.playheadTimeMs;
    const cancelled = isCancelled || (() => live.exportCancelRequested);
    try {
      live.renderEngine.setMediaMode("export");
      for (let index = 0; index < frameCount; index++) {
        if (cancelled()) break;
        live.renderEngine.renderAt(
          Math.min(totalMs, exportFrameTimeMs(range.startMs, index, fps))
        );
        const canvas = live.viewCanvasEl || document.getElementById("view");
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        entries.push({
          name: "frame_" + String(index + 1).padStart(5, "0") + ".png",
          data: new Uint8Array(await blob.arrayBuffer())
        });
        if (onProgress) {
          onProgress({
            frame: index + 1,
            total: frameCount,
            pct: Math.round((index + 1) / frameCount * 100)
          });
        }
      }
    } finally {
      live.renderEngine.setMediaMode("preview");
      live.renderEngine.renderAt(originalPlayhead);
    }
    if (!entries.length || cancelled()) return null;
    return buildStoredZip(entries);
  }

  function buildStoredZip(entries) {
    const crcTable = new Uint32Array(256);
    for (let index = 0; index < 256; index++) {
      let value = index;
      for (let bit = 0; bit < 8; bit++) {
        value = (value & 1) ? (0xEDB88320 ^ (value >>> 1)) : (value >>> 1);
      }
      crcTable[index] = value;
    }
    const checksum = bytes => {
      let value = -1;
      for (let index = 0; index < bytes.length; index++) {
        value = (value >>> 8) ^ crcTable[(value ^ bytes[index]) & 0xFF];
      }
      return (value ^ -1) >>> 0;
    };

    let totalSize = 22;
    for (const entry of entries) {
      totalSize += 30 + entry.name.length + entry.data.length + 46 + entry.name.length;
    }
    const buffer = new Uint8Array(totalSize);
    const view = new DataView(buffer.buffer);
    const centralRecords = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = new TextEncoder().encode(entry.name);
      const crc = checksum(entry.data);
      centralRecords.push({ offset, nameBytes, size: entry.data.length, crc });
      view.setUint32(offset, 0x04034b50, true);
      view.setUint16(offset + 4, 20, true);
      view.setUint32(offset + 14, crc, true);
      view.setUint32(offset + 18, entry.data.length, true);
      view.setUint32(offset + 22, entry.data.length, true);
      view.setUint16(offset + 26, nameBytes.length, true);
      buffer.set(nameBytes, offset + 30);
      offset += 30 + nameBytes.length;
      buffer.set(entry.data, offset);
      offset += entry.data.length;
    }

    const centralStart = offset;
    for (const record of centralRecords) {
      view.setUint32(offset, 0x02014b50, true);
      view.setUint16(offset + 4, 20, true);
      view.setUint16(offset + 6, 20, true);
      view.setUint32(offset + 16, record.crc, true);
      view.setUint32(offset + 20, record.size, true);
      view.setUint32(offset + 24, record.size, true);
      view.setUint16(offset + 28, record.nameBytes.length, true);
      view.setUint32(offset + 42, record.offset, true);
      buffer.set(record.nameBytes, offset + 46);
      offset += 46 + record.nameBytes.length;
    }

    view.setUint32(offset, 0x06054b50, true);
    view.setUint16(offset + 8, centralRecords.length, true);
    view.setUint16(offset + 10, centralRecords.length, true);
    view.setUint32(offset + 12, offset - centralStart, true);
    view.setUint32(offset + 16, centralStart, true);
    offset += 22;
    return new Blob([buffer.subarray(0, offset)], { type: "application/zip" });
  }

  async function startVideoExport(options = {}) {
    const fields = [
      ["resolution", "expRes"],
      ["fps", "expFps"],
      ["bitrate", "expBitrate"],
      ["codec", "expCodec"]
    ];
    for (const [optionName, elementId] of fields) {
      if (options[optionName] == null) continue;
      if (optionName !== "bitrate" && !options[optionName]) continue;
      const element = document.getElementById(elementId);
      if (element) element.value = String(options[optionName]);
    }
    // Partial render range, in seconds. The runner reads these
    // fields, and writing them here also keeps the desktop export
    // panel sliders and labels in sync with the sheet choice.
    const rangeFields = [
      ["rangeStartSec", "expStartSec"],
      ["rangeEndSec", "expEndSec"]
    ];
    const rangeElements = [];
    for (const [optionName, elementId] of rangeFields) {
      if (options[optionName] == null || !Number.isFinite(Number(options[optionName]))) continue;
      const element = document.getElementById(elementId);
      if (!element) continue;
      const value = Math.max(0, Number(options[optionName]));
      if (Number(element.max) < value) element.max = String(value);
      element.value = String(value);
      rangeElements.push(element);
    }
    for (const element of rangeElements) {
      element.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return live.runExport();
  }

  function cancelVideoExport() {
    live.exportCancelRequested = true;
    const cancelButton = document.getElementById("expCancel");
    if (cancelButton) cancelButton.click();
  }

  async function exportCurrentFrameBlob() {
    if (!live.renderEngine) return null;
    live.renderEngine.renderAt(live.playheadTimeMs);
    const canvas = live.viewCanvasEl || document.getElementById("view");
    if (!canvas) return null;
    return new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  }

  function getLastExport() {
    return window.__MC_INTERNAL.lastExport || null;
  }

  return {
    exportFrameSequence,
    startVideoExport,
    cancelVideoExport,
    exportCurrentFrameBlob,
    getLastExport
  };
}
