import {
  computeMediaDrawSize,
  computeMediaSourceCrop,
  convertPointsToPathCommands,
  evaluateScalarChannel,
  evaluateShapeParams,
  resolveEffectiveRotationDeg,
  UNIT_SCALE_2D,
} from '../../../core/geometry/geometry.js';

export const canvasMediaMethods = {
  drawMediaIntoRect(ctx, media, x, y, width, height, fillMode, layer) {
    if (!media) {
      ctx.fillStyle = 'rgba(70,70,90,0.6)';
      ctx.fillRect(x, y, width, height);
      return;
    }
    if (media.tagName === 'VIDEO' && media.readyState < 2) return;
    if (media.tagName === 'IMG' && (!media.complete || !media.naturalWidth)) return;
    const sourceWidth = media.videoWidth || media.naturalWidth || media.width || 1;
    const sourceHeight = media.videoHeight || media.naturalHeight || media.height || 1;
    const rotationDeg = resolveEffectiveRotationDeg(layer, sourceWidth, sourceHeight);
    if (rotationDeg) {
      const drawSize = computeMediaDrawSize(
        rotationDeg, sourceWidth, sourceHeight, width, height, fillMode,
      );
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, width, height);
      ctx.clip();
      ctx.translate(x + width / 2, y + height / 2);
      ctx.rotate(rotationDeg * Math.PI / 180);
      ctx.drawImage(
        media, 0, 0, sourceWidth, sourceHeight,
        -drawSize.dw / 2, -drawSize.dh / 2, drawSize.dw, drawSize.dh,
      );
      ctx.restore();
      return;
    }
    if (fillMode === 'stretch') {
      ctx.drawImage(media, x, y, width, height);
      return;
    }
    const crop = computeMediaSourceCrop(fillMode, sourceWidth, sourceHeight, width, height);
    ctx.drawImage(media, crop.sx, crop.sy, crop.sw, crop.sh, x, y, width, height);
  },

  traceLayerShapePath(ctx, layer, width, height, cornerRadius) {
    const shapeType = layer.shapeType || 'motioncraft.shape.rectangle';
    const shapeDefinition = this.shapeDefs.get(shapeType);
    if (shapeDefinition) {
      let points = null;
      try {
        points = shapeDefinition.buildOutline(
          evaluateShapeParams(shapeDefinition, layer, (layer.localTimeMs || 0) / 1000),
        );
      } catch {
        points = null;
      }
      if (points && points.length) {
        const scale = this.workHeight / (layer.ownerScene || this.scene).height;
        this.tracePathCommands(ctx, convertPointsToPathCommands(points), scale);
        return;
      }
    }

    ctx.beginPath();
    if (shapeType === 'motioncraft.shape.circle') {
      ctx.ellipse(0, 0, Math.max(0.5, width / 2), Math.max(0.5, height / 2), 0, 0, Math.PI * 2);
      return;
    }
    if (shapeType === 'motioncraft.shape.pie-slice') {
      const channelTimeSec = (layer.localTimeMs || 0) / 1000;
      const startDeg = layer.startAngle ? evaluateScalarChannel(layer.startAngle, channelTimeSec) : 0;
      const endDeg = layer.endAngle ? evaluateScalarChannel(layer.endAngle, channelTimeSec) : 360;
      ctx.moveTo(0, 0);
      ctx.ellipse(
        0, 0,
        Math.max(0.5, width / 2),
        Math.max(0.5, height / 2),
        0,
        startDeg * Math.PI / 180,
        endDeg * Math.PI / 180,
        false,
      );
      ctx.closePath();
      return;
    }
    if (shapeType === 'motioncraft.shape.rounded-rectangle' && cornerRadius > 0.5) {
      const radius = Math.min(cornerRadius, Math.min(width, height) / 2);
      const left = -width / 2;
      const top = -height / 2;
      const right = left + width;
      const bottom = top + height;
      ctx.moveTo(left + radius, top);
      ctx.lineTo(right - radius, top);
      ctx.arcTo(right, top, right, top + radius, radius);
      ctx.lineTo(right, bottom - radius);
      ctx.arcTo(right, bottom, right - radius, bottom, radius);
      ctx.lineTo(left + radius, bottom);
      ctx.arcTo(left, bottom, left, bottom - radius, radius);
      ctx.lineTo(left, top + radius);
      ctx.arcTo(left, top, left + radius, top, radius);
      ctx.closePath();
      return;
    }
    ctx.rect(-width / 2, -height / 2, width, height);
  },

  scaleSizeToWorkHeight(layer, size) {
    const scale = this.workHeight / (layer.ownerScene || this.scene).height;
    UNIT_SCALE_2D[0] = Math.max(1, Math.round(size[0] * scale));
    UNIT_SCALE_2D[1] = Math.max(1, Math.round(size[1] * scale));
    return UNIT_SCALE_2D;
  },

  getRasterSurface(width, height) {
    const cacheKey = width + 'x' + height;
    let entry = this.rasterCache.get(cacheKey);
    if (!entry) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      entry = { canvas, ctx: canvas.getContext('2d') };
      this.rasterCache.set(cacheKey, entry);
    }
    return entry;
  },

  tracePathCommands(ctx, commands, scale) {
    ctx.beginPath();
    for (const command of commands) {
      const kind = command[0];
      if (kind === 'M') {
        ctx.moveTo(command[1] * scale, command[2] * scale);
      } else if (kind === 'L') {
        ctx.lineTo(command[1] * scale, command[2] * scale);
      } else if (kind === 'C') {
        ctx.bezierCurveTo(
          command[1] * scale, command[2] * scale,
          command[3] * scale, command[4] * scale,
          command[5] * scale, command[6] * scale,
        );
      } else if (kind === 'Z') {
        ctx.closePath();
      }
    }
  },

};
