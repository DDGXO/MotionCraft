import { uiState, callUiAction } from '../shared/ui-store.js';

function renderAudioVolume(panel, layer) {
  if (!layer) return;
  const host = window.__MC_INTERNAL || {};
  const carriesAudio = layer.tag === 'audio' || layer.tag === 'video'
    || layer.fillKind === 'media' || Boolean(layer.src) || Boolean(layer.gain);
  if (!carriesAudio) {
    panel.innerHTML = `
      <div class="mc-vol-no-audio-container">
        <div class="mc-vol-no-audio-text">This layer has no audio</div>
      </div>`;
    return;
  }

  let gainFraction = 1;
  if (typeof layer.gain === 'number') gainFraction = layer.gain;
  else if (Array.isArray(layer.gain?.value) && Number.isFinite(Number(layer.gain.value[0]))) {
    gainFraction = Number(layer.gain.value[0]);
  }
  if (!Number.isFinite(gainFraction) || gainFraction < 0) gainFraction = 1;

  let volumePercent = Math.max(0, Math.min(500, Math.round(gainFraction * 100)));
  let lastAudiblePercent = volumePercent > 0 ? volumePercent : 100;

  // Keyframe time is seconds relative to the layer start.
  const playheadSeconds = () => (host.playheadTimeMs || 0) / 1000
    - (layer.startMs || 0) / 1000;
  const keyframeIndexHere = () => {
    const frames = layer.gain?.keyframes;
    if (!frames) return -1;
    const now = playheadSeconds();
    return frames.findIndex((frame) => Math.abs(Number(frame.timeSec) - now) < 0.002);
  };

  let snapshotBeforeEdit = null;
  if (panel._mcUndoPointerHook) panel.removeEventListener('pointerdown', panel._mcUndoPointerHook, true);
  panel._mcUndoPointerHook = () => {
    if (!snapshotBeforeEdit && host.sceneSnapshot) snapshotBeforeEdit = host.sceneSnapshot();
  };
  panel.addEventListener('pointerdown', panel._mcUndoPointerHook, true);
  const pushSnapshotBeforeEdit = () => {
    if (snapshotBeforeEdit && host.pushUndo) {
      host.pushUndo(snapshotBeforeEdit);
      snapshotBeforeEdit = null;
    }
  };

  function paint() {
    const muted = volumePercent === 0;
    const keyframed = keyframeIndexHere() >= 0;
    panel.innerHTML = `
      <div class="mc-vol-custom-base">
        <div class="mc-vol-sidebar">
          <button type="button" id="mc-vol-btn-back" class="mc-vol-side-btn" title="Back">
            <img src="./icons/icon-031.svg" alt="Back">
          </button>
          <button type="button" id="mc-vol-btn-kf" class="mc-vol-side-btn${keyframed ? ' active' : ''}" title="${keyframed ? 'Delete Keyframe' : 'Add Keyframe'}">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="${keyframed ? '#e5e5e5' : 'none'}" stroke="${keyframed ? '#e5e5e5' : '#fff'}" stroke-width="2">
              <path d="M12 2L4 12l8 10 8-10L12 2z"/>
            </svg>
          </button>
          <button type="button" id="mc-vol-btn-curve" class="mc-vol-side-btn" title="Easing Curve">
            <img src="./icons/icon-028.svg" alt="Curve">
          </button>
          <button type="button" id="mc-vol-btn-mute" class="mc-vol-side-btn${muted ? ' active' : ''}" title="${muted ? 'Unmute' : 'Mute'}">
            <img src="./icons/${muted ? 'icon-102.svg' : 'icon-029.svg'}" alt="Mute">
          </button>
        </div>
        <div class="mc-vol-body">
          <div class="mc-vol-top-bar">
            <div class="mc-vol-top-tab" id="mc-vol-tab-audio">
              <img src="./icons/icon-029.svg" alt="Audio">
              <div class="mc-vol-tab-indicator"></div>
            </div>
          </div>
          <div class="mc-vol-main-row">
            <img src="./icons/icon-030.svg" class="mc-vol-level-icon" alt="Audio Level">
            <input type="range" id="mc-gain-slider" min="0" max="500" value="${volumePercent}" class="mc-vol-slider" title="Drag Gain (0% - 500%)">
            <div id="mc-gain-value-box" class="mc-gain-value-box" title="Click to enter a percentage/dB">
              <span class="mc-gain-value-pct" id="mc-gain-pct-text">${volumePercent}%</span>
            </div>
          </div>
          ${layer.tag === 'audio' ? '<button type="button" id="mc-vol-btn-replace" class="mc-vol-replace-btn">Replace Audio</button>' : ''}
        </div>
      </div>`;

    const slider = panel.querySelector('#mc-gain-slider');
    const percentText = panel.querySelector('#mc-gain-pct-text');
    const muteButton = panel.querySelector('#mc-vol-btn-mute');

    const setVolume = (requestedPercent, leaveKeyframesAlone = false) => {
      volumePercent = Math.max(0, Math.min(500, Math.round(Number(requestedPercent) || 0)));
      if (volumePercent > 0) lastAudiblePercent = volumePercent;
      const fraction = volumePercent / 100;
      if (Array.isArray(layer.gain?.value)) layer.gain.value[0] = fraction;
      else layer.gain = { value: [fraction], keyframes: [] };
      layer.userTouched = true;
      if (!leaveKeyframesAlone && Array.isArray(layer.gain.keyframes)) {
        const index = keyframeIndexHere();
        if (index >= 0) layer.gain.keyframes[index].value = [fraction];
      }
      host.setAudioGain?.(layer, fraction);
      pushSnapshotBeforeEdit();
      host.isDirty = true;
      host.renderEngine?.renderAt?.(host.playheadTimeMs);
      if (slider) slider.value = volumePercent;
      if (percentText) percentText.textContent = `${volumePercent}%`;
      if (muteButton) {
        const nowMuted = volumePercent === 0;
        muteButton.classList.toggle('active', nowMuted);
        const icon = muteButton.querySelector('img');
        if (icon) icon.src = `./icons/${nowMuted ? 'icon-102.svg' : 'icon-029.svg'}`;
      }
    };

    panel.querySelector('#mc-vol-btn-back')?.addEventListener('click', () => {
      document.getElementById('mc-subpanel-container')?.classList.remove('open');
      const editorPanel = document.getElementById('mc-element-edit-panel');
      if (editorPanel && uiState.currentSelectedLayer) editorPanel.style.display = 'flex';
    });
    slider?.addEventListener('input', () => setVolume(slider.value));
    muteButton?.addEventListener('click', () => {
      setVolume(volumePercent > 0 ? 0 : lastAudiblePercent);
    });

    panel.querySelector('#mc-vol-btn-kf')?.addEventListener('click', () => {
      const index = keyframeIndexHere();
      if (index >= 0) {
        if (host.removeKeyframeAtPlayhead) host.removeKeyframeAtPlayhead('gain', layer);
        else layer.gain.keyframes.splice(index, 1);
      } else if (host.insertKeyframe) {
        host.insertKeyframe('gain', layer);
      } else {
        const fraction = volumePercent / 100;
        if (!layer.gain) layer.gain = { value: [fraction], keyframes: [] };
        layer.gain.keyframes ??= [];
        const existing = keyframeIndexHere();
        if (existing >= 0) layer.gain.keyframes[existing].value = [fraction];
        else layer.gain.keyframes.push({ timeSec: playheadSeconds(), value: [fraction], easing: null, easingCurve: null });
        layer.gain.keyframes.sort((left, right) => left.timeSec - right.timeSec);
      }
      layer.userTouched = true;
      pushSnapshotBeforeEdit();
      host.isDirty = true;
      host.renderEngine?.renderAt?.(host.playheadTimeMs);
      paint();
    });

    panel.querySelector('#mc-vol-btn-curve')?.addEventListener('click', () => {
      window.openAnimationCurvePanel?.({
        prop: 'gain',
        layer,
        title: 'Volume',
        onBack: () => callUiAction('openSubpanel', 'Audio Levels', renderAudioVolume),
      });
    });

    panel.querySelector('#mc-vol-btn-replace')?.addEventListener('click', () => {
      const picker = document.createElement('input');
      picker.type = 'file';
      picker.accept = 'audio/*';
      picker.addEventListener('change', async () => {
        const file = picker.files?.[0];
        if (!file) return;
        const sourceUrl = URL.createObjectURL(file);
        layer.src = sourceUrl;
        layer.label = file.name;
        layer.peaks = null;
        layer.userTouched = true;
        const entry = (host.activeScene?.audio || []).find((item) => item.id === layer.id);
        if (entry) { entry.src = sourceUrl; entry.label = file.name; }
        host.chosenAudioByLayerId?.set(layer.id, file.name);
        host.audioUrlByName?.set(file.name, sourceUrl);
        host.isDirty = true;
        host.rebuildAudioTracks?.();
        host.syncAllAudio?.({ force: true });
        host.renderTimeline?.();
        const uploaded = await host.uploadProjectFile?.(file);
        if (uploaded) {
          host.activeScene.media ??= [];
          const existingMedia = host.activeScene.media.find((item) => item.filename === uploaded.name);
          if (existingMedia) {
            existingMedia.url = uploaded.url;
            existingMedia.uri = `motioncraft-media:${uploaded.name}`;
            existingMedia.title = file.name;
            existingMedia.type = file.type;
          } else {
            host.activeScene.media.push({ filename: uploaded.name, title: file.name, uri: `motioncraft-media:${uploaded.name}`, url: uploaded.url, type: file.type });
          }
          layer.src = `motioncraft-media:${uploaded.name}`;
          if (entry) entry.src = layer.src;
          host.chosenAudioByLayerId?.set(layer.id, uploaded.name);
          if (uploaded.url) host.audioUrlByName?.set(uploaded.name, uploaded.url);
          host.rebuildAudioTracks?.();
          host.syncAllAudio?.({ force: true });
          host.renderTimeline?.();
        }
        host.saveProjectToServer?.();
      });
      picker.click();
    });

    panel.querySelector('#mc-gain-value-box')?.addEventListener('click', () => {
      const typed = prompt('Enter volume percentage (0 - 500%):', volumePercent);
      if (typed === null) return;
      const parsed = parseFloat(typed);
      if (!Number.isNaN(parsed)) setVolume(parsed);
    });
  }

  paint();
}

export { renderAudioVolume };
