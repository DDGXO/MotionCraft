// Audio Studio editor panel and playback chains (bundled addon:
// addon/preset/audio-studio).
//
// The addon declares a panel contribution in the editor/audio slot
// plus the storage permission. Contributions are declarative
// placements, so this module is the minimal core integration that
// hosts the panel, following the audio-easing precedent. The panel
// only appears while the contribution is registered, which means
// the addon is installed, approved, and enabled; disabling the
// addon removes the contribution, hides the panel, and returns every
// chain to neutral settings. Per-layer settings themselves live in
// project addon metadata (see packages/format/src/core/scene/
// audio-studio.js) and survive save and reopen.
//
// Playback is MotionCraft's own Web Audio implementation:
//   media element -> pitch shifter (own AudioWorklet granular
//   shifter, bypassed at 0 semitones) -> low-pass biquad -> dry +
//   echo (delay with feedback) -> master gain -> destination.
// Speed-follow sets the element playbackRate from the layer speed
// (including speed keyframe maps) and preserve/follow pitch maps to
// the element preservesPitch flag. No third-party addon code, text,
// or catalog data is used; the control list is standard audio
// editor vocabulary.

import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import {
  AUDIO_STUDIO_DEFAULTS,
  audioStudioSettingsForLayer,
  normalizeAudioStudioSettings,
  semitonesToRatio,
  setAudioStudioSettingsForLayer,
} from '../scene/audio-studio.js';
import { fetchAddonContributions } from '../native/addon-import-client.js';

export const AUDIO_STUDIO_PANEL_ID = 'audio-studio-panel';

