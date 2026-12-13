import {
  INPUT_TEXTURE_SIZE,
  createPreviewContext,
  initPreviewGeometry,
  compilePreviewProgram,
  setPreviewInputImage,
  bindPreviewQuadAttributes,
  beginPreviewFrame,
  uploadPreviewUniform
} from './preview-gl.js';
import {
  loadPreviewEffect,
  setPreviewParamValue
} from './preview-effect-loading.js';
import {
  startPreviewRenderLoop,
  stopPreviewRenderLoop,
  renderPreviewFrame
} from './preview-frame.js';
import { renderPreviewScriptFrame } from './preview-script-frame.js';

export class EffectPreviewRenderer {
  constructor(canvas, log = console.log) {
    this.canvas = canvas;
    this.log = log;
    const context = createPreviewContext(canvas, log);
    this.gl = context.gl;
    this.gl2 = context.gl2;
    this.webglVersion = context.webglVersion;
    this.currentEffect = null;
    this.program = null;
    this.uniformLocations = {};
    this.attribLocations = {};
    this.paramValues = {};
    this.inputTexture = null;
    this.inputImageSize = [INPUT_TEXTURE_SIZE, INPUT_TEXTURE_SIZE];
    this.animationFrameId = null;
    this.startMs = performance.now();
    initPreviewGeometry(this);
  }

  loadEffect(effect) { loadPreviewEffect(this, effect); }
  compileProgram(vertexSource, fragmentSource) {
    return compilePreviewProgram(this, vertexSource, fragmentSource);
  }
  setInputImage(image) { setPreviewInputImage(this, image); }
  setParamValue(paramId, value) { setPreviewParamValue(this, paramId, value); }
  startRenderLoop() { startPreviewRenderLoop(this); }
  stopRenderLoop() { stopPreviewRenderLoop(this); }
  beginFrame() { beginPreviewFrame(this); }
  renderFrame(timestamp) { renderPreviewFrame(this, timestamp); }
  bindQuadAttributes() { bindPreviewQuadAttributes(this); }
  renderScriptFrame(timestamp) { renderPreviewScriptFrame(this, timestamp); }
  uploadUniform(name, method, values) {
    uploadPreviewUniform(this, name, method, values);
  }
  setUniform1f(name, value) { this.uploadUniform(name, 'uniform1f', [value]); }
  setUniform1i(name, value) { this.uploadUniform(name, 'uniform1i', [value]); }
  setUniform2f(name, x, y) { this.uploadUniform(name, 'uniform2f', [x, y]); }
  setUniform3f(name, x, y, z) { this.uploadUniform(name, 'uniform3f', [x, y, z]); }
  setUniform4f(name, x, y, z, w) {
    this.uploadUniform(name, 'uniform4f', [x, y, z, w]);
  }
  setUniformMatrix3fv(name, value) {
    this.uploadUniform(name, 'uniformMatrix3fv', [false, new Float32Array(value)]);
  }
  setUniformMatrix4fv(name, value) {
    this.uploadUniform(name, 'uniformMatrix4fv', [false, new Float32Array(value)]);
  }
}
