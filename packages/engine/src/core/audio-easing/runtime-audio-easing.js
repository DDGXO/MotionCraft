// Audio Easing editor panel (bundled addon: addon/preset/audio-easing).
//
// The addon declares a panel contribution in the editor/audio slot,
// but contributions are declarative placements, so this module is the
// minimal core integration that hosts the panel: it adds one card to
// the Audio pane and one dialog,
// decodes project audio with Web Audio (decode only, never plays it),
// stores the envelope in project addon metadata, and binds it to a
// keyframe interval. Evaluation itself lives in
// packages/format/src/core/scene/audio-easing.js and is hooked into
// scene-channels.js. Import paths below are URL-relative, matching how
// the server maps /src/core/* to the engine and format packages.

import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import {
  AUDIO_EASING_BANDS,
  analyzeAudioSamples,
  attachAudioEasingToScene,
  audioEasingData,
  listBindableChannels,
  walkSceneLayers,
} from '../scene/audio-easing.js';

const BAND_LABELS = {
  full: 'Full (RMS)',
  low: 'Low 20-250 Hz',
  mid: 'Mid 250-4000 Hz',
  high: 'High 4000-16000 Hz',
};

function clockTime(date = new Date()) {
  const pad = (value, width = 2) => String(value).padStart(width, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:`
    + `${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

export function initRuntimeAudioEasing() {
  const startedAt = Date.now();
  const log = (message) => {
    const line = `[AUDIO-EASING] ${clockTime()} ${message} (+${Date.now() - startedAt}ms)`;
    console.log(line);
    if (typeof runtime.appendLogMessage === 'function') {
      try { runtime.appendLogMessage(line); } catch { /* log panel not ready */ }
    }
  };

  let sources = [];
  let pickedFile = null;
  let busy = false;

  const card = document.createElement('div');
  card.className = 'card';
  card.id = 'audioEasingCard';
  card.innerHTML = `
    <div class="card-head">
      <svg class="i"><use href="#i-music"/></svg>
      <h2>Audio Easing</h2>
    </div>
    <div class="hint">Drive the interpolation between two keyframes with the
      loudness envelope of project audio. No keyframes are added; the
      keyframe values at both ends stay exact.</div>
    <button class="btn primary block" id="aeOpenBtn" type="button">Open Audio Easing</button>
    <div class="status-box" id="aeCardStatus">No audio easing bindings yet</div>`;
  const audioPane = document.getElementById('pane-audio');
  if (audioPane) audioPane.appendChild(card);
  else document.body.appendChild(card);

  const dialog = document.createElement('dialog');
  dialog.id = 'audioEasingDlg';
  dialog.setAttribute('aria-labelledby', 'audioEasingTitle');
  dialog.innerHTML = `
    <div class="dlg-head">
      <h2 id="audioEasingTitle">Audio Easing</h2>
      <button aria-label="Close" class="btn ghost icon" id="aeCloseBtn" type="button">
        <svg class="i"><use href="#i-x"/></svg>
      </button>
    </div>
    <div class="dlg-body">
      <label class="field">Audio source
        <select id="aeSource"></select>
      </label>
      <label class="field">Or pick an audio file to analyze
        <input accept="audio/*,video/*" id="aeFile" type="file">
      </label>
      <div class="grid2">
        <label class="field">Band
          <select id="aeBand"></select>
        </label>
        <label class="field">Mode
          <select id="aeMode">
            <option selected value="cumulative">Cumulative (loud parts move faster)</option>
            <option value="level">Follow level (may move backwards)</option>
          </select>
        </label>
      </div>
      <canvas height="90" id="aeCanvas" style="width:100%;background:rgba(127,127,127,0.12);border-radius:8px" width="520"></canvas>
      <button class="btn block" id="aeAnalyzeBtn" type="button">Analyze audio</button>
      <label class="field">Layer
        <select id="aeLayer"></select>
      </label>
      <div class="grid2">
        <label class="field">Property
          <select id="aeProperty"></select>
        </label>
        <label class="field">Keyframe interval
          <select id="aeInterval"></select>
        </label>
      </div>
      <label class="field">
        <span class="label-row"><span>Strength</span><span class="val" id="aeStrengthLabel">100%</span></span>
        <input id="aeStrength" max="100" min="0" step="1" type="range" value="100">
      </label>
      <button class="btn primary block" id="aeApplyBtn" type="button">Apply to interval</button>
      <div class="status-box" id="aeStatus">Pick audio, analyze it, then apply it to a keyframe interval.</div>
      <div class="card-head"><h2>Bindings</h2></div>
      <div class="stack" id="aeBindings"><div class="empty">No bindings yet</div></div>
    </div>`;
  document.body.appendChild(dialog);

  const el = (id) => dialog.querySelector(`#${id}`);
  const sourceSelect = el('aeSource');
  const fileInput = el('aeFile');
  const bandSelect = el('aeBand');
  const modeSelect = el('aeMode');
  const layerSelect = el('aeLayer');
  const propertySelect = el('aeProperty');
  const intervalSelect = el('aeInterval');
  const strengthInput = el('aeStrength');
  const strengthLabel = el('aeStrengthLabel');
  const statusBox = el('aeStatus');
  const bindingsBox = el('aeBindings');
  const canvas = el('aeCanvas');
  const cardStatus = card.querySelector('#aeCardStatus');

  for (const band of AUDIO_EASING_BANDS) {
    const option = document.createElement('option');
    option.value = band;
    option.textContent = BAND_LABELS[band];
    bandSelect.appendChild(option);
  }

  function setStatus(message) {
    statusBox.textContent = message;
  }

  function scene() {
    return runtime.activeScene || null;
  }

  // Every audio the project can play, with the timing needed to map
  // project time to audio source time. Uploaded files and a picked
  // file are assumed to start at project time zero.
  function collectSources() {
    const found = [];
    const current = scene();
    if (current) {
      for (const entry of current.audio || []) {
        const url = typeof runtime.resolveMediaUrl === 'function'
          ? runtime.resolveMediaUrl(entry.src) : '';
        found.push({
          key: `scene-audio:${entry.id || entry.label || entry.src}`,
          label: `${entry.label || entry.src || 'Scene audio'} (scene audio)`,
          name: entry.label || entry.src || 'scene-audio',
          sourceRef: entry.src || '',
          url,
          audioStartMs: entry.startMs || 0,
          trimStartMs: entry.trimStartMs || 0,
          rate: 1,
        });
      }
      for (const { layer, offsetMs } of walkSceneLayers(current)) {
        if (layer.tag !== 'audio') continue;
        let url = '';
        let name = layer.label || layer.src || 'audio layer';
        if (typeof runtime.resolveLayerAudioSource === 'function') {
          const resolved = runtime.resolveLayerAudioSource(layer);
          url = resolved.url || '';
          name = resolved.name || name;
        } else if (typeof runtime.resolveMediaUrl === 'function') {
          url = runtime.resolveMediaUrl(layer.src);
        }
        found.push({
          key: `audio-layer:${layer.id || name}`,
          label: `${layer.label || name} (audio layer)`,
          name,
          sourceRef: layer.src || name,
          url,
          audioStartMs: offsetMs + (layer.startMs || 0),
          trimStartMs: layer.trimStartMs || 0,
          rate: layer.speed > 0 ? layer.speed : 1,
        });
      }
    }
    for (const option of runtime.audioFileOptions || []) {
      if (!option?.src) continue;
      if (found.some((source) => source.url === option.src)) continue;
      found.push({
        key: `file:${option.name}`,
        label: `${option.name} (uploaded file)`,
        name: option.name,
        sourceRef: option.name,
        url: option.src,
        audioStartMs: 0,
        trimStartMs: 0,
        rate: 1,
      });
    }
    if (pickedFile) {
      found.unshift({
        key: `picked:${pickedFile.name}`,
        label: `${pickedFile.name} (picked file)`,
        name: pickedFile.name,
        sourceRef: pickedFile.name,
        url: '',
        file: pickedFile,
        audioStartMs: 0,
        trimStartMs: 0,
        rate: 1,
      });
    }
    return found;
  }

  function selectedSource() {
    return sources[Number(sourceSelect.value)] || null;
  }

  function analysisForSource(source) {
    const data = audioEasingData(scene());
    if (!data || !source) return null;
    return data.analyses.find((analysis) => analysis.sourceKey === source.key)
      || data.analyses.find((analysis) => analysis.sourceRef
        && analysis.sourceRef === source.sourceRef)
      || null;
  }

  function layerEntries() {
    const current = scene();
    if (!current) return [];
    return walkSceneLayers(current)
      .map((entry) => ({ ...entry, channels: listBindableChannels(entry.layer) }))
      .filter((entry) => entry.channels.length);
  }

  function selectedLayerEntry() {
    return layerEntries()[Number(layerSelect.value)] || null;
  }

  function selectedChannel() {
    const entry = selectedLayerEntry();
    if (!entry) return null;
    return entry.channels.find((channel) => channel.path === propertySelect.value)
      || entry.channels[0]
      || null;
  }

  function selectedInterval() {
    const channel = selectedChannel();
    if (!channel) return null;
    return channel.intervals[Number(intervalSelect.value)] || channel.intervals[0] || null;
  }

  function fillSelect(select, items, keepValue) {
    const previous = keepValue ? select.value : null;
    select.innerHTML = '';
    items.forEach((item, index) => {
      const option = document.createElement('option');
      option.value = item.value ?? String(index);
      option.textContent = item.label;
      select.appendChild(option);
    });
    if (previous !== null && [...select.options].some((o) => o.value === previous)) {
      select.value = previous;
    }
  }

  function refreshSources() {
    sources = collectSources();
    fillSelect(sourceSelect, sources.map((source) => ({
      label: source.url || source.file ? source.label : `${source.label} - no playable file yet`,
    })), true);
    if (!sources.length) {
      fillSelect(sourceSelect, [{ label: 'No project audio found - pick a file below' }]);
    }
  }

  function refreshLayers() {
    const entries = layerEntries();
    fillSelect(layerSelect, entries.map(({ layer, offsetMs }) => ({
      label: `${layer.label || layer.id || layer.tag} `
        + `(${((offsetMs + (layer.startMs || 0)) / 1000).toFixed(2)}s-`
        + `${((offsetMs + (layer.endMs || 0)) / 1000).toFixed(2)}s)`,
    })), true);
    if (!entries.length) {
      fillSelect(layerSelect, [{ label: 'No layer with 2+ keyframes on a property' }]);
    }
    refreshProperties();
  }

  function refreshProperties() {
    const entry = selectedLayerEntry();
    fillSelect(propertySelect, (entry?.channels || []).map((channel) => ({
      value: channel.path,
      label: `${channel.label} (${channel.intervals.length} interval`
        + `${channel.intervals.length === 1 ? '' : 's'})`,
    })), true);
    refreshIntervals();
  }

  function refreshIntervals() {
    const entry = selectedLayerEntry();
    const channel = selectedChannel();
    const layerStartSec = entry
      ? (entry.offsetMs + (entry.layer.startMs || 0)) / 1000 : 0;
    fillSelect(intervalSelect, (channel?.intervals || []).map((interval) => ({
      label: `${interval.startSec.toFixed(2)}s -> ${interval.endSec.toFixed(2)}s `
        + `(project ${(layerStartSec + interval.startSec).toFixed(2)}s -> `
        + `${(layerStartSec + interval.endSec).toFixed(2)}s)`,
    })), true);
    drawEnvelope();
  }

  function refreshBindings() {
    const data = audioEasingData(scene());
    const bindings = data?.bindings || [];
    bindingsBox.innerHTML = '';
    if (!bindings.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'No bindings yet';
      bindingsBox.appendChild(empty);
    }
    for (const binding of bindings) {
      const row = document.createElement('div');
      row.className = 'row';
      const text = document.createElement('span');
      text.textContent = `${binding.layerLabel || binding.layerId} / `
        + `${binding.channelPath} ${binding.startSec.toFixed(2)}s->${binding.endSec.toFixed(2)}s `
        + `from ${binding.audioLabel || binding.analysisId} `
        + `(${binding.band}, ${binding.mode}, ${Math.round((binding.strength ?? 1) * 100)}%)`;
      const remove = document.createElement('button');
      remove.className = 'btn sm';
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => removeBinding(binding.id));
      row.append(text, remove);
      bindingsBox.appendChild(row);
    }
    const analysisCount = data?.analyses.length || 0;
    cardStatus.textContent = bindings.length
      ? `${bindings.length} binding${bindings.length === 1 ? '' : 's'}, `
        + `${analysisCount} analyzed audio envelope${analysisCount === 1 ? '' : 's'} stored in the project`
      : 'No audio easing bindings yet';
  }

  function drawEnvelope() {
    const context = canvas.getContext('2d');
    const { width, height } = canvas;
    context.clearRect(0, 0, width, height);
    const source = selectedSource();
    const analysis = analysisForSource(source);
    context.fillStyle = 'rgba(127,127,127,0.9)';
    context.font = '12px sans-serif';
    if (!analysis) {
      context.fillText('Analyze the selected audio to see its envelope', 10, height / 2);
      return;
    }
    const values = analysis.bands[bandSelect.value] || [];
    const peak = Math.max(...values, 0.0001);
    // Shade the source range the selected interval will read.
    const entry = selectedLayerEntry();
    const interval = selectedInterval();
    if (source && entry && interval && analysis.durationSec > 0) {
      const layerStartSec = (entry.offsetMs + (entry.layer.startMs || 0)) / 1000;
      const sourceOffsetSec = source.trimStartMs / 1000
        + (layerStartSec - source.audioStartMs / 1000) * source.rate;
      const fromSec = sourceOffsetSec + interval.startSec * source.rate;
      const toSec = sourceOffsetSec + interval.endSec * source.rate;
      context.fillStyle = 'rgba(47,191,113,0.25)';
      context.fillRect(
        (fromSec / analysis.durationSec) * width, 0,
        Math.max(2, ((toSec - fromSec) / analysis.durationSec) * width), height,
      );
    }
    context.beginPath();
    values.forEach((value, index) => {
      const x = (index / Math.max(1, values.length - 1)) * width;
      const y = height - (value / peak) * (height - 8) - 2;
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.strokeStyle = '#2FBF71';
    context.lineWidth = 1.5;
    context.stroke();
    context.fillStyle = 'rgba(127,127,127,0.9)';
    context.fillText(
      `${analysis.name} - ${bandSelect.value} - ${analysis.durationSec.toFixed(2)}s, `
      + `${values.length} hops of ${(analysis.hopSec * 1000).toFixed(0)}ms`,
      10, 14,
    );
  }

  function refreshAll() {
    refreshSources();
    refreshLayers();
    refreshBindings();
    drawEnvelope();
  }

  function markDirtyAndRender() {
    runtime.isDirty = true;
    if (typeof runtime.scheduleProjectSave === 'function') {
      try { runtime.scheduleProjectSave(); } catch { /* save is best effort here */ }
    }
    if (runtime.renderEngine && typeof runtime.renderEngine.renderAt === 'function') {
      try { runtime.renderEngine.renderAt(runtime.playheadTimeMs || 0); } catch { /* preview only */ }
    }
  }

  function pushUndoSnapshot() {
    if (typeof runtime.sceneSnapshot === 'function'
      && typeof runtime.pushUndo === 'function') {
      try {
        const snapshot = runtime.sceneSnapshot();
        if (snapshot) runtime.pushUndo(snapshot);
      } catch { /* undo is best effort here */ }
    }
  }

  async function decodeSource(source) {
    const decodeStartedAt = Date.now();
    let buffer;
    if (source.file) {
      buffer = await source.file.arrayBuffer();
    } else if (source.url) {
      const response = await fetch(source.url);
      if (!response.ok) throw new Error(`fetch failed: HTTP ${response.status}`);
      buffer = await response.arrayBuffer();
    } else {
      throw new Error('selected audio has no playable file yet; add the audio file first or pick one');
    }
    log(`decode start: ${source.name} (${buffer.byteLength} bytes)`);
    const OfflineCtor = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    const context = OfflineCtor
      ? new OfflineCtor(1, 1, 44100)
      : (window.mcAudioContext || new AudioCtor());
    const audioBuffer = await context.decodeAudioData(buffer);
    log(`decode done: ${source.name} ${audioBuffer.duration.toFixed(2)}s, `
      + `${audioBuffer.numberOfChannels} channel(s) @ ${audioBuffer.sampleRate}Hz `
      + `(${Date.now() - decodeStartedAt}ms)`);
    return audioBuffer;
  }

  async function analyzeSelected() {
    const current = scene();
    const source = selectedSource();
    if (!current) throw new Error('open a project first');
    if (!source) throw new Error('no audio source selected');
    const analyzeStartedAt = Date.now();
    log(`analyze start: ${source.name}`);
    setStatus(`Analyzing ${source.name}...`);
    const audioBuffer = await decodeSource(source);
    const channelData = [];
    for (let channel = 0; channel < audioBuffer.numberOfChannels; channel += 1) {
      channelData.push(audioBuffer.getChannelData(channel));
    }
    const result = await analyzeAudioSamples({
      channelData,
      sampleRate: audioBuffer.sampleRate,
      yieldControl: () => new Promise((resolve) => { setTimeout(resolve, 0); }),
      onProgress: (fraction) => {
        setStatus(`Analyzing ${source.name}... ${Math.round(fraction * 100)}%`);
      },
    });
    const data = audioEasingData(current, true);
    const existing = analysisForSource(source);
    const analysis = {
      id: existing?.id || `analysis-${Date.now().toString(36)}`,
      name: source.name,
      sourceRef: source.sourceRef,
      sourceKey: source.key,
      sampleRate: result.sampleRate,
      hopSec: result.hopSec,
      frameSize: result.frameSize,
      durationSec: result.durationSec,
      bands: result.bands,
      createdAt: new Date().toISOString(),
    };
    if (existing) data.analyses[data.analyses.indexOf(existing)] = analysis;
    else data.analyses.push(analysis);
    const stats = attachAudioEasingToScene(current);
    markDirtyAndRender();
    refreshBindings();
    drawEnvelope();
    log(`analyze done: ${source.name} ${result.bands.full.length} hops of `
      + `${(result.hopSec * 1000).toFixed(1)}ms, bands full/low/mid/high, `
      + `reattached ${stats.attached} binding(s) (${Date.now() - analyzeStartedAt}ms)`);
    setStatus(`Analyzed ${source.name}: ${result.durationSec.toFixed(2)}s envelope stored in the project. `
      + 'Now pick a layer, property, and interval, then Apply.');
    return analysis;
  }

  async function applySelected() {
    const applyStartedAt = Date.now();
    const current = scene();
    const source = selectedSource();
    const entry = selectedLayerEntry();
    const channel = selectedChannel();
    const interval = selectedInterval();
    if (!current) throw new Error('open a project first');
    if (!source) throw new Error('no audio source selected');
    if (!entry || !channel || !interval) {
      throw new Error('pick a layer, property, and keyframe interval first');
    }
    let analysis = analysisForSource(source);
    if (!analysis) {
      log(`apply: no envelope for ${source.name} yet, analyzing first`);
      analysis = await analyzeSelected();
    }
    pushUndoSnapshot();
    if (!entry.layer.id) {
      entry.layer.id = `layer-${Date.now().toString(36)}`;
      log(`apply: layer had no id, assigned ${entry.layer.id}`);
    }
    const layerStartSec = (entry.offsetMs + (entry.layer.startMs || 0)) / 1000;
    const binding = {
      id: `binding-${Date.now().toString(36)}`,
      analysisId: analysis.id,
      audioLabel: source.name,
      band: bandSelect.value,
      mode: modeSelect.value,
      strength: Number(strengthInput.value) / 100,
      layerId: entry.layer.id,
      layerLabel: entry.layer.label || entry.layer.id,
      channelPath: channel.path,
      startSec: interval.startSec,
      endSec: interval.endSec,
      sourceOffsetSec: source.trimStartMs / 1000
        + (layerStartSec - source.audioStartMs / 1000) * source.rate,
      rate: source.rate,
    };
    const data = audioEasingData(current, true);
    const replaced = data.bindings.findIndex((existing) => (
      existing.layerId === binding.layerId
      && existing.channelPath === binding.channelPath
      && Math.abs(existing.startSec - binding.startSec) < 1e-6
      && Math.abs(existing.endSec - binding.endSec) < 1e-6
    ));
    if (replaced >= 0) data.bindings[replaced] = binding;
    else data.bindings.push(binding);
    const stats = attachAudioEasingToScene(current);
    markDirtyAndRender();
    refreshBindings();
    drawEnvelope();
    log(`apply done: ${binding.layerLabel} / ${binding.channelPath} `
      + `${binding.startSec.toFixed(2)}s->${binding.endSec.toFixed(2)}s from `
      + `${source.name} (${binding.band}, ${binding.mode}, strength ${binding.strength}), `
      + `attached ${stats.attached}, skipped ${stats.skipped} `
      + `(${Date.now() - applyStartedAt}ms)`);
    setStatus(`Applied: ${binding.layerLabel} ${channel.label} `
      + `${interval.startSec.toFixed(2)}s->${interval.endSec.toFixed(2)}s now follows `
      + `${source.name} (${binding.band}). Scrub the playhead through the interval to see it.`);
  }

  function removeBinding(bindingId) {
    const removeStartedAt = Date.now();
    const current = scene();
    const data = audioEasingData(current);
    if (!data) return;
    pushUndoSnapshot();
    const before = data.bindings.length;
    data.bindings = data.bindings.filter((binding) => binding.id !== bindingId);
    const stats = attachAudioEasingToScene(current);
    markDirtyAndRender();
    refreshBindings();
    drawEnvelope();
    log(`remove done: binding ${bindingId} removed (${before} -> ${data.bindings.length}), `
      + `attached ${stats.attached} (${Date.now() - removeStartedAt}ms); `
      + 'plain easing applies again');
    setStatus('Binding removed. The interval uses its plain easing again.');
  }

  async function runGuarded(label, action) {
    if (busy) return;
    busy = true;
    try {
      await action();
    } catch (error) {
      log(`${label} failed: ${error.message}`);
      setStatus(`${label} failed: ${error.message}`);
    } finally {
      busy = false;
    }
  }

  card.querySelector('#aeOpenBtn').addEventListener('click', () => {
    const openStartedAt = Date.now();
    refreshAll();
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    log(`panel opened: ${sources.length} audio source(s), `
      + `${layerEntries().length} bindable layer(s) (${Date.now() - openStartedAt}ms)`);
  });
  el('aeCloseBtn').addEventListener('click', () => dialog.close());
  el('aeAnalyzeBtn').addEventListener('click', () => runGuarded('analyze', analyzeSelected));
  el('aeApplyBtn').addEventListener('click', () => runGuarded('apply', applySelected));
  sourceSelect.addEventListener('change', () => {
    log(`source selected: ${selectedSource()?.name || 'none'}`);
    drawEnvelope();
  });
  fileInput.addEventListener('change', () => {
    pickedFile = fileInput.files?.[0] || null;
    if (pickedFile) {
      log(`file picked: ${pickedFile.name} (${pickedFile.size} bytes)`);
      refreshSources();
      sourceSelect.value = '0';
      drawEnvelope();
      setStatus(`Picked ${pickedFile.name}. Press Analyze audio.`);
    }
  });
  bandSelect.addEventListener('change', drawEnvelope);
  layerSelect.addEventListener('change', refreshProperties);
  propertySelect.addEventListener('change', refreshIntervals);
  intervalSelect.addEventListener('change', drawEnvelope);
  strengthInput.addEventListener('input', () => {
    strengthLabel.textContent = `${strengthInput.value}%`;
  });

  // Undo restore replaces every layer object and drops the
  // non-enumerable channel attachments; resolve them again.
  window.addEventListener('mc-scene-restored', () => {
    const restoreStartedAt = Date.now();
    const stats = attachAudioEasingToScene(scene());
    refreshBindings();
    if (dialog.open) refreshAll();
    log(`scene restored: reattached ${stats.attached} binding(s), `
      + `skipped ${stats.skipped} (${Date.now() - restoreStartedAt}ms)`);
  });

  runtime.openAudioEasing = () => card.querySelector('#aeOpenBtn').click();
  refreshBindings();
  log(`panel ready: card in Audio pane (${Date.now() - startedAt}ms)`);
}
