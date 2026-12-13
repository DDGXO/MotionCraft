import { sharedRuntimeState } from '../state/runtime-shared.js';
import { WebGLRenderEngine } from '../../effects/webgl/engine/webgl-engine.js';

export function initRuntimeRenderBoot(ctx) {
  const runtime = sharedRuntimeState;
  const tick = (...args) => ctx.tick(...args);
  const setPlaying = (...args) => ctx.setPlaying(...args);

  function baseName(path) {
    return String(path).split('/').pop();
  }

  function uploadedNameForUrl(url, fallback) {
    for (const [name, uploadedUrl] of runtime.audioUrlByName) {
      if (uploadedUrl === url) return name;
    }
    return fallback || baseName(url);
  }

  function stopProjectAudio() {
    const audio = runtime.mainAudioEl;
    if (audio) {
      try { audio.pause(); } catch {}
      audio.removeAttribute('src');
      try { audio.load(); } catch {}
      runtime.mainAudioEl = null;
    }
    runtime.mainAudioBlocked = false;
  }

  function loadProjectAudio(url, label) {
    if (!url) {
      stopProjectAudio();
      return;
    }
    runtime.mainAudioUrl = url;
    runtime.mainAudioName = label || baseName(url);
    stopProjectAudio();

    const loadToken = ++runtime.audioLoadToken;
    runtime.startBusyTask('audio', `Loading audio: ${runtime.mainAudioName}`);

    const audio = new Audio(url);
    audio.preload = 'auto';

    const finishLoading = () => {
      if (loadToken === runtime.audioLoadToken) runtime.finishBusyTask('audio');
    };
    for (const eventName of ['loadeddata', 'canplay', 'error']) {
      audio.addEventListener(eventName, finishLoading, { once: true });
    }
    setTimeout(finishLoading, 30000);

    audio.addEventListener('error', () => {
      if (runtime.mainAudioEl !== audio) return;
      finishLoading();
      runtime.mainAudioBlocked = true;
      const code = audio.error ? ` code ${audio.error.code}` : '';
      runtime.appendLogMessage(`[AUDIO] Failed to load "${runtime.mainAudioName}"${code}; timeline runs without sound.`);
    });
    audio.addEventListener('canplaythrough', () => {
      if (runtime.mainAudioEl === audio) {
        runtime.appendLogMessage('[AUDIO] Audio ready to play.');
      }
    });
    audio.addEventListener('ended', () => {
      if (runtime.mainAudioEl === audio && !runtime.isLoopEnabled) setPlaying(false);
    });
    audio.addEventListener('loadedmetadata', () => {
      if (runtime.mainAudioEl !== audio) return;
      runtime.updateSyncStatus();
      const projectMs = runtime.firstAudioDurationMs();
      const fileMs = audio.duration * 1000;
      if (!Number.isFinite(fileMs) || fileMs <= 0) return;
      const speedRatio = fileMs / projectMs;
      if (Math.abs(fileMs - projectMs) > 100) {
        runtime.appendLogMessage(`[SYNC] WARNING: file audio ${(fileMs / 1000).toFixed(2)}s != audio project ${(projectMs / 1000).toFixed(2)}s (selisih ${((fileMs - projectMs) / 1000).toFixed(2)}s).`);
        runtime.appendLogMessage(`[SYNC] The beat will never line up like this. Use the original audio from MC, or press the "Match audio speed to project" button (speed ${speedRatio.toFixed(3)}x).`);
      } else {
        runtime.appendLogMessage('[SYNC] Audio duration matches the project.');
      }
    });

    runtime.mainAudioEl = audio;
    runtime.mainAudioEl.load();
    runtime.setAudioRate(runtime.audioRate, true);
    runtime.seekMainAudioToPlayhead();
    runtime.updateSyncStatus();
    runtime.appendLogMessage(`[AUDIO] Source: ${new URL(url, location.href).href}`);
  }

  function createRenderEngine() {
    runtime.renderEngine = new WebGLRenderEngine(runtime.viewCanvasEl, runtime.appendLogMessage);
    runtime.renderEngine.effectsEnabled = runtime.effectsToggleEl.checked;
    runtime.renderEngine.debugCanvas = runtime.debugCanvasEl;
    runtime.targetFpsValue = runtime.targetFps();
    runtime.effectIndexPromise = fetch('./effect-index.json').then((response) => response.json());
  }

  async function bootPlayer() {
    if (location.protocol === 'file:') {
      runtime.appendLogMessage('This page must be opened through a web server (not file://) because fetch() is blocked. Run "npm start" then open http://localhost:3000/runtime/preset.html');
      runtime.subtitleEl.textContent = 'Open via http://, not file://';
      return;
    }

    runtime.startBusyTask('boot', 'Preparing player…');
    try {
      const params = new URLSearchParams(location.search);
      const requested = params.get('motioncraft') || params.get('url') || params.get('drive')
        || params.get('project') || params.get('xml') || params.get('preset');

      if (!requested && /\/project\//.test(location.pathname)) {
        createRenderEngine();
        tick();
        runtime.appendLogMessage(`[BOOT] Opening project from URL: ${location.pathname}`);
        return;
      }
      if (runtime.isSimpleMode && !requested) {
        createRenderEngine();
        tick();
        runtime.setLandingVisible(true);
        return;
      }
      if (requested) {
        runtime.appendLogMessage(`[BOOT] Query parameter detected (${requested}), opening it directly...`);
        createRenderEngine();
        runtime.updateImportSummary();
        tick();
        const isDirectTarget = /^https?:\/\//i.test(requested)
          || (requested.length >= 25 && !requested.includes('.'));
        await window.MC.loadPreset(isDirectTarget ? requested : `/project/${requested}`);
      } else {
        bootEmpty();
      }
    } finally {
      runtime.finishBusyTask('boot');
    }
  }

  function bootEmpty() {
    createRenderEngine();
    runtime.loadedProjectText = '';
    runtime.loadedProjectFilename = '';
    runtime.activeScene = null;
    try { runtime.setLandingVisible(true); } catch {}
    runtime.updateImportSummary();
    tick();
  }

  return {
    uploadedNameForUrl,
    stopProjectAudio,
    loadProjectAudio,
    bootPlayer,
  };
}