function clockTime(date = new Date()) {
  const pad = (value, width = 2) => String(value).padStart(width, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:`
    + `${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

const bootStartedAt = Date.now();
function log(message) {
  const line = `[AUDIO-STUDIO] ${clockTime()} ${message} `
    + `(+${Date.now() - bootStartedAt}ms)`;
  console.log(line);
  if (typeof runtime.appendLogMessage === 'function') {
    try { runtime.appendLogMessage(line); } catch { /* log not ready */ }
  }
}

// --- Pitch shifter worklet -------------------------------------------
// Granular pitch shift with two crossfaded delay taps. The read
// position drifts against the write position at (1 - ratio), which
// resamples the signal to the target pitch without changing its
// duration. Window is about 46 ms at 48 kHz, so the shifter adds
// roughly half a window of latency while it is active.

export const PITCH_SHIFTER_PROCESSOR_NAME = 'motioncraft-pitch-shifter';

export const PITCH_SHIFTER_WORKLET_SOURCE = `
class MotionCraftPitchShifter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'ratio', defaultValue: 1, minValue: 0.25, maxValue: 4 }];
  }
  constructor() {
    super();
    this.windowSize = 2048;
    this.bufferSize = 8192;
    this.buffers = [new Float32Array(this.bufferSize),
      new Float32Array(this.bufferSize)];
    this.writePos = 0;
    this.phase = 0;
  }
  readTap(buffer, delay) {
    let pos = this.writePos - delay;
    pos = ((pos % this.bufferSize) + this.bufferSize) % this.bufferSize;
    const index = Math.floor(pos);
    const fraction = pos - index;
    const next = (index + 1) % this.bufferSize;
    return buffer[index] * (1 - fraction) + buffer[next] * fraction;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input.length || !output.length) return true;
    const ratio = parameters.ratio[0] || 1;
    const frames = output[0].length;
    for (let frame = 0; frame < frames; frame += 1) {
      for (let channel = 0; channel < output.length; channel += 1) {
        const source = input[Math.min(channel, input.length - 1)];
        this.buffers[channel][this.writePos] = source ? source[frame] : 0;
      }
      let mixed = null;
      for (let tap = 0; tap < 2; tap += 1) {
        let phase = this.phase + tap * 0.5;
        phase -= Math.floor(phase);
        const delay = phase * this.windowSize + 1;
        const weight = Math.sin(Math.PI * phase);
        const gain = weight * weight;
        if (!mixed) mixed = new Array(output.length).fill(0);
        for (let channel = 0; channel < output.length; channel += 1) {
          mixed[channel] += this.readTap(this.buffers[channel], delay) * gain;
        }
      }
      for (let channel = 0; channel < output.length; channel += 1) {
        output[channel][frame] = mixed[channel];
      }
      this.writePos = (this.writePos + 1) % this.bufferSize;
      this.phase += (1 - ratio) / this.windowSize;
      this.phase -= Math.floor(this.phase);
    }
    return true;
  }
}
registerProcessor('${PITCH_SHIFTER_PROCESSOR_NAME}',
  MotionCraftPitchShifter);
`;

const workletReadyByContext = new WeakMap();

export async function ensurePitchShifterWorklet(context) {
  if (!context || !context.audioWorklet) return false;
  let pending = workletReadyByContext.get(context);
  if (!pending) {
    const blob = new Blob([PITCH_SHIFTER_WORKLET_SOURCE],
      { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    pending = context.audioWorklet.addModule(url)
      .then(() => {
        log(`pitch shifter worklet registered `
          + `(${context.sampleRate}Hz context)`);
        return true;
      })
      .catch((error) => {
        log(`pitch shifter worklet failed: ${error.message}; `
          + 'semitone shift stays bypassed');
        return false;
      })
      .finally(() => URL.revokeObjectURL(url));
    workletReadyByContext.set(context, pending);
  }
  return pending;
}

export function createPitchShifterNode(context, semitones) {
  const node = new AudioWorkletNode(context, PITCH_SHIFTER_PROCESSOR_NAME, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [2],
  });
  node.parameters.get('ratio').value = semitonesToRatio(semitones);
  return node;
}

// --- Playback chains ---------------------------------------------------

let studioEnabled = false;
const chainsByElement = new WeakMap();
let chainCount = 0;

export function isAudioStudioEnabled() {
  return studioEnabled;
}

export function sharedStudioAudioContext() {
  if (!window.mcAudioContext) {
    const AudioContextCtor = window.AudioContext
      || window.webkitAudioContext;
    if (AudioContextCtor) window.mcAudioContext = new AudioContextCtor();
  }
  return window.mcAudioContext || null;
}

function elementSourceIsRoutable(element) {
  const src = element.currentSrc || element.src || '';
  if (!src) return true;
  try {
    const url = new URL(src, location.href);
    if (url.origin === location.origin) return true;
    if (url.protocol === 'blob:' || url.protocol === 'data:') return true;
    // Cross-origin media without CORS would go silent through a
    // MediaElementSource, so leave it on the direct path.
    return element.crossOrigin === 'anonymous'
      || element.crossOrigin === 'use-credentials';
  } catch {
    return false;
  }
}

// Attach (once) the studio chain to a media element. Returns the
// chain or null when routing is not possible; callers then keep the
// plain element volume path. A MediaElementSource can only be
// created once per element, so the chain is cached on the element
// and neutralized instead of removed when the addon is disabled.
export function ensureAudioStudioChain(element, label = 'layer') {
  if (!element) return null;
  const existing = chainsByElement.get(element);
  if (existing) return existing;
  if (!elementSourceIsRoutable(element)) {
    log(`"${label}" media is cross-origin without CORS; `
      + 'studio chain skipped, direct playback kept');
    return null;
  }
  try {
    const context = sharedStudioAudioContext();
    if (!context) return null;
    if (/^https?:\/\//i.test(element.src || '')
        && !element.crossOrigin) {
      element.crossOrigin = 'anonymous';
    }
    const source = context.createMediaElementSource(element);
    const input = context.createGain();
    const bypass = context.createGain();
    const shifterGain = context.createGain();
    shifterGain.gain.value = 0;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = AUDIO_STUDIO_DEFAULTS.lowPassHz;
    filter.Q.value = 0.707;
    const dry = context.createGain();
    const delay = context.createDelay(2);
    delay.delayTime.value = AUDIO_STUDIO_DEFAULTS.echoTimeMs / 1000;
    const feedback = context.createGain();
    feedback.gain.value = 0;
    const wet = context.createGain();
    wet.gain.value = 0;
    const master = context.createGain();
    source.connect(input);
    input.connect(bypass);
    bypass.connect(filter);
    shifterGain.connect(filter);
    filter.connect(dry);
    dry.connect(master);
    filter.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(master);
    master.connect(context.destination);
    const chain = {
      context, source, input, bypass, shifterGain, filter, dry,
      delay, feedback, wet, master, shifter: null,
      shifterState: 'idle', label,
    };
    chainsByElement.set(element, chain);
    chainCount += 1;
    log(`chain attached for "${label}" (#${chainCount}, `
      + `${context.sampleRate}Hz)`);
    return chain;
  } catch (error) {
    log(`chain attach failed for "${label}": ${error.message}`);
    return null;
  }
}

export function audioStudioChainFor(element) {
  return element ? chainsByElement.get(element) || null : null;
}

function setParam(param, value, context) {
  if (Math.abs(param.value - value) < 0.0001) return;
  param.setTargetAtTime(value, context.currentTime, 0.03);
}

// Apply settings to a chain. baseGain is the layer gain channel
// value (already evaluated by the caller); the studio volume
// multiplies it. While the addon is disabled every studio value is
// forced neutral and only baseGain passes through.
export function applyAudioStudioChain(chain, settings, baseGain) {
  if (!chain) return;
  const effective = studioEnabled
    ? normalizeAudioStudioSettings(settings)
    : { ...AUDIO_STUDIO_DEFAULTS };
  const { context } = chain;
  const gain = Math.min(4, Math.max(0,
    (Number.isFinite(baseGain) ? baseGain : 1) * effective.volume));
  setParam(chain.master.gain, gain, context);
  setParam(chain.filter.frequency, effective.lowPassHz, context);
  setParam(chain.delay.delayTime, effective.echoTimeMs / 1000, context);
  setParam(chain.feedback.gain,
    effective.echoMix > 0 ? effective.echoFeedback : 0, context);
  setParam(chain.wet.gain, effective.echoMix, context);

  const semitones = effective.pitchSemitones;
  if (semitones === 0) {
    setParam(chain.bypass.gain, 1, context);
    setParam(chain.shifterGain.gain, 0, context);
    return;
  }
  if (chain.shifter) {
    const ratio = chain.shifter.parameters.get('ratio');
    setParam(ratio, semitonesToRatio(semitones), context);
    setParam(chain.bypass.gain, 0, context);
    setParam(chain.shifterGain.gain, 1, context);
    return;
  }
  if (chain.shifterState === 'loading' || chain.shifterState === 'failed') {
    return;
  }
  chain.shifterState = 'loading';
  log(`loading pitch shifter for "${chain.label}" `
    + `(${semitones > 0 ? '+' : ''}${semitones} st)`);
  ensurePitchShifterWorklet(context).then((ready) => {
    if (!ready) {
      chain.shifterState = 'failed';
      return;
    }
    try {
      chain.shifter = createPitchShifterNode(context, semitones);
      chain.input.connect(chain.shifter);
      chain.shifter.connect(chain.shifterGain);
      chain.shifterState = 'ready';
      log(`pitch shifter active for "${chain.label}"`);
      // Re-apply so the bypass crossfade happens with live values.
      applyAudioStudioChain(chain, settings, baseGain);
    } catch (error) {
      chain.shifterState = 'failed';
      log(`pitch shifter node failed for "${chain.label}": `
        + error.message);
    }
  });
}

// Settings that apply to a layer right now (defaults while the
// addon is disabled, so callers can use one code path).
export function effectiveAudioStudioSettings(scene, layerId) {
  if (!studioEnabled) return { ...AUDIO_STUDIO_DEFAULTS };
  return audioStudioSettingsForLayer(scene, layerId);
}

// --- Panel -------------------------------------------------------------

function collectAudibleLayers(scene) {
  const found = [];
  const visit = (node, offsetMs) => {
    for (const layer of node?.layers || []) {
      if (layer.scene) {
        visit(layer.scene, offsetMs + (layer.startMs || 0));
        continue;
      }
      if (layer.children?.length) {
        visit({ layers: layer.children },
          offsetMs + (layer.startMs || 0));
      }
      const isAudio = layer.tag === 'audio';
      const isVideo = layer.fillKind === 'media'
        && (layer.fillVideoRef || layer.fillImageRef);
      if (isAudio || isVideo) {
        found.push({ layer, offsetMs, kind: isAudio ? 'audio' : 'video' });
      }
    }
  };
  visit(scene, 0);
  return found;
}

export function initRuntimeAudioStudio() {
  const card = document.createElement('div');
  card.className = 'card';
  card.id = 'audioStudioCard';
  card.hidden = true;
  card.innerHTML = `
    <div class="card-head">
      <svg class="i"><use href="#i-music"/></svg>
      <h2>Audio Studio</h2>
    </div>
    <div class="hint">Per-layer sound shaping for audio and video
      layers. Speed-follow keeps the sound locked to the layer speed,
      pitch can stay put or follow the speed.</div>
    <label class="field">Layer
      <select id="asLayer"></select>
    </label>
    <label class="check">
      <input checked id="asFollowSpeed" type="checkbox">
      <span>Sound follows layer speed</span>
    </label>
    <label class="check">
      <input checked id="asPreservePitch" type="checkbox">
      <span>Keep pitch when speed changes</span>
    </label>
    <label class="field">
      <span class="label-row"><span>Volume</span>
        <span class="val" id="asVolumeLabel">100%</span></span>
      <input id="asVolume" max="200" min="0" step="1" type="range" value="100">
    </label>
    <label class="field">
      <span class="label-row"><span>Pitch shift</span>
        <span class="val" id="asPitchLabel">0 st</span></span>
      <input id="asPitch" max="12" min="-12" step="1" type="range" value="0">
    </label>
    <label class="field">
      <span class="label-row"><span>Echo mix</span>
        <span class="val" id="asEchoMixLabel">0%</span></span>
      <input id="asEchoMix" max="80" min="0" step="1" type="range" value="0">
    </label>
    <div class="grid2">
      <label class="field">
        <span class="label-row"><span>Echo time</span>
          <span class="val" id="asEchoTimeLabel">280 ms</span></span>
        <input id="asEchoTime" max="1000" min="30" step="10" type="range" value="280">
      </label>
      <label class="field">
        <span class="label-row"><span>Echo feedback</span>
          <span class="val" id="asEchoFeedbackLabel">35%</span></span>
        <input id="asEchoFeedback" max="85" min="0" step="1" type="range" value="35">
      </label>
    </div>
    <label class="field">
      <span class="label-row"><span>Low-pass filter</span>
        <span class="val" id="asLowPassLabel">Off (20 kHz)</span></span>
      <input id="asLowPass" max="100" min="0" step="1" type="range" value="100">
    </label>
    <button class="btn sm" id="asReset" type="button">Reset layer sound</button>
    <div class="status-box" id="asStatus">Checking addon contribution...</div>`;
  const audioPane = document.getElementById('pane-audio');
  if (audioPane) audioPane.appendChild(card);
  else document.body.appendChild(card);

  // The editor surface on a project route is the mobile shell
  // (playbar plus inspector dock); the legacy side panes are not
  // reachable there, so the same card also opens in a dialog from
  // a dock tab beside Inspector, following the bulk-media pattern.
  // The card element itself moves into the dialog and back, so
  // there is only ever one set of controls.
  const dialog = document.createElement('dialog');
  dialog.id = 'audioStudioDlg';
  dialog.setAttribute('aria-labelledby', 'audioStudioTitle');
  dialog.style.width = 'min(560px, 94vw)';
  dialog.innerHTML = `
    <div class="dlg-head">
      <h2 id="audioStudioTitle">Audio Studio</h2>
      <button aria-label="Close" class="btn ghost icon" id="asCloseBtn" type="button">
        <svg class="i"><use href="#i-x"/></svg>
      </button>
    </div>
    <div class="dlg-body" id="asDialogBody"></div>`;
  document.body.appendChild(dialog);
  const dialogBody = dialog.querySelector('#asDialogBody');
  dialog.querySelector('#asCloseBtn').addEventListener('click', () => {
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (audioPane) audioPane.appendChild(card);
    log('dialog closed, panel returned to audio pane');
  });
  function openStudioDialog() {
    if (!studioEnabled) return;
    refreshLayerList();
    dialogBody.appendChild(card);
    if (!dialog.open) dialog.showModal();
    log('dialog opened from dock tab');
  }
  function injectDockTab() {
    const dockTabs = document.querySelector('.mc-dock-tabs');
    if (!dockTabs) return false;
    if (!document.getElementById('audioStudioDockTab')) {
      const tab = document.createElement('div');
      tab.id = 'audioStudioDockTab';
      tab.className = 'mc-dock-tab';
      tab.title = 'Audio Studio: per-layer sound shaping';
      tab.innerHTML = '<svg class="i"><use href="#i-music"/></svg>'
        + '<span>Audio Studio</span>';
      tab.addEventListener('click', openStudioDialog);
      dockTabs.appendChild(tab);
      log('dock tab added beside Inspector');
    }
    const tab = document.getElementById('audioStudioDockTab');
    tab.style.display = studioEnabled ? '' : 'none';
    return true;
  }

  const el = (id) => card.querySelector(`#${id}`);
  const layerSelect = el('asLayer');
  const followSpeedInput = el('asFollowSpeed');
  const preservePitchInput = el('asPreservePitch');
  const volumeInput = el('asVolume');
  const pitchInput = el('asPitch');
  const echoMixInput = el('asEchoMix');
  const echoTimeInput = el('asEchoTime');
  const echoFeedbackInput = el('asEchoFeedback');
  const lowPassInput = el('asLowPass');
  const statusBox = el('asStatus');
  const labels = {
    volume: el('asVolumeLabel'),
    pitch: el('asPitchLabel'),
    echoMix: el('asEchoMixLabel'),
    echoTime: el('asEchoTimeLabel'),
    echoFeedback: el('asEchoFeedbackLabel'),
    lowPass: el('asLowPassLabel'),
  };

  let layerEntries = [];
  let selectedLayerId = null;

  const lowPassFromSlider = (value) => Math.round(
    120 * Math.pow(20000 / 120, Number(value) / 100));
  const sliderFromLowPass = (hz) => Math.round(
    100 * Math.log(Math.max(120, hz) / 120) / Math.log(20000 / 120));

  function scene() {
    return runtime.activeScene || null;
  }

  function selectedEntry() {
    return layerEntries.find(
      (entry) => entry.layer.id === selectedLayerId) || null;
  }

  function readControls() {
    return normalizeAudioStudioSettings({
      followSpeed: followSpeedInput.checked,
      preservePitch: preservePitchInput.checked,
      volume: Number(volumeInput.value) / 100,
      pitchSemitones: Number(pitchInput.value),
      echoMix: Number(echoMixInput.value) / 100,
      echoTimeMs: Number(echoTimeInput.value),
      echoFeedback: Number(echoFeedbackInput.value) / 100,
      lowPassHz: lowPassFromSlider(lowPassInput.value),
    });
  }

  function writeControls(settings) {
    const normalized = normalizeAudioStudioSettings(settings);
    followSpeedInput.checked = normalized.followSpeed;
    preservePitchInput.checked = normalized.preservePitch;
    volumeInput.value = String(Math.round(normalized.volume * 100));
    pitchInput.value = String(normalized.pitchSemitones);
    echoMixInput.value = String(Math.round(normalized.echoMix * 100));
    echoTimeInput.value = String(normalized.echoTimeMs);
    echoFeedbackInput.value = String(
      Math.round(normalized.echoFeedback * 100));
    lowPassInput.value = String(sliderFromLowPass(normalized.lowPassHz));
    updateLabels(normalized);
  }

  function updateLabels(settings) {
    labels.volume.textContent = `${Math.round(settings.volume * 100)}%`;
    labels.pitch.textContent = `${settings.pitchSemitones > 0 ? '+' : ''}`
      + `${settings.pitchSemitones} st`;
    labels.echoMix.textContent = `${Math.round(settings.echoMix * 100)}%`;
    labels.echoTime.textContent = `${Math.round(settings.echoTimeMs)} ms`;
    labels.echoFeedback.textContent = `${Math.round(settings.echoFeedback * 100)}%`;
    labels.lowPass.textContent = settings.lowPassHz >= 19900
      ? 'Off (20 kHz)'
      : settings.lowPassHz >= 1000
        ? `${(settings.lowPassHz / 1000).toFixed(1)} kHz`
        : `${Math.round(settings.lowPassHz)} Hz`;
  }

  function describeStatus(settings) {
    const entry = selectedEntry();
    if (!entry) {
      statusBox.textContent = layerEntries.length
        ? 'Pick a layer to shape its sound.'
        : 'No audio or video layers in this project yet.';
      return;
    }
    const layer = entry.layer;
    const speed = Number.isFinite(layer.speed) && layer.speed > 0
      ? layer.speed : 1;
    statusBox.textContent = `${layer.label || layer.id} (${entry.kind})`
      + ` - layer speed ${speed.toFixed(2)}x, pitch `
      + `${settings.preservePitch ? 'kept' : 'follows speed'}, `
      + `volume ${Math.round(settings.volume * 100)}%, `
      + `shift ${settings.pitchSemitones} st, `
      + `echo ${Math.round(settings.echoMix * 100)}%, `
      + `low-pass ${labels.lowPass.textContent}.`;
  }

  function refreshLayerList() {
    const currentScene = scene();
    layerEntries = currentScene ? collectAudibleLayers(currentScene) : [];
    const previous = selectedLayerId;
    layerSelect.innerHTML = '';
    for (const entry of layerEntries) {
      const option = document.createElement('option');
      option.value = entry.layer.id;
      option.textContent = `${entry.layer.label || entry.layer.id} `
        + `(${entry.kind})`;
      layerSelect.appendChild(option);
    }
    if (layerEntries.some((entry) => entry.layer.id === previous)) {
      selectedLayerId = previous;
    } else {
      selectedLayerId = layerEntries.length
        ? layerEntries[0].layer.id : null;
    }
    layerSelect.value = selectedLayerId || '';
    const settings = audioStudioSettingsForLayer(
      currentScene, selectedLayerId);
    writeControls(settings);
    describeStatus(settings);
    const disabled = !selectedLayerId;
    for (const input of [followSpeedInput, preservePitchInput,
      volumeInput, pitchInput, echoMixInput, echoTimeInput,
      echoFeedbackInput, lowPassInput, el('asReset')]) {
      input.disabled = disabled;
    }
  }

  function applyFromControls(source) {
    const entry = selectedEntry();
    if (!entry || !scene()) return;
    const settings = readControls();
    updateLabels(settings);
    setAudioStudioSettingsForLayer(scene(), entry.layer.id, settings);
    runtime.isDirty = true;
    if (typeof runtime.syncAllAudio === 'function') {
      runtime.syncAllAudio({ force: false });
    }
    describeStatus(settings);
    log(`${source} "${entry.layer.label || entry.layer.id}": `
      + `followSpeed=${settings.followSpeed} `
      + `preservePitch=${settings.preservePitch} `
      + `volume=${settings.volume.toFixed(2)} `
      + `pitch=${settings.pitchSemitones}st `
      + `echo=${settings.echoMix.toFixed(2)}/`
      + `${Math.round(settings.echoTimeMs)}ms/`
      + `${settings.echoFeedback.toFixed(2)} `
      + `lowPass=${Math.round(settings.lowPassHz)}Hz`);
  }

  layerSelect.addEventListener('change', () => {
    selectedLayerId = layerSelect.value;
    const settings = audioStudioSettingsForLayer(scene(), selectedLayerId);
    writeControls(settings);
    describeStatus(settings);
    log(`layer selected: ${selectedLayerId}`);
  });
  for (const input of [followSpeedInput, preservePitchInput,
    volumeInput, pitchInput, echoMixInput, echoTimeInput,
    echoFeedbackInput, lowPassInput]) {
    input.addEventListener('input', () => applyFromControls('update'));
    input.addEventListener('change', () => applyFromControls('commit'));
  }
  el('asReset').addEventListener('click', () => {
    writeControls({ ...AUDIO_STUDIO_DEFAULTS });
    applyFromControls('reset');
  });

  // Keep the layer list current while the panel is on screen; the
  // scene can change under us (project load, layer add/remove).
  setInterval(() => {
    if (card.hidden || document.hidden) return;
    const ids = collectAudibleLayers(scene())
      .map((entry) => entry.layer.id).join('|');
    const known = layerEntries.map((entry) => entry.layer.id).join('|');
    if (ids !== known) {
      log(`layer list refreshed (${layerEntries.length} -> `
        + `${ids ? ids.split('|').length : 0} audible layers)`);
      refreshLayerList();
    }
  }, 1500);

  async function refreshContribution() {
    const contributions = await fetchAddonContributions(
      'panel', 'editor/audio');
    const ours = contributions.find(
      (entry) => entry.id === AUDIO_STUDIO_PANEL_ID);
    studioEnabled = Boolean(ours);
    card.hidden = !studioEnabled;
    injectDockTab();
    if (studioEnabled) {
      log(`panel contribution ${AUDIO_STUDIO_PANEL_ID} registered; `
        + 'Audio Studio enabled');
      refreshLayerList();
    } else {
      log(`panel contribution ${AUDIO_STUDIO_PANEL_ID} not registered; `
        + 'install, approve, and enable the audio-studio addon '
        + 'to show the panel');
    }
    if (typeof runtime.syncAllAudio === 'function') {
      runtime.syncAllAudio({ force: false });
    }
    return studioEnabled;
  }

  runtime.audioStudioEnabled = () => studioEnabled;
  runtime.refreshAudioStudio = refreshContribution;
  window.__MC_AUDIO_STUDIO = {
    get enabled() { return studioEnabled; },
    get chainCount() { return chainCount; },
    settingsFor: (layerId) => audioStudioSettingsForLayer(scene(), layerId),
    refresh: refreshContribution,
    refreshLayers: refreshLayerList,
  };

  // The mobile shell DOM is built after this module initializes,
  // so keep trying to add the dock tab until it exists.
  if (!injectDockTab()) {
    const observer = new MutationObserver(() => {
      if (injectDockTab()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => observer.disconnect(), 30000);
  }
  log('panel hosted, checking contribution');
  refreshContribution();
}
