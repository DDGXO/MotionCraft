import {
  GLSL_BLEND_MODES,
  normalizeBlendMode,
  WEBGL_BLEND_FACTORS,
} from '../../../core/geometry/geometry.js';

export const blendingMethods = {
  getBlendFactors(mode) {
    return WEBGL_BLEND_FACTORS[normalizeBlendMode(mode)] || WEBGL_BLEND_FACTORS.normal;
  },

  getBlendProgram(mode) {
    if (this.blendProgramCache.has(mode)) return this.blendProgramCache.get(mode);
    const blendDefinition = GLSL_BLEND_MODES[mode];
    const body = typeof blendDefinition === 'string'
      ? blendDefinition
      : (blendDefinition ? blendDefinition.body : null);
    const extraHeader = blendDefinition
      && typeof blendDefinition === 'object'
      && blendDefinition.header
      ? blendDefinition.header
      : '';
    let compiled = null;
    if (body) {
      const isWebGL2 = this.webglVersion >= 2;
      const header = isWebGL2
        ? '#version 300 es\nprecision highp float;\nin vec2 v_texCoord;\nout vec4 fragmentColorOutput;\n'
        : 'precision highp float;\nvarying vec2 v_texCoord;\n';
      const outputName = isWebGL2 ? 'fragmentColorOutput' : 'gl_FragColor';
      const sampleName = isWebGL2 ? 'texture' : 'texture2D';
      const fragmentSource = header
        + (extraHeader ? extraHeader + '\n' : '')
        + 'uniform sampler2D upperTexture;\n'
        + 'uniform sampler2D lowerTexture;\n'
        + 'void main() {\n'
        + ' vec4 upperPixel = ' + sampleName + '(upperTexture, v_texCoord);\n'
        + ' vec4 lowerPixel = ' + sampleName + '(lowerTexture, v_texCoord);\n'
        + ' vec3 upperLayer = upperPixel.rgb;\n'
        + ' vec3 lowerLayer = lowerPixel.rgb * upperPixel.a;\n'
        + ' float blendedAlpha = upperPixel.a;\n'
        + body
        + '\n ' + outputName + ' = vec4(blendedColour, blendedAlpha);\n}\n';
      try {
        const program = this.linkProgram(this.getBlitVertexShaderSource(), fragmentSource);
        compiled = {
          program,
          uniforms: this.collectUniformLocations(program),
          attribs: this.collectAttribLocations(program),
        };
      } catch (error) {
        this.log(
          '[SCENE] Blend ' + mode + ' failed: '
          + String(error.message).split('\n')[0],
        );
        compiled = null;
      }
    }
    this.blendProgramCache.set(mode, compiled);
    return compiled;
  },

  applyShaderBlend(texture, mode, width, height) {
    const blendPass = this.getBlendProgram(mode);
    if (!blendPass) return texture;
    const gl = this.gl;
    const pair = this.acquireRenderTarget(width, height, 'blend:');
    gl.bindFramebuffer(gl.FRAMEBUFFER, pair.surfaceA.fbo);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.BLEND);
    gl.useProgram(blendPass.program);
    this.bindQuadAttribs(blendPass.attribs);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTarget.tex);
    if (blendPass.uniforms.upperTexture) gl.uniform1i(blendPass.uniforms.upperTexture, 0);
    if (blendPass.uniforms.lowerTexture) gl.uniform1i(blendPass.uniforms.lowerTexture, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.stats.passes += 1;
    gl.activeTexture(gl.TEXTURE0);
    return pair.surfaceA.tex;
  },
};
