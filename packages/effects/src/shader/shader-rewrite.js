import { resolvePrecision } from './shader-precision.js';
import {
  attributeDeclarations,
  fullscreenVertexSource,
  samplingFunction,
  sharedPreamble
} from './shader-preamble.js';
import {
  BUILTIN_NAMES,
  PARAM_GLSL_TYPES,
  RESERVED_WORDS,
  TEXTURE_CALL_DOWNGRADES,
  TEXTURE_CALL_UPGRADES,
  TYPE_SOURCE
} from './shader-types.js';

const paramNamesByEffect = new WeakMap();

function findNameCollisions(params, sources) {
  const text = sources.filter(Boolean).join('\n');
  const paramIds = new Set((params || []).map((param) => param.id));
  const collisions = new Map();

  for (const word of new Set([...RESERVED_WORDS, ...BUILTIN_NAMES])) {
    const declaresFunction = new RegExp('\\b' + TYPE_SOURCE + '\\s+' + word + '\\s*\\(').test(text);
    const declaresValue = new RegExp(TYPE_SOURCE + '\\s+' + word + '\\b').test(text);
    if (paramIds.has(word) || declaresFunction || declaresValue) {
      collisions.set(word, { replacement: '_' + word, renameCalls: declaresFunction });
    }
  }
  return collisions;
}

function applyNameCollisions(source, collisions) {
  let output = source;
  for (const [word, collision] of collisions) {
    output = output.replace(
      new RegExp('(\\.)?\\b' + word + '\\b(\\s*\\()?', 'g'),
      (whole, memberDot, callOpening) => {
        if (memberDot || (callOpening && !collision.renameCalls)) return whole;
        return collision.replacement + (callOpening || '');
      }
    );
  }
  return output;
}

function buildParamNameMap(effect) {
  if (!effect) return new Map();
  const cached = paramNamesByEffect.get(effect);
  if (cached) return cached;

  const collisions = findNameCollisions(effect.params, [
    effect.shader && effect.shader.code,
    effect.vertexShader && effect.vertexShader.code
  ]);
  const names = new Map();
  for (const param of effect.params || []) {
    const collision = collisions.get(param.id);
    names.set(param.id, collision ? collision.replacement : param.id);
  }
  paramNamesByEffect.set(effect, names);
  return names;
}

