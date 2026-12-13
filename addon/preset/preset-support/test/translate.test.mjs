import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const {
  importExternalProject,
  mapExternalEffectId,
  mapExternalShapeId,
  mapExternalSettingKey,
  mapExternalEasing,
} = require('../src/translate.cjs');

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

const fixture = `<scene title="Fixture" width="720" height="1280" bgcolor="#ff102030" totalTime="8000" fps="30">
  <media uri="amproj:photo.png" type="image/png" filename="photo.png" title="photo.png" duration="0" width="100" height="80" orientation="0" />
  <shape id="shape1" label="Box" startTime="0" endTime="8000" fillType="color" s=".rect">
    <property name="size" type="vec2" value="100,100" />
    <property name="highLimit" type="float" value="9" />
    <fillColor value="#ff3366ff" />
    <transform>
      <location value="360,640,0"><kf t="0" v="360,640,0" /><kf t="1" v="360,320,0" e="cubicBezier 0.42 0 0.58 1" /></location>
      <scale value="1,1" /><rotation value="0" /><opacity value="1" />
    </transform>
    <effect id="com.alightcreative.effects.spin" locallyApplied="true">
      <property name="angle" type="float" value="45" />
      <property name="lowLimit" type="float" value="1" />
    </effect>
  </shape>
</scene>`;

test('external preset translates to a native document with semantic ids', () => {
  const document = importExternalProject(fixture, 'fixture.xml');
  assert.equal(document.format, 'motioncraft-project');
  assert.equal(document.version, 2);
  assert.equal(document.canvas.width, 720);
  assert.deepEqual(document.canvas.background, [0x10 / 255, 0x20 / 255, 0x30 / 255, 1]);
  assert.equal(document.media[0].uri, 'motioncraft-media:photo.png');
  const layer = document.layers[0];
  assert.equal(layer.shape.type, 'motioncraft.shape.rectangle');
  assert.equal(layer.shape.properties.dimensions.channel.value[0], 100);
  assert.equal(layer.shape.properties.highLimit.channel.value[0], 9);
  assert.match(layer.effects[0].id, /^motioncraft\.effect\.[a-z][a-z0-9-]*$/);
  assert.equal(layer.effects[0].applyLocally, true);
  assert.equal(layer.effects[0].properties[1].id, 'lowLimit');
  assert.equal(layer.transform.position.keyframes[1].easing, 'bezier 0.42 0 0.58 1');
  // External keyframe t is a fraction of the 8s layer span; native time
  // is layer-relative seconds.
  assert.deepEqual(
    layer.transform.position.keyframes.map((frame) => frame.time),
    [0, 8],
  );
});

test('media duration, reversed easing, and colour keyframes survive', () => {
  const xml = `<scene title="Units" width="720" height="1280" totalTime="8000" fps="30">
  <media uri="amproj:clip.mp4" type="video/mp4" filename="clip.mp4" duration="27456006" width="608" height="1080" />
  <shape id="s1" label="Box" startTime="0" endTime="8000" fillType="color" s=".rect">
    <fillColor value="#80ff0000"><kf t="0" v="#80ff0000" /><kf t="1" v="#ff0000ff" e="reverse cyclic 0.5 0 0.5 0 0" /></fillColor>
    <transform><location value="360,640,0"><kf t="0" v="360,640,0" /><kf t="1" v="360,320,0" e="reverse cubicBezier 0.1 0.9 0.2 0.1" /></location></transform>
    <effect id="com.alightcreative.effects.gaussianblur">
      <property name="tint" type="color" value="#ff00ff00"><kf t="0" v="#ff00ff00" /><kf t="1" v="#ffff0000" /></property>
      <property name="enabled" type="bool" value="true"><kf t="0" v="true" /><kf t="0.5" v="false" /></property>
    </effect>
  </shape>
</scene>`;
  const document = importExternalProject(xml, 'units.xml');
  assert.equal(document.media[0].durationMs, 27456.006);
  const layer = document.layers[0];
  assert.deepEqual(layer.fill.color, [1, 0, 0, 128 / 255]);
  assert.equal(layer.keyable.fillColor.keyframes.length, 2);
  assert.deepEqual(layer.keyable.fillColor.keyframes[1].value, [0, 0, 1, 1]);
  assert.equal(layer.keyable.fillColor.keyframes[1].easing, 'reverse cycle 0.5 0 0.5 0 0');
  const mirrored = layer.transform.position.keyframes[1].easing
    .split(' ').slice(1).map(Number);
  assert.deepEqual(mirrored.map((value) => Math.round(value * 100) / 100), [0.8, 0.9, 0.9, 0.1]);
  assert.equal(layer.effects[0].properties[0].channel.keyframes.length, 2);
  assert.deepEqual(layer.effects[0].properties[1].channel.keyframes[1].value, [0]);
  assert.equal(mapExternalEasing('reverse elastic 0.5 1 0.5 1'), 'spring-reverse 0.5 1 0.5 1');
});

