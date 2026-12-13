// Minimal binary glTF (.glb) reader for experimental 3D layers,
// written from the glTF 2.0 container layout. It reads the scene
// graph, triangle primitives, PBR base color factor/texture,
// roughness and metalness. Skins, morph targets, and glTF animations
// are ignored for now; the layer transform animates the whole model.

import {
  identityMat4,
  multiplyMat4,
  transformPoint,
} from './object3d-math.js';

const COMPONENT_READERS = {
  5120: (view, offset) => view.getInt8(offset),
  5121: (view, offset) => view.getUint8(offset),
  5122: (view, offset) => view.getInt16(offset, true),
  5123: (view, offset) => view.getUint16(offset, true),
  5125: (view, offset) => view.getUint32(offset, true),
  5126: (view, offset) => view.getFloat32(offset, true),
};
const COMPONENT_SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function readAccessor(document, binary, accessorIndex) {
  const accessor = document.accessors[accessorIndex];
  if (!accessor) throw new Error('glTF accessor ' + accessorIndex + ' missing');
  const count = accessor.count;
  const components = TYPE_COUNTS[accessor.type] || 1;
  const out = new Float32Array(count * components);
  if (accessor.bufferView === undefined) return out;
  const bufferView = document.bufferViews[accessor.bufferView];
  const reader = COMPONENT_READERS[accessor.componentType];
  const componentSize = COMPONENT_SIZES[accessor.componentType];
  if (!reader || !componentSize) {
    throw new Error('glTF component type ' + accessor.componentType + ' unsupported');
  }
  const view = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  const stride = bufferView.byteStride || componentSize * components;
  const start = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
  const normalizeDivisor = accessor.normalized
    ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[accessor.componentType]
    : 0;
  for (let index = 0; index < count; index += 1) {
    for (let component = 0; component < components; component += 1) {
      let value = reader(view, start + index * stride + component * componentSize);
      if (normalizeDivisor) {
        value = Math.max(-1, value / normalizeDivisor);
      }
      out[index * components + component] = value;
    }
  }
  return out;
}

function readIndices(document, binary, accessorIndex, vertexCount) {
  if (accessorIndex === undefined) {
    const sequential = new Uint32Array(vertexCount);
    for (let index = 0; index < vertexCount; index += 1) sequential[index] = index;
    return sequential;
  }
  const values = readAccessor(document, binary, accessorIndex);
  return Uint32Array.from(values);
}

function trianglesFromMode(indices, mode) {
  if (mode === undefined || mode === 4) return indices;
  const out = [];
  if (mode === 5) {
    for (let index = 0; index + 2 < indices.length; index += 1) {
      if (index % 2 === 0) out.push(indices[index], indices[index + 1], indices[index + 2]);
      else out.push(indices[index + 1], indices[index], indices[index + 2]);
    }
    return new Uint32Array(out);
  }
  if (mode === 6) {
    for (let index = 1; index + 1 < indices.length; index += 1) {
      out.push(indices[0], indices[index], indices[index + 1]);
    }
    return new Uint32Array(out);
  }
  throw new Error('glTF primitive mode ' + mode + ' unsupported (triangles only)');
}

function computeNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  for (let index = 0; index + 2 < indices.length; index += 3) {
    const a = indices[index] * 3;
    const b = indices[index + 1] * 3;
    const c = indices[index + 2] * 3;
    const abx = positions[b] - positions[a];
    const aby = positions[b + 1] - positions[a + 1];
    const abz = positions[b + 2] - positions[a + 2];
    const acx = positions[c] - positions[a];
    const acy = positions[c + 1] - positions[a + 1];
    const acz = positions[c + 2] - positions[a + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    for (const vertex of [a, b, c]) {
      normals[vertex] += nx;
      normals[vertex + 1] += ny;
      normals[vertex + 2] += nz;
    }
  }
  for (let index = 0; index < normals.length; index += 3) {
    const length = Math.hypot(normals[index], normals[index + 1], normals[index + 2]) || 1;
    normals[index] /= length;
    normals[index + 1] /= length;
    normals[index + 2] /= length;
  }
  return normals;
}

