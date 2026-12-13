import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createRuntimeLayer,
  createRuntimeScene,
  sceneToNativeProject,
  sceneFromNativeProject,
} from '../src/core/native/native-project.js';
import { parseGlb } from '../../effects/src/webgl/object3d/object3d-glb.js';
import {
  composeMat4,
  multiplyMat4,
  transformPoint,
  invertMat4,
  perspectiveMat4,
} from '../../effects/src/webgl/object3d/object3d-math.js';

const channel = (value, keyframes = []) => ({ value, keyframes });

test('object3d and light layers roundtrip with per-axis channels', () => {
  const scene = createRuntimeScene({
    title: '3D test',
    width: 1080,
    height: 1920,
    durationMs: 5000,
    layers: [
      createRuntimeLayer({
        tag: 'camera',
        id: 'camera1',
        label: 'Camera',
        startMs: 0,
        endMs: 5000,
        fov: 60,
        transform: {
          location: channel([540, 960, 1663]),
          scale: channel([1, 1]),
          rotation: channel([0]),
          rotationX: channel([0], [{ timeSec: 1, value: [10], easing: null }]),
          rotationY: channel([-15]),
          opacity: channel([1]),
        },
      }),
      createRuntimeLayer({
        tag: 'light',
        id: 'light1',
        label: 'Light',
        startMs: 0,
        endMs: 5000,
        parentId: 'box1',
        light: { kind: 'point', intensity: 2.2, range: 0 },
        transform: {
          location: channel([270, 480, 998]),
          scale: channel([1, 1]),
          rotation: channel([0]),
          opacity: channel([1]),
        },
      }),
      createRuntimeLayer({
        tag: 'object3d',
        id: 'box1',
        label: '3D Box',
        startMs: 0,
        endMs: 5000,
        fillColor: [0.25, 0.55, 1, 1],
        object3d: {
          primitive: 'box',
          dimensions: [378, 378, 378],
          roughness: 0.55,
          metalness: 0.05,
          modelUri: '',
          modelName: '',
        },
        transform: {
          location: channel([540, 960, 0], [
            { timeSec: 0, value: [540, 960, 0], easing: null },
            { timeSec: 2, value: [540, 960, 300], easing: 'linear' },
          ]),
          scale: channel([1, 1]),
          scaleZ: channel([1], [{ timeSec: 2, value: [1.5], easing: null }]),
          rotation: channel([0]),
          rotationX: channel([-18], [{ timeSec: 2, value: [162], easing: null }]),
          rotationY: channel([28], [{ timeSec: 2, value: [388], easing: null }]),
          opacity: channel([1]),
        },
      }),
    ],
  });

  const document = sceneToNativeProject(scene);
  const kinds = document.layers.map((layer) => layer.kind);
  assert.deepEqual(kinds, ['camera', 'light', 'object3d']);
  assert.equal(document.layers[2].object3d.primitive, 'box');
  assert.deepEqual(document.layers[1].light, {
    kind: 'point', intensity: 2.2, range: 0,
  });
  assert.equal(document.layers[2].transform.rotationY.keyframes[0].value[0], 388);
  assert.equal(document.layers[2].transform.scaleZ.keyframes[0].value[0], 1.5);

  const reopened = sceneFromNativeProject(JSON.parse(JSON.stringify(document)));
  const box = reopened.layers.find((layer) => layer.tag === 'object3d');
  assert.equal(box.object3d.dimensions[0], 378);
  assert.equal(box.transform.rotationX.keyframes[0].value[0], 162);
  const light = reopened.layers.find((layer) => layer.tag === 'light');
  assert.equal(light.light.intensity, 2.2);
  assert.equal(light.parentLayer, box);
  const camera = reopened.layers.find((layer) => layer.tag === 'camera');
  assert.equal(camera.transform.rotationY.value[0], -15);

  const again = sceneToNativeProject(reopened);
  assert.deepEqual(
    JSON.parse(JSON.stringify(again)),
    JSON.parse(JSON.stringify(document)),
  );
});

