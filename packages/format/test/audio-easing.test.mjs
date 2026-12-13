import assert from 'node:assert/strict';
import test from 'node:test';

import {
  analyzeAudioSamples,
  attachAudioEasingToScene,
  audioEasingData,
  envelopeValueAt,
  fftMagnitudes,
  prepareBindingProgress,
} from '../src/core/scene/audio-easing.js';
import { evaluateChannel } from '../src/core/scene/scene-channels.js';
import {
  sceneFromNativeProject,
  sceneToNativeProject,
} from '../src/core/native/native-project.js';

const SAMPLE_RATE = 44100;

function sine(freqHz, seconds, amplitudeAt) {
  const count = Math.floor(SAMPLE_RATE * seconds);
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const timeSec = i / SAMPLE_RATE;
    samples[i] = amplitudeAt(timeSec) * Math.sin(2 * Math.PI * freqHz * timeSec);
  }
  return samples;
}

test('fft magnitudes peak at the sine frequency', () => {
  const size = 1024;
  const input = new Float64Array(size);
  const bin = 32;
  for (let i = 0; i < size; i += 1) {
    input[i] = 0.8 * Math.sin((2 * Math.PI * bin * i) / size);
  }
  const magnitudes = fftMagnitudes(input);
  const peakBin = magnitudes.indexOf(Math.max(...magnitudes));
  assert.equal(peakBin, bin);
  assert.ok(Math.abs(magnitudes[bin] - 0.8) < 0.01, `peak ${magnitudes[bin]}`);
});

test('envelope bands separate low and high tones', async () => {
  const lowTone = await analyzeAudioSamples({
    channelData: [sine(100, 1, () => 0.9)],
    sampleRate: SAMPLE_RATE,
  });
  assert.ok(lowTone.hopSec > 0.009 && lowTone.hopSec < 0.011, `hop ${lowTone.hopSec}`);
  assert.equal(lowTone.bands.full.length, 100);
  const midFrame = 50;
  // Full RMS of a 0.9 sine is 0.9/sqrt(2).
  assert.ok(Math.abs(lowTone.bands.full[midFrame] - 0.636) < 0.03,
    `full ${lowTone.bands.full[midFrame]}`);
  assert.ok(lowTone.bands.low[midFrame] > 0.4, `low ${lowTone.bands.low[midFrame]}`);
  assert.ok(lowTone.bands.high[midFrame] < 0.05, `high ${lowTone.bands.high[midFrame]}`);

  const highTone = await analyzeAudioSamples({
    channelData: [sine(8000, 1, () => 0.9)],
    sampleRate: SAMPLE_RATE,
  });
  assert.ok(highTone.bands.high[midFrame] > 0.4, `high ${highTone.bands.high[midFrame]}`);
  assert.ok(highTone.bands.low[midFrame] < 0.05, `low ${highTone.bands.low[midFrame]}`);

  const silence = await analyzeAudioSamples({
    channelData: [new Float32Array(SAMPLE_RATE)],
    sampleRate: SAMPLE_RATE,
  });
  assert.ok(silence.bands.full.every((value) => value === 0));
});

test('cumulative progress is exact at the ends and follows the envelope', async () => {
  // Quiet first half, loud second half: most progress must happen late.
  const analysis = await analyzeAudioSamples({
    channelData: [sine(440, 2, (timeSec) => (timeSec < 1 ? 0.05 : 0.95))],
    sampleRate: SAMPLE_RATE,
  });
  const progress = prepareBindingProgress({
    values: analysis.bands.full,
    hopSec: analysis.hopSec,
    startSec: 0,
    endSec: 2,
    mode: 'cumulative',
  });
  assert.equal(progress.progressAt(0, 0), 0);
  assert.equal(progress.progressAt(2, 1), 1);
  const halfway = progress.progressAt(1, 0.5);
  assert.ok(halfway < 0.15, `halfway progress ${halfway} should lag linear 0.5`);
  let previous = 0;
  for (let timeSec = 0; timeSec <= 2; timeSec += 0.1) {
    const value = progress.progressAt(timeSec, timeSec / 2);
    assert.ok(value >= previous - 1e-9, `monotonic at ${timeSec}`);
    previous = value;
  }

  // Loud first half, quiet second half: progress runs ahead early.
  const reversed = await analyzeAudioSamples({
    channelData: [sine(440, 2, (timeSec) => (timeSec < 1 ? 0.95 : 0.05))],
    sampleRate: SAMPLE_RATE,
  });
  const reversedProgress = prepareBindingProgress({
    values: reversed.bands.full,
    hopSec: reversed.hopSec,
    startSec: 0,
    endSec: 2,
    mode: 'cumulative',
  });
  assert.ok(reversedProgress.progressAt(1, 0.5) > 0.85,
    `halfway progress ${reversedProgress.progressAt(1, 0.5)} should lead linear 0.5`);
});

