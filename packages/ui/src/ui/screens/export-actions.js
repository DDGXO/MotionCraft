import {
  videoChoice,
  engine,
  saveBlob,
  sceneTitle,
  currentRange,
  refreshRangeControls,
  logExportStep,
} from './export-sheet-state.js';
import { rangeFileSuffix, formatRangeLabel } from '../../core/export/export-range.js';
import { showExportProgressModal } from './export-progress.js';
import { exportNativeProjectXml } from '../../core/native/addon-import-client.js';

async function runVideoExport() {
  const range = currentRange();
  const fields = {
    expRes: videoChoice.resolution,
    expFps: String(videoChoice.frameRate),
    expBitrate: String(videoChoice.quality),
    expCodec: videoChoice.codec,
    expStartSec: String(range.startMs / 1000),
    expEndSec: String(range.endMs / 1000),
  };
  for (const [id, value] of Object.entries(fields)) {
    const field = document.getElementById(id);
    if (!field) continue;
    if ((id === 'expStartSec' || id === 'expEndSec') && Number(field.max) < Number(value)) {
      field.max = value;
    }
    field.value = value;
  }
  logExportStep(
    `video export range ${formatRangeLabel(range)}: ${range.startMs}ms-${range.endMs}ms `
    + `of ${range.durationMs}ms (${range.rangeMs}ms) @ ${videoChoice.frameRate}fps`,
  );
  showExportProgressModal(() => engine()?.cancelVideoExport?.());
  if (engine()?.startVideoExport) {
    engine().startVideoExport({
      resolution: videoChoice.resolution,
      fps: videoChoice.frameRate,
      bitrate: videoChoice.quality,
      codec: videoChoice.codec,
      rangeStartSec: range.startMs / 1000,
      rangeEndSec: range.endMs / 1000,
    });
  } else {
    document.getElementById('expStart')?.click();
  }
}

async function runSequenceExport() {
  const range = currentRange();
  logExportStep(
    `image sequence range ${formatRangeLabel(range)}: ${range.startMs}ms-${range.endMs}ms `
    + `of ${range.durationMs}ms (${range.rangeMs}ms)`,
  );
  showExportProgressModal(() => engine()?.cancelVideoExport?.());
  const heading = document.querySelector('#mc-export-progress-modal .mc-progress-title');
  if (heading) heading.textContent = 'Exporting Image Sequence...';
  if (!engine()?.exportImageSequenceZip) return;
  try {
    const archive = await engine().exportImageSequenceZip((progress) => {
      window.dispatchEvent(new CustomEvent('mc-export-progress', {
        detail: {
          phase: 'render',
          frame: progress.frame,
          total: progress.total,
          pct: progress.pct,
          status: `Save frame ${progress.frame}/${progress.total}`,
        },
      }));
    }, null, { startMs: range.startMs, endMs: range.endMs });
    document.getElementById('mc-export-progress-modal')?.classList.remove('open');
    if (archive) saveBlob(archive, `${sceneTitle('project')}_frames${rangeFileSuffix(range)}.zip`);
  } catch (error) {
    document.getElementById('mc-export-progress-modal')?.classList.remove('open');
    alert(`Image sequence export failed: ${error.message}`);
  }
}

async function runStillFrameExport() {
  const filename = `${sceneTitle('frame')}_${Math.round(engine()?.playheadTimeMs || 0)}ms.png`;
  if (engine()?.exportCurrentFrameBlob) {
    const image = await engine().exportCurrentFrameBlob();
    if (image) saveBlob(image, filename);
    return;
  }
  const canvas = document.getElementById('view');
  if (!canvas) return;
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function serializedProject() {
  return engine()?.serializeActiveProject ? engine().serializeActiveProject() : null;
}

function runProjectExport() {
  const project = serializedProject();
  if (project) {
    saveBlob(
      new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }),
      `${sceneTitle('motioncraft_preset')}.json`,
    );
  }
}

