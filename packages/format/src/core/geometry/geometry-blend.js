function channelByte(value) {
  return Math.round(Math.max(0, Math.min(1, value || 0)) * 255);
}

function rgbaText(color) {
  if (typeof color === 'string') return color;
  if (!color) return 'rgba(0,0,0,1)';
  const alpha = color[3] === undefined ? 1 : Math.max(0, Math.min(1, color[3]));
  return `rgba(${channelByte(color[0])},${channelByte(color[1])},${channelByte(color[2])},${alpha.toFixed(3)})`;
}

function scaledRgbaText(color, alphaMultiplier = 1) {
  if (!color) return `rgba(0,0,0,${alphaMultiplier})`;
  if (Array.isArray(color)) {
    const alpha = (color[3] !== undefined ? color[3] : 1) * alphaMultiplier;
    const clampedAlpha = Math.max(0, Math.min(1, alpha)).toFixed(3);
    return `rgba(${channelByte(color[0])},${channelByte(color[1])},${channelByte(color[2])},${clampedAlpha})`;
  }
  if (typeof color === 'string') {
    let digits = color.trim().replace(/^#/, '');
    if (digits.length === 3) digits = [...digits].map((digit) => digit + digit).join('') + 'ff';
    else if (digits.length === 6) digits += 'ff';
    if (digits.length === 8) {
      const red = parseInt(digits.slice(0, 2), 16) || 0;
      const green = parseInt(digits.slice(2, 4), 16) || 0;
      const blue = parseInt(digits.slice(4, 6), 16) || 0;
      const alpha = ((parseInt(digits.slice(6, 8), 16) || 255) / 255) * alphaMultiplier;
      return `rgba(${red},${green},${blue},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
    }
    if (color.startsWith('rgb')) return color;
  }
  return `rgba(0,0,0,${alphaMultiplier})`;
}

function canonicalBlendName(mode) {
  if (typeof mode !== 'string' || !mode) return 'normal';
  return mode
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[\s_]+/g, '-');
}

const glBlendFactors = {
  'dst-out': [0, 771],
  exclude: [0, 771],
  'mask-exclude': [0, 771],
  'dst-in': [0, 770],
  'clipping-mask': [0, 770],
  mask: [0, 770],
  multiply: [774, 771],
  screen: [1, 769],
  'linear-dodge': [1, 1],
  plus: [1, 1],
  add: [1, 1],
  'mask-fill': [1, 771],
  normal: [1, 771]
};

// Colour-space helpers and per-mode blend bodies, written for
// MotionCraft. The fragment shader that hosts a body provides
// upperLayer (the layer being drawn, premultiplied by its alpha in the
// caller for the lower colour) and lowerLayer (what is already on the
// canvas), and reads blendedColour back.
const hsvShaderHelpers = [
  'vec3 colourToHsv(vec3 colour) {',
  '  float peak = max(colour.r, max(colour.g, colour.b));',
  '  float floorValue = min(colour.r, min(colour.g, colour.b));',
  '  float span = peak - floorValue;',
  '  float hue = 0.0;',
  '  if (span > 0.00001) {',
  '    if (peak == colour.r) hue = mod((colour.g - colour.b) / span, 6.0);',
  '    else if (peak == colour.g) hue = (colour.b - colour.r) / span + 2.0;',
  '    else hue = (colour.r - colour.g) / span + 4.0;',
  '    hue /= 6.0;',
  '  }',
  '  float saturation = peak <= 0.00001 ? 0.0 : span / peak;',
  '  return vec3(hue, saturation, peak);',
  '}',
  'vec3 hsvToColour(vec3 hsv) {',
  '  float chroma = hsv.z * hsv.y;',
  '  float sector = fract(hsv.x) * 6.0;',
  '  float second = chroma * (1.0 - abs(mod(sector, 2.0) - 1.0));',
  '  vec3 picked = vec3(0.0);',
  '  if (sector < 1.0) picked = vec3(chroma, second, 0.0);',
  '  else if (sector < 2.0) picked = vec3(second, chroma, 0.0);',
  '  else if (sector < 3.0) picked = vec3(0.0, chroma, second);',
  '  else if (sector < 4.0) picked = vec3(0.0, second, chroma);',
  '  else if (sector < 5.0) picked = vec3(second, 0.0, chroma);',
  '  else picked = vec3(chroma, 0.0, second);',
  '  return picked + (hsv.z - chroma);',
  '}'
].join('\n');

// Brightness/chroma split used by the luminance and colour modes. The
// matrix rows are the standard luma weights; the inverse rebuilds RGB
// from brightness plus the two colour-difference channels.
const brightnessSplit = [
  'vec3 splitBrightness(vec3 colour) {',
  '  return vec3(',
  '    dot(colour, vec3(0.299, 0.587, 0.114)),',
  '    dot(colour, vec3(-0.14713, -0.28886, 0.436)),',
  '    dot(colour, vec3(0.615, -0.51499, -0.10001)));',
  '}',
  'vec3 joinBrightness(vec3 parts) {',
  '  return vec3(',
  '    parts.x + 1.13983 * parts.z,',
  '    parts.x - 0.39465 * parts.y - 0.58060 * parts.z,',
  '    parts.x + 2.03211 * parts.y);',
  '}'
].join('\n');

const shaderBlendBodies = {
  luminance: {
    header: brightnessSplit,
    body: 'vec3 blendedColour = joinBrightness(vec3(splitBrightness(upperLayer).x, splitBrightness(lowerLayer).yz));'
  },
  color: {
    header: brightnessSplit,
    body: 'vec3 blendedColour = joinBrightness(vec3(splitBrightness(lowerLayer).x, splitBrightness(upperLayer).yz));'
  },
  saturation: {
    header: hsvShaderHelpers,
    body: 'vec3 lowerHsv = colourToHsv(lowerLayer);'
      + ' vec3 blendedColour = hsvToColour(vec3(lowerHsv.x, colourToHsv(upperLayer).y, lowerHsv.z));'
  },
  hue: {
    header: hsvShaderHelpers,
    body: 'vec3 lowerHsv = colourToHsv(lowerLayer);'
      + ' vec3 blendedColour = hsvToColour(vec3(colourToHsv(upperLayer).x, lowerHsv.yz));'
  },
  // Multiply and linear dodge run as shader passes, not as
  // fixed-function blend factors: with partial alpha the result is
  // composited over the backdrop afterwards, which the GL factors
  // (dst colour / one-one) do not reproduce.
  multiply: 'vec4 background = vec4(1.0) * (1.0 - lowerPixel.a)'
    + ' + lowerPixel * lowerPixel.a;'
    + ' vec3 blendedColour = upperLayer * background.rgb;'
    + ' blendedAlpha = upperPixel.a * background.a;',
  'linear-dodge': 'vec3 blendedColour = lowerLayer + upperLayer;',
  'darker-color': 'vec3 lumaWeights = vec3(0.2126, 0.7152, 0.0722);'
    + ' float upperLuma = length(lumaWeights * upperLayer);'
    + ' float lowerLuma = length(lumaWeights * lowerLayer);'
    + ' vec3 blendedColour = upperLuma > lowerLuma ? lowerLayer : upperLayer;',
  'lighter-color': 'vec3 lumaWeights = vec3(0.2126, 0.7152, 0.0722);'
    + ' float upperLuma = length(lumaWeights * upperLayer);'
    + ' float lowerLuma = length(lumaWeights * lowerLayer);'
    + ' vec3 blendedColour = upperLuma > lowerLuma ? upperLayer : lowerLayer;',
  // Divide, color burn, and color dodge divide directly, with no
  // denominator clamp.
  divide: 'vec3 blendedColour = lowerLayer / upperLayer;',
  subtract: 'vec3 blendedColour = lowerLayer - upperLayer;',
  'linear-burn': 'vec3 blendedColour = upperLayer + lowerLayer - vec3(1.0);',
  'color-burn': 'vec3 headroom = vec3(1.0) - lowerLayer;'
    + ' vec3 blendedColour = vec3(1.0) - headroom / upperLayer;',
  'color-dodge': 'vec3 blendedColour = lowerLayer / (vec3(1.0) - upperLayer);',
  exclusion: 'vec3 blendedColour = lowerLayer + upperLayer - 2.0 * lowerLayer * upperLayer;',
  difference: 'vec3 blendedColour = abs(lowerLayer - upperLayer);',
  diff: 'vec3 blendedColour = abs(lowerLayer - upperLayer);',
  lighten: 'vec3 blendedColour = max(upperLayer, lowerLayer);',
  darken: 'vec3 blendedColour = min(upperLayer, lowerLayer);',
  'pin-light': 'vec3 doubled = 2.0 * upperLayer;'
    + ' vec3 blendedColour = mix(min(lowerLayer, doubled),'
    + ' max(lowerLayer, doubled - vec3(1.0)), step(vec3(0.5), upperLayer));',
  'vivid-light': 'vec3 blendedColour = mix(lowerLayer * (vec3(1.0) - 2.0 * upperLayer),'
    + ' vec3(1.0) - (vec3(1.0) - lowerLayer) * (2.0 * upperLayer - vec3(1.0)),'
    + ' step(vec3(0.5), upperLayer));',
  'linear-light': 'vec3 blendedColour = lowerLayer + 2.0 * upperLayer - vec3(1.0);',
  'hard-light': 'vec3 doubled = 2.0 * upperLayer;'
    + ' vec3 screenPart = vec3(1.0) - (vec3(1.0) - lowerLayer) * (vec3(1.0) - (doubled - vec3(1.0)));'
    + ' vec3 blendedColour = mix(lowerLayer * doubled, screenPart, step(vec3(0.5), upperLayer));',
  overlay: 'vec3 doubledLower = 2.0 * lowerLayer;'
    + ' vec3 screenPart = vec3(1.0) - (vec3(1.0) - (doubledLower - vec3(1.0))) * (vec3(1.0) - upperLayer);'
    + ' vec3 blendedColour = mix(doubledLower * upperLayer, screenPart, step(vec3(0.5), lowerLayer));',
  'soft-light': 'vec3 blendedColour = mix(lowerLayer * (upperLayer + vec3(0.5)),'
    + ' vec3(1.0) - (vec3(1.0) - lowerLayer) * (vec3(1.5) - upperLayer),'
    + ' step(vec3(0.5), upperLayer));',
  'soft-overlay': 'vec3 blendedColour = mix(lowerLayer * (upperLayer + vec3(0.5)),'
    + ' vec3(1.0) - (vec3(1.0) - lowerLayer) * (vec3(1.5) - upperLayer),'
    + ' step(vec3(0.5), lowerLayer));'
};

const effectParameterTypes = {
  orient: 'mat4',
  color: 'vec4',
  'hue-disc': 'vec3',
  xyz: 'vec3',
  point: 'vec2',
  selector: 'int',
  switch: 'bool',
  float: 'float',
  slider: 'float',
  spinner: 'float'
};

const canvasBlendNames = {
  luminance: 'luminosity',
  color: 'color',
  saturation: 'saturation',
  hue: 'hue',
  divide: 'screen',
  subtract: 'difference',
  exclusion: 'exclusion',
  difference: 'difference',
  diff: 'difference',
  'linear-burn': 'multiply',
  'color-burn': 'color-burn',
  'color-dodge': 'color-dodge',
  'darker-color': 'darken',
  'lighter-color': 'lighten',
  lighten: 'lighten',
  darken: 'darken',
  'pin-light': 'hard-light',
  'vivid-light': 'hard-light',
  'linear-light': 'hard-light',
  'hard-light': 'hard-light',
  'soft-light': 'soft-light',
  'soft-overlay': 'overlay',
  overlay: 'overlay',
  'linear-dodge': 'lighter',
  plus: 'lighter',
  add: 'lighter',
  screen: 'screen',
  multiply: 'multiply',
  exclude: 'destination-out',
  'mask-exclude': 'destination-out',
  'mask-fill': 'source-over',
  'clipping-mask': 'destination-in',
  mask: 'destination-in',
  normal: 'source-over'
};

export {
  rgbaText,
  scaledRgbaText,
  canonicalBlendName,
  glBlendFactors,
  hsvShaderHelpers,
  shaderBlendBodies,
  effectParameterTypes,
  canvasBlendNames
};