test('level progress follows normalized level and pins the ends', () => {
  const values = [0, 0.25, 0.5, 1, 0.5, 0.25, 0];
  const progress = prepareBindingProgress({
    values,
    hopSec: 0.1,
    startSec: 0,
    endSec: 0.6,
    mode: 'level',
  });
  assert.equal(progress.progressAt(0, 0), 0);
  assert.equal(progress.progressAt(0.6, 1), 1);
  assert.ok(Math.abs(progress.progressAt(0.3, 0.5) - 1) < 0.01);
  assert.ok(progress.progressAt(0.5, 0.83) < 0.3);
});

test('silent envelope falls back to linear progress', () => {
  const progress = prepareBindingProgress({
    values: [0, 0, 0, 0],
    hopSec: 0.1,
    startSec: 0,
    endSec: 0.3,
    mode: 'cumulative',
  });
  assert.ok(Math.abs(progress.progressAt(0.15, 0.5) - 0.5) < 1e-9);
  assert.equal(envelopeValueAt([1, 1], 0.1, 5), 0);
});

function boundScene() {
  return {
    title: 'Audio easing test',
    width: 720,
    height: 1280,
    durationMs: 4000,
    fps: 30,
    media: [],
    audio: [],
    bookmarks: [],
    layers: [{
      tag: 'shape',
      id: 'layer-1',
      label: 'Box',
      startMs: 1000,
      endMs: 3000,
      trimStartMs: 0,
      trimEndMs: 0,
      transform: {
        location: {
          value: [0, 0, 0],
          keyframes: [
            { timeSec: 0, value: [0, 0, 0], easing: null },
            { timeSec: 2, value: [100, 0, 0], easing: 'linear' },
          ],
        },
        scale: { value: [1, 1], keyframes: [] },
        rotation: { value: [0], keyframes: [] },
        opacity: { value: [1], keyframes: [] },
      },
      gain: { value: [1], keyframes: [] },
      size: { value: [100, 100], keyframes: [] },
      effects: [],
      children: [],
    }],
    addonData: {
      'audio-easing': {
        version: 1,
        analyses: [{
          id: 'analysis-1',
          name: 'tone.wav',
          sourceRef: 'tone.wav',
          sampleRate: SAMPLE_RATE,
          hopSec: 0.1,
          durationSec: 2,
          // Quiet, then loud: progress lags in the first half.
          bands: {
            full: [0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05,
              0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95],
            low: [], mid: [], high: [],
          },
        }],
        bindings: [{
          id: 'binding-1',
          analysisId: 'analysis-1',
          audioLabel: 'tone.wav',
          band: 'full',
          mode: 'cumulative',
          strength: 1,
          layerId: 'layer-1',
          channelPath: 'transform.location',
          startSec: 0,
          endSec: 2,
          sourceOffsetSec: 0,
          rate: 1,
        }],
      },
    },
  };
}

test('bound channel evaluation keeps exact keyframe values at the ends', () => {
  const scene = boundScene();
  const stats = attachAudioEasingToScene(scene);
  assert.deepEqual(stats, { attached: 1, skipped: 0 });
  const channel = scene.layers[0].transform.location;
  assert.equal(evaluateChannel(channel, 0)[0], 0);
  assert.equal(evaluateChannel(channel, 2)[0], 100);
  const halfway = evaluateChannel(channel, 1)[0];
  assert.ok(halfway < 15, `halfway x ${halfway} should lag linear 50`);
  assert.ok(evaluateChannel(channel, 1.9)[0] > 80);
  // No keyframes were added and the attachment stays out of JSON.
  assert.equal(channel.keyframes.length, 2);
  assert.equal(JSON.stringify(channel).includes('audioEasing'), false);
});

test('removing the binding restores plain easing exactly', () => {
  const scene = boundScene();
  attachAudioEasingToScene(scene);
  const channel = scene.layers[0].transform.location;
  const bound = evaluateChannel(channel, 1)[0];
  audioEasingData(scene).bindings = [];
  attachAudioEasingToScene(scene);
  assert.equal('audioEasing' in channel, false);
  assert.equal(evaluateChannel(channel, 1)[0], 50);
  assert.notEqual(bound, 50);
});

test('envelope metadata roundtrips through the native document', () => {
  const scene = boundScene();
  const document = sceneToNativeProject(scene);
  assert.equal(document.addons['audio-easing'].analyses[0].bands.full.length, 20);
  assert.equal(document.addons['audio-easing'].bindings.length, 1);
  const reopened = sceneFromNativeProject(JSON.parse(JSON.stringify(document)));
  const channel = reopened.layers[0].transform.location;
  assert.equal(evaluateChannel(channel, 0)[0], 0);
  assert.equal(evaluateChannel(channel, 2)[0], 100);
  assert.ok(evaluateChannel(channel, 1)[0] < 15);
  const savedAgain = sceneToNativeProject(reopened);
  assert.deepEqual(savedAgain.addons, document.addons);
});

test('projects without addon metadata save without an addons key', () => {
  const scene = boundScene();
  delete scene.addonData;
  const document = sceneToNativeProject(scene);
  assert.equal('addons' in document, false);
});
