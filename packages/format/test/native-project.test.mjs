import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  sceneToNativeProject,
  sceneFromNativeProject,
  blankNativeProject,
  sceneFromProjectText,
  parseNativeProjectText,
  parsePackageMediaAssets,
  createRuntimeLayer,
  migrateRuntimeScene,
} from '../src/core/native/native-project.js';
import {
  parseShapeXml,
  compileShapeScript,
  evaluateShapeParams,
} from '../src/core/scene/scene-shape.js';

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function assertRoundtrip(document) {
  const clone = () => JSON.parse(JSON.stringify(document));
  const asJson = (value) => JSON.parse(JSON.stringify(value));
  assert.deepEqual(asJson(sceneToNativeProject(sceneFromNativeProject(clone()))), document);
  const reparsed = sceneFromProjectText(JSON.stringify(clone()), 'roundtrip.json');
  assert.deepEqual(asJson(sceneToNativeProject(reparsed)), document);
}

test('blank native project roundtrips', () => {
  const document = blankNativeProject({
    name: 'Blank', width: 720, height: 1280, fps: 30,
    durationMs: 5000, backgroundHex: '00000000',
  });
  assert.equal(document.format, 'motioncraft-project');
  assert.equal(document.version, 2);
  assert.equal(document.canvas.background[3], 0);
  assertRoundtrip(document);
});

test('core rejects external preset XML without the support addon', () => {
  const external = '<scene title="Preset" width="720" height="1280"></scene>';
  assert.equal(parseNativeProjectText(external), null);
  assert.throws(
    () => sceneFromProjectText(external, 'preset.xml'),
    /preset support addon/,
  );
});

test('bundled preset project is native and roundtrips identically', () => {
  const samplePath = path.join(repoRoot, 'assets', 'preset', 'TestVideo.json');
  const document = JSON.parse(fs.readFileSync(samplePath, 'utf8'));
  assert.equal(document.format, 'motioncraft-project');
  assert.ok(document.layers.length > 0);
  const effectIds = [];
  const walk = (layers) => layers.forEach((layer) => {
    effectIds.push(...(layer.effects || []).map((effect) => effect.id));
    walk(layer.children || []);
    if (layer.composition) walk(layer.composition.layers);
  });
  walk(document.layers);
  for (const id of effectIds) {
    assert.match(id, /^motioncraft\.effect\.[a-z][a-z0-9-]*$/);
  }
  // The bundled document is version 1: keyframe times are normalized
  // and media durations are microseconds. Loading migrates both, and
  // the migrated version 2 document then roundtrips identically.
  const migrated = JSON.parse(JSON.stringify(
    sceneToNativeProject(sceneFromNativeProject(JSON.parse(JSON.stringify(document)))),
  ));
  assert.equal(migrated.version, 2);
  assert.equal(migrated.media[0].durationMs, document.media[0].durationMs / 1000);
  // The version 1 canvas named the output size exportWidth/exportHeight;
  // the migrated document writes outputWidth/outputHeight instead.
  assert.equal(migrated.canvas.outputWidth, document.canvas.exportWidth);
  assert.equal(migrated.canvas.outputHeight, document.canvas.exportHeight);
  assert.equal('exportWidth' in migrated.canvas, false);
  assert.equal('exportHeight' in migrated.canvas, false);
  assertRoundtrip(migrated);
});

test('package envelope opens as its native project', () => {
  const document = blankNativeProject({ name: 'Wrapped' });
  const envelope = JSON.stringify({
    name: 'Wrapped', isTemplate: false, project: document, media: [],
  });
  assert.deepEqual(parseNativeProjectText(envelope), document);
  // Older packages carry no media bytes.
  assert.deepEqual(parsePackageMediaAssets(envelope), []);
});

test('package envelope exposes bundled media assets', () => {
  const document = blankNativeProject({ name: 'Bundled' });
  const asset = {
    uri: 'motioncraft-media:photo.png',
    name: 'photo.png',
    mimeType: 'image/png',
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  };
  const envelope = JSON.stringify({
    name: 'Bundled',
    isTemplate: false,
    project: document,
    media: [],
    mediaAssets: [asset, { name: 'broken.png', dataUrl: 'https://example.invalid/x.png' }],
  });
  assert.deepEqual(parsePackageMediaAssets(envelope), [asset]);
  assert.deepEqual(parsePackageMediaAssets(JSON.stringify(document)), []);
});

test('built-in shape definitions parse, compile, and outline', (t) => {
  const shapesDir = path.join(repoRoot, 'packages', 'effects', 'data', 'shapes');
  if (!fs.existsSync(shapesDir)) return t.skip('shape data not present');
  const files = fs.readdirSync(shapesDir).filter((name) => name.endsWith('.xml')).sort();
  assert.equal(files.length, 19);
  for (const file of files) {
    const definition = parseShapeXml(fs.readFileSync(path.join(shapesDir, file), 'utf8'), file);
    assert.match(definition.id, /^motioncraft\.shape\.[a-z][a-z0-9-]*$/);
    const compiled = compileShapeScript(definition);
    assert.equal(typeof compiled.buildOutline, 'function');
    assert.equal(typeof compiled.buildAnchors, 'function');
    const values = evaluateShapeParams(compiled, { shapeProps: {} }, 0);
    assert.ok(compiled.buildOutline(values).length > 0, file);
    assert.ok(Object.keys(compiled.buildAnchors(values)).length > 0, file);
  }
});

