import { byId, on } from './mobile-events-dom.js';

export function createPlaybarPreview(engine, sceneLayers) {
  function bindPreviewModes() {
    const bar = byId('mc-viewmode-bar');
    const panelIcon = byId('mc-previewmode-icon');
    const cameraButton = byId('mc-btn-vm-camera');
    const cameraPill = byId('mc-canvas-camera-pill');
    const zoomText = byId('mc-vm-zoom-text');
    const state = {
      panelOpen: false,
      cameraView: true,
      grid: false,
      pixelPreview: false,
      zoomPercent: 100,
    };

    const sceneHasCamera = () => sceneLayers().some((layer) => layer.tag === 'camera');

    function syncCameraButton() {
      const hasCamera = sceneHasCamera();
      if (cameraButton) {
        cameraButton.disabled = !hasCamera;
        const active = state.cameraView && hasCamera;
        cameraButton.classList.toggle('active', active);
        const image = cameraButton.querySelector('img');
        if (image) {
          image.src = `./icons/${active ? 'icon-118.svg' : 'icon-117.svg'}`;
        }
      }
      if (cameraPill) {
        cameraPill.style.display = state.cameraView && hasCamera ? 'flex' : 'none';
      }
    }

    function toggleCameraView() {
      if (!sceneHasCamera()) return;
      state.cameraView = !state.cameraView;
      if (engine.setCameraViewEnabled) {
        engine.setCameraViewEnabled(state.cameraView);
      } else if (engine.renderEngine) {
        engine.renderEngine.cameraViewEnabled = state.cameraView;
        engine.renderEngine.renderAt?.(engine.playheadTimeMs);
      }
      syncCameraButton();
    }

    cameraPill?.addEventListener('click', toggleCameraView);
    cameraButton?.addEventListener('click', toggleCameraView);

    on('mc-btn-previewmode', 'click', () => {
      state.panelOpen = !state.panelOpen;
      if (bar) bar.style.display = state.panelOpen ? 'flex' : 'none';
      if (panelIcon) {
        panelIcon.src = `./icons/${state.panelOpen ? 'icon-164.svg' : 'icon-165.svg'}`;
      }
      syncCameraButton();
    });

    const gridButton = byId('mc-btn-vm-grid');
    gridButton?.addEventListener('click', () => {
      state.grid = !state.grid;
      gridButton.classList.toggle('active', state.grid);
      const image = gridButton.querySelector('img');
      if (image) {
        image.src = `./icons/${state.grid ? 'icon-120.svg' : 'icon-119.svg'}`;
      }
      const stage = byId('mc-canvas-wrapper');
      if (stage) {
        stage.style.backgroundImage = state.grid
          ? 'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)'
          : '';
        stage.style.backgroundSize = state.grid ? '20px 20px' : '';
      }
    });

    const pixelButton = byId('mc-btn-vm-pixel');
    pixelButton?.addEventListener('click', () => {
      state.pixelPreview = !state.pixelPreview;
      pixelButton.classList.toggle('active', state.pixelPreview);
      const canvas = document.querySelector('#mc-canvas-wrapper canvas');
      if (canvas) canvas.style.imageRendering = state.pixelPreview ? 'pixelated' : 'auto';
    });

    const applyZoom = () => {
      const wrapper = byId('mc-canvas-wrapper');
      if (!wrapper) return;
      wrapper.style.transform = `scale(${state.zoomPercent / 100})`;
      wrapper.style.transformOrigin = 'center center';
    };
    const changeZoom = (delta) => () => {
      state.zoomPercent = Math.max(25, Math.min(400, state.zoomPercent + delta));
      if (zoomText) zoomText.textContent = `${state.zoomPercent}%`;
      applyZoom();
    };
    on('mc-btn-vm-zoom-in', 'click', changeZoom(25));
    on('mc-btn-vm-zoom-out', 'click', changeZoom(-25));

    window.syncCameraButton = syncCameraButton;
  }

  return { bindPreviewModes };
}
