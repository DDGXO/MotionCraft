import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import { blankNativeProject } from '../native/native-project.js';

export function initRuntimeProjectStore(ctx) {
  let pendingSaveTimer = null;
  const serializeActiveProject = (...args) => ctx.serializeActiveProject(...args);

  function blankProjectDocument(settings) {
    return blankNativeProject({
      name: settings.name,
      width: settings.width,
      height: settings.height,
      fps: settings.fps,
      durationMs: settings.durationMs || 10000,
      backgroundHex: settings.backgroundHex,
    });
  }

  function makeProjectId() {
    const alphabet = 'ABCDEFghijklmnopqrstuvwxyz0123456789';
    const randomBytes = new Uint8Array(22);
    crypto.getRandomValues(randomBytes);
    let result = '';
    for (let index = 0; index < randomBytes.length; index += 1) {
      result += alphabet[randomBytes[index] % alphabet.length];
    }
    return result;
  }

  function ensureProjectId() {
    if (ctx.currentProjectId) return ctx.currentProjectId;
    ctx.currentProjectId = makeProjectId();
    history.replaceState({}, '', '/project/' + ctx.currentProjectId);
    runtime.appendLogMessage('[PROJECT] new id: ' + ctx.currentProjectId);
    return ctx.currentProjectId;
  }

  function storedProjectPassword() {
    try {
      return sessionStorage.getItem('mc_pass_' + ctx.currentProjectId) || '';
    } catch {
      return '';
    }
  }

  function scheduleProjectSave() {
    if (!runtime.activeScene) return;
    clearTimeout(pendingSaveTimer);
    pendingSaveTimer = setTimeout(saveProjectToServer, 3000);
  }

  async function saveProjectToServer() {
    if (!runtime.activeScene) return;
    // Never write the scene on screen into a stored project that has
    // not finished loading into it; that is how a failed open used to
    // replace stored projects with the bundled sample scene.
    if (ctx.openingProjectId && ctx.loadedProjectId !== ctx.openingProjectId) return;
    if (ctx.loadedProjectId && ctx.currentProjectId
        && ctx.loadedProjectId !== ctx.currentProjectId) return;
    ensureProjectId();
    try {
      const projectDocument = serializeActiveProject();
      const headers = { 'content-type': 'application/json' };
      if (storedProjectPassword()) headers['x-mc-pass'] = storedProjectPassword();

      const canvas = document.getElementById('view');
      let thumbnail = null;
      if (canvas && typeof canvas.toDataURL === 'function') {
        try {
          thumbnail = canvas.toDataURL('image/webp', 0.5);
        } catch {}
      }

      const response = await fetch('/api/project/' + ctx.currentProjectId, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: runtime.activeScene.title || 'New Project',
          project: projectDocument,
          width: runtime.activeScene.width || 720,
          height: runtime.activeScene.height || 1280,
          fps: runtime.activeScene.fps || 30,
          thumb: thumbnail,
          uploads: ctx.uploadedFiles,
        }),
      });
      if (response.ok) {
        runtime.appendLogMessage(
          '[SAVE] project saved (' + new Date().toLocaleTimeString() + ')',
        );
      } else {
        runtime.appendLogMessage('[SAVE] failed HTTP ' + response.status);
      }
    } catch (error) {
      runtime.appendLogMessage('[SAVE] ' + error.message);
    }
  }

  async function uploadProjectFile(file, customName) {
    if (!file) return null;
    try {
      const projectId = ensureProjectId();
      const uploadName = customName || file.name;
      const response = await fetch(
        '/api/project/' + projectId + '/upload?name=' + encodeURIComponent(uploadName),
        { method: 'POST', body: file },
      );
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    }
  }

  function extendTimelineDuration(milliseconds) {
    if (!runtime.activeScene || !(milliseconds > 0)) return;
    const currentTotal = runtime.activeScene.durationMs || 0;
    if (milliseconds <= currentTotal) return;

    const roundedTotal = Math.ceil(milliseconds / 1000) * 1000;
    runtime.activeScene.durationMs = roundedTotal;
    try {
      runtime.seekEl.max = String(roundedTotal);
    } catch {}
    try {
      if (runtime.subtitleEl) {
        runtime.subtitleEl.textContent =
          runtime.activeScene.title +
          ' - ' +
          (runtime.activeScene.layers ? runtime.activeScene.layers.length : 0) +
          ' layer - ' +
          (roundedTotal / 1000).toFixed(1) +
          's';
      }
    } catch {}
    runtime.appendLogMessage(
      '[PROJECT] Duration timeline extended → ' + (roundedTotal / 1000).toFixed(1) + 's',
    );
    scheduleProjectSave();
  }

  return {
    blankProjectDocument,
    makeProjectId,
    storedProjectPassword,
    scheduleProjectSave,
    saveProjectToServer,
    uploadProjectFile,
    extendTimelineDuration,
  };
}
