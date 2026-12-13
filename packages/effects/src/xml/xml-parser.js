import { IDENTITY_MAT4, parseFixedNumberList } from '../../core/geometry/geometry-math.js';

const EMPTY_VALUE_BUILDERS = {
  toggle: () => false,
  choice: () => 0,
  vector2: () => [0, 0],
  vector3: () => [0, 0, 0],
  'color-wheel': () => [0, 1, 0],
  color: () => [1, 1, 1, 1],
  rotation: () => IDENTITY_MAT4.slice()
};

function decodeHexColor(rawValue) {
  const hex = String(rawValue).replace('#', '');
  if (hex.length !== 6 && hex.length !== 8) return [1, 1, 1, 1];
  const channels = [];
  for (let offset = 0; offset < hex.length; offset += 2) {
    channels.push(parseInt(hex.substring(offset, offset + 2), 16) / 255);
  }
  if (channels.length === 3) return [...channels, 1];
  const [red, green, blue, alpha] = channels;
  return [red, green, blue, alpha];
}

function coerceParamValue(rawValue, paramType) {
  if (rawValue == null) {
    const buildEmpty = EMPTY_VALUE_BUILDERS[paramType];
    return buildEmpty ? buildEmpty() : 0;
  }
  switch (paramType) {
    case 'toggle':
      return String(rawValue).toLowerCase() === 'true';
    case 'choice': {
      const parsed = parseInt(rawValue, 10);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    case 'vector2':
      return parseFixedNumberList(rawValue, 2);
    case 'vector3':
    case 'color-wheel':
      return parseFixedNumberList(rawValue, 3);
    case 'rotation':
      return IDENTITY_MAT4.slice();
    case 'color':
      return decodeHexColor(rawValue);
    default:
      return parseFloat(rawValue);
  }
}

function numericAttribute(element, name, fallback) {
  const raw = element.getAttribute(name);
  return raw === null ? fallback : parseFloat(raw);
}

function readParamChoices(paramElement) {
  return Array.from(paramElement.querySelectorAll('option'), (choiceElement) => ({
    label: choiceElement.getAttribute('label') || choiceElement.getAttribute('value'),
    value: choiceElement.getAttribute('value'),
    activates: (choiceElement.getAttribute('activates') || '')
      .split(',').map((key) => key.trim()).filter(Boolean)
  }));
}

function textEntries(documentNode) {
  const entries = {};
  for (const entry of documentNode.querySelectorAll('textEntries text')) {
    entries[entry.getAttribute('key')] = entry.textContent.trim();
  }
  return entries;
}

function resolveTitle(effectElement, documentNode) {
  const title = effectElement.getAttribute('title') || '';
  if (title.startsWith('@text/')) {
    return textEntries(documentNode)[title.slice(6)] || title;
  }
  return title;
}

function resolveLabel(label, entries) {
  if (label && label.startsWith('@text/')) return entries[label.slice(6)] || label;
  return label;
}

function readParams(documentNode) {
  const paramsElement = documentNode.querySelector('settings');
  if (!paramsElement) return [];
  const entries = textEntries(documentNode);
  const params = [];
  for (const paramElement of paramsElement.children) {
    const paramType = paramElement.tagName.toLowerCase();
    if (paramType === 'group' || paramType === 'note') continue;
    const paramId = paramElement.getAttribute('key');
    if (!paramId) continue;
    const rawDefault = paramElement.getAttribute('value');
    params.push({
      type: paramType,
      id: paramId,
      label: resolveLabel(paramElement.getAttribute('label'), entries) || paramId,
      sourceKind: paramElement.getAttribute('sourceKind') || null,
      downscaleFactor: numericAttribute(paramElement, 'downscaleFactor', 1),
      activates: (paramElement.getAttribute('activates') || '')
        .split(',').map((key) => key.trim()).filter(Boolean),
      initiallyEnabled: paramElement.getAttribute('initiallyEnabled') !== 'false',
      defaultValue: coerceParamValue(rawDefault, paramType),
      min: numericAttribute(paramElement, 'minimum', null),
      max: numericAttribute(paramElement, 'maximum', null),
      step: numericAttribute(paramElement, 'increment', 0.01),
      valueType: paramElement.getAttribute('valueKind') || null,
      choices: readParamChoices(paramElement)
    });
  }
  return params;
}

function readPasses(documentNode) {
  const passesElement = documentNode.querySelector('renderPasses');
  if (!passesElement) return [];
  return Array.from(passesElement.querySelectorAll('renderPass'), (passElement) => ({
    target: passElement.getAttribute('writesTo') || null,
    usesEffect: passElement.getAttribute('usesEffect') || null,
    readsFrom: passElement.getAttribute('readsFrom') || null
  }));
}

function readScript(documentNode) {
  const scriptElements = Array.from(documentNode.querySelectorAll('behavior'));
  if (!scriptElements.length) return null;
  let language = 'javascript';
  let builtIn = null;
  const codeBlocks = [];
  for (const scriptElement of scriptElements) {
    language = scriptElement.getAttribute('language') || language;
    const builtInSource = scriptElement.getAttribute('builtIn');
    if (builtInSource) {
      builtIn = builtIn || builtInSource;
      continue;
    }
    const code = scriptElement.textContent.trim();
    if (code) codeBlocks.push(code);
  }
  return {
    language,
    builtIn,
    code: codeBlocks.length ? codeBlocks.join('\n\n') : null
  };
}

function readFragmentShaders(documentNode) {
  return Array.from(documentNode.querySelectorAll('program[programKind="fragment"]'), (shaderElement) => ({
    type: 'fragment',
    group: shaderElement.getAttribute('variant') || '0',
    precision: shaderElement.getAttribute('precisionLevel') || 'mediump',
    code: shaderElement.textContent.trim()
  }));
}

function readVertexShader(documentNode, fragmentShader) {
  const vertexElement = documentNode.querySelector('program[programKind="vertex"]');
  if (!vertexElement) return null;
  return {
    type: 'vertex',
    precision: vertexElement.getAttribute('precisionLevel') || (fragmentShader && fragmentShader.precision) || 'mediump',
    code: vertexElement.textContent.trim()
  };
}

function parseEffectXml(xmlText, filename = '') {
  const documentNode = new DOMParser().parseFromString(xmlText, 'text/xml');
  const parserError = documentNode.querySelector('parsererror');
  if (parserError) {
    throw new Error('XML parsing error in ' + filename + ': ' + parserError.textContent);
  }
  const effectElement = documentNode.querySelector('effectDefinition');
  if (!effectElement) {
    throw new Error('No <effectDefinition> root tag found in ' + filename);
  }

  const fragmentShaders = readFragmentShaders(documentNode);
  const effect = {
    id: effectElement.getAttribute('identifier') || '',
    name: resolveTitle(effectElement, documentNode),
    category: effectElement.getAttribute('family') || '',
    overdraw: effectElement.getAttribute('allowsOverdraw') === 'true',
    maxOverdraw: numericAttribute(effectElement, 'maximumOverdraw', 0),
    filename,
    params: readParams(documentNode),
    passes: readPasses(documentNode),
    repeatSetting: (documentNode.querySelector('repeat') || {}).getAttribute
      ? documentNode.querySelector('repeat').getAttribute('setting')
      : null,
    shader: fragmentShaders.length ? fragmentShaders[0] : null,
    vertexShader: null,
    script: readScript(documentNode)
  };
  if (fragmentShaders.length) effect.shaders = fragmentShaders;
  effect.vertexShader = readVertexShader(documentNode, effect.shader);
  effect.isNative = !effect.shader && !effect.script;
  return effect;
}

export { parseEffectXml };
