import { sharedRuntimeState as state } from '../state/runtime-shared.js';

export function initRuntimeEffectsTimeline() {

  function bindTimelineControls() {
    const zoomSlider = document.getElementById('tl-zoom');
    zoomSlider.addEventListener('input', () => {
      state.setTimelineZoom(Number(zoomSlider.value), true);
    });
    document.getElementById('tl-zoom-in').addEventListener('click', () => {
      state.setTimelineZoom(state.timelineZoomLevel * 1.5, true);
    });
    document.getElementById('tl-zoom-out').addEventListener('click', () => {
      state.setTimelineZoom(state.timelineZoomLevel / 1.5, true);
    });
    document.getElementById('tl-fit').addEventListener('click', () => {
      state.autoFitZoomEnabled = false;
      state.refreshTimelineLayout();
    });
    document.getElementById('tl-here').addEventListener('click', () => state.scrollPlayheadIntoView());
    document.getElementById('tl-groups').addEventListener('click', () => state.toggleAllGroups());

    const timelineInner = document.getElementById('timeline-inner');
    const timelineRuler = document.getElementById('timeline-ruler');
    const timeAtPointer = (event) => (
      event.clientX - timelineInner.getBoundingClientRect().left - state.labelWidthPx
    ) / state.pixelsPerMs();

    timelineInner.addEventListener('click', (event) => {
      if (!state.activeScene) return;
      if (event.target.closest('.tl-block, .tl-label, .tl-eye, #timeline-ruler')) return;
      const timeMs = timeAtPointer(event);
      if (timeMs >= 0) state.seekTo(timeMs);
    });

    let scrubStartMs = 0;
    const notifyScrub = (active, timeMs) => {
      if (typeof window.mcOnScrubStateChanged === 'function') {
        window.mcOnScrubStateChanged(active, timeMs, scrubStartMs);
      }
    };
    const scrubToPointer = (event) => {
      const timeMs = Math.max(0, timeAtPointer(event));
      state.seekTo(timeMs);
      notifyScrub(true, timeMs);
    };

    timelineRuler.addEventListener('pointerdown', (event) => {
      if (!state.activeScene || event.target.closest('.tl-corner')) return;
      state.isScrubbingRuler = true;
      scrubStartMs = state.playheadTimeMs;
      try {
        timelineRuler.setPointerCapture(event.pointerId);
      } catch {}
      scrubToPointer(event);
    });
    timelineRuler.addEventListener('pointermove', (event) => {
      if (state.isScrubbingRuler) scrubToPointer(event);
    });
    const finishScrub = () => {
      if (!state.isScrubbingRuler) return;
      state.isScrubbingRuler = false;
      notifyScrub(false, state.playheadTimeMs);
    };
    timelineRuler.addEventListener('pointerup', finishScrub);
    timelineRuler.addEventListener('pointercancel', finishScrub);

    zoomSlider.value = String(state.timelineZoomLevel);
    state.syncRangeFill(zoomSlider);

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.activeScene) state.refreshTimelineLayout();
      }, 180);
    });
  }

  return { bindTimelineControls };
}
