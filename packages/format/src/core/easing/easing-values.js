const componentCounts = { vec2: 2, vec3: 3, vec4: 4 };

function readNumberList(value) {
  if (value == null) return [];
  const numbers = [];
  for (const piece of String(value).trim().split(/[,\s]+/)) {
    const parsed = parseFloat(piece);
    if (!Number.isNaN(parsed)) numbers.push(parsed);
  }
  return numbers;
}

function readHexColor(value) {
  if (!value) return [0, 0, 0, 1];
  let digits = String(value).trim().replace(/^#/, '');
  if (digits.length === 3) digits = [...digits].map((digit) => digit + digit).join('');
  if (digits.length === 6) digits = `${digits}ff`;
  if (digits.length !== 8) return [0, 0, 0, 1];
  const byteAt = (offset) => parseInt(digits.substr(offset, 2), 16) / 255;
  return [byteAt(0), byteAt(2), byteAt(4), byteAt(6)];
}

function blendNumbers(from, to, amount) {
  return from * (1 - amount) + to * amount;
}

function smoothTransition(lowEdge, highEdge, value) {
  const width = highEdge - lowEdge;
  if (Math.abs(width) < 1e-12) return value < lowEdge ? 0 : 1;
  const unit = Math.min(1, Math.max(0, (value - lowEdge) / width));
  return unit * unit * (3 - 2 * unit);
}

function fitVectorLength(values, wantedLength, fallback) {
  const fitted = new Array(wantedLength);
  for (let index = 0; index < wantedLength; index += 1) {
    fitted[index] = values[index] !== undefined
      ? values[index]
      : fallback[index] !== undefined ? fallback[index] : 0;
  }
  return fitted;
}

function directChildren(parent, tagName) {
  if (!parent || !parent.children) return [];
  const found = [];
  for (const child of parent.children) {
    if (!tagName || child.tagName === tagName) found.push(child);
  }
  return found;
}

export {
  componentCounts,
  readNumberList,
  readHexColor,
  blendNumbers,
  smoothTransition,
  fitVectorLength,
  directChildren
};
