import { parseHexColor } from '../../../core/easing/easing.js';
import { evaluateChannelInto } from '../../../core/geometry/geometry.js';
import { sharedRuntimeState } from '../../../core/state/runtime-shared.js';
import {
  errorHeadline,
  shadowSettings,
  strokeSettings,
} from './webgl-layer-draw-shared.js';
import {
  layerLocalSeconds,
  strokeColourOverride,
} from '../passes/webgl-passes-utility-effects.js';

// Border and shadow are built from the internal border and
// internal shadow effect models:
//
// Border is an exact two-pass distance transform, not a radial
// dilation guess. Pass one walks the X axis and records, per pixel,
// the distance to the nearest opaque pixel and to the nearest
// transparent pixel, packed into two 8-bit pairs. Pass two walks
// the Y axis over that buffer, combines both axes with length(),
// and shades each border layer with a
// smoothstep(1 - 1.5/size, 1, distance/size) falloff. Outside borders
// composite under the layer masked by (1 - alpha), inside borders
// over it masked by alpha, centered borders over it unmasked, in
// list order, up to eight layers.
//
// Shadow is a true separable Gaussian: a horizontal pass then a
// vertical pass over a half-resolution buffer, using incremental
// Gaussian weights, paired-tap linear sampling, and truncation at
// 2.14596602 sigma. The layer shadow size is the blur radius in scene
// units; the internal sigma works out to half the radius in pixels
// (sigma * rate 0.5 at downsample 2), so sigmaPx = radiusPx / 2.
// The shadow composites under the layer masked by (1 - alpha)
// in the final pass, so alpha is never counted twice.
// Direction "inside" (the internal shadow model has no such parameter;
// it only arrives through imported data) renders a real inner shadow:
// the blurred complement clipped to the layer alpha, band on the side
// opposite the offset.

const MAX_BORDERS = 8;

function borderEntries(layer, stroke, strokeSize, strokeColor) {
  const entries = [];
  if (Array.isArray(layer.borders)) {
    for (const border of layer.borders) {
      if (!border || border.enabled === false) continue;
      const size = Number(border.size);
      if (!(size > 0)) continue;
      const color = typeof border.color === 'string'
        ? parseHexColor(border.color)
        : (border.color || [1, 1, 1, 1]);
      if (!color || !(color[3] > 0.001)) continue;
      entries.push({
        size,
        color,
        position: border.direction || border.position || 'outside',
      });
      if (entries.length >= MAX_BORDERS) break;
    }
    if (entries.length) return entries;
  }
  if (stroke.enabled && strokeSize > 0 && strokeColor && strokeColor[3] > 0.001) {
    entries.push({ size: strokeSize, color: strokeColor, position: stroke.position });
  }
  return entries;
}

