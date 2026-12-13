const GRADIENT_DIRECTIONS = new Float32Array([
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]
].flat());

const PERMUTATION_SEED = [
  151, 160, 137, 91, 90, 15, 131, 13, 201, 95, 96, 53, 194, 233, 7, 225,
  140, 36, 103, 30, 69, 142, 8, 99, 37, 240, 21, 10, 23, 190, 6, 148,
  247, 120, 234, 75, 0, 26, 197, 62, 94, 252, 219, 203, 117, 35, 11, 32,
  57, 177, 33, 88, 237, 149, 56, 87, 174, 20, 125, 136, 171, 168, 68, 175,
  74, 165, 71, 134, 139, 48, 27, 166, 77, 146, 158, 231, 83, 111, 229, 122,
  60, 211, 133, 230, 220, 105, 92, 41, 55, 46, 245, 40, 244, 102, 143, 54,
  65, 25, 63, 161, 1, 216, 80, 73, 209, 76, 132, 187, 208, 89, 18, 169,
  200, 196, 135, 130, 116, 188, 159, 86, 164, 100, 109, 198, 173, 186, 3, 64,
  52, 217, 226, 250, 124, 123, 5, 202, 38, 147, 118, 126, 255, 82, 85, 212,
  207, 206, 59, 227, 47, 16, 58, 17, 182, 189, 28, 42, 223, 183, 170, 213,
  119, 248, 152, 2, 44, 154, 163, 70, 221, 153, 101, 155, 167, 43, 172, 9,
  129, 22, 39, 253, 19, 98, 108, 110, 79, 113, 224, 232, 178, 185, 112, 104,
  218, 246, 97, 228, 251, 34, 242, 193, 238, 210, 144, 12, 191, 179, 162, 241,
  81, 51, 145, 235, 249, 14, 239, 107, 49, 192, 214, 31, 181, 199, 106, 157,
  184, 84, 204, 176, 115, 121, 50, 45, 127, 4, 150, 254, 138, 236, 205, 93,
  222, 114, 67, 29, 24, 72, 243, 141, 128, 195, 78, 66, 215, 61, 156, 180
];

const PERMUTATION = new Uint8Array(512);
PERMUTATION.set(PERMUTATION_SEED, 0);
PERMUTATION.set(PERMUTATION_SEED, 256);

function triangleWave(phase) {
  const fraction = phase - Math.floor(phase);
  return 4 * Math.abs(fraction - 0.5) - 1;
}

function cornerContribution(gradientIndex, delta) {
  const [dx, dy, dz] = delta;
  let falloff = 0.6 - dx * dx - dy * dy - dz * dz;
  if (falloff < 0) return 0;
  falloff *= falloff;
  const base = gradientIndex * 3;
  const dot = GRADIENT_DIRECTIONS[base] * dx
    + GRADIENT_DIRECTIONS[base + 1] * dy
    + GRADIENT_DIRECTIONS[base + 2] * dz;
  return falloff * falloff * dot;
}

const SKEW_2D = (Math.sqrt(3) - 1) / 2;
const UNSKEW_2D = (3 - Math.sqrt(3)) / 6;

function simplexNoise2D(rawX, rawY) {
  const x = Number(rawX) || 0;
  const y = Number(rawY) || 0;
  const skew = (x + y) * SKEW_2D;
  const cellX = Math.floor(x + skew);
  const cellY = Math.floor(y + skew);
  const unskew = (cellX + cellY) * UNSKEW_2D;
  const localX = x - (cellX - unskew);
  const localY = y - (cellY - unskew);
  const stepX = localX > localY ? 1 : 0;
  const stepY = localX > localY ? 0 : 1;
  const corners = [
    [0, 0, localX, localY],
    [stepX, stepY, localX - stepX + UNSKEW_2D, localY - stepY + UNSKEW_2D],
    [1, 1, localX - 1 + 2 * UNSKEW_2D, localY - 1 + 2 * UNSKEW_2D]
  ];
  const wrappedX = cellX & 255;
  const wrappedY = cellY & 255;
  let total = 0;
  for (const [offsetX, offsetY, deltaX, deltaY] of corners) {
    let falloff = 0.5 - deltaX * deltaX - deltaY * deltaY;
    if (falloff < 0) continue;
    const gradientIndex = PERMUTATION[
      wrappedX + offsetX + PERMUTATION[wrappedY + offsetY]
    ] % 12;
    const base = gradientIndex * 3;
    falloff *= falloff;
    total += falloff * falloff * (
      GRADIENT_DIRECTIONS[base] * deltaX
      + GRADIENT_DIRECTIONS[base + 1] * deltaY
    );
  }
  return 70 * total;
}

function simplexNoise3D(rawX, rawY, rawZ) {
  const point = [
    Number(rawX) || 0,
    Number(rawY) || 0,
    (rawZ === undefined ? 0 : Number(rawZ)) || 0
  ];
  const skew = (point[0] + point[1] + point[2]) / 3;
  const cell = point.map((coordinate) => Math.floor(coordinate + skew));
  const unskew = (cell[0] + cell[1] + cell[2]) / 6;
  const local = point.map((coordinate, axis) => coordinate - (cell[axis] - unskew));

  const axisOrder = [0, 1, 2].sort((left, right) => local[right] - local[left]);
  const firstStep = [0, 0, 0];
  firstStep[axisOrder[0]] = 1;
  const secondStep = [...firstStep];
  secondStep[axisOrder[1]] = 1;
  const cornerOffsets = [[0, 0, 0], firstStep, secondStep, [1, 1, 1]];
  const wrappedCell = cell.map((coordinate) => coordinate & 255);

  let total = 0;
  cornerOffsets.forEach((offset, cornerIndex) => {
    const delta = local.map(
      (coordinate, axis) => coordinate - offset[axis] + cornerIndex / 6
    );
    const hash = PERMUTATION[
      wrappedCell[0] + offset[0]
      + PERMUTATION[
        wrappedCell[1] + offset[1]
        + PERMUTATION[wrappedCell[2] + offset[2]]
      ]
    ] % 12;
    total += cornerContribution(hash, delta);
  });
  return 32 * total;
}

// Two arguments select the 2D field and three select the 3D field,
// matching the host script API arity. Treating a 2D call as 3D with
// z = 0 gives a different pattern for the same seed.
function simplexNoise(rawX, rawY, rawZ) {
  return rawZ === undefined
    ? simplexNoise2D(rawX, rawY)
    : simplexNoise3D(rawX, rawY, rawZ);
}

export { triangleWave, simplexNoise, simplexNoise2D, simplexNoise3D };
