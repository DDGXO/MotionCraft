import {
  evaluateScalarChannel,
  evaluateShapeParams,
  formatRgbaString,
  shouldRunEffectCategory,
} from '../../../core/geometry/geometry.js';
import {
  drawingRevealWindow,
  layerLocalSeconds,
  polylineLengths,
  slicePolyline,
  strokeColourOverride,
} from '../passes/webgl-passes-utility-effects.js';
import {
  clearFramebuffer,
  shadowSettings,
  strokeSettings,
} from './webgl-layer-draw-shared.js';

export const layerFinishingMethods = {
  drawPlacedMediaToTarget(placed, target, surfaceWidth, surfaceHeight) {
    const gl = this.gl;
    const matrix = placed.matrix;
    const clipMatrix = this.mediaClipMatrixScratch;
    clipMatrix[0] = 2 * matrix[0] / surfaceWidth;
    clipMatrix[1] = -2 * matrix[1] / surfaceHeight;
    clipMatrix[2] = 0;
    clipMatrix[3] = 2 * matrix[2] / surfaceWidth;
    clipMatrix[4] = -2 * matrix[3] / surfaceHeight;
    clipMatrix[5] = 0;
    clipMatrix[6] = 2 * matrix[4] / surfaceWidth - 1;
    clipMatrix[7] = 1 - 2 * matrix[5] / surfaceHeight;
    clipMatrix[8] = 1;

    const sourceRect = placed.sourceRect;
    const uvLeft = sourceRect[0] / placed.sourceWidth;
    const uvTop = sourceRect[1] / placed.sourceHeight;
    const uvRight = (sourceRect[0] + sourceRect[2]) / placed.sourceWidth;
    const uvBottom = (sourceRect[1] + sourceRect[3]) / placed.sourceHeight;

    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, surfaceWidth, surfaceHeight);
    gl.disable(gl.BLEND);
    clearFramebuffer(gl);
    gl.useProgram(this.videoProgram);
    this.bindQuadAttribs(this.videoAttribs);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, placed.tex);
    const uniforms = this.videoUniforms;
    if (uniforms.u_image) gl.uniform1i(uniforms.u_image, 0);
    if (uniforms.u_sizePx) gl.uniform2f(uniforms.u_sizePx, placed.width, placed.height);
    if (uniforms.u_uvRect) {
      gl.uniform4f(uniforms.u_uvRect, uvLeft, uvTop, uvRight, uvBottom);
    }
    if (uniforms.u_transform) {
      gl.uniformMatrix3fv(uniforms.u_transform, false, clipMatrix);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    if (placed.video) this.stats.videoPasses += 1;
  },

  drawPlacedVideoToRaster(placed) {
    const ctx = this.rasterCtx;
    if (!ctx || !placed || !placed.video || !placed.sourceRect || !placed.matrix) return;
    if (placed.video.readyState < 2) return;
    const matrix = placed.matrix;
    const sourceRect = placed.sourceRect;
    ctx.save();
    ctx.setTransform(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5]);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(
      placed.video,
      sourceRect[0], sourceRect[1], sourceRect[2], sourceRect[3],
      -placed.width / 2, -placed.height / 2, placed.width, placed.height,
    );
    ctx.restore();
  },

  handleDirectVideoError(error) {
    const message = error && error.message ? String(error.message) : String(error);
    const headline = message.split('\n')[0];
    if (error && (error.name === 'SecurityError' || /security/i.test(message))) {
      if (!this.directVideoEnabled) return;
      this.directVideoEnabled = false;
      this.log(
        '[SCENE] Video texture path turned off (' + headline
        + '). Falling back to 2D canvas raster.',
      );
      return;
    }
    if (!this.videoFallbackWarningShown) {
      this.videoFallbackWarningShown = true;
      this.log('[SCENE] Video frame skipped to canvas path: ' + headline);
    }
  },

  layerOverdrawReach(layer) {
    if (layer.overdrawCacheFrame === this.frameCounter) return layer.cachedOverdraw;
    let widestOverdraw = 0;
    if (layer.effects) {
      const experimentalProfile = this.experimentalProfile;
      for (const effect of layer.effects) {
        if (effect.disabled) continue;
        if (effect.hidden === true || effect.hidden === 'true') continue;
        const entry = this.programs.get(effect.id);
        const definition = entry && entry.definition;
        if (!definition || !definition.overdraw) continue;
        if (experimentalProfile && !shouldRunEffectCategory(definition, experimentalProfile)) continue;
        let overdraw = Number.isFinite(definition.maxOverdraw)
          ? definition.maxOverdraw
          : 0;
        if (experimentalProfile && overdraw > experimentalProfile.overdrawCap) overdraw = experimentalProfile.overdrawCap;
        if (overdraw > widestOverdraw) widestOverdraw = overdraw;
      }
    }
    layer.overdrawCacheFrame = this.frameCounter;
    layer.cachedOverdraw = widestOverdraw;
    return widestOverdraw;
  },

  applyLayerShadow(ctx, layer) {
    // The WebGL border/shadow pass shades the finished raster; the
    // canvas shadow is only for the 2D embedded fallback, otherwise
    // the shadow lands twice and its alpha is counted twice.
    if (this.canvasBorderShadowSuppressed) return false;
    const shadow = shadowSettings(layer);
    const enabled = layer.shadowEnabled !== undefined
      ? Boolean(layer.shadowEnabled)
      : Boolean(
        layer.shadow && layer.shadow.enabled !== false
        && (layer.shadow.size > 0
          || (layer.shadow.offset && (layer.shadow.offset[0] || layer.shadow.offset[1]))),
      );
    if (!enabled) return false;
    if (shadow.radius <= 0 && shadow.offsetX === 0 && shadow.offsetY === 0) return false;
    const scale = this.workHeight / (layer.ownerScene || this.scene).height;
    const color = shadow.color;
    const alpha = (color[3] !== undefined ? color[3] : 1)
      * Math.max(0, Math.min(1, shadow.alpha));
    ctx.shadowColor = 'rgba('
      + Math.round(color[0] * 255) + ', '
      + Math.round(color[1] * 255) + ', '
      + Math.round(color[2] * 255) + ', '
      + alpha.toFixed(3) + ')';
    ctx.shadowBlur = shadow.radius * scale;
    ctx.shadowOffsetX = shadow.offsetX * scale;
    ctx.shadowOffsetY = shadow.offsetY * scale;
    return true;
  },

  // Outline polyline in raster coordinates, used to clip the stroke by arc
  // length for Drawing Reveal.
  layerOutlinePoints(layer, width, height, cornerRadius, scale) {
    const shapeType = layer.shapeType || 'motioncraft.shape.rectangle';
    const shapeDefinition = this.shapeDefs && this.shapeDefs.get(shapeType);
    if (shapeDefinition) {
      try {
        const points = shapeDefinition.buildOutline(
          evaluateShapeParams(shapeDefinition, layer, layerLocalSeconds(layer)),
        );
        if (points && points.length) {
          const mapped = points.map((point) => [point[0] * scale, point[1] * scale]);
          const usable = mapped.every(
            (point) => Number.isFinite(point[0]) && Number.isFinite(point[1]),
          ) && mapped.some((point) => point[0] !== 0 || point[1] !== 0);
          if (usable) {
            mapped.push(mapped[0].slice());
            return mapped;
          }
        }
      } catch {
        // fall through to the built-in outlines below
      }
    }
    const halfWidth = width / 2;
    const halfHeight = height / 2;
    if (shapeType === 'motioncraft.shape.circle'
      || shapeType === 'motioncraft.shape.pie-slice') {
      const points = [];
      let startAngle = 0;
      let endAngle = Math.PI * 2;
      if (shapeType === 'motioncraft.shape.pie-slice') {
        const channelTimeSec = layerLocalSeconds(layer);
        startAngle = (layer.startAngle
          ? evaluateScalarChannel(layer.startAngle, channelTimeSec) : 0) * Math.PI / 180;
        endAngle = (layer.endAngle
          ? evaluateScalarChannel(layer.endAngle, channelTimeSec) : 360) * Math.PI / 180;
        points.push([0, 0]);
      }
      const steps = 96;
      for (let step = 0; step <= steps; step += 1) {
        const angle = startAngle + (endAngle - startAngle) * step / steps;
        points.push([
          Math.cos(angle) * Math.max(0.5, halfWidth),
          Math.sin(angle) * Math.max(0.5, halfHeight),
        ]);
      }
      if (shapeType === 'motioncraft.shape.pie-slice') points.push([0, 0]);
      return points;
    }
    if (shapeType === 'motioncraft.shape.rounded-rectangle' && cornerRadius > 0.5) {
      const radius = Math.min(cornerRadius, Math.min(width, height) / 2);
      const corners = [
        [halfWidth - radius, -halfHeight + radius, -Math.PI / 2],
        [halfWidth - radius, halfHeight - radius, 0],
        [-halfWidth + radius, halfHeight - radius, Math.PI / 2],
        [-halfWidth + radius, -halfHeight + radius, Math.PI],
      ];
      const points = [];
      for (const [centerX, centerY, startAngle] of corners) {
        const steps = 16;
        for (let step = 0; step <= steps; step += 1) {
          const angle = startAngle + (Math.PI / 2) * step / steps;
          points.push([
            centerX + Math.cos(angle) * radius,
            centerY + Math.sin(angle) * radius,
          ]);
        }
      }
      points.push(points[0].slice());
      return points;
    }
    return [
      [-halfWidth, -halfHeight],
      [halfWidth, -halfHeight],
      [halfWidth, halfHeight],
      [-halfWidth, halfHeight],
      [-halfWidth, -halfHeight],
    ];
  },

  drawLayerStroke(ctx, layer, width, height, cornerRadius) {
    if (this.canvasBorderShadowSuppressed) return;
    const stroke = strokeSettings(layer);
    if (!stroke.enabled || stroke.width <= 0) return;
    const scale = this.workHeight / (layer.ownerScene || this.scene).height;
    const lineWidth = stroke.width * scale;
    const hasCustomShape = Boolean(
      layer.shapeType && layer.shapeType !== 'motioncraft.shape.rectangle' && layer.shapeType !== '',
    );
    const traceOutline = (targetCtx) => {
      if (hasCustomShape) {
        this.traceLayerShapePath(targetCtx, layer, width, height, cornerRadius);
      } else {
        targetCtx.beginPath();
        targetCtx.rect(-width / 2, -height / 2, width, height);
      }
    };

    const colourOverride = strokeColourOverride(layer, layerLocalSeconds(layer));
    const reveal = drawingRevealWindow(layer, layerLocalSeconds(layer));

    ctx.save();
    ctx.strokeStyle = colourOverride
      ? formatRgbaString(colourOverride)
      : stroke.color;
    ctx.lineCap = stroke.cap;
    ctx.lineJoin = stroke.join;
    if (reveal) {
      if (stroke.position === 'inside') {
        traceOutline(ctx);
        ctx.clip();
      } else if (stroke.position === 'outside') {
        traceOutline(ctx);
        ctx.rect(-100000, -100000, 200000, 200000);
        ctx.clip('evenodd');
      }
      const points = this.layerOutlinePoints(layer, width, height, cornerRadius, scale);
      const { lengths, total } = polylineLengths(points);
      if (total > 0) {
        const visible = slicePolyline(
          points, lengths, reveal.from * total, reveal.to * total,
        );
        ctx.beginPath();
        visible.forEach((point, index) => {
          if (index === 0) ctx.moveTo(point[0], point[1]);
          else ctx.lineTo(point[0], point[1]);
        });
        ctx.lineWidth = stroke.position === 'centered' ? lineWidth : lineWidth * 2;
        ctx.stroke();
      }
    } else if (stroke.position === 'inside') {
      traceOutline(ctx);
      ctx.clip();
      traceOutline(ctx);
      ctx.lineWidth = lineWidth * 2;
      ctx.stroke();
    } else if (stroke.position === 'outside') {
      traceOutline(ctx);
      ctx.rect(-100000, -100000, 200000, 200000);
      ctx.clip('evenodd');
      traceOutline(ctx);
      ctx.lineWidth = lineWidth * 2;
      ctx.stroke();
    } else {
      traceOutline(ctx);
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
    ctx.restore();
  },
};