test('identifier and key mapping', () => {
  assert.equal(mapExternalShapeId('.rect'), 'motioncraft.shape.rectangle');
  assert.equal(mapExternalShapeId('.callout.roundrect'), 'motioncraft.shape.speech-callout');
  assert.equal(
    mapExternalEffectId('com.alightcreative.effects.360-reorient-sphere'),
    'motioncraft.effect.panorama-reorientation',
  );
  // Qualified names whose final segment alone means something else.
  assert.equal(
    mapExternalEffectId('com.alightcreative.effects.diff'),
    'motioncraft.effect.colour-difference',
  );
  assert.equal(
    mapExternalEffectId('com.alightcreative.blend.diff'),
    'motioncraft.effect.layer-mix-difference',
  );
  assert.equal(
    mapExternalEffectId('com.alightcreative.effects.repeat.grid'),
    'motioncraft.effect.grid-copies',
  );
  // Numbered code spellings are not carried; they import as unknown.
  assert.equal(mapExternalShapeId('motioncraft.shape.13'), 'motioncraft.shape.unknown-13');
  assert.equal(mapExternalEffectId('motioncraft.effect.001'), 'motioncraft.effect.unknown-001');
  // Shared parameter defaults, per-owner exceptions, and pass-through
  // for names no definition uses.
  assert.equal(mapExternalSettingKey('strength', 'motioncraft.effect.soft-gaussian-blur'), 'effectPower');
  assert.equal(mapExternalSettingKey('strength', 'motioncraft.effect.edge-halo'), 'blurAmount');
  assert.equal(mapExternalSettingKey('overlaycolor', 'motioncraft.effect.frame-vignette'), 'overlayColor');
  assert.equal(mapExternalSettingKey('inputImg', 'motioncraft.effect.studio-colour-key'), 'sourceLayer');
  assert.equal(mapExternalSettingKey('highLimit'), 'highLimit');
});

test('bundled preset source translates with no unknown effects', () => {
  const samplePath = path.join(repoRoot, 'assets', 'preset', 'TestVideo.json');
  const document = JSON.parse(fs.readFileSync(samplePath, 'utf8'));
  const ids = [];
  const walk = (layers) => layers.forEach((layer) => {
    ids.push(...(layer.effects || []).map((effect) => effect.id));
    walk(layer.children || []);
    if (layer.composition) walk(layer.composition.layers);
  });
  walk(document.layers);
  assert.ok(ids.every((id) => !id.includes('unknown')));
});

test('speedMap keyframes import on the source timeline', () => {
  const xml = `<scene title="Speed" width="720" height="1280" totalTime="8000" fps="30">
  <shape id="clip" label="Clip" startTime="1000" endTime="5000" inTime="1000" outTime="4000" fillType="media" fillVideo="amproj:clip.mp4" s=".rect">
    <transform><location value="360,640,0"><kf t="0" v="360,640,0" s="auto" /><kf t="1" v="360,320,0" /></location></transform>
    <speedMap><kf t="0" v="1" /><kf t="2000" v="0.5" e="cubicBezier 0.42 0 0.58 1" /><kf t="4000" v="2" /></speedMap>
  </shape>
  <shape id="still" label="Still" startTime="0" endTime="4000" speed="0.5" fillType="color" s=".rect" />
</scene>`;
  const document = importExternalProject(xml, 'speed.xml');
  const layer = document.layers[0];
  // t is a source position in milliseconds here, not a fraction
  // of the 4s layer span like transform keyframes.
  assert.deepEqual(layer.speedMap, {
    keyframes: [
      { sourceMs: 0, speed: 1 },
      { sourceMs: 2000, speed: 0.5, easing: 'bezier 0.42 0 0.58 1' },
      { sourceMs: 4000, speed: 2 },
    ],
  });
  assert.equal(layer.transform.position.keyframes[0].smoothing, 'auto');
  assert.equal(document.layers[1].speed, 0.5);
  assert.equal(document.layers[1].speedMap, undefined);
});
