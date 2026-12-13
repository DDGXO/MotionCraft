// Primitive geometry for experimental 3D layers. Each mesh is
// { positions, normals, uvs, colors, indices } with typed arrays;
// colors may be null. Primitives are unit sized and centered on the
// origin; the layer dimensions scale them in scene units.

function boxGeometry() {
  // One quad per face so normals stay flat. y grows down in world
  // space, so the "top" face points along -y.
  const faces = [
    { normal: [0, 0, 1], corners: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
    { normal: [0, 0, -1], corners: [[0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5]] },
    { normal: [1, 0, 0], corners: [[0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5]] },
    { normal: [-1, 0, 0], corners: [[-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [-0.5, -0.5, 0.5], [-0.5, -0.5, -0.5]] },
    { normal: [0, -1, 0], corners: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5]] },
    { normal: [0, 1, 0], corners: [[-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
  ];
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  faces.forEach((face, faceIndex) => {
    const base = faceIndex * 4;
    face.corners.forEach((corner, cornerIndex) => {
      positions.push(corner[0], corner[1], corner[2]);
      normals.push(face.normal[0], face.normal[1], face.normal[2]);
      uvs.push(cornerIndex === 1 || cornerIndex === 2 ? 1 : 0,
        cornerIndex >= 2 ? 1 : 0);
    });
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    colors: null,
    indices: new Uint32Array(indices),
  };
}

function sphereGeometry(widthSegments = 32, heightSegments = 20) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let yIndex = 0; yIndex <= heightSegments; yIndex += 1) {
    const v = yIndex / heightSegments;
    const phi = v * Math.PI;
    for (let xIndex = 0; xIndex <= widthSegments; xIndex += 1) {
      const u = xIndex / widthSegments;
      const theta = u * Math.PI * 2;
      const x = -0.5 * Math.cos(theta) * Math.sin(phi);
      const y = -0.5 * Math.cos(phi);
      const z = 0.5 * Math.sin(theta) * Math.sin(phi);
      positions.push(x, y, z);
      const length = Math.hypot(x, y, z) || 1;
      normals.push(x / length, y / length, z / length);
      uvs.push(u, 1 - v);
    }
  }
  for (let yIndex = 0; yIndex < heightSegments; yIndex += 1) {
    for (let xIndex = 0; xIndex < widthSegments; xIndex += 1) {
      const a = yIndex * (widthSegments + 1) + xIndex;
      const b = a + widthSegments + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    colors: null,
    indices: new Uint32Array(indices),
  };
}

function planeGeometry() {
  return {
    positions: new Float32Array([
      -0.5, 0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 0, -0.5, -0.5, 0,
    ]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    colors: null,
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  };
}

const PRIMITIVES = {
  box: boxGeometry,
  sphere: sphereGeometry,
  plane: planeGeometry,
};

export const PRIMITIVE_NAMES = Object.keys(PRIMITIVES);

const primitiveCache = new Map();

export function primitiveGeometry(name) {
  const key = PRIMITIVES[name] ? name : 'box';
  if (!primitiveCache.has(key)) primitiveCache.set(key, PRIMITIVES[key]());
  return primitiveCache.get(key);
}
