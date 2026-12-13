import {
  makeTextState,
  makeTimeEnv,
  buildParamValueMap
} from '../script/script-runner.js';
import { beginPreviewFrame } from './preview-gl.js';

export function describePreviewError(error) {
  return error.name + ': ' + error.message;
}

function computeScriptTransform(renderer, elementState) {
  const { angle, location, scale } = elementState.transform;
  const radians = (angle || 0) * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const translateX = (location.x || 0) * (2 / renderer.canvas.width);
  const translateY = -(location.y || 0) * (2 / renderer.canvas.height);
  return new Float32Array([
    cos * scale.x, sin * scale.x, 0,
    -sin * scale.y, cos * scale.y, 0,
    translateX, translateY, 1
  ]);
}

export function renderPreviewScriptFrame(renderer, timestamp) {
  const gl = renderer.gl;
  const elapsedSeconds = (timestamp - renderer.startMs) / 1000;
  let elementState;
  try {
    elementState = makeTextState(renderer.scriptSampleText || '');
    renderer.scriptAnimator.evaluateFrame(
      makeTimeEnv(elapsedSeconds),
      elementState,
      buildParamValueMap(renderer.currentEffect, renderer.paramValues,
        elapsedSeconds % 5)
    );
    renderer.lastScriptError = null;
  } catch (error) {
    const message = describePreviewError(error);
    if (renderer.lastScriptError !== message) {
      renderer.lastScriptError = message;
      renderer.log('[ERROR] Script failed: ' + message);
    }
    return;
  }
  if (typeof elementState.text == 'string' && elementState.text &&
      elementState.text !== renderer.lastScriptText) {
    renderer.lastScriptText = elementState.text;
    renderer.log('[SCRIPT] layer.text = ' + JSON.stringify(elementState.text));
  }
  beginPreviewFrame(renderer);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, renderer.inputTexture);
  renderer.setUniform1i('u_image', 0);
  renderer.setUniform1f('u_alpha', Math.max(0, Math.min(1, elementState.alpha)));
  renderer.setUniformMatrix3fv('u_transform', computeScriptTransform(renderer, elementState));
  gl.drawArrays(gl.TRIANGLES, 0, 6);
}
