import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { importExternalProject } = require('../src/translate.cjs');
const {
  writeExternalProject,
  mapNativeEffectId,
  mapNativeShapeId,
  mapNativeSettingKey,
  mapNativeEasing,
} = require('../src/export-xml.cjs');

// Keyframe fractions survive as layer-relative seconds; compare with
// float noise rounded away so the check is about content, not about
// binary representation of the same instant.
function normalized(value) {
  if (typeof value === 'number') return Math.round(value * 1e9) / 1e9;
  if (Array.isArray(value)) return value.map(normalized);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, normalized(entry)]),
    );
  }
  return value;
}

function roundtrip(xml, filename = 'roundtrip.xml') {
  const first = importExternalProject(xml, filename);
  const exported = writeExternalProject(first);
  const second = importExternalProject(exported.xml, filename);
  return { first, exported, second };
}

function countDocument(document) {
  const counts = { layers: 0, effects: 0, parameters: 0, keyframes: 0 };
  const countChannel = (channel) => {
    counts.keyframes += (channel && channel.keyframes
      ? channel.keyframes.length
      : 0);
  };
  const walk = (layers) => {
    for (const layer of layers || []) {
      counts.layers += 1;
      for (const channel of Object.values(layer.transform || {})) {
        countChannel(channel);
      }
      countChannel(layer.gain);
      // The size channel and the dimensions property are one channel
      // written once, and so are the corner radius keyable and the
      // radialReach property.
      const shapeProperties = (layer.shape && layer.shape.properties) || {};
      if (!shapeProperties.dimensions) {
        countChannel(layer.shape && layer.shape.size);
      }
      for (const [name, channel] of Object.entries(layer.keyable || {})) {
        if (name === 'cornerRadius' && shapeProperties.radialReach) continue;
        countChannel(channel);
      }
      for (const property of Object.values(
        (layer.shape && layer.shape.properties) || {},
      )) {
        counts.parameters += 1;
        countChannel(property.channel);
      }
      for (const effect of layer.effects || []) {
        counts.effects += 1;
        for (const property of effect.properties || []) {
          counts.parameters += 1;
          countChannel(property.channel);
        }
      }
      counts.keyframes += layer.speedMap
        ? layer.speedMap.keyframes.length
        : 0;
      walk(layer.children);
      if (layer.composition) walk(layer.composition.layers);
    }
  };
  walk(document.layers);
  return counts;
}

