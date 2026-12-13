import assert from 'node:assert/strict';
import {
  collectMediaUsage,
  collectProjectSummary,
  applyBulkMediaReplace,
} from '../packages/ui/src/ui/desktop/desktop-bulk-media.js';

function makeScene() {
  return {
    title: 'Bulk test',
    media: [
      { uri: 'mc:slot-a', filename: 'hero.png', title: 'hero.png', type: 'image/png' },
      { uri: 'mc:slot-b', filename: 'other.png', title: 'other.png', type: 'image/png' },
      { uri: 'mc:audio', filename: 'song.mp3', title: 'song.mp3', type: 'audio/mpeg' },
    ],
    audio: [{ id: 'a1', src: 'mc:audio' }],
    layers: [
      { id: 'l1', tag: 'shape', label: 'Hero root', fillKind: 'media', fillImageRef: 'mc:slot-a', fillVideoRef: '' },
      { id: 'l2', tag: 'text', label: 'Title', textContent: 'Hello bulk' },
      { id: 'l3', tag: 'shape', label: 'Other', fillKind: 'media', fillImageRef: 'mc:slot-b', fillVideoRef: '' },
      {
        id: 'comp', tag: 'composition', label: 'Nested',
        scene: {
          media: [
            { uri: 'mc:nested-a', filename: 'hero.png', title: 'hero.png', type: 'image/png' },
          ],
          layers: [
            { id: 'n1', tag: 'shape', label: 'Hero nested', fillKind: 'media', fillImageRef: 'mc:nested-a', fillVideoRef: '' },
            { id: 'n2', tag: 'text', label: 'Nested text', textContent: 'Hello bulk' },
            {
              id: 'n3', tag: 'shape', label: 'Hero child holder', fillKind: 'color',
              children: [
                { id: 'n3c', tag: 'shape', label: 'Hero child', fillKind: 'media', fillVideoRef: 'mc:slot-a', fillImageRef: '' },
              ],
            },
          ],
        },
      },
    ],
  };
}

const scene = makeScene();
// Root slot-a currently shows hero.png via its filename; nested-a was
// already replaced per-slot to hero.png through the choice map, and
// the child layer points at slot-a as a video ref.
const choices = new Map([['mc:nested-a', 'hero.png']]);

const usage = collectMediaUsage(scene, choices);
const hero = usage.find((item) => item.name === 'hero.png');
assert.ok(hero, 'hero group exists');
assert.equal(hero.layerCount, 3, 'hero used by root, nested, and child layers');
assert.equal(hero.slotCount, 2, 'hero backed by root and nested slots');
assert.ok(!usage.some((item) => item.name === 'song.mp3'), 'audio excluded');

const summary = collectProjectSummary(scene, choices);
assert.equal(summary.layers, 8, 'all layers incl nested and children');
assert.equal(summary.nestedScenes, 1);
assert.equal(summary.textLayers, 2);
assert.deepEqual(summary.texts, [{ text: 'Hello bulk', count: 2 }]);
assert.equal(summary.audioLayers, 1);

// Snapshot like the undo stack does, then bulk replace with a video.
const snapshot = structuredClone(scene);
const changed = applyBulkMediaReplace(scene, choices, {
  sourceName: 'hero.png',
  newUri: 'motioncraft-media:user-test',
  newName: 'clip.mp4',
  newType: 'video/mp4',
  isVideo: true,
  newUrl: 'blob:test',
});
assert.deepEqual(changed, { layers: 3, slots: 2 });
choices.set('motioncraft-media:user-test', 'clip.mp4');

const after = collectMediaUsage(scene, choices);
assert.ok(!after.some((item) => item.name === 'hero.png'), 'hero gone after replace');
const clip = after.find((item) => item.name === 'clip.mp4');
assert.equal(clip.layerCount, 3);
assert.equal(clip.slotCount, 2);
assert.equal(scene.layers[2].fillImageRef, 'mc:slot-b', 'other media untouched');
assert.equal(scene.layers[0].fillVideoRef, 'motioncraft-media:user-test');
assert.equal(scene.layers[0].fillImageRef, '');
const nestedLayer = scene.layers[3].scene.layers[0];
assert.equal(nestedLayer.fillVideoRef, 'motioncraft-media:user-test', 'nested layer replaced');
const childLayer = scene.layers[3].scene.layers[2].children[0];
assert.equal(childLayer.fillVideoRef, 'motioncraft-media:user-test', 'child layer replaced');

// Undo restores the snapshot scene; old choices were never overwritten,
// so the original media resolves again.
const restoredUsage = collectMediaUsage(snapshot, choices);
assert.equal(restoredUsage.find((item) => item.name === 'hero.png').layerCount, 3);

// Replacing a source nobody uses changes nothing.
assert.deepEqual(
  applyBulkMediaReplace(scene, choices, {
    sourceName: 'missing.png', newUri: 'mc:x', newName: 'x.png', isVideo: false,
  }),
  { layers: 0, slots: 0 },
);

console.log('bulk-media-check PASSED');
