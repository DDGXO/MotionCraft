import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const handler = require('../handler.cjs');
const addonDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const corePath = path.join(addonDir, '..', '..', '..',
  'packages', 'format', 'src', 'core', 'scene', 'audio-studio.js');
const core = await import(pathToFileURL(corePath).href);

test('manifest is schemaVersion 1 with panel and granular permissions', () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(addonDir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.id, 'audio-studio');
  assert.deepEqual(manifest.engines, {
    motioncraft: '>=0.0.1 <1.0.0',
    api: '^1.0.0',
  });
  assert.deepEqual(manifest.permissions, ['contributions', 'storage']);
  // No import/export capability: preset XML translation must stay
  // with the preset support addon.
  assert.deepEqual(manifest.capabilities, []);
  assert.deepEqual(manifest.contributions, [{
    kind: 'panel',
    id: 'audio-studio-panel',
    slot: 'editor/audio',
    priority: 20,
    label: 'Audio Studio',
  }]);
  assert.equal(handler.describe().panelHostedByCore, true);
  assert.deepEqual(handler.describe().contribution,
    manifest.contributions[0]);
});

test('activate registers the panel once and writes storage defaults', async () => {
  const registered = [];
  const disposers = [];
  const storageData = new Map();
  const api = {
    contributions: {
      list: () => [...registered],
      register: (contribution) => {
        registered.push(contribution);
        return () => {
          const index = registered.indexOf(contribution);
          if (index >= 0) registered.splice(index, 1);
        };
      },
    },
    storage: {
      get: (key) => storageData.get(key) ?? null,
      set: (key, value) => storageData.set(key, value),
      usage: () => ({
        bytes: JSON.stringify([...storageData.values()]).length,
        quotaBytes: 1024 * 1024,
        keys: storageData.size,
      }),
    },
    onDispose: (dispose) => disposers.push(dispose),
    log: () => {},
  };
  await handler.activate(api);
  assert.deepEqual(registered.map((entry) => entry.id),
    ['audio-studio-panel']);
  assert.deepEqual(storageData.get('panel-defaults'),
    { ...core.AUDIO_STUDIO_DEFAULTS });
  for (const dispose of [...disposers].reverse()) dispose();
  assert.deepEqual(registered, []);

  // Host already registered the manifest contribution and storage
  // already holds defaults: no duplicate, no rewrite.
  registered.push({ id: 'audio-studio-panel' });
  await handler.activate(api);
  assert.equal(registered.length, 1);
  handler.deactivate();
});

test('settings normalize into limits and drop unknown fields', () => {
  const normalized = core.normalizeAudioStudioSettings({
    volume: 9,
    pitchSemitones: -99,
    echoMix: 2,
    echoTimeMs: 5,
    echoFeedback: 1,
    lowPassHz: 40,
    preservePitch: false,
    somethingElse: 'drop me',
  });
  assert.deepEqual(normalized, {
    followSpeed: true,
    preservePitch: false,
    volume: 2,
    pitchSemitones: -12,
    echoMix: 0.8,
    echoTimeMs: 30,
    echoFeedback: 0.85,
    lowPassHz: 120,
  });
  assert.deepEqual(core.normalizeAudioStudioSettings(null),
    { ...core.AUDIO_STUDIO_DEFAULTS });
  assert.equal(core.semitonesToRatio(12), 2);
  assert.equal(core.semitonesToRatio(-12), 0.5);
  assert.equal(core.semitonesToRatio(0), 1);
});

test('playback rate follows layer speed only when enabled per layer', () => {
  assert.equal(core.audioStudioPlaybackRate(2, 1, null), 2);
  assert.equal(core.audioStudioPlaybackRate(0.5, 1.2, null), 0.6);
  assert.equal(core.audioStudioPlaybackRate(2, 1,
    { followSpeed: false }), 1);
  assert.equal(core.audioStudioPlaybackRate(16, 1, null), 4);
  assert.equal(core.audioStudioPlaybackRate(0, 0, null), 1);
});

test('per-layer settings roundtrip through scene addon metadata', () => {
  const scene = { layers: [] };
  assert.deepEqual(core.audioStudioSettingsForLayer(scene, 'layer-1'),
    { ...core.AUDIO_STUDIO_DEFAULTS });
  core.setAudioStudioSettingsForLayer(scene, 'layer-1', {
    volume: 0.5, pitchSemitones: 3, echoMix: 0.25, lowPassHz: 800,
  });
  const stored = core.audioStudioSettingsForLayer(scene, 'layer-1');
  assert.equal(stored.volume, 0.5);
  assert.equal(stored.pitchSemitones, 3);
  assert.equal(stored.echoMix, 0.25);
  assert.equal(stored.lowPassHz, 800);
  // Untouched layers stay default and carry no metadata entry.
  assert.deepEqual(core.audioStudioSettingsForLayer(scene, 'layer-2'),
    { ...core.AUDIO_STUDIO_DEFAULTS });
  assert.equal(scene.addonData['audio-studio'].layers['layer-2'],
    undefined);
  // Resetting to defaults removes the entry again.
  core.setAudioStudioSettingsForLayer(scene, 'layer-1',
    { ...core.AUDIO_STUDIO_DEFAULTS });
  assert.equal(scene.addonData['audio-studio'].layers['layer-1'],
    undefined);
});
