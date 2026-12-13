import {
  channelTimeSeconds,
  computeLayerScreenSpace,
  layerSourceMsAt,
  computeTransformedBounds,
  GLSL_BLEND_MODES,
  IDENTITY_AFFINE_2D,
  IDENTITY_MAT3,
  multiplyAffine2D,
  normalizeBlendMode,
  SCRATCH_AFFINE_A,
} from '../../../core/geometry/geometry.js';
import { clamp01, parentOf } from './webgl-passes-shared.js';
import {
  findUtilityEffect,
  utilityNumber,
  utilityParamValues,
} from './webgl-passes-utility-effects.js';
import {
  isObject3dLayer,
  renderObject3dLayer,
} from '../object3d/object3d-renderer.js';

// Parent Link Helper: scale and rotation inherited from ancestors can be
// locked (not inherited at all) or weighted (inherited by a percentage).
// Ancestor position always applies, so a locked child still orbits its
// parent without turning or resizing with it.
function adjustInheritedTransform(element, values) {
  const scaleMode = Math.round(utilityNumber(values, 'sizeFactor', 0));
  const rotateMode = Math.round(utilityNumber(values, 'turnAngle', 0));
  if (scaleMode === 0 && rotateMode === 0) return element;
  const transform = { ...element.transform };
  if (scaleMode === 1) {
    transform.scale = { x: 1, y: 1 };
  } else if (scaleMode === 2) {
    const weight = utilityNumber(values, 'sizeWeight', 1);
    transform.scale = {
      x: 1 + (element.transform.scale.x - 1) * weight,
      y: 1 + (element.transform.scale.y - 1) * weight,
    };
  }
  if (rotateMode === 1) {
    transform.angle = 0;
  } else if (rotateMode === 2) {
    transform.angle = element.transform.angle
      * utilityNumber(values, 'turnWeight', 1);
  }
  return { ...element, transform };
}

