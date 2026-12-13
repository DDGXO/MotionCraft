import { sharedRuntimeState } from '../state/runtime-shared.js';

export function initRuntimeAudioBookmarks(ctx) {
  const state = sharedRuntimeState;
  const collectKeyframeTimes = (...args) => ctx.collectKeyframeTimes(...args);
  const scrollPlayheadIntoView = (...args) => ctx.scrollPlayheadIntoView(...args);
  const pixelsPerMs = (...args) => ctx.pixelsPerMs(...args);

  function normalizeBookmarks() {
    ctx.bookmarksMs = [...new Set(ctx.bookmarksMs.map((value) => Math.round(Number(value) || 0)).filter((value) => value >= 0))]
      .sort((a, b) => a - b);
  }

  function loadBookmarksFromScene() {
    ctx.bookmarksMs = (state.activeScene && Array.isArray(state.activeScene.bookmarks) ? state.activeScene.bookmarks : []).slice();
    normalizeBookmarks();
  }

  function formatBookmarkTime(ms) {
    const seconds = ms / 1000;
    const minutes = Math.floor(seconds / 60);
    if (!minutes) return seconds.toFixed(2) + "s";
    return minutes + ":" + String(Math.floor(seconds % 60)).padStart(2, "0") + "." + String(Math.round((seconds % 1) * 100)).padStart(2, "0");
  }

  function toggleBookmarkAtPlayhead() {
    if (!state.activeScene) return false;
    const roundedMs = Math.round(state.playheadTimeMs);
    const existingIndex = ctx.bookmarksMs.findIndex((value) => Math.abs(value - roundedMs) < 60);
    if (existingIndex >= 0) ctx.bookmarksMs.splice(existingIndex, 1);
    else ctx.bookmarksMs.push(roundedMs);
    normalizeBookmarks();
    if (state.activeScene) state.activeScene.bookmarks = ctx.bookmarksMs.slice();
    renderBookmarkMarkers();
    state.appendLogMessage(existingIndex >= 0
      ? "[BOOKMARK] Bookmark " + formatBookmarkTime(roundedMs) + " deleted (" + ctx.bookmarksMs.length + " remaining)."
      : "[BOOKMARK] Bookmark " + formatBookmarkTime(roundedMs) + " created (" + ctx.bookmarksMs.length + " total).");
    return true;
  }

  function navigationPoints(layer, includeStart) {
    const points = new Set([includeStart ? 0 : (state.activeScene.durationMs || 0)]);
    for (const bookmark of ctx.bookmarksMs) points.add(bookmark);
    const targetLayer = layer || (typeof state.currentLayer === "function" ? state.currentLayer() : null);
    if (targetLayer) {
      points.add(targetLayer.startMs || 0);
      if (targetLayer.endMs != null) points.add(targetLayer.endMs);
      const endMs = targetLayer.endMs != null ? targetLayer.endMs : state.activeScene.durationMs;
      for (const time of collectKeyframeTimes(targetLayer, targetLayer.startMs || 0, endMs)) points.add(time);
    } else if (state.activeScene.layers) {
      for (const sceneLayer of state.activeScene.layers) {
        points.add(sceneLayer.startMs || 0);
        if (sceneLayer.endMs != null) points.add(sceneLayer.endMs);
      }
    }
    return points;
  }

  function jumpPrevKeyframeOrBookmark(layer) {
    if (!state.activeScene) return false;
    const earlier = [...navigationPoints(layer, true)]
      .filter((point) => point < state.playheadTimeMs - 20)
      .sort((a, b) => b - a);
    state.seekTo(earlier.length ? earlier[0] : 0);
    scrollPlayheadIntoView();
    return true;
  }

  function jumpNextKeyframeOrBookmark(layer) {
    if (!state.activeScene) return false;
    const later = [...navigationPoints(layer, false)]
      .filter((point) => point > state.playheadTimeMs + 20)
      .sort((a, b) => a - b);
    state.seekTo(later.length ? later[0] : (state.activeScene.durationMs || 0));
    scrollPlayheadIntoView();
    return true;
  }

  function jumpKeyframeDirection(direction) {
    return direction > 0 ? jumpNextKeyframeOrBookmark() : jumpPrevKeyframeOrBookmark();
  }

  function renderBookmarkMarkers() {
    const ruler = document.getElementById("timeline-ruler");
    const tracksEl = document.getElementById("timeline-tracks");
    if (!ruler) return;
    ruler.querySelectorAll(".tl-bm-flag").forEach((el) => el.remove());
    if (tracksEl) tracksEl.querySelectorAll(".tl-bm-line").forEach((el) => el.remove());
    if (!state.activeScene) {
      ctx.bookmarkFlags = [];
      return;
    }
    const scale = pixelsPerMs();
    ctx.bookmarkFlags = [];
    for (const bookmarkMs of ctx.bookmarksMs) {
      const leftPx = ctx.labelWidthPx + Math.round(bookmarkMs * scale);
      const flag = document.createElement("button");
      flag.type = "button";
      flag.className = "tl-bm-flag";
      flag.style.left = leftPx + "px";
      flag.dataset.time = formatBookmarkTime(bookmarkMs);
      flag.dataset.ms = String(bookmarkMs);
      flag.title = "Go to " + formatBookmarkTime(bookmarkMs) + " - right-click to remove bookmark";
      flag.setAttribute("aria-label", flag.title);
      flag.addEventListener("click", (event) => {
        event.stopPropagation();
        state.seekTo(bookmarkMs);
        scrollPlayheadIntoView();
      });
      flag.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const index = ctx.bookmarksMs.indexOf(bookmarkMs);
        if (index >= 0) ctx.bookmarksMs.splice(index, 1);
        if (state.activeScene) state.activeScene.bookmarks = ctx.bookmarksMs.slice();
        renderBookmarkMarkers();
        state.appendLogMessage("[BOOKMARK] Bookmark " + formatBookmarkTime(bookmarkMs) + " deleted.");
      });
      ruler.appendChild(flag);
      ctx.bookmarkFlags.push(flag);

      if (tracksEl) {
        const line = document.createElement("div");
        line.className = "tl-bm-line";
        line.style.left = leftPx + "px";
        line.dataset.ms = String(bookmarkMs);
        tracksEl.appendChild(line);
      }
    }
    updateBookmarkActiveState();
    if (typeof window.mcOnBookmarksChanged === "function") {
      window.mcOnBookmarksChanged(ctx.bookmarksMs, state.playheadTimeMs);
    }
  }

  function updateBookmarkActiveState() {
    let hasNearBookmark = false;
    ctx.bookmarkFlags.forEach((flag, index) => {
      const bookmarkMs = ctx.bookmarksMs[index];
      const isActive = bookmarkMs !== undefined && Math.abs(bookmarkMs - state.playheadTimeMs) < 60;
      flag.classList.toggle("active", isActive);
      if (isActive) hasNearBookmark = true;
    });
    const tracksEl = document.getElementById("timeline-tracks");
    if (tracksEl) {
      tracksEl.querySelectorAll(".tl-bm-line").forEach((line) => {
        line.classList.toggle("active", Math.abs(Number(line.dataset.ms) - state.playheadTimeMs) < 60);
      });
    }
    if (typeof window.mcOnPlayheadBookmarkState === "function") {
      window.mcOnPlayheadBookmarkState(hasNearBookmark, state.playheadTimeMs);
    }
  }

  function renderWaveformSvgBars(layer, widthPx, heightPx) {
    const barSpacing = 4;
    const barWidth = 2.5;
    const count = Math.max(1, Math.floor(widthPx / barSpacing));
    const midY = heightPx / 2;
    const seedText = (layer.id || "") + (layer.label || "") + (layer.src || "");
    let hash = 0;
    for (let i = 0; i < seedText.length; i++) {
      hash = ((hash << 5) - hash) + seedText.charCodeAt(i);
      hash |= 0;
    }
    const bars = [];
    for (let i = 0; i < count; i++) {
      const x = i * barSpacing + 1;
      const progress = i / Math.max(1, count);
      let amplitude;
      if (layer.peaks && layer.peaks.length > 0) {
        const peakIndex = Math.floor(progress * layer.peaks.length);
        amplitude = Math.max(0.12, Math.min(1, layer.peaks[peakIndex] || 0.12));
      } else {
        const wave = Math.sin(progress * 18.0 + hash * 0.1) * 0.45
          + Math.cos(progress * 42.0 + hash * 0.05) * 0.35
          + Math.sin(progress * 90.0 + (i % 7)) * 0.2;
        const envelope = Math.sin(Math.min(1, Math.max(0, progress)) * Math.PI);
        amplitude = Math.min(1, Math.max(0.12, Math.abs(wave) * (0.4 + 0.6 * envelope)));
      }
      const barHeight = Math.max(3, Math.round(amplitude * (heightPx - 6)));
      const y = Math.round(midY - barHeight / 2);
      bars.push(`<rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="1.2" fill="#d5d5d5" opacity="0.85" />`);
    }
    return bars.join("");
  }

  function decodeAudioPeaks(layer, url) {
    if (!url || layer.peaks) return;
    try {
      if (!window.mcAudioContext) {
        const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
        if (AudioContextCtor) window.mcAudioContext = new AudioContextCtor();
      }
      const audioContext = window.mcAudioContext;
      if (!audioContext) return;
      fetch(url)
        .then((response) => response.arrayBuffer())
        .then((buffer) => audioContext.decodeAudioData(buffer))
        .then((audioBuffer) => {
          const samples = audioBuffer.getChannelData(0);
          const bucketCount = 120;
          const bucketSize = Math.floor(samples.length / bucketCount);
          const peaks = [];
          for (let i = 0; i < bucketCount; i++) {
            let sum = 0;
            for (let j = 0; j < bucketSize; j++) sum += Math.abs(samples[i * bucketSize + j]);
            peaks.push(Math.min(1, (sum / bucketSize) * 2.8));
          }
          layer.peaks = peaks;
          if (state.renderTimeline) state.renderTimeline();
        })
        .catch(() => {});
    } catch {}
  }

  return {
    normalizeBookmarks,
    loadBookmarksFromScene,
    toggleBookmarkAtPlayhead,
    jumpPrevKeyframeOrBookmark,
    jumpNextKeyframeOrBookmark,
    jumpKeyframeDirection,
    renderBookmarkMarkers,
    updateBookmarkActiveState,
    renderWaveformSvgBars,
    decodeAudioPeaks,
  };
}
