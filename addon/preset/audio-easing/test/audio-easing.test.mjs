import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const handler = require('../handler.cjs');
const addonDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('manifest is schemaVersion 1 with a panel contribution only', () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(addonDir, 'manifest.json'), 'utf8'),
  );
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.id, 'audio-easing');
  assert.deepEqual(manifest.engines, {
    motioncraft: '>=0.0.1 <1.0.0',
    api: '^1.0.0',
  });
  // Envelope data lives in project metadata, not addon storage.
  assert.deepEqual(manifest.permissions, ['contributions']);
  assert.deepEqual(manifest.capabilities, []);
  assert.deepEqual(manifest.contributions, [{
    kind: 'panel',
    id: 'audio-easing-panel',
    slot: 'editor/audio',
    priority: 10,
    label: 'Audio Easing',
  }]);
  assert.equal(handler.describe().panelHostedByCore, true);
  assert.deepEqual(handler.describe().contribution,
    manifest.contributions[0]);
});

test('activate registers the panel once and cleans up on dispose', () => {
  const registered = [];
  const disposers = [];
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
    onDispose: (dispose) => disposers.push(dispose),
    log: () => {},
  };
  handler.activate(api);
  assert.deepEqual(registered.map((entry) => entry.id),
    ['audio-easing-panel']);
  for (const dispose of [...disposers].reverse()) dispose();
  assert.deepEqual(registered, []);

  // Host already registered the manifest contribution: no duplicate.
  registered.push({
    kind: 'panel', id: 'audio-easing-panel', slot: 'editor/audio',
  });
  handler.activate(api);
  assert.equal(registered.length, 1);
  handler.deactivate();
  assert.equal(registered.length, 1);
});

test('handler analyzes synthetic samples into envelope bands', async () => {
  const sampleRate = 44100;
  const samples = new Float32Array(sampleRate);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = 0.9 * Math.sin((2 * Math.PI * 100 * i) / sampleRate);
  }
  const result = await handler.analyzeSamples({
    channelData: [samples],
    sampleRate,
  });
  assert.equal(result.bands.full.length, 100);
  assert.ok(result.bands.low[50] > 0.4, `low ${result.bands.low[50]}`);
  assert.ok(result.bands.high[50] < 0.05, `high ${result.bands.high[50]}`);
});
