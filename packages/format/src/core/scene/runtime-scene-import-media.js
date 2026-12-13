import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import { sceneFromProjectText } from '../native/native-project.js';

export function initRuntimeSceneImportMedia(ctx) {
  const updateImportSummary = (...args) => ctx.updateImportSummary(...args);
  const prepareScene = (...args) => ctx.prepareScene(...args);

  function isAudioFile(file) {
    return /^audio\//.test(file.type) || /\.(mp3|wav|m4a|aac|ogg)$/i.test(file.name);
  }

  function isVideoFile(file) {
    return /^video\//.test(file.type) || /\.(mp4|webm|ogv|mov|m4v)$/i.test(file.name);
  }

  async function importMediaFiles(files) {
    const list = [...files];
    if (!list.length) return;

    runtime.startBusyTask('photo', 'Adding media to gallery…');
    await runtime.waitNextFrame();
    try {
      const added = [];
      let position = 0;
      for (const file of list) {
        position += 1;
        if (isAudioFile(file)) {
          addAudioFile(file);
          continue;
        }
        let name = file.name || `media-${position}`;
        while (runtime.mediaByName.has(name) || runtime.mediaRegistry.has(name)) {
          name = `${position}-${name}`;
        }
        const entry = {
          name,
          src: URL.createObjectURL(file),
          isVideo: isVideoFile(file),
        };
        added.push(entry);
        runtime.mediaByName.set(name, entry);
        runtime.ownedObjectUrls.push(entry.src);
      }

      if (added.length) {
        runtime.setSampleEntries(runtime.sampleEntries.concat(added));
        ctx.mediaSummary = `${runtime.sampleEntries.length} media available (+${added.length} new: ${added.map((entry) => entry.name).join(', ')})`;
        updateImportSummary();
        runtime.renderMediaSlots();
        renderGallery();
        runtime.appendLogMessage(`[IMPORT] ${added.length} media added (total ${runtime.sampleEntries.length} media in gallery).`);
      }
    } finally {
      runtime.finishBusyTask('photo');
    }
  }

  async function replaceGalleryMedia(entry, file) {
    const oldSrc = entry.src;
    entry.src = URL.createObjectURL(file);
    entry.isVideo = isVideoFile(file);
    if (oldSrc.startsWith('blob:')) {
      URL.revokeObjectURL(oldSrc);
      runtime.ownedObjectUrls = runtime.ownedObjectUrls.filter((url) => url !== oldSrc);
    }
    runtime.ownedObjectUrls.push(entry.src);
    runtime.mediaElementCache.delete(oldSrc);
    await runtime.runWithBusyIndicator('media:replace', `Loading ${entry.name}…`, async () => {
      await runtime.waitMediaReady(entry.name);
      runtime.renderEngine.setImages(runtime.buildImageMediaMap());
      runtime.isDirty = true;
      renderGallery();
      runtime.renderMediaSlots();
    });
    ctx.mediaSummary = `${runtime.sampleEntries.length} media available (last replaced: ${entry.name})`;
    updateImportSummary();
    runtime.appendLogMessage(`[IMPORT] Media "${entry.name}" replaced manually.`);
  }

  function renderGallery() {
    if (!runtime.photoGalleryEl) return;
    runtime.photoGalleryEl.innerHTML = '';

    const galleryCount = document.getElementById('galleryCount');
    const remoteItems = runtime.mediaRegistry.list().filter((item) => (
      item.kind && !item.isAudio
      && !runtime.sampleEntries.some((local) => local.name === item.name)
    ));
    const items = [
      ...runtime.sampleEntries.map((item) => ({ item, local: true })),
      ...remoteItems.map((item) => ({ item, local: false })),
    ];

    if (galleryCount) galleryCount.textContent = items.length ? `${items.length} file` : '';
    if (!items.length) {
      runtime.photoGalleryEl.innerHTML = '<div class="empty" style="grid-column:1/-1">No media yet. Tap the button above to add a photo or video.</div>';
      return;
    }

    const usedNames = new Set(runtime.mediaChoiceByUri.values());
    for (const { item, local } of items) {
      const card = document.createElement('div');
      card.className = 'g-item';
      const isVideo = runtime.isVideoMedia(item.name, item);
      card.appendChild(runtime.createMediaThumbnail(item.name, 'g-thumb'));

      const badges = document.createElement('div');
      badges.className = 'g-badges';
      if (isVideo) badges.innerHTML += '<span class="badge video">Video</span>';
      if (!local) badges.innerHTML += '<span class="badge">Link</span>';
      if (usedNames.has(item.name)) badges.innerHTML += '<span class="badge used">Used</span>';
      if (badges.children.length) card.appendChild(badges);

      const meta = document.createElement('div');
      meta.className = 'g-meta';
      meta.textContent = item.name;
      meta.title = item.name;
      card.appendChild(meta);

      if (local) {
        const actions = document.createElement('div');
        actions.className = 'g-actions';
        const label = document.createElement('label');
        label.className = 'btn sm';
        label.innerHTML = `${runtime.iconMarkup.upload}<span>Update file</span>`;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*,video/*';
        input.hidden = true;
        input.addEventListener('change', async (event) => {
          const file = event.target.files[0];
          event.target.value = '';
          if (!file) return;
          await replaceGalleryMedia(item, file).catch((error) => {
            runtime.appendLogMessage(`[IMPORT] Failed to replace media: ${error.message}`);
          });
        });
        label.appendChild(input);
        actions.appendChild(label);
        card.appendChild(actions);
      }
      runtime.photoGalleryEl.appendChild(card);
    }
  }

  function addAudioFile(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (runtime.uploadedAudioUrl) URL.revokeObjectURL(runtime.uploadedAudioUrl);
    runtime.uploadedAudioUrl = url;
    ctx.audioSummary = file.name + (/^video\//.test(file.type) ? ' (audio from video)' : '');

    if (!runtime.audioUrlByName.has(file.name)) {
      runtime.audioFileOptions.push({ name: file.name, src: url });
      runtime.audioUrlByName.set(file.name, url);
    }

    const firstAudio = runtime.activeScene
      ? runtime.collectAudioLayers(runtime.activeScene, 0, [])[0]
      : null;
    runtime.chosenAudioByLayerId.set(
      firstAudio ? firstAudio.layer.id || 'audio-0' : 'main-audio',
      file.name,
    );
    if (firstAudio || runtime.audioTracks.length) {
      runtime.rebuildAudioTracks();
      runtime.syncAllAudio({ force: true });
    } else {
      runtime.loadProjectAudio(url, ctx.audioSummary);
    }
    runtime.renderAudioTrackRows();
    updateImportSummary();
    runtime.appendLogMessage(`[IMPORT] Audio added: ${file.name} (${file.type || 'unknown type'}).`);
  }

  async function resetToSamplePreset() {
    runtime.startBusyTask('reset', 'Back to the sample project…');
    await runtime.waitNextFrame();
    try {
      runtime.setPlaying(false);
      runtime.uploadedSceneFiles = [];
      runtime.uploadedGroupFiles = [];
      runtime.clearPackageMedia();
      runtime.importPickEl.innerHTML = '';
      runtime.importPickRowEl.style.display = 'none';
      runtime.selectedSceneFileIndex = -1;
      ctx.presetSummary = '';
      ctx.audioSummary = '';
      ctx.mediaSummary = '';
      for (const url of runtime.ownedObjectUrls) URL.revokeObjectURL(url);
      runtime.ownedObjectUrls = [];
      if (runtime.uploadedAudioUrl) {
        URL.revokeObjectURL(runtime.uploadedAudioUrl);
        runtime.uploadedAudioUrl = null;
      }
      await runtime.preloadSampleMedia();
      runtime.mediaChoiceByUri.clear();
      runtime.chosenAudioByLayerId.clear();
      runtime.activeScene = sceneFromProjectText(runtime.loadedProjectText, runtime.loadedProjectFilename);
      await prepareScene();
      runtime.loadProjectAudio(runtime.pendingAudioUrl, runtime.pendingAudioUrl.split('/').pop());
      renderGallery();
      updateImportSummary();
      runtime.appendLogMessage('[IMPORT] Back to the sample project (photo + audio built-in).');
    } finally {
      runtime.finishBusyTask('reset');
    }
  }
  return { importMediaFiles, renderGallery, addAudioFile, resetToSamplePreset };
}