const richFixture = `<scene title="Rich &amp; Roundtrip" width="720" height="1280" exportWidth="720" exportHeight="1280" bgcolor="#ff102030" totalTime="8000" fps="30">
  <media uri="amproj:photo.png" type="image/png" filename="photo.png" title="photo.png" duration="27456006" width="100" height="80" orientation="90" />
  <bookmark t="1000" />
  <bookmark t="2500" />
  <audio id="audio1" label="Track" startTime="0" endTime="8000" outTime="8000" src="amproj:track.mp3">
    <gain value="0.8"><kf t="0" v="0.8" /><kf t="1" v="0.2" e="cubicBezier 0.42 0 0.58 1" /></gain>
  </audio>
  <shape id="shape1" label="Box" startTime="0" endTime="8000" fillType="gradient" s=".roundrect" blending="multiply" link="https://example.com" mask="alpha">
    <property name="size" type="vec2" value="100,120" />
    <property name="cornerRadius" type="float" value="12"><kf t="0" v="12" /><kf t="1" v="24" e="elastic 0.5 1 0.5 1" /></property>
    <property name="blendMode" type="float" value="multiply" />
    <gradient type="linear" startColor="#ff000000" endColor="#ffffffff" start="0,0" end="1,1" radius="">
      <stop t="0" color="#ff000000" />
      <stop t="1" color="#ffffffff" />
    </gradient>
    <shadow enabled="true" direction="outside">
      <color value="#80000000" />
      <size value="4"><kf t="0" v="4" /><kf t="1" v="8" /></size>
      <offset value="2,3" />
    </shadow>
    <border direction="inside">
      <color value="#ffffffff" />
      <size value="2"><kf t="0" v="2" /><kf t="0.5" v="3" e="step 4" /></size>
    </border>
    <transform>
      <location value="360,640,0"><kf t="0" v="360,640,0" s="auto" /><kf t="1" v="360,320,0" e="local cubicBezier 0.42 0 0.58 1" /></location>
      <scale value="1,1"><kf t="0" v="1,1" /><kf t="1" v="1.5,1.5" e="reverse elastic 0.5 1 0.5 1" /></scale>
      <rotation value="0"><kf t="0" v="0" /><kf t="1" v="90" e="elasticStep 0.5 1 4" /></rotation>
      <opacity value="1"><kf t="0" v="1" /><kf t="1" v="0.5" e="cyclic 0.5 0 0.5 0 0" /></opacity>
      <pivot value="10,20" />
      <skew value="0.1,0" />
    </transform>
    <effect id="glow" locallyApplied="false">
      <property name="radius" type="float" value="40"><kf t="0" v="40" /><kf t="1" v="80" e="bounce 0.5 1" /></property>
      <property name="color" type="color" value="#ffffaa00"><kf t="0" v="#ffffaa00" /><kf t="1" v="#ff00aaff" e="reverse bounce 0.5 1" /></property>
      <property name="enabled" type="bool" value="true"><kf t="0" v="true" /><kf t="0.5" v="false" /></property>
      <property name="offset" type="vec2" value="1,2" />
    </effect>
    <effect id="unknownthing" hidden="true">
      <property name="customKnob" type="int" value="3" />
    </effect>
  </shape>
  <text id="text1" label="Caption" startTime="1000" endTime="7000" fillType="color" font="Roboto" size="42" align="left" wrapWidth="600" letterSpacing="1.5" lineSpacing="1.2">
    <content>First line &amp; more
Second line</content>
    <fillColor value="#ffffffff"><kf t="0" v="#ffffffff" /><kf t="1" v="#ff000000" e="random 0.5 1" /></fillColor>
    <transform><location value="360,1000,0" /><scale value="1,1" /><rotation value="0" /><opacity value="1" /></transform>
  </text>
  <shape id="clip" label="Clip" startTime="0" endTime="4000" inTime="500" outTime="4500" speed="0.5" fillType="media" fillVideo="amproj:clip.mp4" mediaFillMode="fit" s=".rect">
    <property name="size" type="vec2" value="720,405" />
    <transform><location value="360,640,0" /><scale value="1,1" /><rotation value="0" /><opacity value="1" /></transform>
    <speedMap><kf t="0" v="1" /><kf t="2000" v="0.5" e="cubicBezier 0.42 0 0.58 1" /><kf t="4000" v="2" /></speedMap>
  </shape>
  <group id="group1" label="Group" startTime="0" endTime="8000">
    <transform><location value="0,0,0" /><scale value="1,1" /><rotation value="0" /><opacity value="1" /></transform>
    <shape id="child1" label="Child" startTime="0" endTime="8000" parent="group1" fillType="color" s=".circle">
      <property name="size" type="vec2" value="50,50" />
      <fillColor value="#ff00ff00" />
      <transform><location value="100,100,0" /><scale value="1,1" /><rotation value="0" /><opacity value="1" /></transform>
    </shape>
  </group>
  <embedScene id="comp1" label="Nested" startTime="0" endTime="4000" fillType="intrinsic" mediaFillMode="fill">
    <transform><location value="360,640,0" /><scale value="1,1" /><rotation value="0" /><opacity value="1" /></transform>
    <scene title="Nested" width="360" height="640" bgcolor="#00000000" totalTime="4000" fps="30">
      <shape id="nested1" label="Nested box" startTime="0" endTime="4000" fillType="color" s=".rect">
        <property name="size" type="vec2" value="80,80" />
        <fillColor value="#ff0000ff" />
        <transform><location value="180,320,0" /><scale value="1,1" /><rotation value="0" /><opacity value="1" /></transform>
      </shape>
    </scene>
  </embedScene>
  <camera id="cam1" label="Camera" startTime="0" endTime="8000" type="orthographic">
    <transform><location value="360,640,500" /><scale value="1,1" /><rotation value="0" /><opacity value="1" /></transform>
    <fov value="45" />
    <focus-blur enabled="true"><distance value="400" /><depth-of-field value="80" /><strength value="0.4" /></focus-blur>
    <fog enabled="false"><color value="#ffffffff" /><near-z value="10" /><far-z value="900" /></fog>
  </camera>
  <drawing id="draw1" label="Sketch" startTime="0" endTime="8000">
    <transform><location value="0,0,0" /><scale value="1,1" /><rotation value="0" /><opacity value="1" /></transform>
    <stroke color="#ff000000" width="3" type="pen" points="10,20,0.5;30,40,1" />
  </drawing>
  <shape id="path1" label="Path" startTime="0" endTime="8000" fillType="color" s="vector">
    <path d="M 0 0 H 100 V 100 Q 50 150 0 100 Z" />
    <path-stroke enabled="true" direction="centered" cap="round" end-size="1.5">
      <color value="#ffffffff" /><size value="4" />
    </path-stroke>
    <fillColor value="#ff123456" />
    <transform><location value="360,640,0" /><scale value="1,1" /><rotation value="0" /><opacity value="1" /></transform>
  </shape>
  <nullobj id="null1" label="Null" startTime="0" endTime="8000">
    <shadow direction="outside" />
    <transform><location value="0,0,0" /><scale value="1,1" /><rotation value="0" /><opacity value="1" /></transform>
  </nullobj>
</scene>`;

