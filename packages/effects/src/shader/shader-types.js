const PARAM_GLSL_TYPES = {
  numeric: 'float',
  range: 'float',
  constant: 'float',
  toggle: 'bool',
  choice: 'int',
  vector2: 'vec2',
  vector3: 'vec3',
  'color-wheel': 'vec3',
  color: 'vec4',
  rotation: 'mat4'
};

const RESERVED_WORDS = new Set([
  'sample', 'filter', 'smooth', 'flat', 'centroid', 'patch', 'buffer', 'shared',
  'coherent', 'restrict', 'readonly', 'writeonly', 'precise', 'layout', 'atomic_uint',
  'image2D', 'image3D', 'imageCube', 'image2DArray', 'imageBuffer', 'input', 'output',
  'half', 'fixed', 'long', 'short', 'double', 'unsigned', 'superp', 'this', 'resource',
  'cast', 'sizeof', 'namespace', 'using', 'class', 'union', 'enum', 'typedef',
  'template', 'goto', 'inline', 'noinline', 'public', 'static', 'extern', 'external',
  'interface', 'packed', 'asm', 'common', 'partition', 'active', 'sampler1D',
  'sampler3D', 'sampler2DRect', 'sampler1DShadow', 'sampler2DShadow',
  'sampler2DRectShadow', 'hvec2', 'hvec3', 'hvec4', 'dvec2', 'dvec3', 'dvec4',
  'fvec2', 'fvec3', 'fvec4'
]);

const BUILTIN_NAMES = new Set([
  'radians', 'degrees', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh',
  'tanh', 'asinh', 'acosh', 'atanh', 'pow', 'exp', 'log', 'exp2', 'log2', 'sqrt',
  'inversesqrt', 'abs', 'sign', 'floor', 'trunc', 'round', 'roundEven', 'ceil', 'fract',
  'mod', 'modf', 'min', 'max', 'clamp', 'mix', 'step', 'smoothstep', 'isnan', 'isinf',
  'floatBitsToInt', 'floatBitsToUint', 'intBitsToFloat', 'uintBitsToFloat',
  'packSnorm2x16', 'unpackSnorm2x16', 'packUnorm2x16', 'unpackUnorm2x16',
  'packHalf2x16', 'unpackHalf2x16', 'length', 'distance', 'dot', 'cross', 'normalize',
  'faceforward', 'reflect', 'refract', 'matrixCompMult', 'outerProduct', 'transpose',
  'determinant', 'inverse', 'lessThan', 'lessThanEqual', 'greaterThan',
  'greaterThanEqual', 'equal', 'notEqual', 'any', 'all', 'not', 'texture',
  'textureProj', 'textureLod', 'textureOffset', 'texelFetch', 'texelFetchOffset',
  'textureProjOffset', 'textureLodOffset', 'textureProjLod', 'textureProjLodOffset',
  'textureGrad', 'textureGradOffset', 'textureProjGrad', 'textureProjGradOffset',
  'textureSize', 'dFdx', 'dFdy', 'fwidth'
]);

const TYPE_SOURCE = '(?:lowp|mediump|highp)?\\s*(?:void|bool|int|uint|float|vec[234]|ivec[234]|bvec[234]|uvec[234]|mat[234](?:x[234])?)';

const TEXTURE_CALL_UPGRADES = [
  ['texture2DProjLod', 'textureProjLod'],
  ['texture2DLod', 'textureLod'],
  ['textureCubeLod', 'textureLod'],
  ['texture2DProj', 'textureProj'],
  ['texture2D', 'texture'],
  ['textureCube', 'texture']
];

const TEXTURE_CALL_DOWNGRADES = [
  ['textureLod', 'texture2DLod'],
  ['textureProj', 'texture2DProj'],
  ['texture', 'texture2D']
];

const FRAME_UNIFORMS = [
  ['vec2', 'outputRegionOrigin'], ['vec2', 'outputRegionSize'],
  ['vec2', 'inputRegionOrigin'], ['vec2', 'inputRegionSize'],
  ['vec2', 'compositionRegionOrigin'], ['vec2', 'compositionRegionSize']
];

const LAYER_UNIFORMS = [
  ['vec2', 'layerSizePixels'], ['vec2', 'screenSizePixels'],
  ['vec2', 'sceneSizePixels'],
  ['vec2', 'layerCenterPixels'], ['vec2', 'layerCenterUv'],
  ['vec2', 'layerSizeUv'], ['vec2', 'pivotUv'],
  ['mat4', 'layerToScreenMatrix'], ['mat4', 'screenToLayerMatrix'],
  ['vec2', 'previewSizePixels'], ['vec2', 'projectSizePixels'],
  ['int', 'passNumber'], ['float', 'timeSeconds'],
  ['float', 'angularVelocity'], ['vec2', 'linearVelocity'],
  ['float', 'scaleVelocity'], ['bool', 'guidesVisible']
];

const ES1_INTEGER_OVERLOADS = [
  'int abs(int x) { return x < 0 ? -x : x; }',
  'int sign(int x) { return x > 0 ? 1 : (x < 0 ? -1 : 0); }',
  'int max(int a, int b) { return a > b ? a : b; }',
  'int min(int a, int b) { return a < b ? a : b; }',
  'int clamp(int x, int lo, int hi) { return min(max(x, lo), hi); }',
  'float max(float a, int b) { return max(a, float(b)); }',
  'float max(int a, float b) { return max(float(a), b); }',
  'float min(float a, int b) { return min(a, float(b)); }',
  'float min(int a, float b) { return min(float(a), b); }',
  'float clamp(float x, int lo, int hi) { return clamp(x, float(lo), float(hi)); }',
  'float clamp(int x, float lo, float hi) { return clamp(float(x), lo, hi); }',
  'float clamp(int x, int lo, float hi) { return clamp(float(x), float(lo), hi); }',
  'float clamp(float x, float lo, int hi) { return clamp(x, lo, float(hi)); }',
  'float clamp(float x, int lo, float hi) { return clamp(x, float(lo), hi); }',
  'float mod(float a, int b) { return mod(a, float(b)); }',
  'float mod(int a, float b) { return mod(float(a), b); }',
  'float step(float edge, int x) { return step(edge, float(x)); }',
  'float step(int edge, float x) { return step(float(edge), x); }',
  'float smoothstep(float a, float b, int x) { return smoothstep(a, b, float(x)); }',
  'float pow(float a, int b) { return pow(a, float(b)); }',
  'float floor(int x) { return float(x); }',
  'float ceil(int x) { return float(x); }'
];

export {
  PARAM_GLSL_TYPES,
  RESERVED_WORDS,
  BUILTIN_NAMES,
  TYPE_SOURCE,
  TEXTURE_CALL_UPGRADES,
  TEXTURE_CALL_DOWNGRADES,
  FRAME_UNIFORMS,
  LAYER_UNIFORMS,
  ES1_INTEGER_OVERLOADS
};