test('effect and shape indexes cover every definition file', () => {
  const dataDir = path.join(repoRoot, 'packages', 'effects', 'data');
  const effectIndex = JSON.parse(fs.readFileSync(path.join(dataDir, 'effect-index.json'), 'utf8'));
  const shapeIndex = JSON.parse(fs.readFileSync(path.join(dataDir, 'shape-index.json'), 'utf8'));
  assert.equal(Object.keys(effectIndex).length, 196);
  assert.equal(Object.keys(shapeIndex).length, 19);
  for (const [id, file] of Object.entries(effectIndex)) {
    assert.match(id, /^motioncraft\.effect\.[a-z][a-z0-9-]*$/);
    assert.ok(fs.existsSync(path.join(dataDir, 'effects', file)), file);
  }
  for (const [id, file] of Object.entries(shapeIndex)) {
    assert.match(id, /^motioncraft\.shape\.[a-z][a-z0-9-]*$/);
    assert.ok(fs.existsSync(path.join(dataDir, 'shapes', file)), file);
  }
});

test('legacy runtime vocabulary migrates on load and saves current names', () => {
  const legacyScene = {
    title: 'Legacy',
    width: 720,
    height: 1280,
    exportWidth: 720,
    exportHeight: 1280,
    bgcolor: [0, 0, 0, 1],
    totalTime: 8000,
    fps: 30,
    media: [],
    audio: [{ id: 'a1', label: 'Song', src: 'song.mp3', startTime: 0, endTime: 8000, inTime: 100, outTime: 7900 }],
    bookmarks: [],
    layers: [{
      tag: 'embedScene',
      id: 'group1',
      label: 'Group',
      startTime: 0,
      endTime: 8000,
      inTime: 0,
      outTime: 8000,
      fillType: 'media',
      fillImage: 'photo.png',
      fillVideo: '',
      transform: {
        location: { value: [0, 0, 0], kfs: [{ t: 0.5, v: [10, 20, 0], e: 'bezier 0.42 0 0.58 1', easing: { parsed: true } }] },
        scale: { value: [1, 1], kfs: [] },
        rotation: { value: [0], kfs: [] },
        opacity: { value: [1], kfs: [] },
      },
      gain: { value: [1], kfs: [] },
      size: { value: [100, 100], kfs: [] },
      effects: [],
      children: [],
      scene: {
        title: 'Inner', width: 720, height: 1280, bgcolor: [0, 0, 0, 1],
        totalTime: 8000, fps: 30, media: [], audio: [], bookmarks: [],
        layers: [{ tag: 'nullobj', id: 'null1', label: 'Null', startTime: 0, endTime: 8000, transform: {}, effects: [], children: [] }],
      },
    }],
  };
  migrateRuntimeScene(legacyScene);
  assert.equal(legacyScene.durationMs, 8000);
  assert.equal(legacyScene.outputWidth, 720);
  assert.deepEqual(legacyScene.backgroundColor, [0, 0, 0, 1]);
  assert.equal('totalTime' in legacyScene, false);
  assert.equal('bgcolor' in legacyScene, false);
  assert.equal(legacyScene.audio[0].trimStartMs, 100);
  const layer = legacyScene.layers[0];
  assert.equal(layer.tag, 'composition');
  assert.equal(layer.fillKind, 'media');
  assert.equal(layer.fillImageRef, 'photo.png');
  assert.equal('startTime' in layer, false);
  const frame = layer.transform.location.keyframes[0];
  assert.equal(frame.timeSec, 0.5);
  assert.deepEqual(frame.value, [10, 20, 0]);
  assert.equal(frame.easing, 'bezier 0.42 0 0.58 1');
  assert.deepEqual(frame.easingCurve, { parsed: true });
  assert.equal('kfs' in layer.transform.location, false);
  assert.equal(layer.scene.layers[0].tag, 'null');

  const document = sceneToNativeProject(legacyScene);
  assert.equal(document.canvas.outputWidth, 720);
  assert.equal('exportWidth' in document.canvas, false);
  assert.equal(document.timeline.durationMs, 8000);
  assert.equal(document.layers[0].kind, 'composition');
  assert.equal(document.layers[0].composition.layers[0].kind, 'null');
  assert.equal(document.layers[0].transform.position.keyframes[0].time, 0.5);
  assert.equal(document.audio[0].trimEndMs, 7900);
});

test('legacy native document names open and save current names', () => {
  const document = blankNativeProject({ name: 'Legacy names', width: 720, height: 1280 });
  document.canvas.exportWidth = 720;
  document.canvas.exportHeight = 1280;
  delete document.canvas.outputWidth;
  delete document.canvas.outputHeight;
  document.layers = [{
    id: 'group1', kind: 'embedScene', name: 'Group',
    startTime: 0, endTime: 5000, inTime: 0, outTime: 5000,
    fill: { fillType: 'color', fillImage: '', fillVideo: '' },
    transform: {}, effects: [], children: [],
    composition: blankNativeProject({ name: 'Inner' }),
  }];
  const scene = sceneFromNativeProject(document);
  assert.equal(scene.outputWidth, 720);
  assert.equal(scene.layers[0].tag, 'composition');
  assert.equal(scene.layers[0].endMs, 5000);
  assert.equal(scene.layers[0].fillKind, 'color');
  const saved = sceneToNativeProject(scene);
  assert.equal(saved.canvas.outputWidth, 720);
  assert.equal('exportWidth' in saved.canvas, false);
  assert.equal(saved.layers[0].kind, 'composition');
});

test('createRuntimeLayer accepts legacy field names', () => {
  const layer = createRuntimeLayer({
    tag: 'nullobj', startTime: 100, endTime: 900, inTime: 10, outTime: 800,
    fillType: 'color',
  });
  assert.equal(layer.tag, 'null');
  assert.equal(layer.startMs, 100);
  assert.equal(layer.endMs, 900);
  assert.equal(layer.trimStartMs, 10);
  assert.equal(layer.fillKind, 'color');
  assert.equal('startTime' in layer, false);
});
