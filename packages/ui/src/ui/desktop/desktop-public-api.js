import { probeExportCapabilities } from '../../effects/webgl/engine/webgl-engine.js';
import { getActiveScene } from '../../core/state/engine-runtime.js';
import { matchesAcceptList, projectFileAccept } from '../../core/native/addon-import-client.js';

export function createPublicApi(live) {
  const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

  async function blobToDataUrl(blob) {
    const reader = new FileReader();
    const result = new Promise((resolve, reject) => {
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
    });
    reader.readAsDataURL(blob);
    return result;
  }

  async function fileFromMediaInput(input, fallbackName) {
    if (input instanceof File) return input;
    if (input instanceof Blob) {
      return new File([input], fallbackName, { type: input.type || "image/png" });
    }
    if (typeof input !== "string") return null;
    const response = await fetch(input);
    if (!input.startsWith("data:") && !input.startsWith("blob:") && !response.ok) {
      throw new Error("HTTP " + response.status + " fetching media URL");
    }
    const blob = await response.blob();
    return new File([blob], fallbackName, { type: blob.type || "image/png" });
  }

  function mediaPreviewUrl(fileName) {
    const element = live.mediaElementCache.get(fileName) ||
      (live.renderEngine && live.renderEngine.images ? live.renderEngine.images.get(fileName) : null);
    if (!element) return "";
    try {
      if (element.tagName === "IMG" && element.src) return element.src;
      if (element.tagName === "VIDEO") {
        const canvas = document.createElement("canvas");
        canvas.width = element.videoWidth || 160;
        canvas.height = element.videoHeight || 90;
        const canvasContext = canvas.getContext("2d");
        if (canvasContext && element.readyState >= 2) {
          canvasContext.drawImage(element, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL("image/jpeg", 0.6);
        }
      }
    } catch {}
    return "";
  }

  const publicApi = {
    async waitReady(timeoutMs = 60000) {
      const startedAt = Date.now();
      while (live.busyActive) {
        if (Date.now() - startedAt > timeoutMs) throw new Error("Timeout waiting for player idle");
        await sleep(50);
      }
      return this.getState();
    },

    getState() {
      const scene = getActiveScene();
      return {
        isBusy: Boolean(live.busyActive),
        busyLabel: live.busyLabelEl ? live.busyLabelEl.textContent : "",
        busyDetail: live.busyDetailEl ? live.busyDetailEl.textContent : "",
        title: scene ? scene.title || live.loadedProjectFilename : "",
        width: scene ? scene.width : 0,
        height: scene ? scene.height : 0,
        durationMs: scene ? scene.durationMs : 0,
        fps: (scene && scene.fps) || 30,
        hasAudio: Boolean(live.mainAudioEl && !live.mainAudioBlocked),
        exporting: Boolean(live.exportRunning),
        availableProjects: this.getAvailableProjects()
      };
    },

    stopDefaultLoad() {
      if (typeof live.cancelVideoWait === "function") live.cancelVideoWait();
      if (live.mainAudioEl) {
        try { live.mainAudioEl.pause(); } catch {}
        live.mainAudioEl = null;
      }
      for (const kind of ["boot", "xml", "media", "fx", "video", "audio"]) {
        live.finishBusyTask(kind);
      }
      live.appendLogMessage("[MC] Default preset load cancelled for automation.");
    },

    async loadFont(name, source) {
      if (!name) throw new Error("Font name must not be empty");
      let fontUrl;
      if (typeof source === "string") fontUrl = source;
      else if (source instanceof File || source instanceof Blob) fontUrl = URL.createObjectURL(source);
      else throw new Error("Invalid font source");

      const family = name.replace(/\.[^/.]+$/, "");
      const fontFace = new FontFace(family, 'url("' + fontUrl + '")');
      await fontFace.load();
      document.fonts.add(fontFace);
      if (live.renderEngine) {
        live.renderEngine.customFonts.set(family, family);
        live.renderEngine.customFonts.set(name, family);
        live.isDirty = true;
      }
      live.appendLogMessage('[FONT] Custom font "' + family + '" loaded successfully.');
      return { success: true, family };
    },

    async loadPreset(source, option = null) {
      const landing = document.getElementById("mc-landing");
      if (landing) landing.remove();
      this.stopDefaultLoad();
      await this.waitReady();

      if (typeof source === "string") {
        const value = source.trim();
        // A direct file URL is one whose path name matches the
        // native project type or an installed import addon's
        // declared accept list; the core names no external format.
        const pathName = value.split(/[?#]/)[0].split("/").pop() || "";
        let fileName = pathName;
        try { fileName = decodeURIComponent(pathName); } catch {}
        const accept = await projectFileAccept().catch(() => ".json,application/json");
        const namedFile = matchesAcceptList(fileName, "", accept);
        const looksLikeFile = namedFile || value.startsWith("blob:") || value.startsWith("data:");
        if (looksLikeFile) {
          const response = await fetch(value);
          if (!response.ok) throw new Error("HTTP " + response.status + " fetching project");
          const projectText = await response.text();
          const isNative = projectText.trimStart().startsWith("{");
          const externalName = namedFile && !matchesAcceptList(fileName, "", ".json")
            ? fileName
            : "preset";
          await live.importProjectFiles([new File(
            [projectText],
            isNative ? "preset.json" : externalName,
            {
              type: isNative
                ? "application/json"
                : (response.headers.get("content-type") || "").split(";")[0].trim(),
            },
          )]);
        } else if (
          value.includes("drive.google.com") ||
          value.includes("/api/drive-project") || value.includes("/api/drive-xml") ||
          /^[a-zA-Z0-9_-]{25,50}$/.test(value)
        ) {
          await live.loadDriveProject(value);
        } else {
          if (live.shareUrlEl) live.shareUrlEl.value = value;
          const addonId = option && typeof option === 'object' ? option.addon : null;
          const projectName = option && typeof option === 'string' ? option : null;
          await live.loadShareLink(projectName, value, addonId);
        }
      } else if (source instanceof File) {
        await live.importProjectFiles([source]);
      } else {
        throw new Error("Invalid preset source: must be URL string or File object");
      }
      await this.waitReady();
      return this.getState();
    },

    getAvailableProjects() {
      if (!live.sharePickEl || live.sharePickEl.options.length === 0) return [];
      return [...live.sharePickEl.options].map(option => ({
        name: option.value,
        title: option.textContent,
        selected: option.selected
      }));
    },

    async selectProject(projectName) {
      await this.waitReady();
      if (!live.shareUrlEl.value) throw new Error("No MotionCraft link loaded yet");
      live.sharePickEl.value = projectName;
      await live.loadShareLink(projectName);
      await this.waitReady();
      return this.getState();
    },

    getMediaSlots() {
      const scene = getActiveScene();
      if (!scene) return [];
      return (scene.media || [])
        .filter(item => {
          const type = (item.type || "").toLowerCase();
          if (type.startsWith("audio")) return false;
          return type.startsWith("image") || type.startsWith("video") || Boolean(item.uri);
        })
        .map((item, index) => {
          const fileName = live.mediaChoiceByUri.get(item.uri) ||
            (live.sampleNames && live.sampleNames[0]) ||
            item.uri;
          return {
            index,
            id: item.uri || "slot-" + index,
            name: fileName,
            type: (item.type || "").toLowerCase().startsWith("video") ? "video" : "image",
            previewUrl: mediaPreviewUrl(fileName),
            isReplaceable: true
          };
        });
    },

    async applyMedia(slotReference, input) {
      await this.waitReady();
      if (!getActiveScene()) throw new Error("No scene loaded");
      const slots = this.getMediaSlots();
      const slot = typeof slotReference === "number"
        ? slots[slotReference]
        : slots.find(candidate => candidate.id === slotReference || candidate.name === slotReference);
      if (!slot) throw new Error('Media slot "' + slotReference + '" not found');

      const file = await fileFromMediaInput(input, slot.name);
      if (!file) throw new Error("Invalid media input");
      const mediaEntry = { name: file.name, src: URL.createObjectURL(file) };
      live.mediaByName.set(file.name, mediaEntry);
      live.sampleEntries.push(mediaEntry);
      if (!live.sampleNames.includes(file.name)) live.sampleNames.push(file.name);
      live.mediaChoiceByUri.set(slot.id, file.name);

      await live.runWithBusyIndicator("media:pick", "Loading " + file.name + "…", async () => {
        await live.waitMediaReady(file.name);
        live.renderEngine.setImages(live.buildImageMediaMap());
        live.isDirty = true;
      });
      live.renderMediaSlots();
      live.renderGallery();
      await this.waitReady();
      return { success: true, slotId: slot.id };
    },

    async setAudio(input) {
      await this.waitReady();
      if (typeof input === "string") {
        const value = input.trim();
        if (value.includes("tiktok.com") || value.includes("/api/tiktok")) {
          live.tiktokUrlEl.value = value;
          await live.loadTikTokMedia();
        } else if (value.includes("drive.google.com") || value.includes("/api/drive-media")) {
          live.driveAudioUrlEl.value = value;
          await live.loadDriveAudio();
        } else {
          live.loadProjectAudio(value, value.split("/").pop());
        }
      } else if (input instanceof File || input instanceof Blob) {
        const url = URL.createObjectURL(input);
        const name = input.name || "custom-audio.mp3";
        live.audioFileOptions.push({ name, src: url });
        live.audioUrlByName.set(name, url);
        live.loadProjectAudio(url, name);
      } else {
        throw new Error("Invalid audio input");
      }
      await this.waitReady();
      return { success: true, audioSrc: live.mainAudioUrl };
    },

    logListeners: [],
    onLog(listener) {
      if (typeof listener === "function") this.logListeners.push(listener);
    },

    getRenderProgress() {
      const summary = {
        status: live.exportStateText,
        error: live.exportErrorMessage || null,
        statsText: live.exportStatsEl ? live.exportStatsEl.textContent : ""
      };
      if (!live.exportRunning) {
        return {
          exporting: false,
          progressPct: live.exportStateText === "success" ? 100 : 0,
          currentFrame: 0,
          totalFrames: 0,
          phase: live.exportStateText === "idle" ? "idle" : live.exportStateText,
          ...summary
        };
      }
      const totalFrames = Number(live.exportBarEl.max) || 1;
      const currentFrame = Number(live.exportBarEl.value) || 0;
      return {
        exporting: true,
        phase: "running",
        progressPct: Math.min(100, Math.round(currentFrame / totalFrames * 100)),
        currentFrame,
        totalFrames,
        ...summary
      };
    },

    async checkExportSupport(options = {}) {
      const scene = getActiveScene();
      const aspectRatio = scene && scene.height ? scene.width / scene.height : 1;
      const requestedSize = options.resolution || 720;
      const height = aspectRatio < 1 ? Math.round(requestedSize / aspectRatio) : requestedSize;
      const width = Math.round(height * aspectRatio);
      const needAudio = options.needAudio !== undefined
        ? Boolean(options.needAudio)
        : Boolean(live.audioTracks.length > 0 || live.mainAudioUrl);
      return probeExportCapabilities({
        width,
        height,
        bitrate: options.bitrate || 6000000,
        fps: options.fps || 30,
        needAudio
      });
    },

    cancelRender() {
      if (!live.exportRunning) return false;
      live.exportCancelRequested = true;
      if (live.exportCancelEl) live.exportCancelEl.click();
      live.appendLogMessage("[MC] Rendering video cancelled via API window.MC.cancelRender()");
      return true;
    },

    async renderVideo(options = {}) {
      await this.waitReady();
      const scene = getActiveScene();
      if (!scene) throw new Error("No scene loaded");
      const resolution = options.resolution || 720;
      const fps = options.fps || 30;
      const quality = typeof options.quality === "number"
        ? Math.min(2, Math.max(0.04, options.quality))
        : options.quality === "high" ? 0.12
        : options.quality === "low" ? 0.04
        : 0.08;
      live.exportResolutionEl.value = String(resolution);
      live.exportFpsEl.value = String(fps);
      live.exportBitrateEl.value = String(quality);

      const onProgress = typeof options.onProgress === "function" ? options.onProgress : null;
      const renderPromise = live.runExport();
      while (live.exportRunning) {
        if (onProgress) {
          try { onProgress(this.getRenderProgress()); } catch {}
        }
        await sleep(100);
      }
      await renderPromise;
      if (live.exportStateText === "cancelled") {
        throw new Error("Video render cancelled by user/script");
      }
      if (live.exportStateText === "failed") {
        throw new Error(live.exportErrorMessage || "Video render failed");
      }
      if (live.exportStateText !== "success" || !live.exportResultUrl) {
        throw new Error("Video render failed: status " + live.exportStateText);
      }

      const blob = await (await fetch(live.exportResultUrl)).blob();
      const result = {
        success: true,
        durationSec: scene.durationMs / 1000,
        blobUrl: live.exportResultUrl,
        base64: await blobToDataUrl(blob),
        sizeBytes: blob.size,
        type: blob.type
      };
      if (onProgress) {
        try {
          onProgress({
            exporting: false,
            progressPct: 100,
            statsText: live.exportStatsEl ? live.exportStatsEl.textContent : ""
          });
        } catch {}
      }
      return result;
    }
  };

  return publicApi;
}
