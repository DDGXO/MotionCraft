import {
  evaluateChannelInto,
  evaluateMediaTimeSec,
  formatRgbaString,
} from '../../../core/geometry/geometry.js';
import {
  drawingRevealWindow,
  layerLocalSeconds,
  strokeColourOverride,
} from '../passes/webgl-passes-utility-effects.js';

function ensureFontStylesheet(family, weights) {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
  if (document.querySelector('link[data-font="' + family + '"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.dataset.font = family;
  link.href = 'https://fonts.googleapis.com/css2?family='
    + encodeURIComponent(family).replace(/%20/g, '+')
    + ':wght@' + weights + '&display=swap';
  document.head.appendChild(link);
}

function colorToCss(color) {
  return typeof color === 'string' ? color : formatRgbaString(color);
}

function drawMissingMediaPlaceholder(ctx, layer, width, height) {
  const left = -width / 2;
  const top = -height / 2;
  ctx.fillStyle = 'rgba(58,58,72,0.85)';
  ctx.fillRect(left, top, width, height);
  ctx.strokeStyle = 'rgba(255,92,92,0.9)';
  ctx.lineWidth = Math.max(1, Math.min(width, height) * 0.01);
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left + width, top + height);
  ctx.moveTo(left + width, top);
  ctx.lineTo(left, top + height);
  ctx.stroke();
  const label = String(layer.fillVideoRef || layer.fillImageRef || layer.label || 'missing media')
    .split('/').pop().replace(/^motioncraft-media:/, '');
  const fontSize = Math.max(8, Math.min(28, Math.min(width, height) * 0.08));
  ctx.font = `600 ${fontSize}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(label, 0, 0, Math.max(10, width * 0.92));
}

export const compositorContentMethods = {
  drawLayerContent(layer, sizeHint, ctx) {
    const [width, height] = this.scaleSizeToWorkHeight(layer, sizeHint);

    if (layer.tag === 'composition' && layer.scene && !this.force2DSubScene) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-width / 2, -height / 2, width, height);
      ctx.clip();
      ctx.translate(-width / 2, -height / 2);
      ctx.scale(width / layer.scene.width, height / layer.scene.height);
      this.drawEmbeddedScene2D(layer.scene, ctx, layer.scene.width, layer.scene.height, layer.localTimeMs, layer.durationMs);
      ctx.restore();
      return;
    }

    const shapeType = layer.shapeType || 'motioncraft.shape.rectangle';
    const baseSize = this.resolveBaseLayerSize(layer);
    const cornerBase = layer.evaluatedCornerRadius !== undefined
      ? layer.evaluatedCornerRadius
      : (layer.cornerRadius || 0);
    const cornerRadius = cornerBase * (baseSize[0] > 0 ? width / baseSize[0] : 1);
    const hasCustomShape = shapeType !== 'motioncraft.shape.rectangle' && shapeType !== '';
    const sceneHeight = (layer.ownerScene || this.scene).height;

    if (layer.tag === 'text') {
      this.drawTextLayer(layer, ctx, width, height, baseSize, sceneHeight);
      return;
    }
    if (layer.path) {
      this.drawPathLayer(layer, ctx, this.workHeight / sceneHeight);
      return;
    }
    if (layer.tag === 'drawing') {
      this.drawDrawingLayer(ctx, layer);
      return;
    }
    if (layer.fillKind === 'media') {
      const mediaResult = this.drawMediaLayer(layer, ctx, width, height, hasCustomShape, cornerRadius);
      if (mediaResult) return mediaResult;
      return;
    }
    if (layer.tag === 'audio') return;
    // Null and camera guides are editor aids. Drawing them into the
    // layer raster baked them into exported frames as well.
    if (layer.tag === 'null') {
      if (this.mediaMode !== 'export') drawNullObject(ctx, layer);
      return;
    }
    if (layer.tag === 'camera') {
      if (!this.cameraActive && this.mediaMode !== 'export') {
        drawCameraGuide(ctx, layer);
      }
      return;
    }
    // Light layers only feed the 3D pass; like null/camera they are
    // editor guides in preview and invisible in exported frames.
    if (layer.tag === 'light') {
      if (this.mediaMode !== 'export') drawLightGuide(ctx, layer);
      return;
    }
    // The 2D fallback path (forced 2D sub-scene) cannot draw meshes;
    // show a marker in preview instead of a filled rectangle.
    if (layer.tag === 'object3d') {
      if (this.mediaMode !== 'export') drawObject3dGuide(ctx, layer);
      return;
    }

    if (layer.fillKind !== 'none') {
      ctx.fillStyle = layer.fillKind === 'gradient' && layer.gradient
        ? buildGradient(ctx, layer.gradient, width, height)
        : formatRgbaString(layer.evaluatedFillColor || layer.fillColor);
      ctx.save();
      this.applyLayerShadow(ctx, layer);
      if (hasCustomShape) {
        this.traceLayerShapePath(ctx, layer, width, height, cornerRadius);
        ctx.fill();
      } else {
        ctx.fillRect(-width / 2, -height / 2, width, height);
      }
      ctx.restore();
    }
    this.drawLayerStroke(ctx, layer, width, height, cornerRadius);
  },

  drawTextLayer(layer, ctx, width, height, baseSize, sceneHeight) {
    ctx.save();
    ctx.fillStyle = colorToCss(layer.evaluatedFillColor || layer.fillColor || layer.color || [1, 1, 1, 1]);

    const heightScale = this.workHeight / sceneHeight;
    const sizeFactor = baseSize[1] > 0 && baseSize[1] !== 100 ? baseSize[1] / 18 : 1;
    const fontSizePx = Math.max(1, (layer.fontSize || 18) * heightScale * sizeFactor * 2);
    const font = resolveLayerFont(this, layer);

    const durationMs = layer.durationMs || (layer.endMs - layer.startMs) || 0;
    const progress = durationMs > 0
      ? Math.max(0, Math.min(1, (layer.localTimeMs || 0) / durationMs))
      : 0;
    const spacingEffect = findTextEffect(layer, 'text-letter-spacing')
      || findTextEffect(layer, 'textspacing');
    const spacingParams = spacingEffect
      ? readEffectParams(spacingEffect, layerLocalSeconds(layer))
      : null;
    let letterSpacing = layer.letterSpacing !== undefined
      ? layer.letterSpacing
      : (spacingParams && spacingParams.letterGap
        ? spacingParams.letterGap[0] : 0);
    let lineSpacing = layer.lineSpacing !== undefined
      ? layer.lineSpacing
      : (spacingParams && spacingParams.lineGap
        ? spacingParams.lineGap[0] : 1);
    if (Number.isNaN(letterSpacing)) letterSpacing = 0;
    if (Number.isNaN(lineSpacing) || lineSpacing <= 0) lineSpacing = 1;

    ctx.font = font.style + ' ' + font.weight + ' ' + fontSizePx
      + 'px "' + font.family + '", "Roboto", sans-serif';
    if ('letterSpacing' in ctx && typeof ctx.letterSpacing === 'string') {
      ctx.letterSpacing = (letterSpacing * fontSizePx) + 'px';
    }
    const justified = layer.align === 'justify';
    ctx.textAlign = justified ? 'left' : (layer.align || 'center');
    ctx.textBaseline = 'middle';
    this.applyLayerShadow(ctx, layer);

    const lines = (layer.evaluatedText !== undefined
      ? layer.evaluatedText
      : (layer.textContent || '')).split('\n');
    const lineHeight = fontSizePx * 1.2 * lineSpacing;
    const firstLineY = -(lines.length * lineHeight) / 2 + lineHeight / 2;
    let anchorX = 0;
    if (layer.align === 'left' || justified) anchorX = -width / 2;
    else if (layer.align === 'right') anchorX = width / 2;

    const revealWindow = drawingRevealWindow(layer, layerLocalSeconds(layer));
    if (revealWindow) {
      // Glyph outlines are not available to the canvas rasterizer, so the
      // reveal walks the text in reading order: the visible window is a
      // fraction of the total advance width, clipped line by line from
      // the first line to the last.
      const lineWidths = lines.map(
        (lineText) => ctx.measureText(lineText).width);
      const totalAdvance = lineWidths.reduce((sum, value) => sum + value, 0);
      if (totalAdvance > 0) {
        const windowFrom = revealWindow.from * totalAdvance;
        const windowTo = revealWindow.to * totalAdvance;
        ctx.beginPath();
        let offset = 0;
        lines.forEach((lineText, lineIndex) => {
          const lineWidth = lineWidths[lineIndex];
          const segmentFrom = Math.max(0, windowFrom - offset);
          const segmentTo = Math.min(lineWidth, windowTo - offset);
          offset += lineWidth;
          if (segmentTo <= segmentFrom) return;
          let left = -lineWidth / 2;
          if (layer.align === 'left' || justified) left = -width / 2;
          else if (layer.align === 'right') left = width / 2 - lineWidth;
          ctx.rect(
            left + segmentFrom,
            firstLineY + lineIndex * lineHeight - lineHeight / 2,
            segmentTo - segmentFrom,
            lineHeight,
          );
        });
        ctx.clip();
      }
    }

    const motionEffect = findTextEffect(layer, 'text-motion-transform')
      || findTextEffect(layer, 'texttransform');
    if (motionEffect) {
      drawMotionText(layer, ctx, {
        suppressStroke: this.canvasBorderShadowSuppressed,
        lines, firstLineY, lineHeight, width, fontSizePx,
        letterSpacing, heightScale, progress,
        params: readEffectParams(motionEffect, layerLocalSeconds(layer)),
      });
      ctx.restore();
      return;
    }

    lines.forEach((lineText, lineIndex) => {
      if (!lineText) return;
      const lineY = firstLineY + lineIndex * lineHeight;
      if (justified && lineIndex < lines.length - 1 && lineText.includes(' ') && width > 0) {
        drawJustifiedLine(ctx, lineText, width, lineY);
      } else {
        ctx.fillText(lineText, anchorX, lineY);
      }
      if (!this.canvasBorderShadowSuppressed) strokeTextLine(layer, ctx, lineText, anchorX, lineY, heightScale);
    });
    ctx.restore();
  },

  drawMediaLayer(layer, ctx, width, height, hasCustomShape, cornerRadius) {
    const media = this.resolveLayerMedia(layer);
    if (media && media.tagName === 'VIDEO' && this.mediaMode !== 'export') {
      syncVideoClock(this, layer, media);
    }
    // Missing media must be visible, not transparent: an unresolved
    // slot or a broken image/video element draws the placeholder, in
    // preview and in exported frames alike. Media still loading
    // (incomplete image, video without metadata) stays transparent.
    const mediaBroken = !media
      || (media.tagName === 'IMG' && media.complete && !media.naturalWidth)
      || (media.tagName === 'VIDEO' && media.error);
    if (mediaBroken) {
      ctx.save();
      if (hasCustomShape) {
        this.traceLayerShapePath(ctx, layer, width, height, cornerRadius);
        ctx.clip();
      }
      drawMissingMediaPlaceholder(ctx, layer, width, height);
      ctx.restore();
      this.drawLayerStroke(ctx, layer, width, height, cornerRadius);
      return undefined;
    }
    const handled = this.prepareDirectVideoPlacement(layer, media, width, height, hasCustomShape, ctx);
    if (handled) return handled;
    ctx.save();
    this.applyLayerShadow(ctx, layer);
    if (hasCustomShape) {
      this.traceLayerShapePath(ctx, layer, width, height, cornerRadius);
      ctx.clip();
    }
    this.drawMediaIntoRect(ctx, media, -width / 2, -height / 2, width, height, layer.mediaScaleMode, layer);
    ctx.restore();
    this.drawLayerStroke(ctx, layer, width, height, cornerRadius);
    return undefined;
  },
};

function findTextEffect(layer, idPart) {
  if (!layer.effects) return null;
  return layer.effects.find((effect) => effect.id
    && effect.id.includes(idPart)
    && !effect.disabled
    && effect.hidden !== true
    && effect.hidden !== 'true') || null;
}

function readEffectParams(effect, channelTimeSec) {
  const values = {};
  for (const param of effect.params || []) {
    if (!param || !param.id) continue;
    values[param.id] = param.channel
      ? evaluateChannelInto(param.channel, channelTimeSec, [])
      : (Array.isArray(param.value) ? param.value : [param.value]);
  }
  return values;
}

function paramNumber(params, key, fallback) {
  const value = params[key] && params[key][0];
  return Number.isFinite(value) ? value : fallback;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function motionAmount(params, fraction, count) {
  const phase = paramNumber(params, 'cycleOffset', 0);
  let low = paramNumber(params, 'startingPoint', 0) + phase;
  let high = paramNumber(params, 'endingPoint', 1) + phase;
  if (high < low) [low, high] = [high, low];
  const overlap = Math.max(0, Math.min(10, paramNumber(params, 'overlapAmount', 0)));
  const width = count > 0 ? overlap / count : 0;
  const shape = Math.round(paramNumber(params, 'outlineShape', 0));
  // The overlap transition is centered on each range edge, so without
  // compensation the last component still holds half its transform when
  // the starting point reaches 100% and the animation never settles.
  // Stretching each edge outward by half the transition width at the
  // extremes (and not at all mid-range) makes amount exactly 1 across
  // the whole text at 0% and exactly 0 across the whole text at 100%.
  low += (low - 0.5) * width;
  high += (high - 0.5) * width;

  let amount;
  if (shape === 2) {
    const center = (low + high) / 2;
    const half = (high - low) / 2 + width / 2;
    amount = half > 0 ? clamp01(1 - Math.abs(fraction - center) / half) : 0;
  } else {
    const inside = Math.min(fraction - low, high - fraction);
    amount = width > 0
      ? clamp01(0.5 + inside / width)
      : (fraction >= low && fraction < high ? 1 : 0);
    if (shape === 1) amount = amount * amount * (3 - 2 * amount);
  }

  const ease = fraction - low < high - fraction
    ? paramNumber(params, 'easeInAmount', 0)
    : paramNumber(params, 'easeOutAmount', 0);
  if (ease > 0) amount = Math.pow(amount, 1 + ease * 2);
  else if (ease < 0) amount = 1 - Math.pow(1 - amount, 1 - ease * 2);
  return amount;
}

function shuffledFractions(count, seed) {
  // A shuffled order is a permutation of the sequential fractions:
  // every component keeps a distinct slot, only the assignment is
  // seeded. Raw hash fractions can cluster and leave gaps.
  const rolls = Array.from({ length: count }, (_, order) => {
    const wave = Math.sin((order + 1) * 39.425 + seed * 17.17) * 43758.5453;
    return { order, roll: wave - Math.floor(wave) };
  });
  rolls.sort((left, right) => left.roll - right.roll || left.order - right.order);
  const fractions = new Array(count);
  rolls.forEach((entry, rank) => {
    fractions[entry.order] = count <= 1 ? 0.5 : (rank + 0.5) / count;
  });
  return fractions;
}

function splitComponents(lineText, mode) {
  if (mode === 3) return [lineText];
  if (mode === 2) return lineText.match(/\S+|\s+/g) || [];
  return Array.from(lineText);
}

function drawMotionText(layer, ctx, options) {
  const {
    lines, firstLineY, lineHeight, width, fontSizePx, suppressStroke,
    letterSpacing, heightScale, progress, params,
  } = options;
  const mode = Math.round(paramNumber(params, 'singleComponent', 1));
  const anchorAtComponent = Math.round(paramNumber(params, 'anchorPoint', 0)) === 1;
  const shift = params.shiftAmount || [0, 0];
  const tilt = paramNumber(params, 'tiltAngle', 0) * Math.PI / 180;
  const sizeFactor = paramNumber(params, 'sizeFactor', 0);
  const elongation = paramNumber(params, 'elongation', 0);
  const opacity = paramNumber(params, 'opacity', 0);
  const shuffled = Boolean(params.shuffledOrder && params.shuffledOrder[0]);
  const seed = paramNumber(params, 'randomSeed', 0);
  const overrideFill = Boolean(params.overrideFillColour && params.overrideFillColour[0]);
  const fillColour = params.fillColour || [0, 1, 0, 1];
  const baseFill = Array.isArray(layer.evaluatedFillColor || layer.fillColor || layer.color)
    ? (layer.evaluatedFillColor || layer.fillColor || layer.color)
    : [1, 1, 1, 1];
  const gapPx = letterSpacing * fontSizePx;

  if ('letterSpacing' in ctx && typeof ctx.letterSpacing === 'string') {
    ctx.letterSpacing = '0px';
  }
  ctx.textAlign = 'center';

  const lineTokens = lines.map((lineText) => splitComponents(lineText, mode));
  const total = lineTokens.flat().filter((token) => token.trim()).length;
  const shuffledSlots = shuffled ? shuffledFractions(total, seed) : null;
  let order = 0;

  lines.forEach((lineText, lineIndex) => {
    const tokens = lineTokens[lineIndex];
    const widths = tokens.map((token) => ctx.measureText(token).width
      + gapPx * Array.from(token).length);
    const lineWidth = widths.reduce((sum, value) => sum + value, 0);
    let cursorX;
    if (layer.align === 'left' || layer.align === 'justify') cursorX = -width / 2;
    else if (layer.align === 'right') cursorX = width / 2 - lineWidth;
    else cursorX = -lineWidth / 2;
    const lineY = firstLineY + lineIndex * lineHeight;

    tokens.forEach((token, tokenIndex) => {
      const tokenWidth = widths[tokenIndex];
      const centerX = cursorX + tokenWidth / 2;
      cursorX += tokenWidth;
      if (!token.trim()) return;

      // Component centers along the sequence: the first sits just after
      // 0 and the last just before 1, so a starting point swept to 100%
      // passes every component and the text settles completely.
      const fraction = shuffled
        ? shuffledSlots[order]
        : (total <= 1 ? 0.5 : (order + 0.5) / total);
      order += 1;
      const amount = motionAmount(params, fraction, total);
      const scale = Math.max(0, 1 + sizeFactor * amount);
      const scaleX = scale * Math.max(0, 1 + elongation * amount);
      const alpha = clamp01(1 + opacity * amount);
      if (alpha <= 0 || scaleX <= 0 || scale <= 0) return;

      ctx.save();
      ctx.globalAlpha *= alpha;
      if (overrideFill) {
        const mixed = baseFill.map((channel, index) => {
          const target = fillColour[index] === undefined ? channel : fillColour[index];
          return channel + (target - channel) * amount;
        });
        ctx.fillStyle = formatRgbaString(mixed);
      }
      const shiftX = (shift[0] || 0) * heightScale * amount;
      const shiftY = (shift[1] || 0) * heightScale * amount;
      if (anchorAtComponent) {
        ctx.translate(centerX + shiftX, lineY + shiftY);
        ctx.rotate(tilt * amount);
        ctx.scale(scaleX, scale);
        ctx.fillText(token, 0, 0);
        if (!suppressStroke) strokeTextLine(layer, ctx, token, 0, 0, heightScale);
      } else {
        ctx.translate(shiftX, shiftY);
        ctx.rotate(tilt * amount);
        ctx.scale(scaleX, scale);
        ctx.fillText(token, centerX, lineY);
        if (!suppressStroke) strokeTextLine(layer, ctx, token, centerX, lineY, heightScale);
      }
      ctx.restore();
    });
  });
}

function resolveLayerFont(engine, layer) {
  const font = { family: 'Roboto', weight: 'normal', style: 'normal' };
  if (!layer.font) return font;

  const spec = layer.font.replace(/&amp;/g, '&');
  const nameMatch = spec.match(/name=([^&]+)/);

  if (spec.includes('googlefonts') && nameMatch) {
    font.family = decodeURIComponent(nameMatch[1]);
    ensureFontStylesheet(font.family, '400;500;700');
  } else if (spec.includes('imported?name=')) {
    if (nameMatch) {
      const importedName = decodeURIComponent(nameMatch[1]);
      const bareName = importedName.replace(/\.[^/.]+$/, '');
      if (engine.customFonts
        && (engine.customFonts.has(bareName) || engine.customFonts.has(importedName))) {
        font.family = engine.customFonts.get(bareName) || engine.customFonts.get(importedName);
      } else {
        font.family = bareName;
      }
    }
  } else {
    const plainName = spec.trim();
    if (plainName) {
      font.family = engine.customFonts && engine.customFonts.has(plainName)
        ? engine.customFonts.get(plainName)
        : plainName;
      if (!plainName.includes('/') && plainName !== 'Roboto' && plainName !== 'sans-serif') {
        ensureFontStylesheet(plainName, '300;400;500;600;700;800;900');
      }
    }
  }

  if (spec.includes('weight=')) {
    const weightMatch = spec.match(/weight=([^&]+)/);
    if (weightMatch) font.weight = weightMatch[1];
  }
  if (spec.includes('italic=1')) font.style = 'italic';
  return font;
}

function drawJustifiedLine(ctx, lineText, width, lineY) {
  const words = lineText.split(' ');
  let wordsWidth = 0;
  for (const word of words) wordsWidth += ctx.measureText(word).width;
  const gapWidth = words.length > 1 ? (width - wordsWidth) / (words.length - 1) : 0;
  let cursorX = -width / 2;
  for (const word of words) {
    ctx.fillText(word, cursorX, lineY);
    cursorX += ctx.measureText(word).width + gapWidth;
  }
}

function strokeTextLine(layer, ctx, lineText, anchorX, lineY, heightScale) {
  const strokeOn = layer.strokeEnabled !== undefined
    ? !!layer.strokeEnabled
    : !!(layer.border && layer.border.size > 0);
  const strokeWidth = layer.strokeWidth !== undefined
    ? Number(layer.strokeWidth)
    : (layer.border ? Number(layer.border.size) : 0);
  if (!strokeOn || !(strokeWidth > 0)) return;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.shadowBlur = 0;
  ctx.lineWidth = strokeWidth * heightScale;
  const colourOverride = strokeColourOverride(layer);
  ctx.strokeStyle = colourOverride
    ? formatRgbaString(colourOverride)
    : (layer.strokeColor
      ? colorToCss(layer.strokeColor)
      : (layer.border && layer.border.color ? formatRgbaString(layer.border.color) : '#ffffff'));
  ctx.lineCap = layer.strokeCap === 'square' ? 'square'
    : layer.strokeCap === 'butt' ? 'butt' : 'round';
  ctx.lineJoin = layer.strokeJoin === 'bevel' ? 'bevel'
    : layer.strokeJoin === 'miter' ? 'miter' : 'round';
  ctx.strokeText(lineText, anchorX, lineY);
  ctx.restore();
}

function syncVideoClock(engine, layer, video) {
  const localMs = layer.localTimeMs !== undefined ? layer.localTimeMs : 0;
  const targetSec = evaluateMediaTimeSec(layer, localMs, video.duration);
  if (targetSec === null) return;
  const driftSec = (engine.videoDriftMs || 300) / 1000;
  const tolerance = engine.mediaPlaying ? driftSec : 0.02;
  if (Math.abs(video.currentTime - targetSec) > tolerance) {
    try { video.currentTime = targetSec; } catch {}
  }
  if (engine.mediaPlaying && video.paused && video.readyState >= 2) {
    try { video.play().catch(() => {}); } catch {}
  }
}

function drawNullObject(ctx, layer) {
  ctx.save();
  ctx.strokeStyle = '#e5e5e5';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([3, 3]);
  ctx.strokeRect(-26, -26, 52, 52);
  ctx.setLineDash([]);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(9, 0);
  ctx.moveTo(0, -9);
  ctx.lineTo(0, 9);
  ctx.stroke();
  ctx.fillStyle = '#e5e5e5';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(layer.label || 'Null', 0, 38);
  ctx.restore();
}

function drawCameraGuide(ctx, layer) {
  const halfWidth = 26;
  const halfHeight = 18;
  ctx.save();
  ctx.fillStyle = 'rgba(0, 195, 255, 0.2)';
  ctx.strokeStyle = '#00c3ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2, 4);
  else ctx.rect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(halfWidth, -10);
  ctx.lineTo(halfWidth + 12, -16);
  ctx.lineTo(halfWidth + 12, 16);
  ctx.lineTo(halfWidth, 10);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 195, 255, 0.4)';
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.stroke();

  const fov = layer.fov || 60;
  const zoom = layer.cameraZoom || 400;
  const frustumLength = Math.min(500, Math.max(80, zoom * 0.6));
  const frustumSpread = frustumLength * Math.tan((fov / 2) * Math.PI / 180);
  const lensX = halfWidth + 12;
  const farX = lensX + frustumLength;
  ctx.strokeStyle = 'rgba(0, 195, 255, 0.65)';
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(lensX, 0);
  ctx.lineTo(farX, -frustumSpread);
  ctx.moveTo(lensX, 0);
  ctx.lineTo(farX, frustumSpread);
  ctx.moveTo(farX, -frustumSpread);
  ctx.lineTo(farX, frustumSpread);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#00c3ff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(layer.label || 'Camera', 0, halfHeight + 15);
  ctx.restore();
}

function drawLightGuide(ctx, layer) {
  ctx.save();
  ctx.strokeStyle = '#ffd75e';
  ctx.fillStyle = 'rgba(255, 215, 94, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  for (let index = 0; index < 8; index += 1) {
    const angle = index * Math.PI / 4;
    ctx.moveTo(Math.cos(angle) * 18, Math.sin(angle) * 18);
    ctx.lineTo(Math.cos(angle) * 26, Math.sin(angle) * 26);
  }
  ctx.stroke();
  ctx.fillStyle = '#ffd75e';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(layer.label || 'Light', 0, 42);
  ctx.restore();
}

function drawObject3dGuide(ctx, layer) {
  ctx.save();
  ctx.strokeStyle = '#7ee2a8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.lineTo(24, -12);
  ctx.lineTo(24, 14);
  ctx.lineTo(0, 28);
  ctx.lineTo(-24, 14);
  ctx.lineTo(-24, -12);
  ctx.closePath();
  ctx.moveTo(-24, -12);
  ctx.lineTo(0, 2);
  ctx.lineTo(24, -12);
  ctx.moveTo(0, 2);
  ctx.lineTo(0, 28);
  ctx.stroke();
  ctx.fillStyle = '#7ee2a8';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(layer.label || '3D', 0, 44);
  ctx.restore();
}

function buildGradient(ctx, gradient, width, height) {
  let canvasGradient;
  if (gradient.type === 'radial') {
    const centerX = (gradient.start ? gradient.start[0] : 0.5) * width - width / 2;
    const centerY = (gradient.start ? gradient.start[1] : 0.5) * height - height / 2;
    const endX = (gradient.end ? gradient.end[0] : 0.5) * width - width / 2;
    const endY = (gradient.end ? gradient.end[1] : 0.5) * height - height / 2;
    const radius = Math.max(0.001, Math.hypot(endX - centerX, endY - centerY));
    canvasGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
  } else {
    const startX = -width / 2 + ((gradient && gradient.start[0]) || 0) * width;
    const startY = -height / 2 + ((gradient && gradient.start[1]) || 0) * height;
    const endX = -width / 2 + ((gradient && gradient.end[0]) || 1) * width;
    const endY = -height / 2 + ((gradient && gradient.end[1]) || 0) * height;
    canvasGradient = ctx.createLinearGradient(startX, startY, endX, endY);
  }
  if (gradient.stops && gradient.stops.length > 0) {
    for (const stop of gradient.stops) {
      canvasGradient.addColorStop(
        Math.max(0, Math.min(1, stop.t)),
        formatRgbaString(stop.color),
      );
    }
  } else {
    canvasGradient.addColorStop(0, formatRgbaString(gradient.startColor));
    canvasGradient.addColorStop(1, formatRgbaString(gradient.endColor));
  }
  return canvasGradient;
}
