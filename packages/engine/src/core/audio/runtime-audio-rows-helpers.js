import { sharedRuntimeState } from '../state/runtime-shared.js';

export function initRuntimeAudioRowsHelpers(ctx) {
  const state = sharedRuntimeState;
  const KIND_COLORS = {
    image: { bg: "#1f6f9f", text: "#a6e3ff" },
    video: { bg: "#2d5fb0", text: "#b7d0ff" },
    audio: { bg: "#2a7a4b", text: "#a8f0c8" },
    text: { bg: "#7245a3", text: "#e2c6ff" },
    shape: { bg: "#3d4f9a", text: "#c1ceff" },
    camera: { bg: "#8c4414", text: "#ffd2b3" },
    object3d: { bg: "#14532d", text: "#a7f3c5" },
    light: { bg: "#713f12", text: "#fde68a" },
    composition: { bg: "#8a6a1f", text: "#ffe2a0" },
    default: { bg: "#3a3f55", text: "#c9cde0" }
  };

  function escapeHtml(value) {
    const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(value).replace(/[&<>"']/g, (character) => entities[character]);
  }

  function layerKey(layer, index) {
    return String(layer.id || index);
  }

  function pixelsPerMs() {
    return ctx.zoomLevel / 100;
  }

  function timelineBody() {
    return document.getElementById("timeline-body");
  }

  function isLayerHidden(layer) {
    return !!(state.renderEngine && state.renderEngine.hiddenLayers && state.renderEngine.hiddenLayers.has(layer.id));
  }

  function isGroupLayer(layer) {
    const tag = (layer && layer.tag || "").toLowerCase();
    return (tag === "composition" || tag === "group") && !!(layer && layer.scene) && Array.isArray(layer.scene.layers);
  }

  function colorForLayer(layer) {
    const fillKind = (layer.fillKind || "").toLowerCase();
    const tag = (layer.tag || "").toLowerCase();
    if (tag === "camera") return KIND_COLORS.camera;
    if (tag === "object3d") return KIND_COLORS.object3d;
    if (tag === "light") return KIND_COLORS.light;
    if (tag === "audio" || fillKind === "audio") return KIND_COLORS.audio;
    if (fillKind === "image" || fillKind === "photo") return KIND_COLORS.image;
    if (fillKind === "video") return KIND_COLORS.video;
    if (tag === "text") return KIND_COLORS.text;
    if (tag === "composition") return KIND_COLORS.composition;
    if (tag === "shape") return KIND_COLORS.shape;
    return KIND_COLORS.default;
  }

  // Keyframe t is seconds relative to the layer start, so a diamond
  // sits at startMs + t * 1000 and extending the layer end leaves it
  // exactly where it was.
  function collectKeyframeTimes(layer, startMs, endMs) {
    const times = new Set();
    const addChannel = (channel) => {
      if (!channel || !Array.isArray(channel.keyframes)) return;
      for (const keyframe of channel.keyframes) {
        if (Number.isFinite(keyframe.timeSec)) {
          times.add(Math.round(startMs + keyframe.timeSec * 1000));
        }
      }
    };
    const transform = layer.transform || {};
    addChannel(transform.location);
    addChannel(transform.scale);
    addChannel(transform.scaleZ);
    addChannel(transform.rotation);
    addChannel(transform.rotationX);
    addChannel(transform.rotationY);
    addChannel(transform.opacity);
    addChannel(transform.pivot);
    addChannel(transform.skew);
    addChannel(layer.gain);
    addChannel(layer.size);
    addChannel(layer.startAngle);
    addChannel(layer.endAngle);
    addChannel(layer.strokeKeyable);
    addChannel(layer.shadowKeyable);
    addChannel(layer.cornerRadiusKeyable);
    addChannel(layer.fillColorKeyable);
    for (const property of Object.values(layer.shapeProps || {})) {
      addChannel(property?.channel || property);
    }
    for (const effect of layer.effects || []) {
      for (const param of effect.params || []) addChannel(param.channel);
    }
    return [...times].sort((a, b) => a - b);
  }

  function rgbaToHex(rgba) {
    const part = (value) => Math.max(0, Math.min(255, Math.round((Number(value) || 0) * 255))).toString(16).padStart(2, "0");
    return "#" + part(rgba[0]) + part(rgba[1]) + part(rgba[2]) + (rgba[3] === undefined ? "ff" : part(rgba[3]));
  }

  function thumbnailSource(layer) {
    const sourceName = layer.fillVideoRef || layer.fillImageRef || layer.src || "";
    if (sourceName && state.renderEngine && state.renderEngine.images && state.renderEngine.images.get) {
      const image = state.renderEngine.images.get(sourceName);
      if (image) return image;
    }
    if (sourceName) return "";
    if (layer.tag === "camera") return "camera";
    if (layer.tag === "text") return "text";
    if (isGroupLayer(layer)) return "group";
    if (layer.fillColor && layer.fillColor.length >= 3) return rgbaToHex(layer.fillColor);
    return "";
  }

  function paintThumbnail(canvas, source) {
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    if (typeof source === "string" && source !== "text" && source !== "group" && source !== "camera" && source.charAt(0) === "#") {
      ctx.fillStyle = source;
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = "rgba(255,255,255,.2)";
      ctx.strokeRect(2.5, 2.5, width - 5, height - 5);
      return;
    }
    if (source === "camera") {
      ctx.fillStyle = "#2d1607";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#ff9a3c";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(4, 7, 11, 10, 2); else ctx.rect(4, 7, 11, 10);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(16, 9.5);
      ctx.lineTo(21, 7);
      ctx.lineTo(21, 17);
      ctx.lineTo(16, 14.5);
      ctx.closePath();
      ctx.fill();
      return;
    }
    if (source === "text" || source === "group") {
      ctx.fillStyle = "#1a1f2c";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#c8d0e8";
      ctx.font = "bold 12px ui-sans-serif, system-ui";
      ctx.textBaseline = "middle";
      ctx.fillText(source === "text" ? "T" : "es", source === "text" ? 9 : 6, height / 2 + 1);
      return;
    }
    if (!source || typeof source !== "object") {
      ctx.fillStyle = "#12151d";
      ctx.fillRect(0, 0, width, height);
      return;
    }
    const sourceWidth = source.videoWidth || source.naturalWidth || source.width || 0;
    const sourceHeight = source.videoHeight || source.naturalHeight || source.height || 0;
    if (!sourceWidth || !sourceHeight) {
      ctx.fillStyle = "#12151d";
      ctx.fillRect(0, 0, width, height);
      return;
    }
    const scale = Math.max(width / sourceWidth, height / sourceHeight);
    const drawWidth = sourceWidth * scale;
    const drawHeight = sourceHeight * scale;
    try {
      ctx.drawImage(source, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    } catch {
      ctx.fillStyle = "#12151d";
      ctx.fillRect(0, 0, width, height);
    }
  }

  function repaintLiveThumbnails(force) {
    if (!ctx.liveThumbnails.length) return;
    const now = performance.now();
    if (!force && now - ctx.lastThumbnailPaintAt < 250) return;
    ctx.lastThumbnailPaintAt = now;
    for (const thumb of ctx.liveThumbnails) {
      if (thumb.canvas.isConnected) paintThumbnail(thumb.canvas, thumb.source);
    }
  }

  return {
    escapeHtml,
    layerKey,
    pixelsPerMs,
    timelineBody,
    isLayerHidden,
    isGroupLayer,
    colorForLayer,
    collectKeyframeTimes,
    thumbnailSource,
    paintThumbnail,
    repaintLiveThumbnails,
  };
}
