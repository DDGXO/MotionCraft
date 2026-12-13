import { host, freshTransform, sceneSnapshot, layerWindow } from './mobile-add-shared.js';

const TONE_BUILDERS = {
  synth_pulse(time) {
    const beat = (time % 0.5) / 0.5;
    const frequency = time % 2 < 1 ? 110 : 130.81;
    const envelope = Math.exp(-beat * 6);
    const wave = Math.sin(2 * Math.PI * frequency * time)
      + 0.3 * Math.sin(2 * Math.PI * frequency * 2 * time);
    return wave * envelope * 0.7;
  },
  dramatic_hit(time) {
    const frequency = Math.max(35, 180 * Math.exp(-time * 2.5));
    const envelope = Math.exp(-time * 0.8);
    const noise = (Math.random() * 2 - 1) * Math.exp(-time * 8) * 0.4;
    return (Math.sin(2 * Math.PI * frequency * time) + noise) * envelope * 0.8;
  },
  upbeat(time) {
    const notes = [261.63, 329.63, 392.00, 523.25];
    const frequency = notes[Math.floor(time * 4) % notes.length];
    const beat = (time % 0.25) / 0.25;
    const envelope = Math.exp(-beat * 8);
    const wave = Math.sin(2 * Math.PI * frequency * time)
      + 0.2 * Math.sin(2 * Math.PI * frequency * 3 * time);
    return wave * envelope * 0.5;
  }
};

function encodeWav(samples, sampleRate) {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const writeText = (offset, text) => {
    for (let index = 0; index < text.length; index++) {
      view.setUint8(offset + index, text.charCodeAt(index));
    }
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  samples.forEach((sample, index) => {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + index * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7FFF, true);
  });
  return new Blob([view], { type: 'audio/wav' });
}

export function createSynthesizedAudioBlob(type, durationSeconds) {
  const sampleRate = 22050;
  const frameCount = Math.floor(sampleRate * durationSeconds);
  const samples = new Float32Array(frameCount);
  const build = TONE_BUILDERS[type] || TONE_BUILDERS.upbeat;
  for (let frame = 0; frame < frameCount; frame++) {
    samples[frame] = build(frame / sampleRate);
  }
  return encodeWav(samples, sampleRate);
}

function describeAudioSource(file, preferredName) {
  if (typeof file === 'string') {
    return {
      url: file,
      name: preferredName || file.split('/').pop().replace(/\.[^/.]+$/, '') || 'Audio'
    };
  }
  if (file && file.url) return { url: file.url, name: file.name || preferredName || 'Audio' };
  if (file instanceof Blob || file instanceof File) {
    return { url: URL.createObjectURL(file), name: file.name || preferredName || 'Audio' };
  }
  return null;
}

export function addAudioLayer(file, preferredName, knownDurationMs) {
  if (!file) return;
  const internal = host();
  if (internal && internal.addAudioLayer) {
    internal.addAudioLayer(file, preferredName, knownDurationMs);
    return;
  }
  if (!internal || !internal.activeScene) return;

  const source = describeAudioSource(file, preferredName);
  if (!source) return;

  const snapshot = sceneSnapshot(internal);
  const layerId = `audio_${Date.now().toString(36)}`;
  const probe = new Audio(source.url);

  const commit = (durationMs) => {
    const layer = {
      id: layerId,
      tag: 'audio',
      label: source.name.replace(/\.[^/.]+$/, '') || 'Audio',
      src: source.url,
      ...layerWindow(internal, durationMs || 5000),
      trimStartMs: 0,
      trimEndMs: durationMs || 5000,
      speed: 1,
      gain: { value: [1], keyframes: [] },
      transform: freshTransform([1, 1]),
      effects: []
    };
    if (!internal.activeScene.layers) return;
    internal.activeScene.layers.push(layer);
    if (snapshot && internal.pushUndo) internal.pushUndo(snapshot);
    internal.isDirty = true;
    if (internal.activeScene.durationMs < layer.endMs) internal.activeScene.durationMs = layer.endMs;
    if (internal.renderTimeline) internal.renderTimeline();
    if (internal.selectLayer) internal.selectLayer(layer);
    if (internal.renderEngine) internal.renderEngine.renderAt(internal.playheadTimeMs);
  };

  if (knownDurationMs && knownDurationMs > 0) {
    commit(knownDurationMs);
  } else {
    probe.addEventListener('loadedmetadata', () => {
      const seconds = probe.duration && !isNaN(probe.duration) ? probe.duration : 5;
      commit(Math.round(seconds * 1000));
    });
    probe.addEventListener('error', () => commit(5000));
  }
}
