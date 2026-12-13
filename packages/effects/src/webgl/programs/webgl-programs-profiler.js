function roundToTwoDecimals(value) {
  return Math.round(value * 100) / 100;
}

function summarizeGpuBuckets(buckets, frameCount) {
  const summary = {};
  for (const key of Object.keys(buckets)) {
    summary[key] = {
      ms: roundToTwoDecimals(buckets[key].totalNs / 1000000 / frameCount),
      passes: buckets[key].count
    };
  }
  return summary;
}

export const profilerMethods = {
  createProfilerState() {
    const gl = this.gl;
    return {
      frames: 0,
      raster: 0,
      chain: 0,
      frame: 0,
      targetCreates: 0,
      passes: 0,
      timerQueryExt: this.webglVersion === 2 && gl ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null,
      pending: [],
      gpuByCategory: {},
      gpuByEffect: {},
      gpuTotalNs: 0,
      gpuSamples: 0
    };
  },

  resetProfile() {
    if (this.profiler) this.profiler = this.createProfilerState();
  },

  profileSummary() {
    const profile = this.profiler;
    if (!profile || !profile.frames) return null;
    const frameCount = profile.frames;
    return {
      frames: frameCount,
      cpuMsPerFrame: {
        total: roundToTwoDecimals(profile.frame / frameCount),
        raster: roundToTwoDecimals(profile.raster / frameCount),
        chain: roundToTwoDecimals(profile.chain / frameCount)
      },
      passesPerFrame: roundToTwoDecimals(profile.passes / frameCount),
      targetCreatesPerFrame: roundToTwoDecimals(profile.targetCreates / frameCount),
      gpuTimer: profile.timerQueryExt ? 'EXT_disjoint_timer_query_webgl2' : 'unavailable',
      gpuEffectPassMsPerFrame: roundToTwoDecimals(profile.gpuTotalNs / 1000000 / frameCount),
      gpuByCategory: summarizeGpuBuckets(profile.gpuByCategory, frameCount),
      gpuByEffect: summarizeGpuBuckets(profile.gpuByEffect, frameCount),
      surf: [this.surfWidth, this.surfHeight],
      overscan: this.overscan,
      targetMB: Math.round(this.targetBytes / 1048576),
      skippedEffectsPerFrame: roundToTwoDecimals(this.frameStats.skipped / frameCount),
      active: this.experimentalProfile ? this.experimentalProfile.active : []
    };
  },

  beginGpuTimerQuery() {
    const profile = this.profiler;
    if (!profile || !profile.timerQueryExt || profile.pending.length > 256) return null;
    const query = this.gl.createQuery();
    this.gl.beginQuery(profile.timerQueryExt.TIME_ELAPSED_EXT, query);
    return query;
  },

  endGpuTimerQuery(query, info) {
    const profile = this.profiler;
    this.gl.endQuery(profile.timerQueryExt.TIME_ELAPSED_EXT);
    profile.pending.push({
      query,
      category: (info && info.category) || 'utility',
      id: (info && info.id) || '?'
    });
  },

  collectGpuTimerResults() {
    const profile = this.profiler;
    if (!profile || !profile.timerQueryExt || !profile.pending.length) return;
    const gl = this.gl;
    const disjoint = gl.getParameter(profile.timerQueryExt.GPU_DISJOINT_EXT);
    while (profile.pending.length) {
      const entry = profile.pending[0];
      if (!gl.getQueryParameter(entry.query, gl.QUERY_RESULT_AVAILABLE)) break;
      profile.pending.shift();
      if (!disjoint) {
        const elapsedNs = gl.getQueryParameter(entry.query, gl.QUERY_RESULT);
        profile.gpuTotalNs += elapsedNs;
        profile.gpuSamples += 1;
        const categoryBucket =
          profile.gpuByCategory[entry.category] || (profile.gpuByCategory[entry.category] = { totalNs: 0, count: 0 });
        categoryBucket.totalNs += elapsedNs;
        categoryBucket.count += 1;
        const effectBucket =
          profile.gpuByEffect[entry.id] || (profile.gpuByEffect[entry.id] = { totalNs: 0, count: 0 });
        effectBucket.totalNs += elapsedNs;
        effectBucket.count += 1;
      }
      gl.deleteQuery(entry.query);
    }
  },
};