export const layerRenderingMethods = {
  renderLayer(layer, progress, layerTimeSec) {
    if (layer.hidden || layer.hiddenFlag) return;
    const echoEffect = this.echoRenderDepth
      ? null
      : findUtilityEffect(layer, 'keyframe-trail');
    if (!echoEffect) {
      this.renderLayerOnce(layer, progress, layerTimeSec, 1);
      return;
    }
    const values = utilityParamValues(echoEffect, channelTimeSeconds(layer, progress));
    const seconds = utilityNumber(values, 'durationInSeconds', 0.5);
    const count = Math.max(0, Math.min(20,
      Math.round(utilityNumber(values, 'quantity', 1))));
    const alpha = Math.max(0, Math.min(1, utilityNumber(values, 'opacity', 1)));
    const behind = Math.round(utilityNumber(values, 'compositeAmount', 1)) === 1;
    if (count === 0 || seconds === 0) {
      this.renderLayerOnce(layer, progress, layerTimeSec, 1);
      return;
    }
    const absoluteMs = layer.startMs + layerTimeSec * 1000;
    const echoes = [];
    for (let index = 1; index <= count; index += 1) {
      const echoMs = absoluteMs - seconds * 1000 * index / count;
      if (echoMs < layer.startMs || echoMs > layer.endMs) continue;
      echoes.push({
        progress: this.resolveEffectTime(layer, echoMs),
        layerTimeSec: (echoMs - layer.startMs) / 1000,
        alpha: 1 - (1 - alpha) * index / count,
        index,
      });
    }
    const renderEcho = (echo) => {
      this.echoRenderDepth = (this.echoRenderDepth || 0) + 1;
      try {
        this.renderLayerOnce(layer, echo.progress, echo.layerTimeSec, echo.alpha);
      } finally {
        this.echoRenderDepth -= 1;
      }
    };
    if (behind) {
      // Farthest echo at the very back, main layer last.
      for (let index = echoes.length - 1; index >= 0; index -= 1) {
        renderEcho(echoes[index]);
      }
      this.renderLayerOnce(layer, progress, layerTimeSec, 1);
    } else {
      this.renderLayerOnce(layer, progress, layerTimeSec, 1);
      const savedText = layer.evaluatedText;
      const savedLocalMs = layer.localTimeMs;
      const savedVelocity = layer.velocityHistory
        ? { ...layer.velocityHistory }
        : null;
      // Nearest echo first so the farthest echo ends up on top.
      for (const echo of echoes) renderEcho(echo);
      layer.evaluatedText = savedText;
      layer.localTimeMs = savedLocalMs;
      if (savedVelocity && layer.velocityHistory) {
        Object.assign(layer.velocityHistory, savedVelocity);
      }
    }
  },

  renderLayerOnce(layer, progress, layerTimeSec, alphaScale) {
    if (layer.hidden || layer.hiddenFlag) return;
    if (findUtilityEffect(layer, 'frame-time-steps')) {
      layerTimeSec = progress * (layer.endMs - layer.startMs) / 1000;
    }
    const scene = this.scene;
    const element = this.evaluateLayerTransform(layer, progress, layerTimeSec);
    if (clamp01(element.alpha) <= 0) return;
    const effectiveAlpha = clamp01(
      element.alpha * alphaScale * this.combinedAncestorAlpha(layer, layerTimeSec),
    );
    if (effectiveAlpha <= 0) return;

    // Experimental 3D layers render through their own depth pass and
    // composite in timeline order; the 2D raster path below is
    // untouched for every other layer kind.
    if (isObject3dLayer(layer)) {
      renderObject3dLayer(this, layer, progress, layerTimeSec, alphaScale, element);
      return;
    }

    const layerSize = this.measureLayerSize(layer, scene);
    const sceneScale = this.workHeight / scene.height;
    const ctx = this.rasterCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const surfaceWidth = this.surfWidth;
    const surfaceHeight = this.surfHeight;
    ctx.clearRect(0, 0, surfaceWidth, surfaceHeight);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.save();
    if (this.padX || this.padY) ctx.translate(this.padX, this.padY);

    const layerMatrix = this.getLayerMatrixSlot(this.embeddedSceneLevel);
    // The camera maps work-pixel coordinates to work-pixel coordinates,
    // so it wraps the whole parent chain: screen = camera * chain * local.
    // Canvas content, placed media (through ctx.getTransform), bounds and
    // the embedded-scene placement must all see the same full matrix;
    // applying the camera only to placed textures left shapes and text
    // unzoomed and culled them against a matrix without the chain.
    let cameraDepthMatrix = null;
    if (this.cameraActive) {
      const layerZ = (element.transform.location && element.transform.location.z) || 0;
      let depthMatrix = null;
      if (this.activeCamera && this.activeCamera.cameraType !== 'orthographic' && layerZ !== 0) {
        const cameraZ = this.cameraDistance || 500;
        const depthScale = cameraZ / Math.max(1, cameraZ - layerZ);
        const centerX = (this.cameraLocation ? this.cameraLocation[0] : scene.width / 2)
          * sceneScale;
        const centerY = (this.cameraLocation ? this.cameraLocation[1] : scene.height / 2)
          * sceneScale;
        depthMatrix = [
          depthScale, 0, 0, depthScale,
          centerX * (1 - depthScale),
          centerY * (1 - depthScale),
        ];
      }
      if (depthMatrix) {
        cameraDepthMatrix = new Float64Array(6);
        multiplyAffine2D(cameraDepthMatrix, this.cameraMatrix, depthMatrix);
      } else {
        cameraDepthMatrix = this.cameraMatrix;
      }
      ctx.transform(
        cameraDepthMatrix[0], cameraDepthMatrix[1],
        cameraDepthMatrix[2], cameraDepthMatrix[3],
        cameraDepthMatrix[4], cameraDepthMatrix[5],
      );
    }
    this.applyLayerChainTransform(ctx, layer, element, sceneScale, layerTimeSec);
    const chainMatrix = [
      IDENTITY_AFFINE_2D[0], IDENTITY_AFFINE_2D[1], IDENTITY_AFFINE_2D[2],
      IDENTITY_AFFINE_2D[3], IDENTITY_AFFINE_2D[4], IDENTITY_AFFINE_2D[5],
    ];
    if (cameraDepthMatrix) {
      multiplyAffine2D(layerMatrix, cameraDepthMatrix, chainMatrix);
    } else {
      for (let index = 0; index < 6; index += 1) {
        layerMatrix[index] = chainMatrix[index];
      }
    }

    layer.ownerScene = scene;
    layer.localTimeMs = Math.max(0, layerTimeSec * 1000);
    layer.durationMs = layer.endMs - layer.startMs;
    const scaledSize = this.scaleSizeToWorkHeight(layer, layerSize);
    const drawWidth = scaledSize[0];
    const drawHeight = scaledSize[1];
    const expandedInfo = this.layerOverdrawReach(layer) > 0
      ? {
        matrix: [
          layerMatrix[0], layerMatrix[1], layerMatrix[2],
          layerMatrix[3], layerMatrix[4], layerMatrix[5],
        ],
        width: drawWidth,
        height: drawHeight,
      }
      : null;
    const bounds = computeTransformedBounds(
      layerMatrix, drawWidth, drawHeight,
      this.workWidth, this.workHeight, this.layerOverdrawReach(layer), this.padX, this.padY,
    );
    if (bounds.empty) {
      ctx.restore();
      return;
    }

    let focusBlurApplied = false;
    if (this.cameraActive && this.activeCamera && this.activeCamera.focusBlur
      && this.activeCamera.focusBlur.enabled) {
      const focusBlur = this.activeCamera.focusBlur;
      const layerZ = (element.transform.location && element.transform.location.z) || 0;
      const distance = Math.abs((this.cameraDistance || 500) - layerZ);
      const focusDistance = focusBlur.distance != null ? focusBlur.distance : 500;
      const depthOfField = focusBlur.depthOfField != null ? focusBlur.depthOfField : 100;
      const strength = focusBlur.strength != null ? focusBlur.strength : 0.5;
      const beyondFocus = Math.abs(distance - focusDistance) - depthOfField / 2;
      if (beyondFocus > 0) {
        const blurPx = Math.min(25, (beyondFocus / 100) * strength * 10);
        if (blurPx >= 0.5) {
          ctx.filter = 'blur(' + blurPx.toFixed(1) + 'px)';
          focusBlurApplied = true;
        }
      }
    }

    let placed = null;
    if (layer.tag === 'composition' && layer.scene) {
      const embeddedWidth = Math.round(drawWidth);
      const embeddedHeight = Math.round(drawHeight);
      // Local time follows the shaped progress, so a reversed, frozen
      // or speed-curved composition layer plays its inner scene the
      // same way its own transform is evaluated. A speed map instead
      // anchors the inner scene at the trim start and integrates
      // the keyframed speed, while the layer channels stay raw.
      const shapedElapsedMs = progress * (layer.endMs - layer.startMs);
      const mappedSourceMs = layerSourceMsAt(layer, shapedElapsedMs);
      const embeddedTimeMs = Math.max(
        0, mappedSourceMs != null ? mappedSourceMs : shapedElapsedMs,
      );
      const embedded = this.renderEmbeddedScene(
        layer, layer.scene, embeddedWidth, embeddedHeight, embeddedTimeMs,
      );
      if (embedded) {
        const embeddedMatrix = this.embeddedPlacementMatrix || (this.embeddedPlacementMatrix = [0, 0, 0, 0, 0, 0]);
        embeddedMatrix[0] = layerMatrix[0];
        embeddedMatrix[1] = layerMatrix[1];
        embeddedMatrix[2] = layerMatrix[2];
        embeddedMatrix[3] = layerMatrix[3];
        embeddedMatrix[4] = layerMatrix[4] + this.padX;
        embeddedMatrix[5] = layerMatrix[5] + this.padY;
        placed = {
          texture: embedded.tex,
          matrix: embeddedMatrix,
          width: embeddedWidth,
          height: embeddedHeight,
        };
      } else {
        this.canvasBorderShadowSuppressed = true;
        this.drawLayerContent(layer, layerSize, ctx);
        this.canvasBorderShadowSuppressed = false;
      }
    } else {
      const rasterStart = this.profiler ? performance.now() : 0;
      // Border and shadow are shaded by the WebGL pass in the effect
      // chain; drawing them into the raster as well doubled both.
      this.canvasBorderShadowSuppressed = true;
      placed = this.drawLayerContent(layer, layerSize, ctx);
      this.canvasBorderShadowSuppressed = false;
      if (this.profiler) this.profiler.raster += performance.now() - rasterStart;
    }
    if (focusBlurApplied) ctx.filter = 'none';

    if (this.cameraActive && this.activeCamera && this.activeCamera.fog
      && this.activeCamera.fog.enabled) {
      const fog = this.activeCamera.fog;
      const layerZ = (element.transform.location && element.transform.location.z) || 0;
      const distance = Math.abs((this.cameraDistance || 500) - layerZ);
      const nearZ = fog.nearZ != null ? fog.nearZ : 0;
      const farZ = fog.farZ != null ? fog.farZ : 500;
      if (farZ > nearZ && distance > nearZ) {
        const factor = clamp01((distance - nearZ) / (farZ - nearZ));
        if (factor > 0.01) {
          const fogColor = fog.color || [1, 1, 1, 1];
          ctx.save();
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = 'rgba('
            + Math.round(fogColor[0] * 255) + ','
            + Math.round(fogColor[1] * 255) + ','
            + Math.round(fogColor[2] * 255) + ','
            + (factor * 0.85).toFixed(3) + ')';
          ctx.fillRect(-drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
          ctx.restore();
        }
      }
    }

    computeLayerScreenSpace(
      this.layerScreenSpace, layerMatrix, drawWidth, drawHeight, this.workWidth, this.workHeight,
    );
    ctx.restore();

    const chainStart = this.profiler ? performance.now() : 0;
    const chainResult = this.runEffectChain(
      layer, progress, layerTimeSec, surfaceWidth, surfaceHeight,
      element.velocity, placed, expandedInfo,
    );
    if (this.profiler) this.profiler.chain += performance.now() - chainStart;

    let resultTexture = chainResult.texture;
    if (chainResult.expanded && chainResult.domain) {
      resultTexture = this.placeTextureInSurface(
        resultTexture, chainResult.domain, surfaceWidth, surfaceHeight,
      );
    }
    const normalizedMode = normalizeBlendMode(layer.blendMode);
    const shaderBlendMode = GLSL_BLEND_MODES[normalizedMode] ? normalizedMode : null;
    if (shaderBlendMode) {
      resultTexture = this.applyShaderBlend(
        resultTexture, shaderBlendMode, surfaceWidth, surfaceHeight,
      );
    }

    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneTarget.fbo);
    gl.viewport(0, 0, surfaceWidth, surfaceHeight);
    gl.enable(gl.BLEND);
    const blendFactors = this.getBlendFactors(shaderBlendMode ? 'normal' : layer.blendMode);
    gl.blendFunc(blendFactors[0], blendFactors[1]);
    gl.useProgram(this.blitProgram);
    this.bindQuadAttribs(this.blitAttribs);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, resultTexture);
    if (this.blitUniforms.u_image) gl.uniform1i(this.blitUniforms.u_image, 0);
    if (this.blitUniforms.u_alpha) {
      gl.uniform1f(this.blitUniforms.u_alpha, effectiveAlpha);
    }
    if (this.blitUniforms.u_transform) {
      gl.uniformMatrix3fv(this.blitUniforms.u_transform, false, IDENTITY_MAT3);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
  },

  applyLayerChainTransform(ctx, layer, element, sceneScale, layerTimeSec) {
    const chain = this.getLayerParentChain(layer);
    if (!chain) {
      this.applyElementTransform(ctx, element, sceneScale, IDENTITY_AFFINE_2D);
      return IDENTITY_AFFINE_2D;
    }
    IDENTITY_AFFINE_2D[0] = 1;
    IDENTITY_AFFINE_2D[1] = 0;
    IDENTITY_AFFINE_2D[2] = 0;
    IDENTITY_AFFINE_2D[3] = 1;
    IDENTITY_AFFINE_2D[4] = 0;
    IDENTITY_AFFINE_2D[5] = 0;
    const absoluteMs = layer.startMs + layerTimeSec * 1000;
    const helper = findUtilityEffect(layer, 'parent-link-helper');
    const helperValues = helper
      ? utilityParamValues(
        helper,
        channelTimeSeconds(layer, this.resolveEffectTime(layer, absoluteMs)),
      )
      : null;
    const ancestorLocation = { x: 0, y: 0 };
    const ancestorStartLocation = { x: 0, y: 0 };
    for (const chainLayer of chain) {
      let chainElement = chainLayer === layer
        ? element
        : this.evaluateLayerTransform(
          chainLayer,
          this.resolveEffectTime(chainLayer, absoluteMs),
          (absoluteMs - chainLayer.startMs) / 1000,
        );
      if (chainLayer !== layer) {
        ancestorLocation.x += chainElement.transform.location.x;
        ancestorLocation.y += chainElement.transform.location.y;
        if (helperValues
          && Math.round(utilityNumber(helperValues, 'automaticRotation', 0)) !== 0) {
          const startElement = this.evaluateLayerTransform(
            chainLayer,
            this.resolveEffectTime(chainLayer, layer.startMs),
            (layer.startMs - chainLayer.startMs) / 1000,
          );
          ancestorStartLocation.x += startElement.transform.location.x;
          ancestorStartLocation.y += startElement.transform.location.y;
          // Re-evaluate at the current time: evaluating the start pose
          // overwrote the ancestor script state.
          chainElement = this.evaluateLayerTransform(
            chainLayer,
            this.resolveEffectTime(chainLayer, absoluteMs),
            (absoluteMs - chainLayer.startMs) / 1000,
          );
        }
        if (helperValues) {
          chainElement = adjustInheritedTransform(chainElement, helperValues);
        }
      } else if (helperValues) {
        const autoRotate = Math.round(
          utilityNumber(helperValues, 'automaticRotation', 0),
        );
        if (autoRotate === 1 || autoRotate === 2) {
          const size = this.measureLayerSize(layer, this.scene);
          const baseRadius = Math.max(size[0] || 0, size[1] || 0) / 2;
          let radius = baseRadius
            + utilityNumber(helperValues, 'radialReachAdjustment', 0);
          if (Math.abs(radius) < 1) radius = radius < 0 ? -1 : 1;
          const travel = autoRotate === 1
            ? ancestorLocation.x - ancestorStartLocation.x
            : -(ancestorLocation.y - ancestorStartLocation.y);
          const rollDegrees = travel / radius * 180 / Math.PI;
          chainElement = {
            ...chainElement,
            transform: {
              ...chainElement.transform,
              angle: chainElement.transform.angle + rollDegrees,
            },
          };
        }
      }
      this.applyElementTransform(ctx, chainElement, sceneScale, SCRATCH_AFFINE_A);
      multiplyAffine2D(IDENTITY_AFFINE_2D, IDENTITY_AFFINE_2D, SCRATCH_AFFINE_A);
    }
    return IDENTITY_AFFINE_2D;
  },

  applyElementTransform(ctx, element, sceneScale, matrixOut) {
    const transform = element.transform;
    const translateX = transform.location.x * sceneScale;
    const translateY = transform.location.y * sceneScale;
    const scaleX = transform.scale.x || 0.0001;
    const scaleY = transform.scale.y || 0.0001;
    const angleRad = transform.angle * Math.PI / 180;
    const cosAngle = Math.cos(angleRad);
    const sinAngle = Math.sin(angleRad);
    const skewX = (transform.skew && transform.skew.x) || 0;
    const skewY = (transform.skew && transform.skew.y) || 0;
    const pivotX = ((transform.pivot && transform.pivot.x) || 0) * sceneScale;
    const pivotY = ((transform.pivot && transform.pivot.y) || 0) * sceneScale;

    ctx.translate(translateX, translateY);
    if (transform.angle) ctx.rotate(angleRad);
    if (skewX || skewY) ctx.transform(1, skewY, skewX, 1, 0, 0);
    ctx.scale(scaleX, scaleY);
    if (pivotX || pivotY) ctx.translate(-pivotX, -pivotY);

    if (matrixOut) {
      const offsetX = -scaleX * pivotX - skewX * scaleY * pivotY;
      const offsetY = -skewY * scaleX * pivotX - scaleY * pivotY;
      matrixOut[0] = cosAngle * scaleX - sinAngle * skewY * scaleX;
      matrixOut[1] = sinAngle * scaleX + cosAngle * skewY * scaleX;
      matrixOut[2] = cosAngle * skewX * scaleY - sinAngle * scaleY;
      matrixOut[3] = sinAngle * skewX * scaleY + cosAngle * scaleY;
      matrixOut[4] = translateX + cosAngle * offsetX - sinAngle * offsetY;
      matrixOut[5] = translateY + sinAngle * offsetX + cosAngle * offsetY;
    }
    return matrixOut;
  },

  combinedAncestorAlpha(layer, layerTimeSec) {
    let ancestor = parentOf(this, layer, true);
    let combinedAlpha = 1;
    let depth = 0;
    while (ancestor && depth < 16) {
      depth += 1;
      const absoluteMs = layer.startMs + layerTimeSec * 1000;
      const ancestorElement = this.evaluateLayerTransform(
        ancestor,
        this.resolveEffectTime(ancestor, absoluteMs),
        (absoluteMs - ancestor.startMs) / 1000,
      );
      combinedAlpha *= ancestorElement.alpha;
      ancestor = parentOf(this, ancestor, false);
    }
    return combinedAlpha;
  },

  getLayerMatrixSlot(slot) {
    let matrix = this.layerMatrixSlots[slot];
    if (!matrix) {
      matrix = new Float32Array(6);
      this.layerMatrixSlots[slot] = matrix;
    }
    return matrix;
  },
};