function nodeLocalMatrix(node) {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) {
    return new Float32Array(node.matrix);
  }
  const translation = node.translation || [0, 0, 0];
  const scale = node.scale || [1, 1, 1];
  const rotation = node.rotation || [0, 0, 0, 1];
  const [x, y, z, w] = rotation;
  const out = new Float32Array(16);
  out[0] = (1 - 2 * (y * y + z * z)) * scale[0];
  out[1] = 2 * (x * y + z * w) * scale[0];
  out[2] = 2 * (x * z - y * w) * scale[0];
  out[4] = 2 * (x * y - z * w) * scale[1];
  out[5] = (1 - 2 * (x * x + z * z)) * scale[1];
  out[6] = 2 * (y * z + x * w) * scale[1];
  out[8] = 2 * (x * z + y * w) * scale[2];
  out[9] = 2 * (y * z - x * w) * scale[2];
  out[10] = (1 - 2 * (x * x + y * y)) * scale[2];
  out[12] = translation[0];
  out[13] = translation[1];
  out[14] = translation[2];
  out[15] = 1;
  return out;
}

export function parseGlb(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  if (arrayBuffer.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) {
    throw new Error('Not a binary glTF (.glb) file');
  }
  const version = view.getUint32(4, true);
  if (version !== 2) throw new Error('glTF version ' + version + ' unsupported (need 2)');
  let offset = 12;
  let document = null;
  let binary = new Uint8Array(0);
  while (offset + 8 <= arrayBuffer.byteLength) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const chunkStart = offset + 8;
    if (chunkType === 0x4e4f534a) {
      const text = new TextDecoder().decode(
        new Uint8Array(arrayBuffer, chunkStart, chunkLength),
      );
      document = JSON.parse(text);
    } else if (chunkType === 0x004e4942) {
      binary = new Uint8Array(arrayBuffer, chunkStart, chunkLength);
    }
    offset = chunkStart + chunkLength;
  }
  if (!document) throw new Error('glTF JSON chunk missing');

  const images = (document.images || []).map((image) => {
    if (image.bufferView === undefined) return null;
    const bufferView = document.bufferViews[image.bufferView];
    const start = bufferView.byteOffset || 0;
    return {
      mimeType: image.mimeType || 'image/png',
      bytes: binary.slice(start, start + bufferView.byteLength),
    };
  });

  const materialOf = (materialIndex) => {
    const material = (document.materials || [])[materialIndex] || {};
    const pbr = material.pbrMetallicRoughness || {};
    let mapImageIndex = -1;
    if (pbr.baseColorTexture && document.textures) {
      const texture = document.textures[pbr.baseColorTexture.index];
      if (texture && texture.source !== undefined) mapImageIndex = texture.source;
    }
    return {
      color: Array.isArray(pbr.baseColorFactor)
        ? pbr.baseColorFactor.slice(0, 4)
        : [1, 1, 1, 1],
      roughness: pbr.roughnessFactor === undefined ? 1 : pbr.roughnessFactor,
      metalness: pbr.metallicFactor === undefined ? 1 : pbr.metallicFactor,
      mapImageIndex,
      doubleSided: Boolean(material.doubleSided),
    };
  };

  const meshes = [];
  const warnings = [];
  if (document.skins && document.skins.length) {
    warnings.push('skins ignored (bind pose rendered)');
  }
  if (document.animations && document.animations.length) {
    warnings.push('glTF animations ignored (layer transform animates the model)');
  }

  const sceneIndex = document.scene || 0;
  const scene = (document.scenes || [])[sceneIndex] || { nodes: [] };
  const visitNode = (nodeIndex, parentMatrix) => {
    const node = document.nodes[nodeIndex];
    if (!node) return;
    const world = new Float32Array(16);
    multiplyMat4(world, parentMatrix, nodeLocalMatrix(node));
    if (node.mesh !== undefined) {
      const mesh = document.meshes[node.mesh];
      for (const primitive of mesh.primitives || []) {
        const attributes = primitive.attributes || {};
        if (attributes.POSITION === undefined) continue;
        const positions = readAccessor(document, binary, attributes.POSITION);
        const vertexCount = positions.length / 3;
        const indices = trianglesFromMode(
          readIndices(document, binary, primitive.indices, vertexCount),
          primitive.mode,
        );
        const normals = attributes.NORMAL !== undefined
          ? readAccessor(document, binary, attributes.NORMAL)
          : computeNormals(positions, indices);
        const uvs = attributes.TEXCOORD_0 !== undefined
          ? readAccessor(document, binary, attributes.TEXCOORD_0)
          : new Float32Array(vertexCount * 2);
        let colors = null;
        if (attributes.COLOR_0 !== undefined) {
          const raw = readAccessor(document, binary, attributes.COLOR_0);
          const components = raw.length / vertexCount;
          colors = new Float32Array(vertexCount * 4);
          for (let index = 0; index < vertexCount; index += 1) {
            colors[index * 4] = raw[index * components];
            colors[index * 4 + 1] = raw[index * components + 1];
            colors[index * 4 + 2] = raw[index * components + 2];
            colors[index * 4 + 3] = components > 3 ? raw[index * components + 3] : 1;
          }
        }
        meshes.push({
          geometry: { positions, normals, uvs, colors, indices },
          material: materialOf(primitive.material),
          nodeMatrix: world,
        });
      }
    }
    for (const child of node.children || []) visitNode(child, world);
  };
  const rootMatrix = identityMat4(new Float32Array(16));
  for (const nodeIndex of scene.nodes || []) visitNode(nodeIndex, rootMatrix);
  if (!meshes.length) throw new Error('glTF scene has no triangle meshes');

  // Bounds in glTF space (y up); the renderer flips y into scene space.
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const mesh of meshes) {
    const positions = mesh.geometry.positions;
    const step = Math.max(1, Math.floor(positions.length / 3 / 20000));
    for (let index = 0; index < positions.length; index += step * 3) {
      const point = transformPoint(mesh.nodeMatrix, [
        positions[index], positions[index + 1], positions[index + 2],
      ]);
      for (let axis = 0; axis < 3; axis += 1) {
        if (point[axis] < min[axis]) min[axis] = point[axis];
        if (point[axis] > max[axis]) max[axis] = point[axis];
      }
    }
  }
  const center = min.map((value, axis) => (value + max[axis]) / 2);
  const size = min.map((value, axis) => Math.max(0.0001, max[axis] - value));

  return {
    meshes,
    images,
    bounds: { min, max, center, size },
    warnings,
    triangleCount: meshes.reduce(
      (sum, mesh) => sum + mesh.geometry.indices.length / 3, 0,
    ),
  };
}

// Fit matrix: center the model on the layer origin and scale its
// largest axis to the layer's largest dimension, flipping glTF y-up
// into scene y-down. Per-axis layer dimensions then stretch from
// there through the model matrix the renderer composes.
export function glbFitMatrix(model, dimensions) {
  const largest = Math.max(model.bounds.size[0], model.bounds.size[1], model.bounds.size[2]);
  const target = Math.max(dimensions[0], dimensions[1], dimensions[2]);
  const scale = target / largest;
  const flip = new Float32Array([
    scale, 0, 0, 0,
    0, -scale, 0, 0,
    0, 0, scale, 0,
    -model.bounds.center[0] * scale,
    model.bounds.center[1] * scale,
    -model.bounds.center[2] * scale,
    1,
  ]);
  return flip;
}
