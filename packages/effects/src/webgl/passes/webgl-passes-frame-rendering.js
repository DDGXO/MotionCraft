import {
  channelTimeSeconds,
  evaluateChannelInto,
  evaluateScalarChannel,
} from '../../../core/geometry/geometry.js';
import { clamp01 } from './webgl-passes-shared.js';

export const frameRenderingMethods = {
  updateActiveCamera(timeMs) {
    const clearCamera = () => {
      this.cameraActive = false;
      this.activeCamera = null;
      return false;
    };
    if (this.cameraViewEnabled === false) return clearCamera();
    const scene = this.scene;
    // Topmost active camera wins, but a hidden camera must not block an
    // active camera below it in the stack.
    let camera = null;
    const layers = (scene && scene.layers) || [];
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      const candidate = layers[index];
      if (candidate.tag !== 'camera') continue;
      if (timeMs < candidate.startMs || timeMs > candidate.endMs) continue;
      if (candidate.hidden || candidate.hiddenFlag) continue;
      if (this.hiddenLayers && this.hiddenLayers.has(candidate.id)) continue;
      camera = candidate;
      break;
    }
    if (!camera) return clearCamera();

    const durationMs = camera.endMs - camera.startMs;
    const rawProgress = durationMs > 0 ? (timeMs - camera.startMs) / durationMs : 0;
    const progress = clamp01(rawProgress);
    const channelTimeSec = channelTimeSeconds(camera, progress);
    const location = evaluateChannelInto(
      camera.transform.location, channelTimeSec, [0, 0, 0],
    ).slice();
    const fov = camera.fov > 0 ? camera.fov : 60;
    const cameraDistance = Math.max(0.001, Math.abs(location[2]));
    const viewScale = camera.cameraType === 'orthographic'
      ? (camera.cameraZoom > 0 ? camera.cameraZoom / 500 : 1)
      : scene.height / 2 / Math.tan(fov * Math.PI / 360) / cameraDistance;
    const sceneScale = this.workHeight / scene.height;
    const cameraScale = camera.transform && camera.transform.scale
      ? evaluateChannelInto(camera.transform.scale, channelTimeSec, [1, 1]).slice()
      : [1, 1];
    let scaleX = viewScale * (cameraScale[0] || 1);
    let scaleY = viewScale * (cameraScale[1] || cameraScale[0] || 1);
    let rotationRad = (evaluateScalarChannel(camera.transform.rotation, channelTimeSec) || 0)
      * Math.PI / 180;
    let cameraX = location[0];
    let cameraY = location[1];
    if (camera.parentId || camera.parentLayer) {
      // A parented camera inherits the ancestor chain like any layer:
      // compose the chain in scene units and read position, rotation
      // and scale back out of it.
      const element = this.evaluateLayerTransform(
        camera, progress, (timeMs - camera.startMs) / 1000,
      );
      const recorder = {
        matrix: [1, 0, 0, 1, 0, 0],
        translate(x, y) {
          this.transform(1, 0, 0, 1, x, y);
        },
        rotate(angle) {
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          this.transform(cos, sin, -sin, cos, 0, 0);
        },
        scale(x, y) {
          this.transform(x, 0, 0, y, 0, 0);
        },
        transform(a, b, c, d, e, f) {
          const m = this.matrix;
          this.matrix = [
            m[0] * a + m[2] * b,
            m[1] * a + m[3] * b,
            m[0] * c + m[2] * d,
            m[1] * c + m[3] * d,
            m[0] * e + m[2] * f + m[4],
            m[1] * e + m[3] * f + m[5],
          ];
        },
      };
      this.applyLayerChainTransform(
        recorder, camera, element, 1, (timeMs - camera.startMs) / 1000,
      );
      const chain = recorder.matrix;
      cameraX = chain[4];
      cameraY = chain[5];
      rotationRad = Math.atan2(chain[1], chain[0]);
      scaleX = viewScale * (Math.hypot(chain[0], chain[1]) || 1);
      scaleY = viewScale * (Math.hypot(chain[2], chain[3]) || 1);
    }
    const cosAngle = Math.cos(-rotationRad);
    const sinAngle = Math.sin(-rotationRad);
    this.cameraMatrix[0] = cosAngle * scaleX;
    this.cameraMatrix[1] = sinAngle * scaleX;
    this.cameraMatrix[2] = -sinAngle * scaleY;
    this.cameraMatrix[3] = cosAngle * scaleY;
    const originX = scene.width / 2;
    const originY = scene.height / 2;
    this.cameraMatrix[4] = (originX
      - (cameraX * this.cameraMatrix[0] + cameraY * this.cameraMatrix[2])) * sceneScale;
    this.cameraMatrix[5] = (originY
      - (cameraX * this.cameraMatrix[1] + cameraY * this.cameraMatrix[3])) * sceneScale;
    this.cameraActive = true;
    this.activeCamera = camera;
    this.cameraDistance = cameraDistance;
    this.cameraLocation = [cameraX, cameraY, cameraDistance];
    this.cameraFov = fov;
    return true;
  },

  renderAt(timeMs) {
    if (!this.scene) return;
    const gl = this.gl;
    const frameStart = this.profiler ? performance.now() : 0;
    if (this.profiler) this.collectGpuTimerResults();
    this.frameCounter += 1;
    this.workWidth = this.baseWidth;
    this.workHeight = this.baseHeight;
    this.updateOverscanForScene();
    this.timeMs = timeMs;
    this.stats = {
      layers: 0,
      passes: 0,
      videoUploads: 0,
      videoReuses: 0,
      videoPasses: 0,
      videoAudioOnly: 0,
    };
    this.sceneTarget = this.acquireRenderTarget(this.surfWidth, this.surfHeight, 'scene:', true).surfaceA;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneTarget.fbo);
    gl.viewport(0, 0, this.surfWidth, this.surfHeight);
    gl.disable(gl.BLEND);
    const background = this.scene.backgroundColor;
    gl.clearColor(background[0], background[1], background[2], background[3]);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.updateActiveCamera(timeMs);

    for (const layer of this.scene.layers) {
      if (this.hiddenLayers && this.hiddenLayers.has(layer.id)) continue;
      const progress = this.layerProgressAtTime(layer, timeMs);
      if (progress !== null) {
        this.stats.layers += 1;
        this.renderLayer(layer, progress, (timeMs - layer.startMs) / 1000);
      }
    }
    this.syncActiveVideos(timeMs);
    this.evictRenderTargetsOverBudget();

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.workWidth, this.workHeight);
    gl.disable(gl.BLEND);
    gl.useProgram(this.blitProgram);
    this.bindQuadAttribs(this.blitAttribs);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTarget.tex);
    if (this.blitUniforms.u_image) gl.uniform1i(this.blitUniforms.u_image, 0);
    if (this.blitUniforms.u_alpha) gl.uniform1f(this.blitUniforms.u_alpha, 1);
    const presentMatrix = this.presentMatrixScratch;
    presentMatrix[0] = this.surfWidth / this.workWidth;
    presentMatrix[1] = 0;
    presentMatrix[2] = 0;
    presentMatrix[3] = 0;
    presentMatrix[4] = this.surfHeight / this.workHeight;
    presentMatrix[5] = 0;
    presentMatrix[6] = 0;
    presentMatrix[7] = 0;
    presentMatrix[8] = 1;
    if (this.blitUniforms.u_transform) {
      gl.uniformMatrix3fv(this.blitUniforms.u_transform, false, presentMatrix);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    if (this.profiler) {
      this.profiler.frame += performance.now() - frameStart;
      this.profiler.frames += 1;
    }
    if (this.debugMode) this.drawDebugLayerBoxes(timeMs);
  },

  drawDebugLayerBoxes(timeMs) {
    if (!this.scene || !this.scene.layers) return;
    const debugCanvas = this.debugCanvas;
    if (!debugCanvas || !this.canvas.getBoundingClientRect) return;
    const debugRect = (debugCanvas.parentElement || debugCanvas).getBoundingClientRect();
    const canvasRect = this.canvas.getBoundingClientRect();
    if (!debugRect.width || !canvasRect.width || !this.scene.height) return;
    const pixelRatio = Math.max(
      1,
      Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1),
    );
    const debugWidth = Math.round(debugRect.width * pixelRatio);
    const debugHeight = Math.round(debugRect.height * pixelRatio);
    if (debugCanvas.width !== debugWidth || debugCanvas.height !== debugHeight) {
      debugCanvas.width = debugWidth;
      debugCanvas.height = debugHeight;
    }
    const ctx = debugCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, debugCanvas.width, debugCanvas.height);
    ctx.save();
    ctx.scale(pixelRatio, pixelRatio);
    const sceneScale = canvasRect.height / this.scene.height;
    ctx.translate(canvasRect.left - debugRect.left, canvasRect.top - debugRect.top);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(0, 0, canvasRect.width, canvasRect.height);
    ctx.restore();

    const visitScene = (scene, timeOffsetMs) => {
      if (!scene || !scene.layers) return;
      for (const layer of scene.layers) {
        if (layer.hidden || layer.hiddenFlag) continue;
        if (this.hiddenLayers && this.hiddenLayers.has(layer.id)) continue;
        const sceneTimeMs = timeMs - timeOffsetMs;
        const progress = this.layerProgressAtTime(layer, sceneTimeMs);
        if (progress === null) continue;
        if (layer.tag === 'composition' && layer.scene) {
          visitScene(layer.scene, timeOffsetMs + (layer.startMs || 0));
          continue;
        }
        const layerTimeSec = (sceneTimeMs - layer.startMs) / 1000;
        const element = this.evaluateLayerTransform(layer, progress, layerTimeSec);
        if (clamp01(element.alpha) <= 0.002) continue;
        ctx.save();
        this.applyLayerChainTransform(ctx, layer, element, sceneScale, layerTimeSec);
        const layerSize = this.measureLayerSize(layer, scene);
        const boxWidth = layerSize[0] * sceneScale;
        const boxHeight = layerSize[1] * sceneScale;
        const isSelected = this.debugSelectedLayerId != null
          && (layer.id === this.debugSelectedLayerId
            || String(layer.id) === String(this.debugSelectedLayerId));
        ctx.strokeStyle = isSelected ? '#ff3333' : '#00ff44';
        ctx.lineWidth = isSelected ? 2.5 : 1.2;
        ctx.beginPath();
        ctx.rect(-boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight);
        ctx.stroke();
        ctx.restore();
      }
    };
    visitScene(this.scene, 0);
    ctx.restore();
  },
};
