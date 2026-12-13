import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import { evaluateChannel } from '../geometry/geometry.js';
import {
  effectiveAudioStudioSettings,
  isAudioStudioEnabled,
} from '../audio-studio/runtime-audio-studio.js';

export function initRuntimeSceneAudio() {

  function isVideoSlot(key) {
    const resolved = runtime.mediaChoiceByUri.get(key) || key;
    const media = runtime.lookupMedia(resolved);
    return Boolean(media && runtime.isVideoMedia(media.name || resolved, media));
  }

  function layerGainAt(layer, channelTimeSec) {
    if (!layer || layer.gain == null) return 1;
    let value;
    try {
      value = evaluateChannel(layer.gain, channelTimeSec);
    } catch {
      return 1;
    }
    const gain = Array.isArray(value) ? value[0] : value;
    return Number.isFinite(gain) ? Math.max(0, gain) : 1;
  }

  function buildAudioTrack(layer, offsetMs, url) {
    const gainPoints = [];
    const durationSec = Math.max(0, (layer.endMs - layer.startMs) / 1000);
    for (let step = 0; step <= 16; step += 1) {
      const progress = step / 16;
      gainPoints.push([progress, layerGainAt(layer, progress * durationSec)]);
    }
    return {
      url,
      label: layer.label || layer.id || 'layer audio',
      kind: 'video',
      speed: layer.speed || 1,
      inTimeMs: layer.trimStartMs || 0,
      layerStartMs: offsetMs + layer.startMs,
      layerEndMs: offsetMs + layer.endMs,
      offsetMs: runtime.audioOffsetMs,
      rate: runtime.audioRate,
      gainPoints,
      // Audio Studio per-layer settings, only while the addon is
      // enabled; the export mix applies volume, pitch shift, echo,
      // and low-pass from these. Pitch preservation itself stays a
      // preview feature (buffer sources pitch-follow their rate).
      studio: isAudioStudioEnabled()
        ? effectiveAudioStudioSettings(runtime.activeScene, layer.id)
        : null,
    };
  }

  function askAudioProblem({ intro, lines, canPartial }) {
    const dialog = document.getElementById('audioProblemDlg');
    if (!dialog || typeof dialog.showModal !== 'function') {
      let proceed = true;
      try {
        proceed = typeof confirm === 'function'
          ? confirm(`${intro}\n\n${lines.join('\n')}\n\nContinue export WITHOUT audio?`)
          : true;
      } catch {
        proceed = true;
      }
      return Promise.resolve(proceed ? 'noaudio' : 'cancel');
    }

    document.getElementById('audioProblemIntro').textContent = intro;
    document.getElementById('audioProblemList').textContent = lines.join('\n');
    const partialButton = document.getElementById('audioProblemPartial');
    partialButton.hidden = !canPartial;

    return new Promise((resolve) => {
      let settled = false;
      const settle = (choice) => {
        if (settled) return;
        settled = true;
        dialog.removeEventListener('close', onClose);
        if (dialog.open) dialog.close();
        resolve(choice);
      };
      const onClose = () => settle('cancel');
      dialog.addEventListener('close', onClose);
      partialButton.onclick = () => settle('partial');
      document.getElementById('audioProblemNoAudio').onclick = () => settle('noaudio');
      document.getElementById('audioProblemCancel').onclick = () => settle('cancel');
      dialog.showModal();
    });
  }

  function collectExportAudioTracks() {
    if (!runtime.activeScene) return null;

    const tracks = runtime.collectAudioLayers(runtime.activeScene, 0, [])
      .map(({ layer, offsetMs }) => {
        if (runtime.isLayerMuted(layer)) return null;
        const { url } = runtime.resolveLayerAudioSource(layer);
        return url ? buildAudioTrack(layer, offsetMs, url) : null;
      })
      .filter(Boolean);

    const videoAudioToggle = document.getElementById('videoAudioMute');
    const includeVideoAudio = videoAudioToggle ? videoAudioToggle.checked : true;
    if (includeVideoAudio) {
      for (const { layer, offsetMs, key } of runtime.collectMediaLayers(runtime.activeScene, 0, [])) {
        if (!isVideoSlot(key)) {
          runtime.appendLogMessage(`[EXPORT][AUDIO] Skip "${layer.label || layer.id}": media slot "${key}" does not contain a video file yet (set to: ${runtime.mediaChoiceByUri.get(key) || '-'}).`);
          continue;
        }
        const { url } = runtime.resolvePresetAudio(key);
        if (url) tracks.push(buildAudioTrack(layer, offsetMs, url));
      }
    }
    return tracks.length ? tracks : null;
  }

  function entryRangeText(entry) {
    const startSec = ((entry.offsetMs + entry.layer.startMs) / 1000).toFixed(1);
    const endSec = ((entry.offsetMs + entry.layer.endMs) / 1000).toFixed(1);
    return `${startSec}-${endSec}s`;
  }

  function refreshSceneAudio() {
    const videoEntries = runtime.activeScene
      ? runtime.collectMediaLayers(runtime.activeScene, 0, [])
      : [];
    runtime.videoAudioEntries = videoEntries;

    const missingSlots = [...new Set(videoEntries
      .filter((entry) => !isVideoSlot(entry.key))
      .map((entry) => `${entry.key} -> ${runtime.mediaChoiceByUri.get(entry.key) || '-'}`))];
    if (missingSlots.length) {
      runtime.appendLogMessage(`[AUDIO] WARNING: ${missingSlots.length} video slots do not contain a video file yet (replaced with a sample image), so there is no sound. Add the original mp4 file in the Media tab: ${missingSlots.join(' | ')}`);
    }

    for (const entry of runtime.videoAudioEntries) {
      entry.videoElement = runtime.findVideoElement(entry.key);
    }
    runtime.videoAudioSlotKeys = [...new Set(videoEntries.map((entry) => entry.key))];

    const audioEntries = runtime.activeScene
      ? runtime.collectAudioLayers(runtime.activeScene, 0, [])
      : [];
    runtime.isInstantMode = videoEntries.length > 0;

    if (audioEntries.length) {
      runtime.stopProjectAudio();
      runtime.rebuildAudioTracks();
      const labels = audioEntries.map((entry) => (
        `${entry.layer.label || entry.layer.id || 'audio'} ${entryRangeText(entry)}`
      ));
      if (labels.length) runtime.appendLogMessage(`[AUDIO] Layer audio: ${labels.join(', ')}`);
    } else {
      runtime.disposeAudioTracks();
      if (runtime.isInstantMode) runtime.stopProjectAudio();
    }

    if (runtime.isInstantMode) {
      const labels = videoEntries.map((entry) => (
        `${entry.layer.label || entry.layer.id || entry.layer.fillVideoRef} ${entryRangeText(entry)}${entry.layer.hidden ? ' (audio-only)' : ''}`
      ));
      runtime.appendLogMessage(`[AUDIO] Video layer sound sources: ${labels.join(', ')}`);
    }

    runtime.refreshVideoMuteState();
    runtime.syncAllAudio({ force: true });
    return runtime.isInstantMode;
  }

  function describeAudioState() {
    if (runtime.isInstantMode) {
      const names = runtime.videoAudioSlotKeys.join(', ');
      return `audio: from video layers${names ? ` (${names})` : ''} - Play`;
    }
    if (runtime.audioTracks.length) {
      const playing = runtime.audioTracks.filter((item) => !item.broken && !item.audioElement.paused).length;
      const broken = runtime.audioTracks.filter((item) => item.broken).length;
      const rateText = runtime.audioRate === 1
        ? ''
        : ` @ ${runtime.audioRate.toFixed(3)}x`;
      const positionText = runtime.isPlayingState
        ? ` - ${(runtime.playheadTimeMs / 1000).toFixed(2)}s`
        : ' - ready';
      return `audio: ${runtime.audioTracks.length} layer (${playing} main${broken ? `, ${broken} failed` : ''})${rateText}${positionText}`;
    }
    if (!runtime.mainAudioEl) return 'audio: not created yet';
    if (runtime.mainAudioBlocked) {
      const code = runtime.mainAudioEl.error ? ` (code ${runtime.mainAudioEl.error.code})` : '';
      return `audio: FAILED to load${code} - timeline runs without sound`;
    }
    const rateText = runtime.audioRate === 1
      ? ''
      : ` @ ${runtime.audioRate.toFixed(3)}x`;
    const durationText = Number.isFinite(runtime.mainAudioEl.duration)
      ? ` / ${runtime.mainAudioEl.duration.toFixed(2)}s`
      : '';
    if (runtime.mainAudioEl.paused) {
      return `audio: ready${durationText} (readyState ${runtime.mainAudioEl.readyState})${rateText} - press Play`;
    }
    return `audio: main @ ${runtime.mainAudioEl.currentTime.toFixed(2)}s${durationText} (readyState ${runtime.mainAudioEl.readyState})${rateText}`;
  }

  function resolveMediaUrl(value) {
    const name = String(value || '').trim().replace(/^motioncraft-media:/, '');
    if (!name) return '';
    if (runtime.audioUrlByName.has(name)) return runtime.audioUrlByName.get(name);

    const media = runtime.lookupMedia(name)
      || (runtime.activeScene?.media || []).find((item) => item.filename === name || item.uri === value);
    if (media) {
      const mediaName = media.name || media.filename || media.title || name;
      let src = media.src || media.url;
      if (!src && runtime.currentProjectId) {
        src = `/uploads/${runtime.currentProjectId}/${encodeURIComponent(media.filename || name)}`;
      }
      if (!src) return '';
      if (!runtime.audioUrlByName.has(mediaName)) {
        runtime.audioFileOptions.push({ name: mediaName, src });
      }
      runtime.audioUrlByName.set(mediaName, src);
      runtime.audioUrlByName.set(name, src);
      return src;
    }
    if (/^(blob:|data:|https?:|\.\/|\/)/i.test(name)) return name;
    return /^[a-z][a-z0-9+.-]*:/i.test(name)
      ? ''
      : runtime.presetBaseUrl + encodeURIComponent(name);
  }
  return {
    layerGainAt,
    askAudioProblem,
    collectExportAudioTracks,
    refreshSceneAudio,
    describeAudioState,
    resolveMediaUrl,
  };
}
