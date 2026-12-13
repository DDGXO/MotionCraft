import { sharedRuntimeState as state } from '../state/runtime-shared.js';

export function initRuntimeControlsPlayback() {
  const escapeHtml = (value) => state.escapeHtml(value);
  const log = (message) => state.appendLogMessage(message);
  const markDirty = () => { state.isDirty = true; };
  const byId = (id) => document.getElementById(id);


  const shortcuts = [
    ['Space', 'play / pause'],
    ['<- / ->', 'step back / forward 1 frame (Shift 1 second, Ctrl 10 second)'],
    ['Home / End', 'to start / end'],
    ['+ / -', 'zoom timeline'],
    ['L', 'loop'],
    ['F', 'scroll timeline to playhead'],
    ['R', 'reset position to 0'],
    ['M', 'mute layer sound'],
    ['B', 'add / remove bookmark at this position'],
    ['N / Shift+N', 'jump to next / previous bookmark'],
  ];
  const shortcutRows = byId('shortcutRows');
  if (shortcutRows) {
    shortcutRows.innerHTML = shortcuts
      .map(([keys, description]) => `<tr><td><kbd>${escapeHtml(keys)}</kbd></td><td>${escapeHtml(description)}</td></tr>`)
      .join('');
  }

  function handlePlaybackKeys(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    const tagName = target && target.tagName;
    const editingField = ['INPUT', 'SELECT', 'TEXTAREA', 'DIALOG', 'BUTTON'].includes(tagName)
      || (target && target.isContentEditable);
    if (editingField || state.exportRunning || !state.activeScene) return;

    const frameStepMs = 1000 / (state.activeScene.fps || 30);
    const stepMs = event.shiftKey ? 1000 : frameStepMs;
    const stopPlayback = () => state.setPlaying(false);

    switch (event.key) {
      case ' ':
      case 'Spacebar':
        event.preventDefault();
        state.setPlaying(!state.isPlayingState);
        break;
      case 'ArrowLeft':
        event.preventDefault();
        stopPlayback();
        state.nudgePlayhead(-stepMs);
        break;
      case 'ArrowRight':
        event.preventDefault();
        stopPlayback();
        state.nudgePlayhead(stepMs);
        break;
      case 'Home':
        event.preventDefault();
        state.nudgePlayhead(-state.playheadTimeMs);
        break;
      case 'End':
        event.preventDefault();
        state.seekTo(state.activeScene.durationMs);
        break;
      case '+':
      case '=':
        event.preventDefault();
        state.setTimelineZoom(state.timelineZoomLevel * 1.5, true);
        break;
      case '-':
      case '_':
        event.preventDefault();
        state.setTimelineZoom(state.timelineZoomLevel / 1.5, true);
        break;
      case 'l':
      case 'L':
        event.preventDefault();
        state.loopButtonEl.click();
        break;
      case 'b':
      case 'B':
        state.toggleBookmarkAtPlayhead();
        break;
      case 'n':
      case 'N':
        state.jumpKeyframeDirection(event.shiftKey ? -1 : 1);
        break;
      case 'f':
      case 'F':
        event.preventDefault();
        state.autoFitZoomEnabled = false;
        state.refreshTimelineLayout(true);
        break;
      case 'r':
      case 'R':
        event.preventDefault();
        stopPlayback();
        state.seekTo(0);
        break;
      case 'm':
      case 'M': {
        const muteCheckbox = byId('videoAudioMute');
        if (muteCheckbox) {
          event.preventDefault();
          muteCheckbox.checked = !muteCheckbox.checked;
          muteCheckbox.dispatchEvent(new Event('change', { bubbles: true }));
        }
        break;
      }
      default:
        break;
    }
  }

  window.addEventListener('keydown', handlePlaybackKeys);
  state.exportStartEl.addEventListener('click', () => state.runExport());
  state.exportCancelEl.addEventListener('click', () => {
    state.exportCancelRequested = true;
  });
  state.exportFpsEl.addEventListener('change', () => {
    const custom = state.exportFpsEl.value === 'custom';
    state.exportFpsCustomRowEl.style.display = custom ? '' : 'none';
    if (custom) state.exportFpsCustomEl.value = String(state.selectedExportFps());
  });
  state.rateEl.addEventListener('input', () => {
    state.setAudioRate(Number(state.rateEl.value), true);
  });
  state.rateEl.addEventListener('change', () => {
    state.setAudioRate(Number(state.rateEl.value), false);
  });
  state.pitchKeepEl.addEventListener('change', () => {
    state.setAudioRate(state.audioRate, false);
  });
  byId('videoAudioMute')?.addEventListener('change', (event) => {
    state.refreshVideoMuteState();
    const suffix = state.isInstantMode ? ' - project sound still comes from the video layer' : '';
    log(`[AUDIO] Video layer sound: ${event.target.checked ? 'Unmuted (video sound on)' : 'Muted'}${suffix}`);
  });
  state.rateAutoEl.addEventListener('click', () => {
    const audio = state.mainAudioEl;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) {
      log('[SYNC] Audio file duration not read yet; wait for the audio to be ready first.');
      return;
    }
    const projectMs = state.firstAudioDurationMs();
    const fileMs = audio.duration * 1000;
    state.setAudioRate(fileMs / projectMs, true);
    state.updateSyncStatus();
    log(`[SYNC] Matched: file ${(fileMs / 1000).toFixed(2)}s -> project ${(projectMs / 1000).toFixed(2)}s, speed audio ${state.audioRate.toFixed(3)}x`);
  });
  state.offsetEl.addEventListener('input', () => {
    state.audioOffsetMs = Number(state.offsetEl.value);
    const sign = state.audioOffsetMs > 0 ? '+' : '';
    state.offsetLabelEl.textContent = `${sign}${state.audioOffsetMs} ms`;
    state.seekMainAudioToPlayhead();
    state.updatePlayheadCursor(state.playheadTimeMs);
    markDirty();
  });
  byId('restart').addEventListener('click', () => state.seekTo(0));
  state.loopButtonEl.addEventListener('click', () => {
    state.isLoopEnabled = !state.isLoopEnabled;
    state.loopButtonEl.classList.toggle('on', state.isLoopEnabled);
    state.loopButtonEl.title = state.isLoopEnabled ? 'Repeat otomatis: nyala' : 'Repeat otomatis: mati';
    state.loopLabelEl.textContent = state.isLoopEnabled ? 'Loop' : 'Loop mati';
  });

  const endScrub = () => { state.isScrubbingSeek = false; };
  state.seekEl.addEventListener('pointerdown', () => { state.isScrubbingSeek = true; });
  state.seekEl.addEventListener('pointerup', endScrub);
  state.seekEl.addEventListener('pointercancel', endScrub);
  window.addEventListener('pointerup', endScrub);
  state.seekEl.addEventListener('input', () => {
    state.seekTo(Number(state.seekEl.value));
  });

  state.scaleEl.addEventListener('input', () => {
    state.renderEngine.mediaScale = Number(state.scaleEl.value);
    state.scaleLabelEl.textContent = `${Number(state.scaleEl.value).toFixed(2)}x`;
    markDirty();
  });
  state.sizeScaleEl.addEventListener('change', () => {
    const engine = state.renderEngine;
    engine.sizeScale = state.sizeScaleEl.value === 'auto'
      ? engine.autoSizeScale
      : Number(state.sizeScaleEl.value);
    const detail = engine.sizeScale === 2
      ? ' -> XML size doubled, so a layer sized at half the screen will cover the whole screen (tile/mirror effects will not be visible).'
      : ' -> XML size used as-is, so a layer sized at half the comp will cover half the screen (tile/mirror effects visible).';
    log(`[SCENE] Layer box size: x${engine.sizeScale}${detail} If the result does not match MC, switch the option.`);
    markDirty();
  });

  return {};
}
