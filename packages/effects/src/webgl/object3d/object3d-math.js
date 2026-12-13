// Column-major 4x4 matrix helpers for the experimental 3D layers.
//
// World space follows the 2D scene: x grows right, y grows down, and
// z grows toward the viewer. A camera layer sits at positive z and
// looks along -z, matching the depth scaling the 2.5D camera already
// applies to flat layers (a larger layer z reads as closer). The
// projection flips y so that world y-down lands correctly in clip
// space; everything else is the standard perspective/orthographic
// mapping with the camera looking down -z.

export function identityMat4(out) {
  out.fill(0);
  out[0] = 1;
  out[5] = 1;
  out[10] = 1;
  out[15] = 1;
  return out;
}

export function multiplyMat4(out, a, b) {
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) {
        sum += a[k * 4 + row] * b[column * 4 + k];
      }
      result[column * 4 + row] = sum;
    }
  }
  out.set(result);
  return out;
}

const DEG = Math.PI / 180;

// Local transform of one layer: T * Rz * Ry * Rx * S. Rotation is in
// degrees, one channel per axis (rotationX, rotationY, and the
// existing 2D rotation channel as z).
export function composeMat4(out, location, rotationDeg, scale) {
  const cx = Math.cos(rotationDeg[0] * DEG);
  const sx = Math.sin(rotationDeg[0] * DEG);
  const cy = Math.cos(rotationDeg[1] * DEG);
  const sy = Math.sin(rotationDeg[1] * DEG);
  const cz = Math.cos(rotationDeg[2] * DEG);
  const sz = Math.sin(rotationDeg[2] * DEG);
  const rx = new Float32Array([1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1]);
  const ry = new Float32Array([cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1]);
  const rz = new Float32Array([cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  identityMat4(out);
  multiplyMat4(out, rz, ry);
  multiplyMat4(out, out, rx);
  out[0] *= scale[0];
  out[1] *= scale[0];
  out[2] *= scale[0];
  out[4] *= scale[1];
  out[5] *= scale[1];
  out[6] *= scale[1];
  out[8] *= scale[2];
  out[9] *= scale[2];
  out[10] *= scale[2];
  out[12] = location[0];
  out[13] = location[1];
  out[14] = location[2];
  return out;
}

// General 4x4 inverse by Gauss-Jordan elimination with partial
// pivoting. Returns false for a singular matrix.
export function invertMat4(out, m) {
  // Augmented matrix in row-major scratch: [m | identity].
  const rows = [];
  for (let row = 0; row < 4; row += 1) {
    const line = [];
    for (let column = 0; column < 4; column += 1) {
      line.push(m[column * 4 + row]);
    }
    for (let column = 0; column < 4; column += 1) {
      line.push(column === row ? 1 : 0);
    }
    rows.push(line);
  }
  for (let column = 0; column < 4; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < 4; row += 1) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) {
        pivot = row;
      }
    }
    if (Math.abs(rows[pivot][column]) < 1e-12) return false;
    if (pivot !== column) {
      const swap = rows[column];
      rows[column] = rows[pivot];
      rows[pivot] = swap;
    }
    const divisor = rows[column][column];
    for (let index = 0; index < 8; index += 1) {
      rows[column][index] /= divisor;
    }
    for (let row = 0; row < 4; row += 1) {
      if (row === column) continue;
      const factor = rows[row][column];
      if (!factor) continue;
      for (let index = 0; index < 8; index += 1) {
        rows[row][index] -= factor * rows[column][index];
      }
    }
  }
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      out[column * 4 + row] = rows[row][column + 4];
    }
  }
  return true;
}

export function perspectiveMat4(out, fovDeg, aspect, near, far) {
  const focal = 1 / Math.tan((fovDeg * DEG) / 2);
  out.fill(0);
  out[0] = focal / Math.max(0.0001, aspect);
  // Negated: world y grows down, clip y grows up.
  out[5] = -focal;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function orthographicMat4(out, halfWidth, halfHeight, near, far) {
  out.fill(0);
  out[0] = 1 / Math.max(0.0001, halfWidth);
  out[5] = -1 / Math.max(0.0001, halfHeight);
  out[10] = -2 / (far - near);
  out[14] = -(far + near) / (far - near);
  out[15] = 1;
  return out;
}

export function transformPoint(m, point) {
  const [x, y, z] = point;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

export function transformDirection(m, direction) {
  const [x, y, z] = direction;
  const result = [
    m[0] * x + m[4] * y + m[8] * z,
    m[1] * x + m[5] * y + m[9] * z,
    m[2] * x + m[6] * y + m[10] * z,
  ];
  const length = Math.hypot(result[0], result[1], result[2]) || 1;
  return [result[0] / length, result[1] / length, result[2] / length];
}

// Normal matrix: inverse transpose of the upper 3x3, as a mat3.
export function normalMat3(out, m) {
  const inverse = new Float32Array(16);
  if (!invertMat4(inverse, m)) {
    out.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    return out;
  }
  out[0] = inverse[0]; out[1] = inverse[4]; out[2] = inverse[8];
  out[3] = inverse[1]; out[4] = inverse[5]; out[5] = inverse[9];
  out[6] = inverse[2]; out[7] = inverse[6]; out[8] = inverse[10];
  return out;
}
