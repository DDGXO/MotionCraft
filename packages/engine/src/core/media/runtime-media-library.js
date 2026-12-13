import { sharedRuntimeState } from '../state/runtime-shared.js';

export function initRuntimeMediaLibrary(ctx) {
  const state = sharedRuntimeState;
  const byId = (id) => document.getElementById(id);
  const appendLog = (...args) => ctx.appendLog(...args);
  const runWithBusyIndicator = (...args) => ctx.runWithBusyIndicator(...args);
  const findInRegistry = (...args) => ctx.findInRegistry(...args);

  function rebuildMediaIndex() {
    ctx.mediaByName.clear();
    for (const entry of ctx.sampleEntries) ctx.mediaByName.set(entry.name, entry);
    for (const entry of ctx.mediaRegistry.list()) ctx.mediaByName.set(entry.name, entry);
    const registryNames = ctx.mediaRegistry.list().filter((entry) => entry.kind).map((entry) => entry.name);
    ctx.sampleNames = [...new Set([...ctx.sampleEntries.map((entry) => entry.name), ...registryNames])];
  }

  function setSampleEntries(entries) {
    ctx.sampleEntries = entries;
    rebuildMediaIndex();
  }

  function registerPackageMedia(entries) {
    if (!Array.isArray(entries) || !entries.length) return 0;
    let added = 0;
    for (const rawEntry of entries) {
      const entry = rawEntry || {};
      if (ctx.mediaRegistry.add(entry)) added++;
      const name = entry.name || String(entry.url || "").split("/").pop();
      const record = name ? ctx.mediaRegistry.byFileName(name) : null;
      if (record && (record.isVideo || record.isAudio) && !ctx.audioUrlByName.has(record.name)) {
        ctx.audioFileOptions.push({ name: record.name, src: record.url });
        ctx.audioUrlByName.set(record.name, record.url);
      }
    }
    if (added) rebuildMediaIndex();
    appendLog("[API] " + added + " media package registered (" + ctx.mediaRegistry.list().length + " total).");
    return added;
  }

  function clearPackageMedia() {
    for (const entry of ctx.mediaRegistry.list()) {
      ctx.audioUrlByName.delete(entry.name);
      const index = ctx.audioFileOptions.findIndex((option) => option.name === entry.name);
      if (index >= 0) ctx.audioFileOptions.splice(index, 1);
    }
    ctx.mediaRegistry.clear();
    rebuildMediaIndex();
  }

  function lookupMedia(name) {
    if (!name) return null;
    return ctx.mediaByName.get(name) || findInRegistry(ctx.mediaRegistry, name, ctx.sceneMediaEntries);
  }

  function collectSceneMediaEntries() {
    ctx.sceneMediaEntries = [];
    const visit = (sceneNode) => {
      for (const entry of sceneNode.media || []) ctx.sceneMediaEntries.push(entry);
      for (const layer of sceneNode.layers || []) {
        if (layer.scene) visit(layer.scene);
      }
    };
    if (ctx.scene) visit(ctx.scene);
  }

  const VIDEO_EXTENSION = /\.(mp4|webm|ogv|mov|m4v)$/i;

  function getOrCreateMediaElement(name) {
    const entry = lookupMedia(name);
    const url = entry ? (entry.src || entry.url) : ctx.presetBaseUrl + encodeURIComponent(name);
    if (ctx.mediaElementCache.has(url)) return ctx.mediaElementCache.get(url);
    if (VIDEO_EXTENSION.test(name) || (entry && entry.isVideo)) {
      const video = document.createElement("video");
      video.src = url;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = "auto";
      ctx.mediaElementCache.set(url, video);
      state.refreshVideoMuteState();
      return video;
    }
    const image = new Image();
    image.src = url;
    ctx.mediaElementCache.set(url, image);
    return image;
  }

  function waitMediaReady(name, timeoutMs = 10000) {
    const element = getOrCreateMediaElement(name);
    const startedAt = Date.now();
    const done = (how) => {
      appendLog(`[MEDIA] ${how} ${name} (${Date.now() - startedAt}ms)`);
      return element;
    };
    if (element.tagName === "VIDEO") {
      if (element.readyState >= 1) return Promise.resolve(done("ready"));
      if (element.error) return Promise.resolve(done("failed (already errored)"));
      return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(done("timeout, continuing without it")), timeoutMs);
        const settle = (how) => { clearTimeout(timer); resolve(done(how)); };
        element.addEventListener("loadedmetadata", () => settle("ready"), { once: true });
        element.addEventListener("error", () => settle("failed"), { once: true });
      });
    }
    if (element.complete && element.naturalWidth) return Promise.resolve(done("ready"));
    // A broken image is complete with naturalWidth 0 and its error
    // event already fired; waiting for load/error here hangs forever.
    if (element.complete) return Promise.resolve(done("failed (already broken)"));
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(done("timeout, continuing without it")), timeoutMs);
      const settle = (how) => { clearTimeout(timer); resolve(done(how)); };
      element.addEventListener("load", () => settle("ready"), { once: true });
      element.addEventListener("error", () => settle("failed"), { once: true });
    });
  }

  function buildImageMediaMap() {
    const images = new Map();
    if (!ctx.scene) return images;
    const resolvedName = (key) => {
      if (!key) return "";
      const chosenName = ctx.mediaChoiceByUri.get(key);
      if (chosenName) return chosenName;
      const entry = lookupMedia(key);
      return entry ? entry.name : "";
    };
    const visit = (sceneNode) => {
      for (const entry of sceneNode.media || []) {
        if ((entry.type || "").toLowerCase().startsWith("audio")) continue;
        const name = resolvedName(entry.uri);
        if (name) images.set(entry.uri, getOrCreateMediaElement(name));
      }
      for (const layer of sceneNode.layers || []) {
        for (const key of [layer.fillVideoRef, layer.fillImageRef]) {
          if (!key || images.has(key)) continue;
          const name = resolvedName(key);
          if (name) images.set(key, getOrCreateMediaElement(name));
        }
        if (layer.scene) visit(layer.scene);
      }
    };
    visit(ctx.scene);
    return images;
  }

  function fitPreviewStage() {
    const container = byId("mc-preview-stage") || ctx.stageEl || byId("stage");
    if (!container || !ctx.viewCanvasEl) return;
    const rect = container.getBoundingClientRect();
    const aspect = (ctx.viewCanvasEl.width && ctx.viewCanvasEl.height) ? ctx.viewCanvasEl.width / ctx.viewCanvasEl.height : 9 / 16;
    const paddingPx = 24;
    const maxWidth = Math.max(100, rect.width - paddingPx);
    const maxHeight = Math.max(100, rect.height - paddingPx);
    let width = maxHeight * aspect;
    let height = maxHeight;
    if (width > maxWidth) {
      width = maxWidth;
      height = width / aspect;
    }
    ctx.viewCanvasEl.style.width = Math.round(width) + "px";
    ctx.viewCanvasEl.style.height = Math.round(height) + "px";
    const debugCanvas = byId("debugCanvas");
    if (debugCanvas) {
      debugCanvas.style.width = ctx.viewCanvasEl.style.width;
      debugCanvas.style.height = ctx.viewCanvasEl.style.height;
    }
    try { ctx.dirty = true; } catch {}
  }

  window.addEventListener("resize", fitPreviewStage);
  window.addEventListener("orientationchange", () => setTimeout(fitPreviewStage, 150));

  function isVideoMedia(name, entry) {
    return !!((entry && entry.isVideo) || VIDEO_EXTENSION.test(name || ""));
  }

  function createMediaThumbnail(name, className = "thumb", { preview = true } = {}) {
    const entry = name ? lookupMedia(name) : null;
    const url = entry ? (entry.src || entry.url) : "";
    if (!url) {
      const placeholder = document.createElement("div");
      placeholder.className = className + " thumb-empty";
      placeholder.textContent = "?";
      return placeholder;
    }
    let element;
    if (isVideoMedia(name, entry)) {
      element = document.createElement("video");
      element.muted = true;
      element.playsInline = true;
      element.preload = "metadata";
      element.src = url.includes("#") ? url : url + "#t=0.1";
    } else {
      element = document.createElement("img");
      element.alt = name;
      element.loading = "lazy";
      element.src = url;
    }
    element.className = className;
    element.title = name;
    if (preview) {
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        openMediaViewer(name);
      });
    }
    return element;
  }

  function openMediaViewer(name) {
    const entry = lookupMedia(name);
    if (!entry) return;
    const url = entry.src || entry.url;
    const body = byId("lightboxBody");
    body.innerHTML = "";
    let element;
    if (isVideoMedia(name, entry)) {
      element = document.createElement("video");
      element.controls = true;
      element.loop = true;
      element.muted = true;
      element.playsInline = true;
      element.autoplay = true;
    } else {
      element = document.createElement("img");
      element.alt = name;
    }
    element.src = url;
    body.appendChild(element);
    byId("lightboxTitle").textContent = name;
    byId("lightbox").showModal();
  }

  function renderMediaSlots() {
    ctx.mediaRowsEl.innerHTML = "";
    const slotCountEl = byId("slotCount");
    const slots = ctx.scene.media.filter((entry) => {
      const type = (entry.type || "").toLowerCase();
      if (type.startsWith("audio")) return false;
      return type.startsWith("image") || type.startsWith("video") || !!entry.uri;
    });
    if (slotCountEl) slotCountEl.textContent = slots.length ? slots.length + " slot" : "";
    if (ctx.simpleMode) state.renderSimpleMediaSlots(slots);
    if (!slots.length) {
      ctx.mediaRowsEl.innerHTML = "<div class=\"empty\">This project does not use photos or videos.</div>";
      return;
    }

    slots.forEach((slot, index) => {
      const isVideoSlot = (slot.type || "").toLowerCase().startsWith("video");
      const row = document.createElement("div");
      row.className = "slot";
      const thumbHolder = document.createElement("div");
      thumbHolder.className = "thumb-holder";
      const refreshThumb = (name) => {
        thumbHolder.innerHTML = "";
        thumbHolder.appendChild(createMediaThumbnail(name));
      };

      const body = document.createElement("div");
      body.className = "slot-body";
      const titleRow = document.createElement("div");
      titleRow.className = "slot-title";
      const badge = document.createElement("span");
      badge.className = "badge" + (isVideoSlot ? " video" : "");
      badge.textContent = isVideoSlot ? "Video" : "Image";
      const slotLabel = document.createElement("span");
      slotLabel.textContent = "Slot " + (index + 1);
      titleRow.appendChild(badge);
      titleRow.appendChild(slotLabel);

      const subtitle = document.createElement("div");
      subtitle.className = "slot-sub";
      subtitle.textContent = String(slot.uri || "").split("/").pop();
      subtitle.title = slot.uri || "";

      const swapButton = document.createElement("button");
      swapButton.type = "button";
      swapButton.className = "btn swap-btn";
      swapButton.innerHTML = "<svg class=\"i sm\"><use href=\"#i-loop\"/></svg><span>Replace media</span>";

      let currentName = ctx.mediaChoiceByUri.get(slot.uri) || slot.filename || slot.title || "";
      const onPick = async (name) => {
        currentName = name;
        ctx.mediaChoiceByUri.set(slot.uri, name);
        refreshThumb(name);
        state.renderGallery();
        await runWithBusyIndicator("media:pick", "Loading " + name + "…", async () => {
          await waitMediaReady(name);
          ctx.renderEngine.setImages(buildImageMediaMap());
          ctx.dirty = true;
        });
      };
      ctx.mediaChoiceByUri.set(slot.uri, currentName);
      refreshThumb(currentName);
      swapButton.addEventListener("click", () => openMediaPicker(currentName, onPick, "Replace media — Slot " + (index + 1)));

      body.appendChild(titleRow);
      body.appendChild(subtitle);
      body.appendChild(swapButton);
      row.appendChild(thumbHolder);
      row.appendChild(body);
      ctx.mediaRowsEl.appendChild(row);
    });
  }

  function openMediaPicker(currentName, onPick, title) {
    if (title) ctx.mediaPickerTitle.textContent = title;
    ctx.mediaPickerGrid.innerHTML = "";
    if (!ctx.sampleNames.length) {
      ctx.mediaPickerGrid.innerHTML = "<div class=\"empty\" style=\"grid-column:1/-1\">No photos/videos yet. Import first via \"Media gallery\".</div>";
    }
    for (const name of ctx.sampleNames) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "g-item pick-btn" + (name === currentName ? " g-current" : "");
      button.appendChild(createMediaThumbnail(name, "g-thumb", { preview: false }));
      const meta = document.createElement("div");
      meta.className = "g-meta";
      meta.textContent = name;
      meta.title = name;
      button.appendChild(meta);
      button.addEventListener("click", () => {
        ctx.mediaPickerDialog.close();
        onPick(name);
      });
      ctx.mediaPickerGrid.appendChild(button);
    }
    ctx.mediaPickerDialog.showModal();
  }

  return {
    setSampleEntries,
    registerPackageMedia,
    clearPackageMedia,
    lookupMedia,
    collectSceneMediaEntries,
    waitMediaReady,
    buildImageMediaMap,
    fitPreviewStage,
    isVideoMedia,
    createMediaThumbnail,
    renderMediaSlots,
    openMediaPicker,
  };
}