test('parent matrix composes through the chain', () => {
  const parent = composeMat4(new Float32Array(16), [100, 0, 0], [0, 90, 0], [1, 1, 1]);
  const child = composeMat4(new Float32Array(16), [10, 0, 0], [0, 0, 0], [1, 1, 1]);
  const world = multiplyMat4(new Float32Array(16), parent, child);
  const point = transformPoint(world, [0, 0, 0]);
  assert.ok(Math.abs(point[0] - 100) < 0.001);
  assert.ok(Math.abs(point[2] + 10) < 0.001);
});

test('camera inverse and projection place the scene center in frame', () => {
  const camera = composeMat4(
    new Float32Array(16), [360, 640, 1108], [0, -5, 0], [1, 1, 1],
  );
  const view = new Float32Array(16);
  assert.equal(invertMat4(view, camera), true);
  const product = multiplyMat4(new Float32Array(16), camera, view);
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  product.forEach((value, index) => {
    assert.ok(Math.abs(value - identity[index]) < 0.001,
      'product[' + index + '] = ' + value);
  });
  const projection = perspectiveMat4(
    new Float32Array(16), 60, 270 / 480, 11, 30000,
  );
  const viewProjection = multiplyMat4(
    new Float32Array(16), projection, view,
  );
  const center = [360, 640, 0];
  const clip = [0, 1, 2, 3].map((row) => (
    viewProjection[row] * center[0]
    + viewProjection[4 + row] * center[1]
    + viewProjection[8 + row] * center[2]
    + viewProjection[12 + row]
  ));
  assert.ok(clip[3] > 1000, 'clip w = ' + clip[3]);
  assert.ok(Math.abs(clip[0] / clip[3]) < 0.4);
  assert.ok(Math.abs(clip[1] / clip[3]) < 0.2);
  assert.ok(clip[2] / clip[3] > -1 && clip[2] / clip[3] < 1);
});

function syntheticGlb() {
  const positions = new Float32Array([
    -0.5, -0.5, 0, 0.5, -0.5, 0, 0, 0.5, 0,
  ]);
  const indices = new Uint16Array([0, 1, 2]);
  const binary = new Uint8Array(positions.byteLength + indices.byteLength + 2);
  binary.set(new Uint8Array(positions.buffer), 0);
  binary.set(new Uint8Array(indices.buffer), positions.byteLength);
  const document = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, translation: [1, 2, 3] }],
    meshes: [{
      primitives: [{
        attributes: { POSITION: 0 },
        indices: 1,
        material: 0,
      }],
    }],
    materials: [{
      pbrMetallicRoughness: {
        baseColorFactor: [1, 0, 0, 1],
        roughnessFactor: 0.4,
        metallicFactor: 0.1,
      },
    }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      {
        buffer: 0,
        byteOffset: positions.byteLength,
        byteLength: indices.byteLength,
      },
    ],
    buffers: [{ byteLength: binary.byteLength }],
  };
  const json = new TextEncoder().encode(JSON.stringify(document));
  const paddedJson = Math.ceil(json.byteLength / 4) * 4;
  const paddedBinary = Math.ceil(binary.byteLength / 4) * 4;
  const total = 12 + 8 + paddedJson + 8 + paddedBinary;
  const buffer = new ArrayBuffer(total);
  const view = new DataView(buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, paddedJson, true);
  view.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(buffer, 20, json.byteLength).set(json);
  new Uint8Array(buffer, 20 + json.byteLength, paddedJson - json.byteLength)
    .fill(0x20);
  const binaryStart = 20 + paddedJson;
  view.setUint32(binaryStart, paddedBinary, true);
  view.setUint32(binaryStart + 4, 0x004e4942, true);
  new Uint8Array(buffer, binaryStart + 8, binary.byteLength).set(binary);
  return buffer;
}

test('synthetic GLB parses mesh, material, and node transform', () => {
  const model = parseGlb(syntheticGlb());
  assert.equal(model.meshes.length, 1);
  assert.equal(model.triangleCount, 1);
  assert.deepEqual(model.meshes[0].material.color, [1, 0, 0, 1]);
  assert.equal(model.meshes[0].material.roughness, 0.4);
  assert.equal(model.bounds.center[0], 1);
  assert.equal(model.bounds.center[1], 2);
  assert.throws(() => parseGlb(new ArrayBuffer(24)), /Not a binary glTF/);
});
