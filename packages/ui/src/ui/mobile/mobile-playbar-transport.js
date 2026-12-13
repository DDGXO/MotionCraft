import { uiState } from '../shared/ui-store.js';
import { byId, on } from './mobile-events-dom.js';

export function createPlaybarTransport(engine, sceneLayers) {
  function toggleBookmarkAtPlayhead() {
    if (engine.toggleBookmark) engine.toggleBookmark();
    else engine.addBookmark?.(engine.playheadTimeMs);
  }

  function bindTransport() {
    const playIcon = byId('mc-play-icon');
    let shownPlaying = null;
    const showPlayState = (playing) => {
      const isPlaying = playing !== undefined ? playing : engine.isPlaying;
      if (!playIcon || shownPlaying === isPlaying) return;
      shownPlaying = isPlaying;
      playIcon.src = `./icons/${isPlaying ? 'icon-112.svg' : 'icon-114.svg'}`;
    };

    on('mc-btn-play', 'click', () => {
      engine.togglePlay?.();
      showPlayState();
    });
    window.mcOnPlayStateChanged = showPlayState;

    const stepOrJump = (direction, jumpName) => (event) => {
      if (event.shiftKey || event.altKey) engine.stepFrame?.(direction);
      else if (engine[jumpName]) engine[jumpName](uiState.currentSelectedLayer);
      else engine.stepFrame?.(direction);
    };
    on('mc-btn-prevframe', 'click', stepOrJump(-1, 'jumpPrevKeyframeOrBookmark'));
    on('mc-btn-nextframe', 'click', stepOrJump(1, 'jumpNextKeyframeOrBookmark'));

    on('mc-btn-undo', 'click', () => engine.undoScene?.());
    on('mc-btn-redo', 'click', () => engine.redoScene?.());
    on('mc-btn-bookmark', 'click', toggleBookmarkAtPlayhead);
    on('mc-nav-timecode', 'click', toggleBookmarkAtPlayhead);
    on('mc-infobar-time-pill', 'click', toggleBookmarkAtPlayhead);
  }

  function startLevelMeter() {
    const canvas = byId('mc-level-meter-view');
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    let displayedLevel = 0;
    let peakLevel = 0;

    const audibleLevel = () => {
      if (!engine.isPlaying) return 0;
      const hasAudio = sceneLayers().some(
        (layer) => layer.tag === 'audio' || layer.tag === 'video' || layer.src || layer.gain,
      );
      if (!hasAudio) return 0;
      const phase = Date.now() / 120;
      const wave = 0.35
        + 0.35 * Math.abs(Math.sin(phase * 1.7) * Math.cos(phase * 2.3))
        + 0.2 * (Math.random() - 0.5);
      return Math.max(0.1, Math.min(1, wave));
    };

    const paint = () => {
      const bounds = canvas.getBoundingClientRect();
      const width = Math.max(10, Math.round(bounds.width || 400));
      const height = Math.max(2, Math.round(bounds.height || 2));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.clearRect(0, 0, width, height);

      const target = audibleLevel();
      displayedLevel += (target - displayedLevel) * (target > displayedLevel ? 0.4 : 0.1);
      peakLevel = displayedLevel > peakLevel
        ? displayedLevel
        : Math.max(0, peakLevel - 0.01);

      if (displayedLevel > 0.01) {
        const gradient = context.createLinearGradient(0, 0, width, 0);
        const stops = [
          [0, '#FF0000'],
          [0.2, '#F3C507'],
          [0.4, '#00FF36'],
          [0.6, '#00FF36'],
          [0.8, '#F3C507'],
          [1, '#FF0000'],
        ];
        for (const [offset, color] of stops) gradient.addColorStop(offset, color);

        const centre = width / 2;
        const halfSpan = centre * displayedLevel;
        context.fillStyle = gradient;
        context.globalAlpha = 0.25;
        context.fillRect(0, 0, width, height);
        context.globalAlpha = 1;
        context.fillRect(centre - halfSpan, 0, halfSpan * 2, height);
      }

      requestAnimationFrame(paint);
    };

    paint();
  }

  function formatTimecodeMs(milliseconds, fps = 30) {
    const safeMs = Number.isNaN(milliseconds) || milliseconds < 0 ? 0 : milliseconds;
    const totalSeconds = safeMs / 1000;
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = Math.floor(totalSeconds % 60);
    const hundredths = Math.floor((totalSeconds % 1) * 100);
    const pad = (value) => String(value).padStart(2, '0');
    return `${pad(minutes)}:${pad(seconds)}.${pad(hundredths)}`;
  }

  function bindTimeDisplays() {
    window.mcOnTimeUpdate = (currentTime, durationMs, fps) => {
      const text = formatTimecodeMs(currentTime, fps);
      const navTime = byId('mc-nav-time');
      const navFps = byId('mc-nav-fps');
      const infoTime = byId('mc-info-time');
      const capBadge = byId('tl-cap-badge');
      if (navTime) navTime.textContent = text;
      if (navFps) navFps.textContent = `${fps || 30} FPS`;
      if (infoTime) infoTime.textContent = text;
      if (capBadge) capBadge.textContent = text;
    };

    window.mcOnPlayheadBookmarkState = (hasNearBookmark) => {
      byId('mc-nav-timecode')?.classList.toggle('bookmark-active', hasNearBookmark);
      byId('mc-btn-bookmark')?.classList.toggle('active', hasNearBookmark);
      byId('tl-cap-badge')?.classList.toggle('bookmark-active', hasNearBookmark);
    };

    let scrubStartMs = 0;
    let hideTimer = null;
    window.mcOnScrubStateChanged = (isScrubbing, currentMs, startMs) => {
      const overlay = byId('mc-infobar-overlay');
      const offset = byId('mc-info-offset');
      if (!overlay) return;
      clearTimeout(hideTimer);
      if (isScrubbing) {
        overlay.classList.add('on');
        if (startMs != null) scrubStartMs = startMs;
        const offsetSeconds = ((currentMs || 0) - (scrubStartMs || 0)) / 1000;
        if (offset) {
          offset.textContent = `${offsetSeconds >= 0 ? '+' : ''}${offsetSeconds.toFixed(2)}s`;
        }
      } else {
        hideTimer = setTimeout(() => overlay.classList.remove('on'), 400);
      }
    };
  }

  return { bindTransport, startLevelMeter, formatTimecodeMs, bindTimeDisplays };
}
