import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';

export function initRuntimeSceneImportUrl(ctx) {
  const updateImportSummary = (...args) => ctx.updateImportSummary(...args);
  const importProjectFiles = (...args) => ctx.importProjectFiles(...args);

  async function fetchJsonForUrl(endpoint, url, extraParams = null) {
    const params = new URLSearchParams(extraParams || {});
    params.set('url', url);
    const response = await fetch(`${endpoint}?${params.toString()}`);
    let payload = null;
    try { payload = await response.json(); } catch {}
    if (!response.ok) {
      throw new Error((payload && (payload.error || payload.message)) || `HTTP ${response.status}`);
    }
    if (!payload) throw new Error('Server response is empty or not JSON');
    return payload;
  }

  async function loadTikTokMedia() {
    const url = runtime.tiktokUrlEl.value.trim();
    if (!url) {
      runtime.tiktokStateEl.textContent = 'enter a TikTok URL first';
      return;
    }
    runtime.tiktokGoEl.disabled = true;
    runtime.tiktokStateEl.textContent = 'fetching...';
    try {
      const mediaUrl = (await fetchJsonForUrl('/api/tiktok', url)).media;
      runtime.tiktokStateEl.textContent = mediaUrl;
      ctx.audioSummary = `TikTok: ${url}`;
      runtime.loadProjectAudio(mediaUrl, `TikTok ${url.split('/').pop()}`);
      updateImportSummary();
      runtime.appendLogMessage(`[URL] Media TikTok received: ${mediaUrl}`);
    } catch (error) {
      runtime.tiktokStateEl.textContent = `failed: ${error.message}`;
      runtime.appendLogMessage(`[URL] TikTok failed: ${error.message}`);
    } finally {
      runtime.tiktokGoEl.disabled = false;
    }
  }

  async function loadShareLink(projectName = null, directUrl = null, addonId = null) {
    const url = directUrl
      ? directUrl.trim()
      : runtime.shareUrlEl ? runtime.shareUrlEl.value.trim() : '';
    if (!url) {
      if (runtime.shareStateEl) runtime.shareStateEl.textContent = 'enter a MotionCraft link first';
      throw new Error('MotionCraft link is empty');
    }

    if (runtime.shareGoEl) runtime.shareGoEl.disabled = true;
    if (runtime.shareStateEl) runtime.shareStateEl.textContent = 'fetching project + media...';
    runtime.startBusyTask('xml', 'Fetching project + media from share link…');
    try {
      const params = {};
      if (projectName) params.project = projectName;
      if (addonId) params.addon = addonId;
      const payload = await fetchJsonForUrl(
        addonId ? '/api/addon-import' : '/api/project-link',
        url,
        Object.keys(params).length ? params : null,
      );
      if (!payload || !payload.project) {
        throw new Error((payload && payload.error) || 'Invalid project response format');
      }
      // Links and addons both hand over a native project document.
      const projectText = JSON.stringify(payload.project);
      const importedFileName = payload.projectName || 'motioncraft-project.json';
      runtime.updateBusyTask('xml', 'Register media package…', `${(payload.media || []).length} file`);
      const mediaCount = runtime.registerPackageMedia(payload.media);

      if (Array.isArray(payload.projects) && payload.projects.length > 1) {
        runtime.sharePickEl.innerHTML = '';
        for (const project of payload.projects) {
          const option = document.createElement('option');
          option.value = project.name;
          option.textContent = project.title || project.name;
          if (project.name === payload.sourceName) option.selected = true;
          runtime.sharePickEl.appendChild(option);
        }
        if (runtime.sharePickRowEl) runtime.sharePickRowEl.style.display = '';
      } else if (runtime.sharePickRowEl) {
        runtime.sharePickRowEl.style.display = 'none';
      }

      if (runtime.shareStateEl) {
        runtime.shareStateEl.textContent = `Project ${importedFileName} (${projectText.length.toLocaleString('en-US')} characters) + ${mediaCount} media`;
      }
      runtime.appendLogMessage(`[URL] Project "${importedFileName}" from link MotionCraft received (${projectText.length} characters, ${mediaCount} media).`);
      await importProjectFiles([new File([projectText], importedFileName, {
        type: 'application/json',
      })]);
    } catch (error) {
      if (runtime.shareStateEl) runtime.shareStateEl.textContent = `failed: ${error.message}`;
      runtime.appendLogMessage(`[URL] MotionCraft failed: ${error.message}`);
      runtime.showBusyError(`Failed to fetch MotionCraft link: ${error.message}`);
      throw error;
    } finally {
      if (runtime.shareGoEl) runtime.shareGoEl.disabled = false;
      runtime.finishBusyTask('xml');
    }
  }

  async function loadDriveProject(directUrl = null) {
    const url = directUrl
      ? directUrl.trim()
      : runtime.driveUrlEl ? runtime.driveUrlEl.value.trim() : '';
    if (!url) {
      if (runtime.driveStateEl) runtime.driveStateEl.textContent = 'enter a Google Drive link first';
      throw new Error('Google Drive link is empty');
    }

    if (runtime.driveGoEl) runtime.driveGoEl.disabled = true;
    if (runtime.driveStateEl) runtime.driveStateEl.textContent = 'fetching project from Drive...';
    runtime.startBusyTask('xml', 'Fetching project from Google Drive…');
    try {
      const payload = await fetchJsonForUrl('/api/drive-project', url);
      if (!payload || !payload.project) {
        throw new Error((payload && payload.error) || 'Failed to fetch project from Google Drive');
      }
      const projectText = JSON.stringify(payload.project);
      const projectName = payload.projectName || payload.name || 'drive.json';
      if (runtime.driveStateEl) {
        runtime.driveStateEl.textContent = `Project ${projectName} (${projectText.length.toLocaleString('en-US')} characters)`;
      }
      runtime.appendLogMessage(`[DRIVE] Project "${projectName}" from Google Drive received (${projectText.length} characters).`);
      await importProjectFiles([new File([projectText], projectName, {
        type: 'application/json',
      })]);
    } catch (error) {
      if (runtime.driveStateEl) runtime.driveStateEl.textContent = `failed: ${error.message}`;
      runtime.appendLogMessage(`[DRIVE] failed: ${error.message}`);
      runtime.showBusyError(`Failed to fetch project from Google Drive: ${error.message}`);
      throw error;
    } finally {
      if (runtime.driveGoEl) runtime.driveGoEl.disabled = false;
      runtime.finishBusyTask('xml');
    }
  }

  function filenameFromContentDisposition(header) {
    const text = String(header || '');
    const utf8Match = text.match(/filename\*=UTF-8''([^;]+)/i);
    const plainMatch = text.match(/filename="?([^";]+)"?/i);
    const encoded = utf8Match ? utf8Match[1] : plainMatch ? plainMatch[1] : '';
    if (!encoded) return '';
    try {
      return decodeURIComponent(encoded).trim();
    } catch {
      return encoded.trim();
    }
  }

  async function loadDriveAudio() {
    const url = runtime.driveAudioUrlEl.value.trim();
    if (!url) {
      runtime.driveAudioStateEl.textContent = 'enter a Google Drive link first';
      return;
    }
    runtime.driveAudioGoEl.disabled = true;
    runtime.driveAudioStateEl.textContent = 'fetching audio from Drive...';
    try {
      const params = new URLSearchParams({ url, kind: 'audio', start: '0', end: '0' });
      const response = await fetch(`/api/drive-media?${params.toString()}`);
      if (!response.ok) {
        let message = `HTTP ${response.status}`;
        try {
          message = (await response.json()).error || message;
        } catch {}
        throw new Error(message);
      }

      const name = filenameFromContentDisposition(response.headers.get('content-disposition'))
        || 'audio from Drive';
      const mediaUrl = `/api/drive-media?url=${encodeURIComponent(url)}&kind=audio`;
      if (!runtime.audioUrlByName.has(name)) {
        runtime.audioFileOptions.push({ name, src: mediaUrl });
      }
      runtime.audioUrlByName.set(name, mediaUrl);

      const firstAudioId = runtime.activeScene && runtime.activeScene.audio && runtime.activeScene.audio[0]
        ? runtime.activeScene.audio[0].id || 'audio-0'
        : 'main-audio';
      runtime.chosenAudioByLayerId.set(firstAudioId, name);
      ctx.audioSummary = `${name} (Google Drive)`;
      runtime.driveAudioStateEl.textContent = `audio ${name} ready to load`;
      runtime.appendLogMessage(`[DRIVE] Audio "${name}" from Google Drive used as the project track.`);
      runtime.loadProjectAudio(mediaUrl, ctx.audioSummary);
      runtime.renderAudioTrackRows();
      updateImportSummary();
    } catch (error) {
      runtime.driveAudioStateEl.textContent = `failed: ${error.message}`;
      runtime.appendLogMessage(`[DRIVE] audio failed: ${error.message}`);
      runtime.showBusyError(`Failed to fetch audio from Google Drive: ${error.message}`);
    } finally {
      runtime.driveAudioGoEl.disabled = false;
    }
  }
  return { loadTikTokMedia, loadShareLink, loadDriveProject, loadDriveAudio };
}
