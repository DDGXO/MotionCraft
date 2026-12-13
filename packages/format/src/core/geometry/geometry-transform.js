function readFixedNumbers(raw, count) {
  const pieces = String(raw).split(',');
  const numbers = new Array(count);
  for (let index = 0; index < count; index += 1) {
    const parsed = index < pieces.length ? parseFloat(pieces[index].trim()) : NaN;
    numbers[index] = Number.isFinite(parsed) ? parsed : 0;
  }
  return numbers;
}

const identity3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const identity4 = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1
]);
const unitScale = [1, 1];
const firstColorAttachment = [36064];
const identityAffine = new Float64Array([1, 0, 0, 1, 0, 0]);
const affineScratchA = new Float64Array(6);
const affineScratchB = new Float64Array(6);

function defaultLayerSizeScale() {
  return 2;
}

function composeAffine(destination, left, right) {
  const a = left[0] * right[0] + left[2] * right[1];
  const b = left[1] * right[0] + left[3] * right[1];
  const c = left[0] * right[2] + left[2] * right[3];
  const d = left[1] * right[2] + left[3] * right[3];
  const e = left[0] * right[4] + left[2] * right[5] + left[4];
  const f = left[1] * right[4] + left[3] * right[5] + left[5];
  destination[0] = a;
  destination[1] = b;
  destination[2] = c;
  destination[3] = d;
  destination[4] = e;
  destination[5] = f;
}

function textureBudgetBytes() {
  let megabytes = 192;
  try {
    const deviceMemory = Number(globalThis.navigator && globalThis.navigator.deviceMemory);
    if (Number.isFinite(deviceMemory) && deviceMemory > 0) {
      if (deviceMemory <= 2) megabytes = 128;
      else if (deviceMemory <= 4) megabytes = 192;
      else megabytes = 256;
    }
  } catch {}
  return megabytes * 1048576;
}

function transformedBounds(matrix, width, height, canvasWidth, canvasHeight, overdrawRatio = 0, padX = 0, padY = 0) {
  const ratio = Math.max(0, Number.isFinite(overdrawRatio) ? overdrawRatio : 0);
  const halfWidth = (width * (1 + ratio * 2)) / 2;
  const halfHeight = (height * (1 + ratio * 2)) / 2;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const [signX, signY] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const localX = signX * halfWidth;
    const localY = signY * halfHeight;
    const x = matrix[0] * localX + matrix[2] * localY + matrix[4];
    const y = matrix[1] * localX + matrix[3] * localY + matrix[5];
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  left = Math.max(Math.floor(left), Math.floor(-padX));
  top = Math.max(Math.floor(top), Math.floor(-padY));
  right = Math.min(Math.ceil(right), Math.ceil(canvasWidth + padX));
  bottom = Math.min(Math.ceil(bottom), Math.ceil(canvasHeight + padY));
  const empty = !(right > left && bottom > top);
  if (empty) {
    right = left + 1;
    bottom = top + 1;
  }
  return {
    x: left,
    y: top,
    w: right - left,
    h: bottom - top,
    empty,
    origin: [left / canvasWidth, (canvasHeight - bottom) / canvasHeight],
    size: [(right - left) / canvasWidth, (bottom - top) / canvasHeight]
  };
}

function fillLayerScreenSpace(target, matrix, width, height, canvasWidth, canvasHeight) {
  const [a, b, c, d, translateX, translateY] = matrix;
  const row0 = [
    (a * width) / canvasWidth,
    (-c * height) / canvasWidth,
    0,
    ((-a * width) / 2 + (c * height) / 2 + translateX) / canvasWidth
  ];
  const row1 = [
    (-b * width) / canvasHeight,
    (d * height) / canvasHeight,
    0,
    1 - ((-b * width) / 2 + (d * height) / 2 + translateY) / canvasHeight
  ];
  const screenValues = [...row0, ...row1, 0, 0, 1, 0, 0, 0, 0, 1];
  for (let index = 0; index < 16; index += 1) target.toScreen[index] = screenValues[index];

  let determinant = row0[0] * row1[1] - row0[1] * row1[0];
  if (Math.abs(determinant) < 1e-12) determinant = determinant < 0 ? -1e-12 : 1e-12;
  const inverse00 = row1[1] / determinant;
  const inverse10 = -row1[0] / determinant;
  const inverse01 = -row0[1] / determinant;
  const inverse11 = row0[0] / determinant;
  const layerValues = [
    inverse00,
    inverse01,
    0,
    -(inverse00 * row0[3] + inverse01 * row1[3]),
    inverse10,
    inverse11,
    0,
    -(inverse10 * row0[3] + inverse11 * row1[3]),
    0, 0, 1, 0,
    0, 0, 0, 1
  ];
  for (let index = 0; index < 16; index += 1) target.toLayer[index] = layerValues[index];

  target.sizePx[0] = width * Math.hypot(a, b);
  target.sizePx[1] = height * Math.hypot(c, d);
  target.sizeNorm[0] = Math.hypot(row0[0], row1[0]);
  target.sizeNorm[1] = Math.hypot(row0[1], row1[1]);
  target.centerPx[0] = translateX;
  target.centerPx[1] = translateY;
  target.centerNorm[0] = translateX / canvasWidth;
  target.centerNorm[1] = 1 - translateY / canvasHeight;
  target.valid = true;
}

function bucketedBounds(bounds, bucketSize, canvasWidth, canvasHeight, padX, padY) {
  if (!bucketSize || bounds.empty) return bounds;
  const limitRight = Math.ceil(canvasWidth + padX);
  const limitBottom = Math.ceil(canvasHeight + padY);
  const currentRight = bounds.x + bounds.w;
  const currentBottom = bounds.y + bounds.h;
  const grownRight = Math.max(
    currentRight,
    Math.min(bounds.x + Math.ceil(bounds.w / bucketSize) * bucketSize, limitRight)
  );
  const grownBottom = Math.max(
    currentBottom,
    Math.min(bounds.y + Math.ceil(bounds.h / bucketSize) * bucketSize, limitBottom)
  );
  bounds.w = grownRight - bounds.x;
  bounds.h = grownBottom - bounds.y;
  bounds.origin[0] = bounds.x / canvasWidth;
  bounds.origin[1] = (canvasHeight - grownBottom) / canvasHeight;
  bounds.size[0] = bounds.w / canvasWidth;
  bounds.size[1] = bounds.h / canvasHeight;
  return bounds;
}

export {
  readFixedNumbers,
  identity3,
  identity4,
  unitScale,
  firstColorAttachment,
  identityAffine,
  affineScratchA,
  affineScratchB,
  defaultLayerSizeScale,
  composeAffine,
  textureBudgetBytes,
  transformedBounds,
  fillLayerScreenSpace,
  bucketedBounds
};
