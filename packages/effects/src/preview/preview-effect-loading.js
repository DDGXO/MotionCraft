import {
  buildParamNameMap,
  buildFragmentShaderSource,
  buildVertexShaderSource,
  buildTransformVertexSource,
  buildBlitFragmentSource
} from '../shader/shader-compiler.js';
import { compileScriptEffect } from '../script/script-runner.js';
import { compilePreviewProgram } from './preview-gl.js';

function prepareShaderEffect(renderer, effect) {
  const options = { webglVersion: renderer.webglVersion };
  compilePreviewProgram(
    renderer,
    buildVertexShaderSource(effect, renderer.log, options),
    buildFragmentShaderSource(effect, renderer.log, options)
  );
  renderer.mode = 'shader';
  return null;
}

function prepareScriptEffect(renderer, effect) {
  const animator = compileScriptEffect(effect, renderer.log);
  compilePreviewProgram(
    renderer,
    buildTransformVertexSource(renderer.webglVersion),
    buildBlitFragmentSource(renderer.webglVersion)
  );
  renderer.mode = 'script';
  renderer.lastScriptText = null;
  renderer.scriptSampleText = /layer\.text/.test(effect.script.code) ? 'Sample 1234.5' : '';
  renderer.log('[SCRIPT] Property animator effect: alpha/position/scale/rotation applied to the image.');
  if (renderer.scriptSampleText) {
    renderer.log('[SCRIPT] This effect changes the layer text; sample text used: ' +
      JSON.stringify(renderer.scriptSampleText));
  }
  return animator;
}

export function loadPreviewEffect(renderer, effect) {
  renderer.log('[XML] Loading effect: ' + (effect.name || effect.id));
  let scriptAnimator = null;
  if (effect.shader) {
    scriptAnimator = prepareShaderEffect(renderer, effect);
  } else if (effect.script && effect.script.code) {
    scriptAnimator = prepareScriptEffect(renderer, effect);
  } else if (effect.script && effect.script.builtIn) {
    throw new Error('Effect ' + effect.id + ' uses a built-in script (' +
      effect.script.builtIn + ') that runs native in MotionCraft, so it cannot be previewed on the web yet.');
  } else {
    throw new Error('Effect ' + effect.id +
      ' is implemented native in MotionCraft (not a shader/script), so it cannot be previewed on the web yet.');
  }
  const paramValues = {};
  for (const param of effect.params) {
    paramValues[param.id] = structuredClone(param.defaultValue);
    renderer.log('[PARAM] Initialized ' + param.id + ' = ' + JSON.stringify(paramValues[param.id]));
  }
  renderer.currentEffect = effect;
  renderer.paramValues = paramValues;
  renderer.scriptAnimator = scriptAnimator;
  renderer.uniformNames = buildParamNameMap(effect);
  renderer.log('[SHADER] Successfully loaded effect ' + effect.id);
}

export function setPreviewParamValue(renderer, paramId, value) {
  renderer.paramValues[paramId] = value;
  renderer.log('[PARAM] ' + paramId + ' = ' + JSON.stringify(value));
}
