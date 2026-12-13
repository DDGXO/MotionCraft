import {
  computeMediaSourceCrop,
  normalizeMediaOrientation,
} from '../../../core/geometry/geometry.js';
import { clearFramebuffer } from './webgl-layer-draw-shared.js';

export const directVideoMethods = {
  prepareDirectVideoPlacement(layer, video, width, height, blocked, ctx) {
    if (!this.directVideoEnabled) return null;
    if (this.mediaMode === 'export') return null;
    if (normalizeMediaOrientation(layer)) return null;
    if (this.subSceneDepth > 0 || blocked) return null;
    if (!video || video.tagName !== 'VIDEO' || video.readyState < 2) return null;
    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight;
    if (!(sourceWidth > 0) || !(sourceHeight > 0)) return null;
    if (typeof ctx.getTransform !== 'function') return null;
    const crop = computeMediaSourceCrop(layer.mediaScaleMode, sourceWidth, sourceHeight, width, height);
    if (!(crop.sw > 0) || !(crop.sh > 0)) return null;
    let transform;
    try {
      transform = ctx.getTransform();
    } catch {
      return null;
    }
    if (!transform) return null;
    const components = [
      transform.a, transform.b, transform.c,
      transform.d, transform.e, transform.f,
    ];
    if (!components.every((value) => Number.isFinite(value))) return null;
    let uploaded;
    try {
      uploaded = this.uploadVideoTexture(video);
    } catch (error) {
      this.handleDirectVideoError(error);
      return null;
    }
    if (!uploaded) return null;
    return {
      video,
      tex: uploaded.tex,
      sourceWidth,
      sourceHeight,
      width,
      height,
      sourceRect: [crop.sx, crop.sy, crop.sw, crop.sh],
      matrix: components,
    };
  },

  uploadVideoTexture(video) {
    const gl = this.gl;
    const width = video.videoWidth;
    const height = video.videoHeight;
    const frameKey = this.videoFrameKey(video);
    let entry = this.videoTextures.get(video);
    if (!entry) {
      entry = {
        tex: gl.createTexture(),
        width: 0,
        height: 0,
        key: '',
        allocated: false,
      };
    }
    if (entry.key === frameKey && entry.width === width && entry.height === height) {
      this.videoTextures.set(video, entry);
      this.stats.videoReuses += 1;
      return entry;
    }
    this.videoTextures.set(video, entry);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, entry.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    try {
      if (entry.allocated && entry.width === width && entry.height === height) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      }
    } finally {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    this.applyLinearClampTextureParams();
    entry.width = width;
    entry.height = height;
    entry.key = frameKey;
    entry.allocated = true;
    this.stats.videoUploads += 1;
    return entry;
  },

  videoFrameKey(video) {
    let frameCount = -1;
    if (typeof video.getVideoPlaybackQuality === 'function') {
      try {
        const quality = video.getVideoPlaybackQuality();
        if (quality && typeof quality.totalVideoFrames === 'number') {
          frameCount = quality.totalVideoFrames;
        }
      } catch {}
    }
    if (frameCount < 0 && typeof video.webkitDecodedFrameCount === 'number') {
      frameCount = video.webkitDecodedFrameCount;
    }
    const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    return frameCount + '@' + currentTime.toFixed(4)
      + '@' + video.videoWidth + 'x' + video.videoHeight;
  },

  drawTextureIntoTarget(texture, matrix, layerWidth, layerHeight, target, surfaceWidth, surfaceHeight) {
    const gl = this.gl;
    const clipMatrix = this.directTextureClipMatrixScratch;
    clipMatrix[0] = matrix[0] * layerWidth / surfaceWidth;
    clipMatrix[1] = -matrix[1] * layerWidth / surfaceHeight;
    clipMatrix[2] = 0;
    clipMatrix[3] = -matrix[2] * layerHeight / surfaceWidth;
    clipMatrix[4] = matrix[3] * layerHeight / surfaceHeight;
    clipMatrix[5] = 0;
    clipMatrix[6] = 2 * matrix[4] / surfaceWidth - 1;
    clipMatrix[7] = 1 - 2 * matrix[5] / surfaceHeight;
    clipMatrix[8] = 1;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, surfaceWidth, surfaceHeight);
    gl.disable(gl.BLEND);
    clearFramebuffer(gl);
    gl.useProgram(this.blitProgram);
    this.bindQuadAttribs(this.blitAttribs);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (this.blitUniforms.u_image) gl.uniform1i(this.blitUniforms.u_image, 0);
    if (this.blitUniforms.u_alpha) gl.uniform1f(this.blitUniforms.u_alpha, 1);
    if (this.blitUniforms.u_transform) {
      gl.uniformMatrix3fv(this.blitUniforms.u_transform, false, clipMatrix);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  },
};