// Preset XML is an export option only: the project keeps saving in
// the native JSON format, and the installed preset support addon
// writes the XML document. Each step logs with clock time and
// elapsed duration under the [EXPORT] marker.
async function runXmlExport() {
  const startedAt = Date.now();
  const step = (message) => {
    const now = new Date();
    const pad = (value, width = 2) => String(value).padStart(width, '0');
    const clock = `${pad(now.getHours())}:${pad(now.getMinutes())}:`
      + `${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
    console.log(`[EXPORT] ${clock} ${message} (+${Date.now() - startedAt}ms)`);
  };
  step('xml export chosen in export sheet');
  const project = serializedProject();
  if (!project) {
    step('xml export failed: no active project');
    alert('Preset XML export failed: no active project.');
    return;
  }
  step(
    `xml export serialized "${project.title || sceneTitle('preset')}" `
    + `(${(project.layers || []).length} layers)`,
  );
  try {
    const filename = `${sceneTitle('preset')}.xml`;
    const result = await exportNativeProjectXml(project, filename);
    saveBlob(
      new Blob([result.xml], { type: 'application/xml' }),
      result.fileName || filename,
    );
    step(
      `xml export download started: ${result.fileName || filename} `
      + `(${result.xml.length} chars)`,
    );
  } catch (error) {
    step(`xml export failed: ${error.message}`);
    alert(`Preset XML export failed: ${error.message}`);
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// "Bundle all assets" must carry the media bytes, not just metadata:
// resolve every scene media entry to a fetchable source (upload URL,
// blob URL, preset file) and embed it as a data URL in the envelope.
// Entries that cannot be fetched are skipped and stay missing-media
// slots on import, same as before.
async function collectBundledMediaAssets(project) {
  const runtime = engine();
  const entries = [];
  const visit = (container) => {
    for (const entry of container?.media || []) entries.push(entry);
    for (const layer of container?.layers || []) {
      if (layer.scene) visit(layer.scene);
    }
  };
  visit(project);
  const assets = [];
  const seen = new Set();
  for (const entry of entries) {
    const name = entry.fileName || entry.filename || entry.title
      || String(entry.uri || '').split('/').pop();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const known = runtime?.mediaByName?.get?.(name)
      || runtime?.lookupMedia?.(name)
      || runtime?.lookupMedia?.(entry.uri);
    let source = known?.src || known?.url || '';
    if (!source && /^(https?:|blob:|data:|\/)/.test(entry.uri || '')) source = entry.uri;
    if (!source) continue;
    try {
      const response = await fetch(source);
      if (!response.ok) continue;
      const blob = await response.blob();
      assets.push({
        uri: entry.uri || '',
        name,
        mimeType: entry.mimeType || blob.type || '',
        dataUrl: await blobToDataUrl(blob),
      });
    } catch {}
  }
  return assets;
}

async function runPackageExport(asTemplate) {
  const project = serializedProject();
  const payload = {
    name: sceneTitle('MotionCraft Template'),
    isTemplate: Boolean(asTemplate),
    exportedAt: new Date().toISOString(),
    project,
    media: engine()?.activeScene?.media || [],
    mediaAssets: await collectBundledMediaAssets(project),
  };
  const extension = asTemplate ? '.mctemplate' : '.mcproject';
  saveBlob(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    `${sceneTitle('project')}${extension}`,
  );
}

export async function dispatchExport(sheet) {
  const chosen = sheet.querySelector('.mc-export-item.active')?.dataset.type || 'video';
  const asTemplate = sheet.querySelector('#mc-template-toggle-input')?.checked;
  if (chosen === 'video' || chosen === 'sequence') {
    const range = currentRange();
    if (range.error) {
      refreshRangeControls(sheet);
      logExportStep(`export blocked by invalid range: ${range.error}`);
      return;
    }
  }
  sheet.classList.remove('open');
  if (chosen === 'video') await runVideoExport();
  else if (chosen === 'sequence') await runSequenceExport();
  else if (chosen === 'currentframe') await runStillFrameExport();
  else if (chosen === 'xml') await runXmlExport();
  else if (chosen === 'project') runProjectExport();
  else if (chosen === 'package' || asTemplate) runPackageExport(asTemplate);
  else if (chosen === 'gif') alert('GIF format will be handled in a later build.');
}