function uniformDeclarations(effect, log) {
  const names = buildParamNameMap(effect);
  const lines = [];

  for (const param of effect.params || []) {
    const uniformName = names.get(param.id) || param.id;
    if (param.type === 'media') {
      lines.push('uniform sampler2D ' + uniformName + 'Image;');
      lines.push('uniform vec2 ' + uniformName + 'Dimensions;');
    } else if (PARAM_GLSL_TYPES[param.type]) {
      lines.push('uniform ' + PARAM_GLSL_TYPES[param.type] + ' ' + uniformName + ';');
    } else if (log) {
      log('[SHADER] Unsupported param type "' + param.type + '" (' + param.id + '), skipping uniform.');
    }
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}

function convertEffectSource(source, webglVersion, stage, collisions) {
  let code = applyNameCollisions(source, collisions);
  if (webglVersion >= 2) {
    code = code
      .replace(/\bvarying\b/g, stage === 'vertex' ? 'out' : 'in')
      .replace(/\battribute\b/g, 'in');
  }
  const renames = webglVersion >= 2 ? TEXTURE_CALL_UPGRADES : TEXTURE_CALL_DOWNGRADES;
  for (const [from, to] of renames) {
    code = code.replace(new RegExp('\\b' + from + '\\s*\\(', 'g'), to + '(');
  }
  return code;
}

function enclosingCallSpan(code, position) {
  let depth = 0;
  let opening = -1;
  for (let i = position - 1; i >= 0; i--) {
    const ch = code[i];
    if (ch === ')') {
      depth++;
    } else if (ch === '(') {
      if (depth === 0) {
        opening = i;
        break;
      }
      depth--;
    } else if (ch === ';' || ch === '{' || ch === '}') {
      break;
    }
  }
  if (opening < 0) return null;

  depth = 0;
  for (let i = opening; i < code.length; i++) {
    if (code[i] === '(') depth++;
    else if (code[i] === ')' && --depth === 0) return [opening, i];
  }
  return null;
}

function mergeSpans(spans) {
  const merged = [];
  for (const span of spans.sort((a, b) => a[0] - b[0])) {
    const previous = merged[merged.length - 1];
    if (previous && span[0] <= previous[1]) {
      previous[1] = Math.max(previous[1], span[1]);
    } else {
      merged.push([...span]);
    }
  }
  return merged;
}

function rewriteBufferSpan(segment, bufferParamIds) {
  const insidePlainTextureCall = [];
  let output = '';
  let replaced = false;
  let i = 0;

  while (i < segment.length) {
    const ch = segment[i];
    if (ch === '(') {
      const firstArg = /^\(\s*(\w+)Image\b/.exec(segment.slice(i));
      insidePlainTextureCall.push(Boolean(firstArg) && !bufferParamIds.includes(firstArg[1]));
      output += ch;
      i++;
    } else if (ch === ')') {
      insidePlainTextureCall.pop();
      output += ch;
      i++;
    } else if (
      segment.startsWith('screenUv', i) &&
      !/\w/.test(segment[i - 1] || '') &&
      !/\w/.test(segment[i + 8] || '') &&
      !insidePlainTextureCall.some(Boolean)
    ) {
      output += 'bufferUv';
      i += 8;
      replaced = true;
    } else {
      output += ch;
      i++;
    }
  }
  return { text: output, replaced };
}

function rewriteBufferSamples(code, bufferParamIds) {
  if (!bufferParamIds.length) return { code, used: false };

  const samplerPattern = new RegExp(
    '\\b(?:' + bufferParamIds.map((id) => id + 'Image').join('|') + ')\\b',
    'g'
  );
  const spans = [];
  let match;
  while ((match = samplerPattern.exec(code)) !== null) {
    const span = enclosingCallSpan(code, match.index);
    if (span) spans.push(span);
  }
  if (!spans.length) return { code, used: false };

  let output = '';
  let cursor = 0;
  let used = false;
  for (const [start, end] of mergeSpans(spans)) {
    const rewritten = rewriteBufferSpan(code.slice(start, end + 1), bufferParamIds);
    output += code.slice(cursor, start) + rewritten.text;
    used = used || rewritten.replaced;
    cursor = end + 1;
  }
  return { code: output + code.slice(cursor), used };
}

function buildFragmentShaderSource(effect, log = console.log, options = {}) {
  const webglVersion = options.webglVersion || 1;
  const params = effect.params || [];
  let body = effect.shader.code;

  for (const param of params) {
    if (param.type !== 'media') continue;
    body = body
      .replace(new RegExp('\\b' + param.id + '\\.image\\b', 'g'), param.id + 'Image')
      .replace(new RegExp('\\b' + param.id + '\\.dimensions\\b', 'g'), param.id + 'Dimensions');
  }

  const bufferIds = params
    .filter((param) => param.type === 'media' && param.sourceKind === 'passBuffer')
    .map((param) => param.id);
  const bufferPass = rewriteBufferSamples(body, bufferIds);
  body = bufferPass.code;

  let needsCompSampler = false;
  for (const param of params) {
    if (param.type !== 'media' || param.sourceKind !== 'composition') continue;
    const callPattern = new RegExp(
      '\\b(?:sampleTexture|texture2D|texture)\\s*\\(\\s*(' + param.id + 'Image)\\s*,',
      'g'
    );
    if (callPattern.test(body)) {
      callPattern.lastIndex = 0;
      body = body.replace(callPattern, 'sampleComposition($1,');
      needsCompSampler = true;
    }
  }

  const inputCallPattern = /\b(?:sampleTexture|texture2D|texture)\s*\(\s*sourceLayerImage\s*,/g;
  const needsInputSampler = inputCallPattern.test(body);
  inputCallPattern.lastIndex = 0;
  if (needsInputSampler) body = body.replace(inputCallPattern, 'sampleLayerInput(');

  const sample = samplingFunction(webglVersion);
  const sections = [
    webglVersion >= 2 ? '#version 300 es' : '',
    sharedPreamble(webglVersion, 'fragment', resolvePrecision(effect.shader.precision)),
    uniformDeclarations(effect, log),
    bufferPass.used
      ? '#define bufferUv ((screenUv - outputRegionOrigin) / max(outputRegionSize, vec2(0.000001)))'
      : '',
    needsInputSampler
      ? 'vec4 sampleLayerInput(vec2 inputUv) {\n' +
        '    vec2 size = max(inputRegionSize, vec2(0.000001));\n' +
        '    vec2 uv = (inputUv - inputRegionOrigin) / size;\n' +
        '    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);\n' +
        '    return ' + sample + '(sourceLayerImage, uv);\n}'
      : '',
    needsCompSampler
      ? 'vec4 sampleComposition(sampler2D t, vec2 inputUv) {\n' +
        '    vec2 uv = (inputUv - compositionRegionOrigin) / max(compositionRegionSize, vec2(0.000001));\n' +
        '    return ' + sample + '(t, uv);\n}'
      : '',
    convertEffectSource(body, webglVersion, 'fragment', findNameCollisions(params, [
      effect.shader.code,
      effect.vertexShader && effect.vertexShader.code
    ]))
  ];
  return sections.filter(Boolean).join('\n') + '\n';
}

function buildVertexShaderSource(effect, log = console.log, options = {}) {
  const webglVersion = options.webglVersion || 1;
  const precision = resolvePrecision(effect.shader && effect.shader.precision);
  if (!effect.vertexShader || !effect.vertexShader.code) {
    return fullscreenVertexSource(webglVersion, precision);
  }

  const body = effect.vertexShader.code
    .replace(/^\s*(?:lowp|mediump|highp)?\s*vec2\s+v_texCoord\s*;\s*$/gm, '')
    .replace(/^\s*attribute\s+vec2\s+a_(position|texCoord)\s*;\s*$/gm, '')
    .replace(/^\s*(?:varying|in|out)\s+vec2\s+v_texCoord\s*;\s*$/gm, '');

  const sections = [
    webglVersion >= 2 ? '#version 300 es' : '',
    sharedPreamble(webglVersion, 'vertex', precision),
    attributeDeclarations(webglVersion),
    uniformDeclarations(effect, log),
    'void initializeVertexOutput() {\n' +
      '    gl_Position = vec4(a_position, 0.0, 1.0);\n' +
      '    v_texCoord = a_texCoord;\n}',
    convertEffectSource(body, webglVersion, 'vertex', findNameCollisions(effect.params, [
      effect.shader && effect.shader.code,
      effect.vertexShader && effect.vertexShader.code
    ]))
  ];
  return sections.filter(Boolean).join('\n') + '\n';
}

function buildTransformVertexSource(webglVersion = 1) {
  const varying = webglVersion >= 2 ? 'out vec2 v_texCoord;' : 'varying vec2 v_texCoord;';
  return [
    webglVersion >= 2 ? '#version 300 es' : '',
    'precision highp float;',
    '',
    attributeDeclarations(webglVersion),
    '',
    varying,
    '',
    'uniform mat3 u_transform;',
    '',
    'void main() {',
    '    vec3 pos = u_transform * vec3(a_position, 1.0);',
    '    gl_Position = vec4(pos.xy, 0.0, 1.0);',
    '    v_texCoord = a_texCoord;',
    '}'
  ].filter((line, index) => line || index > 0).join('\n') + '\n';
}

function buildBlitFragmentSource(webglVersion = 1) {
  const modern = webglVersion >= 2;
  return [
    modern ? '#version 300 es' : '',
    'precision highp float;',
    '',
    modern ? 'in vec2 v_texCoord;' : 'varying vec2 v_texCoord;',
    modern ? 'out vec4 fragmentColorOutput;' : '',
    '',
    'uniform sampler2D u_image;',
    'uniform float u_alpha;',
    '',
    'void main() {',
    '    vec4 color = ' + samplingFunction(webglVersion) + '(u_image, v_texCoord);',
    '    ' + (modern ? 'fragmentColorOutput' : 'gl_FragColor') + ' = vec4(color.rgb, color.a * u_alpha);',
    '}'
  ].filter((line, index) => line || index > 0).join('\n') + '\n';
}

export {
  buildParamNameMap,
  buildFragmentShaderSource,
  buildVertexShaderSource,
  buildTransformVertexSource,
  buildBlitFragmentSource
};
