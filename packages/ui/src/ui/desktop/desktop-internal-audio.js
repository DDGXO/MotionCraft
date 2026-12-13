import { getActiveScene } from '../../core/state/engine-runtime.js';

export function createInternalAudio(live, undoCore) {
  const { sceneSnapshot, pushUndo } = undoCore;

  function addAudioLayer(file, optionalName, optionalDurationMs) {
    if (!file) return;
    const snapshot = sceneSnapshot();
    const audioId = "audio_" + Date.now().toString(36);
    let audioUrl = "";
    let audioName = "";
    if (typeof file === "string") {
      audioUrl = file;
      audioName = optionalName || file.split("/").pop().replace(/\.[^/.]+$/, "") || "Audio";
    } else if (file.url) {
      audioUrl = file.url;
      audioName = file.name || optionalName || "Audio";
    } else if (file instanceof Blob || file instanceof File) {
      audioUrl = URL.createObjectURL(file);
      audioName = file.name || optionalName || "Audio";
    } else {
      return;
    }

    live.audioUrlByName.set(audioName, audioUrl);
    live.audioUrlByName.set(audioUrl, audioUrl);
    live.audioFileOptions.push({ name: audioName, src: audioUrl });
    live.chosenAudioByLayerId.set(audioId, audioName);

    const commitLayer = durationMs => {
      const startMs = live.playheadTimeMs || 0;
      const layer = {
        id: audioId,
        tag: "audio",
        label: audioName.replace(/\.[^/.]+$/, "") || "Audio",
        src: audioUrl,
        startMs,
        endMs: startMs + (durationMs || 5000),
        trimStartMs: 0,
        trimEndMs: durationMs || 5000,
        speed: 1,
        gain: { value: [1], keyframes: [] },
        transform: {
          location: { value: [0, 0, 0], keyframes: [] },
          scale: { value: [1, 1], keyframes: [] },
          rotation: { value: [0], keyframes: [] },
          opacity: { value: [1], keyframes: [] }
        },
        effects: []
      };
      const scene = getActiveScene();
      if (!scene || !scene.layers) return;
      scene.layers.push(layer);
      if (snapshot) pushUndo(snapshot);
      live.isDirty = true;
      if (scene.durationMs < layer.endMs) scene.durationMs = layer.endMs;
      try { live.rebuildAudioTracks(); } catch {}
      try { live.syncAllAudio({ force: true }); } catch {}
      if (live.renderTimeline) live.renderTimeline();
      if (live.selectLayer) live.selectLayer(layer);
      if (live.renderEngine && live.renderEngine.renderAt) {
        live.renderEngine.renderAt(live.playheadTimeMs);
      }
      live.decodeAudioPeaks(layer, audioUrl);
      live.appendLogMessage("[AUDIO] Layer audio added: " + audioName);
    };

    if (optionalDurationMs && optionalDurationMs > 0) {
      commitLayer(optionalDurationMs);
      return;
    }
    const probe = new Audio(audioUrl);
    probe.addEventListener("loadedmetadata", () => {
      const seconds = probe.duration && !isNaN(probe.duration) ? probe.duration : 5;
      commitLayer(Math.round(seconds * 1000));
    });
    probe.addEventListener("error", () => commitLayer(5000));
  }

  function setAudioGain(layer, gainValue) {
    if (!layer) return;
    const gain = Math.max(0, Number(gainValue) || 0);
    if (layer.gain && Array.isArray(layer.gain.value)) layer.gain.value[0] = gain;
    else layer.gain = { value: [gain], keyframes: [] };
    layer.userTouched = true;

    for (const track of live.audioTracks) {
      if (track.layer !== layer && track.id !== layer.id) continue;
      const fallbackVolume = Math.max(0, Math.min(1, gain));
      if (!track.gainNode) {
        track.audioElement.volume = fallbackVolume;
        continue;
      }
      try {
        if (window.mcAudioContext && window.mcAudioContext.state === "suspended") {
          window.mcAudioContext.resume();
        }
        track.gainNode.gain.value = gain;
        track.audioElement.volume = 1;
      } catch {
        track.audioElement.volume = fallbackVolume;
      }
    }
    live.isDirty = true;
  }

  return { addAudioLayer, setAudioGain };
}
