import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import { nativeMediaUri, parseNativeProjectText } from '../native/native-project.js';

export function initRuntimeProjectOpen(ctx) {
  const escapeMarkup = (...args) => ctx.escapeMarkup(...args);
  const storedProjectPassword = (...args) => ctx.storedProjectPassword(...args);
  const showLandingScreen = (...args) => ctx.showLandingScreen(...args);

  function restoreUploadedMedia(uploads) {
    (uploads || []).forEach((upload) => {
      if (!upload.uri || !upload.name || !upload.url) return;
      runtime.mediaByName.set(upload.name, { name: upload.name, src: upload.url });
      runtime.sampleEntries.push(runtime.mediaByName.get(upload.name));
      if (!runtime.sampleNames.includes(upload.name)) {
        runtime.sampleNames.push(upload.name);
      }
      runtime.mediaChoiceByUri.set(nativeMediaUri(upload.uri), upload.name);
    });
  }

  // Projects saved while the uploads list was lost still carry every
  // media file name in the document and the files themselves under
  // /uploads/<projectId>/. Rebuild the upload records from the scene
  // media so those photos render again and the next save persists
  // the list instead of writing the empty one back.
  function restoreSceneMediaUploads(projectId) {
    if (!projectId || !runtime.activeScene) return;
    const knownUris = new Set(
      (ctx.uploadedFiles || []).map((upload) => upload.uri).filter(Boolean),
    );
    runtime.walkSceneTree(runtime.activeScene, (scene) => {
      (scene.media || []).forEach((media) => {
        const fileName = media.filename || '';
        if (!media.uri || !fileName) return;
        if (/^(blob:|data:|https?:|\/)/i.test(fileName)) return;
        const url = '/uploads/' + projectId + '/' + encodeURIComponent(fileName);
        if (!runtime.mediaByName.has(fileName)) {
          runtime.mediaByName.set(fileName, { name: fileName, src: url });
          runtime.sampleEntries.push(runtime.mediaByName.get(fileName));
          if (!runtime.sampleNames.includes(fileName)) {
            runtime.sampleNames.push(fileName);
          }
        }
        if (!runtime.mediaChoiceByUri.has(media.uri)) {
          runtime.mediaChoiceByUri.set(media.uri, fileName);
        }
        if (!knownUris.has(media.uri)) {
          knownUris.add(media.uri);
          ctx.uploadedFiles.push({
            uri: media.uri,
            name: fileName,
            file: fileName,
            url,
          });
        }
      });
    });
  }

  function rewriteUploadedAudioSources(uploads) {
    const audioUploads = (uploads || []).filter((upload) => upload.kind === 'audio' && upload.url);
    if (!audioUploads.length || !runtime.activeScene) return false;
    runtime.walkSceneTree(runtime.activeScene, (scene) => {
      (scene.layers || []).forEach((layer) => {
        const upload = audioUploads.find((candidate) => candidate.layerId === layer.id);
        if (upload) layer.src = upload.url;
      });
      (scene.audio || []).forEach((entry) => {
        const upload = audioUploads.find((candidate) => candidate.layerId === entry.id);
        if (upload) entry.src = upload.url;
      });
    });
    return true;
  }

  async function loadProjectDocument(metadata) {
    const projectId = ctx.currentProjectId;
    const password = storedProjectPassword();
    try {
      const headers = {};
      if (password) headers['x-mc-pass'] = password;
      const response = await fetch('/api/project/' + projectId + '/document', { headers });
      if (response.status === 401) {
        sessionStorage.removeItem('mc_pass_' + projectId);
        showPasswordDialog(metadata, () => loadProjectDocument(metadata));
        return;
      }
      if (!response.ok) {
        let detail = '';
        try { detail = (await response.json()).error || ''; } catch { /* plain HTTP error */ }
        throw new Error(detail || ('HTTP ' + response.status));
      }

      const documentText = await response.text();
      const uploads = metadata.uploads || [];
      ctx.uploadedFiles = uploads;
      // The server always hands over a native document; projects saved
      // before the native format are translated there by the installed
      // preset support addon, without changing the stored file.
      const isNative = Boolean(parseNativeProjectText(documentText));
      await window.MC.loadPreset(
        new File(
          [documentText],
          (metadata.name || 'project') + (isNative ? '.json' : '.xml'),
          { type: isNative ? 'application/json' : 'text/xml' },
        ),
      );
      restoreUploadedMedia(uploads);
      restoreSceneMediaUploads(projectId);
      if (runtime.renderEngine) {
        runtime.renderEngine.setImages(runtime.buildImageMediaMap());
        runtime.isDirty = true;
        runtime.renderEngine.renderAt(runtime.playheadTimeMs);
      }
      if (runtime.activeScene && metadata && metadata.name) {
        runtime.activeScene.title = metadata.name;
      }
      const titleInput = document.getElementById('mc-project-title');
      if (titleInput) {
        titleInput.value =
          (runtime.activeScene && runtime.activeScene.title) || metadata.name || projectId;
      }
      if (rewriteUploadedAudioSources(uploads)) await runtime.prepareScene();
      ctx.loadedProjectId = projectId;
      ctx.openingProjectId = null;
      runtime.appendLogMessage('[PROJECT] open: ' + (metadata.name || projectId));
      const landing = document.getElementById('mc-landing');
      if (landing) landing.remove();
      const passwordBackdrop = document.getElementById('mc-pass-back');
      if (passwordBackdrop) passwordBackdrop.remove();
    } catch (error) {
      // A failed open must never leave the stored project id attached
      // to whatever scene is currently on screen (the bundled sample),
      // or the next autosave would overwrite the stored project.
      ctx.openingProjectId = null;
      ctx.loadedProjectId = null;
      ctx.currentProjectId = null;
      runtime.appendLogMessage('[PROJECT] failed to load: ' + error.message);
      showLandingScreen();
    }
  }

  function showPasswordDialog(metadata, onUnlocked) {
    if (document.getElementById('mc-pass-back')) return;
    const backdrop = document.createElement('div');
    backdrop.id = 'mc-pass-back';
    backdrop.style.cssText =
      'position:fixed;inset:0;z-index:100002;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:16px';
    backdrop.innerHTML =
      `<div class="mc-dialog" style="max-width:360px"><h2>Project locked</h2>` +
      `<div class="mc-field"><label>Password for "${escapeMarkup(
        (metadata && metadata.name) || ctx.currentProjectId,
      )}"</label><div class="mc-row">` +
      '<input type="password" id="mc-pass-input" placeholder="Password" /></div></div>' +
      '<button class="mc-btn primary" type="button" id="mc-pass-ok">Open</button></div>';
    document.body.appendChild(backdrop);

    const passwordInput = backdrop.querySelector('#mc-pass-input');
    const submitPassword = async () => {
      const enteredPassword = passwordInput.value;
      if (!enteredPassword) return;
      try {
        const response = await fetch('/api/project/' + ctx.currentProjectId + '/unlock', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ password: enteredPassword }),
        });
        if (response.ok) {
          sessionStorage.setItem('mc_pass_' + ctx.currentProjectId, enteredPassword);
          onUnlocked();
        } else {
          passwordInput.value = '';
          passwordInput.placeholder = 'Password wrong';
        }
      } catch (error) {
        runtime.appendLogMessage('[ACCOUNT] ' + error.message);
      }
    };
    backdrop.querySelector('#mc-pass-ok').addEventListener('click', submitPassword);
    passwordInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') submitPassword();
    });
    setTimeout(() => passwordInput.focus(), 60);
  }

  async function openProjectById(projectId) {
    ctx.currentProjectId = projectId;
    ctx.openingProjectId = projectId;
    ctx.loadedProjectId = null;
    let metadata;
    try {
      const response = await fetch('/api/project/' + projectId);
      if (response.status === 404) {
        runtime.appendLogMessage('[PROJECT] not found: ' + projectId);
        showLandingScreen();
        return;
      }
      metadata = await response.json();
    } catch (error) {
      runtime.appendLogMessage('[PROJECT] server did not respond: ' + error.message);
      showLandingScreen();
      return;
    }
    if (metadata.hasPassword && !sessionStorage.getItem('mc_pass_' + projectId)) {
      showPasswordDialog(metadata, () => loadProjectDocument(metadata));
      return;
    }
    await loadProjectDocument(metadata);
  }

  return {
    restoreUploadedMedia,
    openProjectById,
  };
}
