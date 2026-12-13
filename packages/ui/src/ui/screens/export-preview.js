import { sceneTitle } from './export-sheet-state.js';

function clockText(seconds) {
  if (!seconds || Number.isNaN(seconds)) return '00:00';
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

function buildPreviewModal() {
  const modal = document.createElement('div');
  modal.id = 'mc-export-preview-modal';
  modal.innerHTML = `
    <div class="mc-preview-header">
      <div class="mc-preview-title" id="mc-prev-title">Export Preview</div>
    </div>
    <div class="mc-preview-player-wrap">
      <video id="mc-prev-video" class="mc-preview-video" playsinline preload="auto"></video>
      <div class="mc-preview-controls">
        <button id="mc-prev-play-btn" class="mc-preview-play-btn" type="button" aria-label="Play/Pause">
          <svg id="mc-prev-play-icon" viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
          <svg id="mc-prev-pause-icon" viewBox="0 0 24 24" fill="currentColor" style="display:none;"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
        </button>
        <input type="range" id="mc-prev-seek" class="mc-preview-seek-slider" min="0" max="100" step="0.1" value="0">
        <div id="mc-prev-time" class="mc-preview-time">00:00 / 00:00</div>
      </div>
    </div>
    <div class="mc-preview-actions-panel">
      <div class="mc-preview-btn-row">
        <button id="mc-prev-btn-save" class="mc-preview-action-btn" type="button">
          <img src="./icons/icon-141.svg" alt="Save">
          <span id="mc-prev-save-text">Save to Gallery</span>
        </button>
        <button id="mc-prev-btn-share" class="mc-preview-action-btn" type="button">
          <img src="./icons/icon-139.svg" alt="Share">
          <span>Share</span>
        </button>
      </div>
      <button id="mc-prev-btn-close" class="mc-preview-btn-done" type="button">Close</button>
    </div>`;
  document.body.appendChild(modal);

  const player = modal.querySelector('#mc-prev-video');
  const playIcon = modal.querySelector('#mc-prev-play-icon');
  const pauseIcon = modal.querySelector('#mc-prev-pause-icon');
  const seekBar = modal.querySelector('#mc-prev-seek');
  const timeLabel = modal.querySelector('#mc-prev-time');
  const saveButton = modal.querySelector('#mc-prev-btn-save');
  const saveLabel = modal.querySelector('#mc-prev-save-text');

  const paintPlayState = () => {
    playIcon.style.display = player.paused ? 'block' : 'none';
    pauseIcon.style.display = player.paused ? 'none' : 'block';
  };
  modal.querySelector('#mc-prev-play-btn').addEventListener('click', () => {
    if (player.paused) player.play();
    else player.pause();
    paintPlayState();
  });
  player.addEventListener('play', paintPlayState);
  player.addEventListener('pause', paintPlayState);
  player.addEventListener('ended', () => {
    paintPlayState();
    seekBar.value = 0;
  });
  player.addEventListener('timeupdate', () => {
    if (!player.duration) return;
    seekBar.value = (player.currentTime / player.duration) * 100;
    timeLabel.textContent = `${clockText(player.currentTime)} / ${clockText(player.duration)}`;
  });
  seekBar.addEventListener('input', () => {
    if (player.duration) player.currentTime = (seekBar.value / 100) * player.duration;
  });
  saveButton.addEventListener('click', () => {
    const result = modal.exportResultData;
    if (!result?.blob) return;
    const link = document.createElement('a');
    link.href = result.url || URL.createObjectURL(result.blob);
    link.download = result.filename || `${sceneTitle('video')}.mp4`;
    link.click();
    saveLabel.textContent = 'Saved ✓';
    setTimeout(() => { saveLabel.textContent = 'Save to Gallery'; }, 2000);
  });
  modal.querySelector('#mc-prev-btn-share').addEventListener('click', async () => {
    const result = modal.exportResultData;
    if (!result?.blob) return;
    const filename = result.filename || `${sceneTitle('video')}.mp4`;
    const file = new File([result.blob], filename, { type: 'video/mp4' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ title: sceneTitle('MotionCraft Video'), files: [file] });
      } catch {}
    } else {
      saveButton.click();
    }
  });
  modal.querySelector('#mc-prev-btn-close').addEventListener('click', () => {
    player.pause();
    modal.classList.remove('open');
  });
  return modal;
}

export function showExportPreviewModal(exportData) {
  const modal = document.getElementById('mc-export-preview-modal') || buildPreviewModal();
  modal.exportResultData = exportData;
  const heading = modal.querySelector('#mc-prev-title');
  if (heading) heading.textContent = exportData.filename || `${sceneTitle('Project')} - Export Result`;
  const player = modal.querySelector('#mc-prev-video');
  if (player && exportData.url) {
    player.src = exportData.url;
    player.currentTime = 0;
    player.play().catch(() => {});
  }
  modal.classList.add('open');
}