export const borderShadowPassMethods = {
  getBorderShadowProgram(name) {
    if (!this.borderShadowPrograms) this.borderShadowPrograms = {};
    if (this.borderShadowPrograms[name] !== undefined) {
      return this.borderShadowPrograms[name];
    }
    const isWebGL2 = this.webglVersion >= 2;
    const header = isWebGL2
      ? '#version 300 es\nprecision highp float;\nin vec2 v_texCoord;\nout vec4 fragmentColorOutput;\n'
      : 'precision highp float;\nvarying vec2 v_texCoord;\n';
    const out = isWebGL2 ? 'fragmentColorOutput' : 'gl_FragColor';
    const tex = isWebGL2 ? 'texture' : 'texture2D';
    // Dynamic loop bounds keep the distance walk at the border size
    // instead of a fixed 512 steps; WebGL1 needs constant bounds.
    const distLoop = (axis) => (isWebGL2
      ? 'for (float ' + axis + ' = -u_radius; ' + axis + ' < u_radius; ' + axis + ' += 1.0)'
      : 'for (int i = -256; i < 256; i++) { float ' + axis + ' = float(i); if (abs(' + axis + ') <= u_radius)');
    const blurLoop = isWebGL2
      ? 'for (int tap = 0; float(tap) * 2.0 < numBlurPixelsPerSide && tap < 128; tap++)'
      : 'for (int tap = 0; tap < 128; tap++)';
    const bodies = {
      // Distance transform, X axis. rg = distance to nearest opaque,
      // ba = distance to nearest transparent, packed-float encoding.
      distX: `
uniform sampler2D u_image;
uniform vec2 u_texel;
uniform float u_radius;
// Distances travel between passes as a fraction of the
// search cap, split across two 8-bit channels: whole 1/255
// steps in the first channel, the leftover fraction of a
// step in the second.
vec2 packDistance(float dist, float cap) {
    float steps = clamp(dist / cap, 0.0, 1.0) * 65025.0;
    float whole = floor(steps / 255.0);
    return vec2(whole, steps - whole * 255.0) / 255.0;
}
void main() {
    float nearestOpaque = u_radius * 2.0;
    float nearestClear = u_radius * 2.0;
    ${distLoop('x')} {
            float a = ${tex}(u_image, v_texCoord + vec2(x * u_texel.x, 0.0)).a;
            if (a > 0.0) nearestOpaque = min(nearestOpaque, abs(x));
            // Below one 8-bit alpha step (1/255) counts as clear.
            if (a < 0.00392157) nearestClear = min(nearestClear, abs(x));
    }${isWebGL2 ? '' : '}'}
    float cap = max(u_radius * 2.0, 1.0);
    ${out} = vec4(packDistance(nearestOpaque, cap), packDistance(nearestClear, cap));
}
`,
      // Distance transform, Y axis, plus border shading. u_borders
      // holds sizePx, direction (-1 in, 0 center, 1 out) per layer;
      // u_borderColors holds premultiplied-ready rgba per layer.
      distY: `
uniform sampler2D u_image;
uniform sampler2D u_mask;
uniform sampler2D u_dist;
uniform vec2 u_texel;
uniform float u_radius;
uniform vec2 u_borders[${MAX_BORDERS}];
uniform vec4 u_borderColors[${MAX_BORDERS}];
uniform int u_borderCount;
float unpackDistance(vec2 packed, float cap) {
    return dot(packed, vec2(255.0, 1.0)) / 255.0 * cap;
}
void main() {
    float nearestOpaque = u_radius * 2.0;
    float nearestClear = u_radius * 2.0;
    float cap = max(u_radius * 2.0, 1.0);
    ${distLoop('y')} {
            vec4 distSample = ${tex}(u_dist, v_texCoord + vec2(0.0, y * u_texel.y));
            float xOpaque = unpackDistance(distSample.rg, cap);
            float xClear = unpackDistance(distSample.ba, cap);
            nearestOpaque = min(nearestOpaque, length(vec2(xOpaque, abs(y))));
            nearestClear = min(nearestClear, length(vec2(xClear, abs(y))));
    }${isWebGL2 ? '' : '}'}
    float nearestMid = max(nearestOpaque, nearestClear);
    vec4 original = ${tex}(u_image, v_texCoord);
    float maskAlpha = ${tex}(u_mask, v_texCoord).a;
    vec4 result = original;
    for (int i = 0; i < ${MAX_BORDERS}; i++) {
        if (i < u_borderCount) {
            float size = u_borders[i].x;
            float direction = u_borders[i].y;
            vec4 color = u_borderColors[i];
            if (size > 0.003) {
                float borderDistance = direction < -0.5 ? nearestClear
                    : (direction > 0.5 ? nearestOpaque : nearestMid);
                float falloff = 1.0 - smoothstep(1.0 - 1.5 / size, 1.0, borderDistance / size);
                vec4 layer = vec4(color.rgb * color.a, color.a) * falloff;
                if (direction < -0.5) {
                    layer *= maskAlpha;
                    result = layer + result * (1.0 - layer.a);
                } else if (direction > 0.5) {
                    layer *= (1.0 - maskAlpha);
                    result = result + layer * (1.0 - result.a);
                } else {
                    result = layer + result * (1.0 - layer.a);
                }
            }
        }
    }
    ${out} = result;
}
`,
      // One separable Gaussian axis over the alpha channel, with
      // incremental weights with paired linear taps. u_axis is the
      // step in uv for one full-resolution pixel along the axis;
      // u_shift offsets the sample centre (shadow offset, applied
      // once on the horizontal pass). Alpha only: the shadow colour
      // is applied in the composite pass.
      blurAxis: `
uniform sampler2D u_image;
uniform vec2 u_axis;
uniform vec2 u_shift;
uniform float u_sigma;
void main() {
    vec2 st = v_texCoord - u_shift;
    if (u_sigma <= 0.0) {
        float a = (st.x >= 0.0 && st.x <= 1.0 && st.y >= 0.0 && st.y <= 1.0)
            ? ${tex}(u_image, st).a : 0.0;
        ${out} = vec4(0.0, 0.0, 0.0, a);
        return;
    }
    const float PI = 3.14159265;
    float numBlurPixelsPerSide = 2.14596602 * u_sigma;
    highp vec3 incrementalGaussian;
    incrementalGaussian.x = 1.0 / (sqrt(2.0 * PI) * u_sigma);
    incrementalGaussian.y = exp(-0.5 / (u_sigma * u_sigma));
    incrementalGaussian.z = incrementalGaussian.y * incrementalGaussian.y;
    float avgValue = 0.0;
    highp float coefficientSum = 0.0;
    if (st.x >= 0.0 && st.x <= 1.0 && st.y >= 0.0 && st.y <= 1.0) {
        avgValue += ${tex}(u_image, st).a * incrementalGaussian.x;
    }
    coefficientSum += incrementalGaussian.x;
    ${blurLoop} {
        float i = 1.0 + float(tap) * 2.0;
        if (i <= numBlurPixelsPerSide) {
            float offset0 = i;
            float offset1 = i + 1.0;
            incrementalGaussian.xy *= incrementalGaussian.yz;
            coefficientSum += 2.0 * incrementalGaussian.x;
            float weight0 = incrementalGaussian.x;
            incrementalGaussian.xy *= incrementalGaussian.yz;
            coefficientSum += 2.0 * incrementalGaussian.x;
            float weight1 = incrementalGaussian.x;
            float weightL = weight0 + weight1;
            float offsetL = (offset0 * weight0 + offset1 * weight1) / weightL;
            vec2 stL = st - offsetL * u_axis;
            vec2 stR = st + offsetL * u_axis;
            if (stL.x >= 0.0 && stL.x <= 1.0 && stL.y >= 0.0 && stL.y <= 1.0) {
                avgValue += ${tex}(u_image, stL).a * weightL;
            }
            if (stR.x >= 0.0 && stR.x <= 1.0 && stR.y >= 0.0 && stR.y <= 1.0) {
                avgValue += ${tex}(u_image, stR).a * weightL;
            }
        }
    }
    ${out} = vec4(0.0, 0.0, 0.0, avgValue / coefficientSum);
}
`,
      // Composite the blurred shadow alpha with the layer. Outside:
      // under the layer, masked by (1 - alpha).
      // Inside: blurred complement clipped to the layer alpha, over
      // the layer fill.
      shadowComposite: `
uniform sampler2D u_image;
uniform sampler2D u_shadow;
uniform vec4 u_sc;
uniform float u_inside;
void main() {
    vec4 original = ${tex}(u_image, v_texCoord);
    float blurred = ${tex}(u_shadow, v_texCoord).a;
    vec4 result;
    if (u_inside > 0.5) {
        float innerAlpha = clamp(1.0 - blurred, 0.0, 1.0) * original.a;
        vec4 layer = vec4(u_sc.rgb * u_sc.a, u_sc.a) * innerAlpha;
        result = layer + original * (1.0 - layer.a);
    } else {
        float shadowAlpha = blurred * (1.0 - original.a);
        vec4 layer = vec4(u_sc.rgb * u_sc.a, u_sc.a) * shadowAlpha;
        result = original + layer * (1.0 - original.a);
    }
    ${out} = result;
}
`,
    };
    let compiled = null;
    try {
      const program = this.linkProgram(
        this.getBlitVertexShaderSource(), header + bodies[name],
      );
      compiled = {
        program,
        uniforms: this.collectUniformLocations(program),
        attribs: this.collectAttribLocations(program),
      };
    } catch (error) {
      this.log('[SCENE] Program border/shadow ' + name + ' failed: ' + errorHeadline(error));
    }
    this.borderShadowPrograms[name] = compiled;
    return compiled;
  },

  applyBorderShadowPass(layer, placed, pair, surfaceWidth, surfaceHeight) {
    const playheadSec = this.playheadTimeMsOverride !== undefined
      ? this.playheadTimeMsOverride / 1000
      : sharedRuntimeState.playheadTimeMs / 1000;
    // Keyframe time is layer-relative seconds; the renderer stamps the
    // raw local time on the layer, which also covers embedded scenes.
    const channelTimeSec = layer.localTimeMs !== undefined
      ? layerLocalSeconds(layer)
      : Math.max(0, playheadSec - (layer.startMs || 0) / 1000);
    const stroke = strokeSettings(layer);
    let strokeSize = stroke.width;
    if (layer.strokeKeyable && layer.strokeKeyable.keyframes && layer.strokeKeyable.keyframes.length) {
      strokeSize = evaluateChannelInto(layer.strokeKeyable, channelTimeSec)[0] || 0;
    }
    const colourOverride = strokeColourOverride(layer);
    const strokeColor = colourOverride || (layer.strokeColor
      ? (typeof layer.strokeColor === 'string'
        ? parseHexColor(layer.strokeColor)
        : layer.strokeColor)
      : (layer.border && layer.border.color ? layer.border.color : [1, 1, 1, 1]));
    const borders = borderEntries(layer, stroke, strokeSize, strokeColor);

    const shadow = shadowSettings(layer);
    let shadowSize = shadow.radius;
    if (layer.shadowKeyable && layer.shadowKeyable.keyframes && layer.shadowKeyable.keyframes.length) {
      shadowSize = evaluateChannelInto(layer.shadowKeyable, channelTimeSec)[0] || 0;
    }
    const shadowColor = layer.shadowColor
      ? (typeof layer.shadowColor === 'string'
        ? parseHexColor(layer.shadowColor)
        : layer.shadowColor.slice())
      : (layer.shadow && layer.shadow.color ? layer.shadow.color.slice() : [0, 0, 0, 1]);
    if (Array.isArray(shadowColor)) {
      shadowColor[3] = (shadowColor[3] !== undefined ? shadowColor[3] : 1) * shadow.alpha;
    }
    const shadowOffset = [shadow.offsetX, shadow.offsetY];
    const shadowInside = Boolean(
      layer.shadow && layer.shadow.direction === 'inside',
    );

    const hasBorder = borders.length > 0;
    const hasShadow = Boolean(
      shadow.enabled && shadowColor && shadowColor[3] > 0.001
      && (shadowSize > 0 || shadowOffset[0] !== 0 || shadowOffset[1] !== 0),
    );
    if (!hasBorder && !hasShadow) return false;

    const gl = this.gl;
    const matrix = placed.matrix;
    const sceneScale = this.workHeight / (layer.ownerScene || this.scene).height;
    const matrixScale = Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2])) || 1;
    const pixelScale = sceneScale * matrixScale;
    const borderSizesPx = borders.map((border) => border.size * pixelScale);
    const maxBorderPx = hasBorder ? Math.max(...borderSizesPx) : 0;
    const shadowRadiusPx = hasShadow ? shadowSize * pixelScale : 0;
    const shadowSigmaPx = shadowRadiusPx * 0.5;

    let shadowShiftU = 0;
    let shadowShiftV = 0;
    let shadowReachPx = 0;
    if (hasShadow) {
      const offsetX = shadowOffset[0] || 0;
      const offsetY = shadowOffset[1] || 0;
      const shiftedX = sceneScale * (matrix[0] * offsetX + matrix[2] * offsetY);
      const shiftedY = sceneScale * (matrix[1] * offsetX + matrix[3] * offsetY);
      shadowShiftU = shiftedX / surfaceWidth;
      shadowShiftV = -shiftedY / surfaceHeight;
      shadowReachPx = Math.max(Math.abs(shiftedX), Math.abs(shiftedY));
    }

    const halfWidth = placed.width / 2;
    const halfHeight = placed.height / 2;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let corner = 0; corner < 4; corner += 1) {
      const localX = corner & 1 ? halfWidth : -halfWidth;
      const localY = corner & 2 ? halfHeight : -halfHeight;
      const screenX = matrix[0] * localX + matrix[2] * localY + matrix[4];
      const screenY = matrix[1] * localX + matrix[3] * localY + matrix[5];
      if (screenX < minX) minX = screenX;
      if (screenX > maxX) maxX = screenX;
      if (screenY < minY) minY = screenY;
      if (screenY > maxY) maxY = screenY;
    }
    const blurReachPx = Math.ceil(2.14596602 * shadowSigmaPx) + 2;
    const paddingPx = maxBorderPx + blurReachPx + shadowReachPx + 2;
    const regionLeft = Math.max(0, Math.floor(minX - paddingPx));
    const regionRight = Math.min(surfaceWidth, Math.ceil(maxX + paddingPx));
    const regionTop = Math.max(0, Math.floor(minY - paddingPx));
    const regionBottom = Math.min(surfaceHeight, Math.ceil(maxY + paddingPx));
    if (!(regionRight > regionLeft && regionBottom > regionTop)) return false;

    const identityMatrix = this.identityMatrix3Scratch
      || (this.identityMatrix3Scratch = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]));
    const scratch = this.acquireRenderTarget(
      surfaceWidth, surfaceHeight, 'fx:border-shadow:',
    );
    let passes = 0;

    const runPass = (pass, target, width, height, setup) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, width, height);
      gl.useProgram(pass.program);
      this.bindQuadAttribs(pass.attribs);
      if (pass.uniforms.u_transform) {
        gl.uniformMatrix3fv(pass.uniforms.u_transform, false, identityMatrix);
      }
      setup(pass.uniforms);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      passes += 1;
    };
    const bindTexture = (unit, texture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    };
    // Intermediate buffers are read with an offset by the next pass,
    // so their scissor grows by that reach; otherwise stale texels
    // outside the region leak into the region edge as a hard band.
    const setScissor = (expandPx) => {
      const left = Math.max(0, regionLeft - expandPx);
      const right = Math.min(surfaceWidth, regionRight + expandPx);
      const top = Math.max(0, regionTop - expandPx);
      const bottom = Math.min(surfaceHeight, regionBottom + expandPx);
      gl.scissor(left, surfaceHeight - bottom, right - left, bottom - top);
    };

    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(
      regionLeft,
      surfaceHeight - regionBottom,
      regionRight - regionLeft,
      regionBottom - regionTop,
    );
    gl.disable(gl.BLEND);

    // The layer itself lives in pair.surfaceA; every stage writes to
    // scratch surfaces and the final composite lands back in
    // pair.surfaceA, so the effect chain sees one finished texture.
    // Shadow runs first (it sits under the layer), border second
    // (it shades over and under the layer edge); the border distance
    // transform reads the shadowed alpha only outside the layer,
    // where the shadow alpha is below the opaque threshold in the
    // common case. To keep the border tied to the layer silhouette
    // rather than the shadow, the distance passes read the pristine
    // copy in scratch.surfaceB.
    let currentTex = pair.surfaceA.tex;
    const pristine = scratch.surfaceB;
    runPass(
      { program: this.blitProgram, uniforms: this.blitUniforms, attribs: this.blitAttribs },
      pristine, surfaceWidth, surfaceHeight,
      (uniforms) => {
        bindTexture(0, currentTex);
        if (uniforms.u_image) gl.uniform1i(uniforms.u_image, 0);
        if (uniforms.u_alpha) gl.uniform1f(uniforms.u_alpha, 1);
      },
    );

    if (hasShadow) {
      const blurPass = this.getBorderShadowProgram('blurAxis');
      const compositePass = this.getBorderShadowProgram('shadowComposite');
      if (blurPass && compositePass) {
        // Half-resolution blur buffers at downsample 2.
        const halfWidthPx = Math.max(1, Math.ceil(surfaceWidth / 2));
        const halfHeightPx = Math.max(1, Math.ceil(surfaceHeight / 2));
        const blurPair = this.acquireRenderTarget(
          halfWidthPx, halfHeightPx, 'fx:border-shadow-blur:',
        );
        const blurExpand = Math.ceil(blurReachPx / 2) + 2;
        gl.scissor(
          Math.max(0, Math.floor(regionLeft / 2) - blurExpand),
          Math.max(0, Math.floor((surfaceHeight - regionBottom) / 2) - blurExpand),
          Math.ceil((regionRight - regionLeft) / 2) + 1 + blurExpand * 2,
          Math.ceil((regionBottom - regionTop) / 2) + 1 + blurExpand * 2,
        );
        runPass(blurPass, blurPair.surfaceA, halfWidthPx, halfHeightPx, (uniforms) => {
          bindTexture(0, pristine.tex);
          if (uniforms.u_image) gl.uniform1i(uniforms.u_image, 0);
          if (uniforms.u_axis) gl.uniform2f(uniforms.u_axis, 1 / surfaceWidth, 0);
          if (uniforms.u_shift) gl.uniform2f(uniforms.u_shift, shadowShiftU, shadowShiftV);
          if (uniforms.u_sigma) gl.uniform1f(uniforms.u_sigma, shadowSigmaPx);
        });
        runPass(blurPass, blurPair.surfaceB, halfWidthPx, halfHeightPx, (uniforms) => {
          bindTexture(0, blurPair.surfaceA.tex);
          if (uniforms.u_image) gl.uniform1i(uniforms.u_image, 0);
          if (uniforms.u_axis) gl.uniform2f(uniforms.u_axis, 0, 1 / surfaceHeight);
          if (uniforms.u_shift) gl.uniform2f(uniforms.u_shift, 0, 0);
          if (uniforms.u_sigma) gl.uniform1f(uniforms.u_sigma, shadowSigmaPx);
        });
        setScissor(0);
        runPass(compositePass, pair.surfaceB, surfaceWidth, surfaceHeight, (uniforms) => {
          bindTexture(0, pristine.tex);
          if (uniforms.u_image) gl.uniform1i(uniforms.u_image, 0);
          bindTexture(1, blurPair.surfaceB.tex);
          if (uniforms.u_shadow) gl.uniform1i(uniforms.u_shadow, 1);
          if (uniforms.u_sc) {
            gl.uniform4f(uniforms.u_sc, shadowColor[0], shadowColor[1], shadowColor[2], shadowColor[3]);
          }
          if (uniforms.u_inside) gl.uniform1f(uniforms.u_inside, shadowInside ? 1 : 0);
        });
        currentTex = pair.surfaceB.tex;
      }
    }

    if (hasBorder) {
      const distXPass = this.getBorderShadowProgram('distX');
      const distYPass = this.getBorderShadowProgram('distY');
      if (distXPass && distYPass) {
        const radiusPx = Math.min(255, Math.ceil(maxBorderPx));
        setScissor(radiusPx + 1);
        runPass(distXPass, scratch.surfaceA, surfaceWidth, surfaceHeight, (uniforms) => {
          bindTexture(0, pristine.tex);
          if (uniforms.u_image) gl.uniform1i(uniforms.u_image, 0);
          if (uniforms.u_texel) gl.uniform2f(uniforms.u_texel, 1 / surfaceWidth, 1 / surfaceHeight);
          if (uniforms.u_radius) gl.uniform1f(uniforms.u_radius, radiusPx);
        });
        const target = currentTex === pair.surfaceB.tex ? pair.surfaceA : pair.surfaceB;
        setScissor(0);
        runPass(distYPass, target, surfaceWidth, surfaceHeight, (uniforms) => {
          bindTexture(0, currentTex);
          if (uniforms.u_image) gl.uniform1i(uniforms.u_image, 0);
          bindTexture(1, scratch.surfaceA.tex);
          if (uniforms.u_dist) gl.uniform1i(uniforms.u_dist, 1);
          bindTexture(2, pristine.tex);
          if (uniforms.u_mask) gl.uniform1i(uniforms.u_mask, 2);
          if (uniforms.u_texel) gl.uniform2f(uniforms.u_texel, 1 / surfaceWidth, 1 / surfaceHeight);
          if (uniforms.u_radius) gl.uniform1f(uniforms.u_radius, radiusPx);
          if (uniforms.u_borderCount) gl.uniform1i(uniforms.u_borderCount, borders.length);
          if (uniforms.u_borders) {
            const flat = new Float32Array(MAX_BORDERS * 2);
            borders.forEach((border, index) => {
              flat[index * 2] = borderSizesPx[index];
              flat[index * 2 + 1] = border.position === 'inside'
                ? -1
                : (border.position === 'centered' || border.position === 'center' ? 0 : 1);
            });
            gl.uniform2fv(uniforms.u_borders, flat);
          }
          if (uniforms.u_borderColors) {
            const flat = new Float32Array(MAX_BORDERS * 4);
            borders.forEach((border, index) => {
              flat.set(border.color.slice(0, 4), index * 4);
            });
            gl.uniform4fv(uniforms.u_borderColors, flat);
          }
        });
        currentTex = target.tex;
      }
    }

    if (currentTex !== pair.surfaceA.tex) {
      runPass(
        { program: this.blitProgram, uniforms: this.blitUniforms, attribs: this.blitAttribs },
        pair.surfaceA, surfaceWidth, surfaceHeight,
        (uniforms) => {
          bindTexture(0, currentTex);
          if (uniforms.u_image) gl.uniform1i(uniforms.u_image, 0);
          if (uniforms.u_alpha) gl.uniform1f(uniforms.u_alpha, 1);
        },
      );
    }
    gl.disable(gl.SCISSOR_TEST);
    this.stats.passes += passes;
    return true;
  },
};
