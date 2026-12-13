export const renderTargetMethods = {
  acquireRenderTarget(width, height, keyPrefix = '', singleSurface = false) {
    const key = keyPrefix + width + 'x' + height;
    const cached = this.targets.get(key);
    if (cached) {
      cached.lastFrame = this.frameCounter;
      if (!singleSurface) cached.wantB = true;
      return cached;
    }

    const gl = this.gl;
    if (this.profiler) this.profiler.targetCreates += 1;

    const createSurface = () => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.applyLinearClampTextureParams();
      const framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      return { tex: texture, fbo: framebuffer };
    };

    const target = {
      createSurface,
      width,
      height,
      wantB: !singleSurface,
      lastFrame: this.frameCounter,
      surfaceA: createSurface(),
      surfaceBStorage: null
    };

    Object.defineProperty(target, 'surfaceB', {
      enumerable: true,
      configurable: true,
      get() {
        if (!this.surfaceBStorage) {
          this.surfaceBStorage = this.createSurface();
          this.refreshByteCount();
        }
        return this.surfaceBStorage;
      }
    });

    target.refreshByteCount = () => {
      const totalBytes = (target.surfaceBStorage ? 2 : 1) * width * height * 4;
      if (target.ownerEngine) {
        target.ownerEngine.targetBytes += totalBytes - target.bytes;
      }
      target.bytes = totalBytes;
    };
    target.ownerEngine = this;
    target.bytes = width * height * 4;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.targets.set(key, target);
    this.targetBytes += target.bytes;
    if (this.targetBytes > this.targetBudget) this.evictRenderTargetsOverBudget();
    return target;
  },

  evictRenderTargetsOverBudget() {
    if (this.targetBytes <= this.targetBudget) return;
    const gl = this.gl;
    const evictableKeys = [...this.targets.keys()]
      .filter((key) => this.targets.get(key).lastFrame !== this.frameCounter)
      .sort((left, right) => this.targets.get(left).lastFrame - this.targets.get(right).lastFrame);
    for (const key of evictableKeys) {
      if (this.targetBytes <= this.targetBudget) break;
      const target = this.targets.get(key);
      for (const surface of [target.surfaceA, target.surfaceBStorage]) {
        if (surface) {
          gl.deleteTexture(surface.tex);
          gl.deleteFramebuffer(surface.fbo);
        }
      }
      this.targets.delete(key);
      this.targetBytes -= target.bytes;
    }
  },

  disposeRenderTargets() {
    const gl = this.gl;
    for (const target of this.targets.values()) {
      for (const surface of [target.surfaceA, target.surfaceBStorage]) {
        if (surface) {
          gl.deleteTexture(surface.tex);
          gl.deleteFramebuffer(surface.fbo);
        }
      }
    }
    this.targets.clear();
    this.targetBytes = 0;
  },
};