test('rich preset document roundtrips import, export, import', () => {
  const { first, exported, second } = roundtrip(richFixture);
  assert.deepEqual(normalized(second), normalized(first));
  assert.deepEqual(countDocument(second), countDocument(first));
  assert.equal(exported.stats.layers, countDocument(first).layers);
  assert.equal(exported.stats.effects, countDocument(first).effects);
  assert.equal(exported.stats.keyframes, countDocument(first).keyframes);
  assert.deepEqual(exported.warnings, []);
  assert.match(exported.xml, /^<\?xml version='1\.0' encoding='UTF-8' \?>/);
  assert.match(exported.xml, /<scene /);
});

test('native identifiers map back to preset spellings', () => {
  assert.equal(mapNativeEffectId('motioncraft.effect.halo-glow'), 'com.alightcreative.glow');
  assert.equal(mapNativeEffectId('motioncraft.effect.inner-halo'), 'com.alightcreative.inner-glow');
  assert.equal(
    mapNativeEffectId('motioncraft.effect.colour-difference'),
    'com.alightcreative.blend.diff',
  );
  assert.equal(
    mapNativeEffectId('motioncraft.effect.unknown-thing'),
    'motioncraft.effect.unknown-thing',
  );
  assert.equal(mapNativeShapeId('motioncraft.shape.rectangle'), '.rect');
  assert.equal(
    mapNativeShapeId('motioncraft.shape.speech-callout'),
    '.callout.roundrect',
  );
  assert.equal(
    mapNativeSettingKey('effectPower', 'motioncraft.effect.halo-glow'),
    'strength',
  );
  assert.equal(
    mapNativeSettingKey('blurAmount', 'motioncraft.effect.edge-halo'),
    'strength',
  );
  assert.equal(mapNativeSettingKey('customKnob', 'motioncraft.effect.halo-glow'), 'customKnob');
  assert.equal(mapNativeEasing('bezier 0.42 0 0.58 1'), 'cubicBezier 0.42 0 0.58 1');
  assert.equal(mapNativeEasing('spring-reverse 0.5 1'), 'reverse elastic 0.5 1');
  assert.equal(mapNativeEasing('local reverse cycle 0.5'), 'local reverse cyclic 0.5');
});

test('editor-only fields are reported, not written', () => {
  const { first } = roundtrip(richFixture);
  first.layers[1].editor = {
    ...(first.layers[1].editor || {}),
    freezeFrame: true,
    reversed: true,
  };
  const exported = writeExternalProject(first);
  assert.equal(exported.warnings.length, 2);
  assert.match(exported.warnings[0], /freezeFrame/);
  assert.match(exported.warnings[1], /reversed/);
  const second = importExternalProject(exported.xml, 'roundtrip.xml');
  assert.equal(second.layers.length, first.layers.length);
});

test('colours finer than one byte keep their exact values', () => {
  const { first } = roundtrip(richFixture);
  first.canvas.background = [0.123, 0.456, 0.789, 0.5];
  first.layers[1].shadow.color = [0.1, 0.2, 0.3, 0.5];
  first.layers[1].fill.gradient.startColor = [0.25, 0.5, 0.75, 0.5];
  const exported = writeExternalProject(first);
  const second = importExternalProject(exported.xml, 'roundtrip.xml');
  assert.deepEqual(second.canvas.background, first.canvas.background);
  assert.deepEqual(second.layers[1].shadow.color, first.layers[1].shadow.color);
  assert.deepEqual(
    second.layers[1].fill.gradient.startColor,
    first.layers[1].fill.gradient.startColor,
  );
});

test('export rejects a non-native document', () => {
  assert.throws(
    () => writeExternalProject({ format: 'other', version: 2, layers: [] }),
    /native project document/,
  );
});
