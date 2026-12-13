import assert from 'node:assert/strict';
import test from 'node:test';

import {
  resolveExportRangeMs,
  validateExportRangeSeconds,
  exportFrameCount,
  exportFrameTimeMs,
  rangeFileSuffix,
  formatRangeLabel,
  audioClipForRange,
} from '../src/core/export/export-range.js';

test('full range is the default and unchanged', () => {
  const range = resolveExportRangeMs({ durationMs: 10000 });
  assert.deepEqual(range, {
    startMs: 0,
    endMs: 10000,
    durationMs: 10000,
    rangeMs: 10000,
    isPartial: false,
    isFull: true,
  });
  assert.equal(rangeFileSuffix(range), '');
  assert.equal(formatRangeLabel(range), 'full timeline');
  assert.equal(exportFrameCount(range.rangeMs, 30), 300);
  assert.equal(exportFrameTimeMs(range.startMs, 0, 30), 0);
});

test('partial range renders only its frames, first frame at range start', () => {
  const range = resolveExportRangeMs({ startMs: 1500, endMs: 4000, durationMs: 10000 });
  assert.equal(range.isPartial, true);
  assert.equal(range.rangeMs, 2500);
  assert.equal(exportFrameCount(range.rangeMs, 30), 75);
  assert.equal(exportFrameCount(range.rangeMs, 60), 150);
  assert.equal(exportFrameTimeMs(range.startMs, 0, 30), 1500);
  const lastFrameMs = exportFrameTimeMs(range.startMs, 74, 30);
  assert.ok(lastFrameMs < 4000, `last frame ${lastFrameMs} starts before range end`);
  assert.ok(Math.abs(lastFrameMs - (4000 - 1000 / 30)) < 0.001);
  assert.equal(rangeFileSuffix(range), '_1.5s-4s');
  assert.equal(formatRangeLabel(range), '1.5s-4s');
});

test('end at or near scene end snaps to full end', () => {
  assert.equal(resolveExportRangeMs({ startMs: 0, endMs: 9970, durationMs: 10000 }).isFull, true);
  assert.equal(resolveExportRangeMs({ startMs: 2000, endMs: 10000, durationMs: 10000 }).endMs, 10000);
  assert.equal(resolveExportRangeMs({ startMs: 0, endMs: 0, durationMs: 10000 }).isFull, true);
  assert.equal(resolveExportRangeMs({ startMs: 0, endMs: null, durationMs: 10000 }).isFull, true);
});

test('out-of-scene inputs clamp instead of failing the runner', () => {
  const range = resolveExportRangeMs({ startMs: -500, endMs: 99999, durationMs: 8000 });
  assert.equal(range.startMs, 0);
  assert.equal(range.endMs, 8000);
  const collapsed = resolveExportRangeMs({ startMs: 5000, endMs: 4000, durationMs: 8000 });
  assert.equal(collapsed.endMs, 5100);
  assert.equal(collapsed.rangeMs, 100);
});

test('sheet validation rejects invalid ranges', () => {
  const base = { durationSec: 10 };
  assert.equal(validateExportRangeSeconds({ ...base, startSec: 0, endSec: 10 }), null);
  assert.equal(validateExportRangeSeconds({ ...base, startSec: 1.5, endSec: 4 }), null);
  assert.match(validateExportRangeSeconds({ ...base, startSec: 4, endSec: 4 }), /after the start/);
  assert.match(validateExportRangeSeconds({ ...base, startSec: 5, endSec: 4 }), /after the start/);
  assert.match(validateExportRangeSeconds({ ...base, startSec: -1, endSec: 4 }), /below 0/);
  assert.match(validateExportRangeSeconds({ ...base, startSec: 0, endSec: 11 }), /exceed/);
  assert.match(validateExportRangeSeconds({ ...base, startSec: 10, endSec: 10 }), /inside/);
  assert.match(validateExportRangeSeconds({ ...base, startSec: 1, endSec: 1.05 }), /at least/);
  assert.match(validateExportRangeSeconds({ ...base, startSec: '', endSec: 4 }), /Enter start/);
});

test('audio clip is trimmed to the range and synced to frame one', () => {
  // Track layer 0-10s, range 1.5-4s: source starts 1.5s in, no delay.
  const clip = audioClipForRange({
    rangeStartMs: 1500,
    rangeEndMs: 4000,
    layerStartMs: 0,
    layerEndMs: 10000,
  });
  assert.equal(clip.sourceStartMs, 1500);
  assert.equal(clip.startOffsetMs, 0);
  assert.equal(clip.durationMs, 2500);

  // Track layer starts inside the range: silence until 2s, source at 0.
  const late = audioClipForRange({
    rangeStartMs: 1500,
    rangeEndMs: 4000,
    layerStartMs: 2000,
    layerEndMs: 6000,
  });
  assert.equal(late.sourceStartMs, 0);
  assert.equal(late.startOffsetMs, 500);
  assert.equal(late.durationMs, 2000);

  // In-point and playback rate advance the source offset.
  const sped = audioClipForRange({
    rangeStartMs: 3000,
    rangeEndMs: 5000,
    layerStartMs: 1000,
    layerEndMs: 9000,
    inTimeMs: 500,
    playbackRate: 2,
  });
  assert.equal(sped.sourceStartMs, 500 + (3000 - 1000) * 2);
  assert.equal(sped.startOffsetMs, 0);
});

test('audio track outside the range produces no clip', () => {
  assert.equal(audioClipForRange({
    rangeStartMs: 0,
    rangeEndMs: 1000,
    layerStartMs: 2000,
    layerEndMs: 3000,
  }), null);
  assert.equal(audioClipForRange({
    rangeStartMs: 5000,
    rangeEndMs: 6000,
    layerStartMs: 0,
    layerEndMs: 4000,
  }), null);
});
