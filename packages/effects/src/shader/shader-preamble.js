import {
  ES1_INTEGER_OVERLOADS,
  FRAME_UNIFORMS,
  LAYER_UNIFORMS
} from './shader-types.js';

function samplingFunction(webglVersion) {
  return webglVersion >= 2 ? 'texture' : 'texture2D';
}

function sharedPreamble(webglVersion, stage, precision) {
  const texCoord = webglVersion >= 2
    ? (stage === 'vertex' ? 'out' : 'in') + ' vec2 v_texCoord;'
    : 'varying vec2 v_texCoord;';
  const lines = [
    'precision ' + precision + ' float;',
    'precision ' + precision + ' int;',
    texCoord
  ];

  if (webglVersion >= 2 && stage === 'fragment') {
    lines.push('out vec4 fragmentColorOutput;', '#define gl_FragColor fragmentColorOutput');
  }
  lines.push('');
  for (const [type, name] of FRAME_UNIFORMS) lines.push('uniform ' + type + ' ' + name + ';');
  lines.push(
    '',
    '#define screenUv (outputRegionOrigin + v_texCoord * outputRegionSize)',
    '#define layerUv ((vec4(screenUv, 0.0, 1.0) * screenToLayerMatrix).xy)',
    ''
  );
  for (const [type, name] of LAYER_UNIFORMS) lines.push('uniform ' + type + ' ' + name + ';');
  lines.push(
    '',
    '#define textureSizeOf(sz) (sz)',
    '',
    'vec4 sampleTexture(sampler2D tex, vec2 uv) {',
    '    return ' + samplingFunction(webglVersion) + '(tex, uv);',
    '}',
    '',
    'float saturate(float x) { return clamp(x, 0.0, 1.0); }',
    'vec2 saturate(vec2 x) { return clamp(x, vec2(0.0), vec2(1.0)); }',
    'vec3 saturate(vec3 x) { return clamp(x, vec3(0.0), vec3(1.0)); }',
    'vec4 saturate(vec4 x) { return clamp(x, vec4(0.0), vec4(1.0)); }',
    '',
    'vec4 safe_pow(vec4 x, vec4 y) { return pow(max(x, vec4(0.0001)), clamp(y, vec4(0.0), vec4(8.0))); }',
    'vec4 safe_pow(vec4 x, float y) { return pow(max(x, vec4(0.0001)), vec4(clamp(y, 0.0, 8.0))); }',
    'float safe_pow(float x, float y) { return pow(max(x, 0.0001), clamp(y, 0.0, 8.0)); }'
  );
  if (webglVersion < 2) lines.push('', ...ES1_INTEGER_OVERLOADS);
  lines.push('');
  return lines.join('\n');
}

function attributeDeclarations(webglVersion) {
  const qualifier = webglVersion >= 2 ? 'in' : 'attribute';
  return qualifier + ' vec2 a_position;\n' + qualifier + ' vec2 a_texCoord;';
}

function fullscreenVertexSource(webglVersion, precision) {
  const varying = webglVersion >= 2 ? 'out vec2 v_texCoord;' : 'varying vec2 v_texCoord;';
  return [
    webglVersion >= 2 ? '#version 300 es' : '',
    'precision ' + precision + ' float;',
    '',
    attributeDeclarations(webglVersion),
    '',
    varying,
    '',
    'void main() {',
    '    gl_Position = vec4(a_position, 0.0, 1.0);',
    '    v_texCoord = a_texCoord;',
    '}'
  ].filter((line, index) => line || index > 0).join('\n') + '\n';
}

export {
  samplingFunction,
  sharedPreamble,
  attributeDeclarations,
  fullscreenVertexSource
};
