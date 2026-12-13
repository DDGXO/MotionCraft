import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildSpeedTimeMapping,
  sourceMsAtItemMs,
  speedAtItemMs,
  speedValueAtSourceMs,
  layerSourceMsAt,
  freezeSpeedKeyframes,
  speedKeyframesFromProgressCurve,
} from '../src/core/geometry/geometry-speed-map.js';
import { mediaTimeAt } from '../src/core/geometry/geometry-media.js';
import {
  sceneFromNativeProject,
  sceneToNativeProject,
} from '../src/core/native/native-project.js';

const close = (actual, expected, tolerance = 0.01) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} not within ${tolerance} of ${expected}`,
  );
};

// Speed map model: speed keyframes sit on the source timeline,
// speed varies linearly with item time between keyframes, and a
// segment's item duration is 2 * sourceDelta / (speedA + speedB).
// Ramp 1x -> 0.5x over source 0..2000 takes 4000/1.5 = 2666.67
// item ms; 0.5x -> 2x over source 2000..4000 takes 4000/2.5 =
// 1600 item ms.
const ramp = [
  { sourceMs: 0, speed: 1 },
  { sourceMs: 2000, speed: 0.5 },
  { sourceMs: 4000, speed: 2 },
];

test('speed ramp mapping integrates segment durations', () => {
  const mapping = buildSpeedTimeMapping(ramp, 0, 4000);
  assert.deepEqual(
    mapping.points.map((point) => Math.round(point.itemMs * 100) / 100),
    [0, 2666.67, 4266.67],
  );
  // Source position is quadratic in item time inside a segment:
  // at item 1000 speed has fallen to 1 - 0.5 * 1000/2666.67 and
  // the source has advanced by the trapezoid area 906.25.
  const table = [
    [0, 0, 1],
    [500, 476.5625, 0.90625],
    [1000, 906.25, 0.8125],
    [2000, 1625, 0.625],
    [2666.6667, 2000, 0.5],
    [3000, 2218.75, 0.8125],
    [4000, 3500, 1.75],
    [4266.6667, 4000, 2],
  ];
  for (const [itemMs, sourceMs, speed] of table) {
    close(sourceMsAtItemMs(mapping, itemMs), sourceMs, 0.01);
    close(speedAtItemMs(mapping, itemMs), speed, 0.0001);
  }
  // Speed as a function of source position is the square-root
  // form, not a plain lerp (which would give 0.75 and 1.25).
  close(speedValueAtSourceMs(ramp, 1000), 0.790569, 0.000001);
  close(speedValueAtSourceMs(ramp, 3000), 1.457738, 0.000001);
});

test('mapping anchors at the trim start inside the ramp', () => {
  const mapping = buildSpeedTimeMapping(ramp, 1000, 3000);
  close(sourceMsAtItemMs(mapping, 0), 1000, 0.001);
  close(sourceMsAtItemMs(mapping, 500), 1371.847, 0.01);
  close(sourceMsAtItemMs(mapping, 1000), 1696.819, 0.01);
  // Splitting at item 1000 and re-anchoring the later half at
  // the split source position keeps the mapping continuous.
  const later = buildSpeedTimeMapping(ramp, sourceMsAtItemMs(mapping, 1000), 2000);
  for (const offset of [0, 250, 500, 1000]) {
    close(
      sourceMsAtItemMs(later, offset),
      sourceMsAtItemMs(mapping, 1000 + offset),
      0.01,
    );
  }
});

test('bezier speed segment is sampled every 50 ms of source', () => {
  const keyframes = [
    { sourceMs: 0, speed: 0.25 },
    { sourceMs: 4000, speed: 2, easing: 'bezier 0.42 0 0.58 1' },
  ];
  const mapping = buildSpeedTimeMapping(keyframes, 0, 4000);
  // 4000 / 50 = 80 intervals, so 81 points including both ends.
  assert.equal(mapping.points.length, 81);
  close(mapping.points[80].itemMs, 5791.498, 0.01);
  close(sourceMsAtItemMs(mapping, 2000), 539.56, 0.05);
  close(sourceMsAtItemMs(mapping, 4000), 1467.60, 0.05);
  // Eased speed value at the segment midpoint is the plain
  // channel value: bezier ease-in-out at 0.5 is 0.5.
  close(speedValueAtSourceMs(keyframes, 2000), 1.125, 0.001);
});

test('speed is coerced to the 0.001 minimum and freeze holds', () => {
  const mapping = buildSpeedTimeMapping(
    [{ sourceMs: 1000, speed: 0 }, { sourceMs: 1004, speed: -3 }],
    1000,
    4000,
  );
  close(sourceMsAtItemMs(mapping, 4000), 1004, 0.01);
  const layer = {
    startMs: 0,
    endMs: 4000,
    trimStartMs: 2500,
    speedMap: { keyframes: freezeSpeedKeyframes(2500, 4000) },
  };
  close(layerSourceMsAt(layer, 0), 2500, 0.001);
  close(layerSourceMsAt(layer, 4000), 2504, 0.001);
});

test('progress preset becomes speed keyframes with the same mapping', () => {
  const easeIn = (t) => t * t;
  const keyframes = speedKeyframesFromProgressCurve(easeIn, 0, 4000, 4000);
  const mapping = buildSpeedTimeMapping(keyframes, 0, 4000);
  for (const itemMs of [500, 1000, 2000, 3000, 3500]) {
    close(sourceMsAtItemMs(mapping, itemMs), easeIn(itemMs / 4000) * 4000, 25);
  }
});

test('media time and native roundtrip carry the speed map', () => {
  const layer = {
    startMs: 1000,
    endMs: 5000,
    trimStartMs: 0,
    trimEndMs: 4000,
    speed: 1,
    speedMap: { keyframes: ramp },
  };
  close(mediaTimeAt(layer, 1000, 10), 0.90625, 0.00001);
  close(mediaTimeAt(layer, 3000, 10), 2.21875, 0.00001);

  const document = {
    format: 'motioncraft-project',
    version: 2,
    title: 'Speed',
    canvas: { width: 720, height: 1280, background: [0, 0, 0, 1] },
    timeline: { durationMs: 8000, framesPerSecond: 30, bookmarks: [] },
    media: [],
    audio: [],
    layers: [{
      id: 'clip',
      kind: 'shape',
      name: 'Clip',
      startMs: 0,
      endMs: 4000,
      trimStartMs: 1000,
      trimEndMs: 4000,
      speed: 1,
      speedMap: {
        keyframes: [
          { sourceMs: 0, speed: 1 },
          { sourceMs: 2000, speed: 0.5, easing: 'bezier 0.42 0 0.58 1' },
          { sourceMs: 4000, speed: 2 },
        ],
      },
      transform: {
        position: {
          value: [0, 0, 0],
          keyframes: [
            { time: 0, value: [0, 0, 0], smoothing: 'auto' },
            { time: 4, value: [100, 0, 0] },
          ],
        },
      },
      editor: { freezeTimeSec: 1.5, reverseSpanMs: 4000 },
    }],
  };
  const scene = sceneFromNativeProject(document);
  assert.equal(scene.layers[0].speedMap.keyframes.length, 3);
  assert.equal(scene.layers[0].transform.location.keyframes[0].smoothing, 'auto');
  const saved = sceneToNativeProject(scene);
  assert.deepEqual(saved.layers[0].speedMap, document.layers[0].speedMap);
  assert.equal(
    saved.layers[0].transform.position.keyframes[0].smoothing,
    'auto',
  );
  assert.equal(saved.layers[0].editor.freezeTimeSec, 1.5);
  assert.equal(saved.layers[0].editor.reverseSpanMs, 4000);
});
