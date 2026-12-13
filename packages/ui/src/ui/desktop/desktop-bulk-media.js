// Replace one project media everywhere it is used, plus a project
// text/media summary, in a dialog from the playbar / dock.
//
// Media identity in MotionCraft is indirect: a layer points at a media
// uri (fillImageRef / fillVideoRef) and mediaChoiceByUri maps that uri
// to the gallery file currently shown. The same file can back several
// uris (root slots, nested composition slots, per-layer replacements),
// so grouping by the resolved file name is what "the same media" means
// to the user.
//
// The replacement itself mutates the scene (layers and media entries
// are repointed at one fresh uri) instead of only editing
// mediaChoiceByUri. Undo snapshots clone the scene, so a scene mutation
// is undone/redone by the existing undo stack, while a choice-map-only
// edit would survive undo and keep showing the new media.

const VIDEO_NAME = /\.(mp4|webm|ogv|mov|m4v)$/i;

function choiceName(choiceByUri, uri) {
  if (!uri || !choiceByUri) return '';
  if (typeof choiceByUri.get === 'function') return choiceByUri.get(uri) || '';
  return choiceByUri[uri] || '';
}

function baseName(value) {
  return String(value || '').split('/').pop() || '';
}

function isAudioEntry(entry) {
  return String((entry && entry.type) || '').toLowerCase().startsWith('audio');
}

// Visit every scene (root, nested compositions) and every layer
// (including layer children) exactly once per object reference, so a
// shared nested scene object is not counted or mutated twice.
export function walkProject(scene, visit) {
  const seenScenes = new Set();
  const seenLayers = new Set();
  const walkLayer = (layer, depth) => {
    if (!layer || seenLayers.has(layer)) return;
    seenLayers.add(layer);
    visit.layer(layer, depth);
    for (const child of layer.children || []) walkLayer(child, depth);
    if (layer.scene) walkScene(layer.scene, depth + 1);
  };
  const walkScene = (node, depth) => {
    if (!node || seenScenes.has(node)) return;
    seenScenes.add(node);
    visit.scene(node, depth);
    for (const layer of node.layers || []) walkLayer(layer, depth);
  };
  if (scene) walkScene(scene, 0);
}

function mediaEntryByUri(scene) {
  const byUri = new Map();
  walkProject(scene, {
    scene(node) {
      for (const entry of node.media || []) {
        if (entry && entry.uri && !byUri.has(entry.uri)) byUri.set(entry.uri, entry);
      }
    },
    layer() {},
  });
  return byUri;
}

function resolvedName(uri, choiceByUri, entryByUri) {
  const chosen = choiceName(choiceByUri, uri);
  if (chosen) return chosen;
  const entry = entryByUri.get(uri);
  if (entry && (entry.filename || entry.title)) return entry.filename || entry.title;
  return baseName(uri) || uri;
}

// Distinct media used by the project, grouped by resolved file name,
// with layer and slot counts across nested scenes.
export function collectMediaUsage(scene, choiceByUri) {
  const groups = new Map();
  if (!scene) return [];
  const entryByUri = mediaEntryByUri(scene);
  const groupFor = (name) => {
    if (!groups.has(name)) {
      groups.set(name, { name, layerCount: 0, slotCount: 0, uris: new Set(), video: false });
    }
    return groups.get(name);
  };
  walkProject(scene, {
    scene(node) {
      for (const entry of node.media || []) {
        if (!entry || !entry.uri || isAudioEntry(entry)) continue;
        const name = choiceName(choiceByUri, entry.uri)
          || entry.filename || entry.title || baseName(entry.uri) || entry.uri;
        const group = groupFor(name);
        group.slotCount += 1;
        group.uris.add(entry.uri);
        if (String(entry.type || '').toLowerCase().startsWith('video')) group.video = true;
      }
    },
    layer(layer) {
      const uri = layer.fillVideoRef || layer.fillImageRef || '';
      if (!uri) return;
      const group = groupFor(resolvedName(uri, choiceByUri, entryByUri));
      group.layerCount += 1;
      group.uris.add(uri);
      if (layer.fillVideoRef) group.video = true;
    },
  });
  return [...groups.values()]
    .map((group) => ({ ...group, uris: [...group.uris] }))
    .sort((a, b) => b.layerCount - a.layerCount || a.name.localeCompare(b.name));
}

// Repoint every layer and media entry that uses sourceName at newUri.
// Returns how many layers and slots changed. The caller owns the undo
// snapshot and the mediaChoiceByUri entry for newUri.
export function applyBulkMediaReplace(scene, choiceByUri, options) {
  const { sourceName, newUri, newName, newType, isVideo, newUrl } = options || {};
  const result = { layers: 0, slots: 0 };
  if (!scene || !sourceName || !newUri) return result;
  const entryByUri = mediaEntryByUri(scene);
  const group = collectMediaUsage(scene, choiceByUri)
    .find((item) => item.name === sourceName);
  if (!group) return result;
  const sourceUris = new Set(group.uris);
  const matches = (uri) => Boolean(uri)
    && (sourceUris.has(uri) || resolvedName(uri, choiceByUri, entryByUri) === sourceName);

  walkProject(scene, {
    scene(node) {
      for (const entry of node.media || []) {
        if (!entry || !entry.uri || isAudioEntry(entry)) continue;
        const entryName = choiceName(choiceByUri, entry.uri)
          || entry.filename || entry.title || baseName(entry.uri) || entry.uri;
        if (!sourceUris.has(entry.uri) && entryName !== sourceName) continue;
        entry.uri = newUri;
        entry.filename = newName || entry.filename || '';
        entry.title = newName || entry.title || '';
        entry.type = newType || (isVideo ? 'video/mp4' : 'image/png');
        result.slots += 1;
      }
    },
    layer(layer) {
      const uri = layer.fillVideoRef || layer.fillImageRef || '';
      if (!matches(uri)) return;
      if (isVideo) {
        layer.fillVideoRef = newUri;
        layer.fillImageRef = '';
      } else {
        layer.fillImageRef = newUri;
        layer.fillVideoRef = '';
      }
      if (!layer.fillKind || layer.fillKind === 'media') layer.fillKind = 'media';
      if (newUrl) layer.mediaUrl = newUrl;
      else if (layer.mediaUrl) layer.mediaUrl = '';
      result.layers += 1;
    },
  });
  return result;
}

// Counts and lists for the summary card: layers, nested scenes, text
// contents, media usage, and audio layers, all recursive.
export function collectProjectSummary(scene, choiceByUri) {
  const summary = {
    layers: 0,
    nestedScenes: 0,
    textLayers: 0,
    texts: [],
    audioLayers: 0,
    media: collectMediaUsage(scene, choiceByUri),
  };
  if (!scene) return summary;
  const textCounts = new Map();
  walkProject(scene, {
    scene(node, depth) {
      if (depth > 0) summary.nestedScenes += 1;
      summary.audioLayers += (node.audio || []).length;
    },
    layer(layer) {
      summary.layers += 1;
      if (layer.tag === 'audio') summary.audioLayers += 1;
      if (layer.tag === 'text' || (layer.textContent && String(layer.textContent).trim())) {
        summary.textLayers += 1;
        const text = String(layer.textContent || '').trim() || '(empty text)';
        textCounts.set(text, (textCounts.get(text) || 0) + 1);
      }
    },
  });
  summary.texts = [...textCounts.entries()]
    .map(([text, count]) => ({ text, count }));
  return summary;
}

export function createBulkMedia(live, byId) {
  let sourceSelect = null;
  let statusEl = null;
  let summaryEl = null;
  let pickButton = null;
  let uploadInput = null;
  let refreshTimer = null;

  const log = (message) => {
    if (typeof live.appendLogMessage === 'function') live.appendLogMessage(message);
  };

  function selectedSource() {
    return sourceSelect ? sourceSelect.value : '';
  }

  function renderSummary(summary) {
    if (!summaryEl) return;
    summaryEl.textContent = '';
    const addLine = (label, value) => {
      const row = document.createElement('div');
      row.className = 'slot-sub';
      row.style.whiteSpace = 'normal';
      const strong = document.createElement('b');
      strong.textContent = label + ': ';
      row.append(strong, document.createTextNode(value));
      summaryEl.appendChild(row);
    };
    if (!live.activeScene) {
      addLine('Project', 'no project loaded yet');
      return;
    }
    addLine('Layers', summary.layers + ' total'
      + (summary.nestedScenes ? ', ' + summary.nestedScenes + ' nested scene(s)' : '')
      + (summary.audioLayers ? ', ' + summary.audioLayers + ' audio' : ''));
    addLine('Text', summary.textLayers
      ? summary.textLayers + ' text layer(s)'
      : 'no text layers');
    for (const item of summary.texts) {
      const shown = item.text.length > 90 ? item.text.slice(0, 90) + '…' : item.text;
      addLine('  “' + shown + '”', item.count > 1 ? '×' + item.count : '×1');
    }
    addLine('Media', summary.media.length
      ? summary.media.length + ' distinct file(s) in use'
      : 'no photo/video media in use');
    for (const item of summary.media) {
      addLine('  ' + item.name,
        item.layerCount + ' layer(s), ' + item.slotCount + ' slot(s)'
        + (item.video ? ', video' : ''));
    }
  }

  function refresh(reason) {
    if (!sourceSelect) return;
    const scene = live.activeScene || null;
    const usage = collectMediaUsage(scene, live.mediaChoiceByUri);
    const previous = selectedSource();
    sourceSelect.textContent = '';
    if (!usage.length) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = 'No media in this project';
      sourceSelect.appendChild(option);
    }
    for (const item of usage) {
      const option = document.createElement('option');
      option.value = item.name;
      option.textContent = item.name + ' — ' + item.layerCount + ' layer(s)';
      sourceSelect.appendChild(option);
    }
    if (previous && usage.some((item) => item.name === previous)) {
      sourceSelect.value = previous;
    }
    const disabled = !usage.length;
    sourceSelect.disabled = disabled;
    if (pickButton) pickButton.disabled = disabled;
    if (uploadInput) uploadInput.disabled = disabled;
    renderSummary(collectProjectSummary(scene, live.mediaChoiceByUri));
    log('[BULK-MEDIA] summary refreshed (' + (reason || 'manual') + '): '
      + usage.length + ' media source(s)');
  }

  function scheduleRefresh(reason) {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => refresh(reason), 250);
  }

  async function persistUploadedCopy(newUri, newName, entry) {
    // A gallery file imported in this session only exists as a blob
    // url; upload a copy so the saved project can reload it. Sample
    // and package media already resolve by name and need no upload.
    const src = entry ? (entry.src || entry.url || '') : '';
    if (!src.startsWith('blob:') || typeof live.uploadProjectFile !== 'function') return;
    try {
      const blob = await (await fetch(src)).blob();
      const file = new File([blob], newName, { type: blob.type || '' });
      const uploaded = await live.uploadProjectFile(file, newName);
      if (!uploaded) return;
      if (!Array.isArray(live.uploadedFiles)) live.uploadedFiles = [];
      live.uploadedFiles = live.uploadedFiles.filter((item) => item.uri !== newUri);
      live.uploadedFiles.push({
        uri: newUri,
        name: newName,
        file: uploaded.name,
        url: uploaded.url,
      });
      log('[BULK-MEDIA] uploaded copy of "' + newName + '" for saved project');
    } catch (error) {
      log('[BULK-MEDIA] upload copy failed: ' + error.message);
    }
  }

  async function replaceEverywhere(newName) {
    const scene = live.activeScene;
    const sourceName = selectedSource();
    if (!scene || !sourceName || !newName) return;
    if (newName === sourceName) {
      statusEl.textContent = '"' + newName + '" is already the media in use.';
      log('[BULK-MEDIA] skipped: new media equals source "' + sourceName + '"');
      return;
    }
    const entry = typeof live.lookupMedia === 'function' ? live.lookupMedia(newName) : null;
    const isVideo = typeof live.isVideoMedia === 'function'
      ? live.isVideoMedia(newName, entry)
      : VIDEO_NAME.test(newName);
    log('[BULK-MEDIA] replacing "' + sourceName + '" with "' + newName + '" everywhere');
    statusEl.textContent = 'Loading ' + newName + '…';
    if (typeof live.waitMediaReady === 'function') await live.waitMediaReady(newName);

    const snapshot = typeof live.sceneSnapshot === 'function' ? live.sceneSnapshot() : null;
    const stamp = Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e5);
    const newUri = 'motioncraft-media:user-' + stamp;
    const changed = applyBulkMediaReplace(scene, live.mediaChoiceByUri, {
      sourceName,
      newUri,
      newName,
      newType: isVideo ? 'video/mp4' : 'image/png',
      isVideo,
      newUrl: entry ? (entry.src || entry.url || '') : '',
    });
    if (!changed.layers && !changed.slots) {
      statusEl.textContent = 'No layer uses "' + sourceName + '" anymore.';
      log('[BULK-MEDIA] nothing changed for "' + sourceName + '"');
      refresh('replace-empty');
      return;
    }
    live.mediaChoiceByUri.set(newUri, newName);
    if (snapshot && typeof live.pushUndo === 'function') live.pushUndo(snapshot);
    if (live.renderEngine && typeof live.buildImageMediaMap === 'function') {
      live.renderEngine.setImages(live.buildImageMediaMap());
    }
    live.isDirty = true;
    if (typeof live.rebuildAudioTracks === 'function') {
      try { live.rebuildAudioTracks(); } catch {}
    }
    if (typeof live.renderMediaSlots === 'function') live.renderMediaSlots();
    if (typeof live.renderGallery === 'function') live.renderGallery();
    if (typeof live.renderTimeline === 'function') {
      try { live.renderTimeline(); } catch {}
    }
    if (typeof live.scheduleProjectSave === 'function') live.scheduleProjectSave();
    statusEl.textContent = 'Replaced "' + sourceName + '" with "' + newName + '" in '
      + changed.layers + ' layer(s) and ' + changed.slots
      + ' slot(s), including nested scenes. Undo (Ctrl+Z) reverts it.';
    log('[BULK-MEDIA] done: ' + changed.layers + ' layer(s), ' + changed.slots
      + ' slot(s) now use "' + newName + '"');
    refresh('replace');
    // Keep the new media selected so a second bulk replace can chain.
    if (sourceSelect) sourceSelect.value = newName;
    await persistUploadedCopy(newUri, newName, entry);
    if (typeof live.scheduleProjectSave === 'function') live.scheduleProjectSave();
  }

  let dialogEl = null;

  function openDialog() {
    refresh('open');
    if (dialogEl && !dialogEl.open) dialogEl.showModal();
    log('[BULK-MEDIA] dialog opened');
  }

  // The editor surface is the mobile shell (playbar + inspector dock);
  // the legacy side panes are not reachable on a project route, so the
  // tool lives in a dialog launched from the playbar and from a Media
  // tab beside Inspector in the dock header.
  function buildDialog() {
    if (byId('bulkMediaDlg')) return false;
    dialogEl = document.createElement('dialog');
    dialogEl.id = 'bulkMediaDlg';
    dialogEl.setAttribute('aria-labelledby', 'bulkMediaTitle');
    dialogEl.style.width = 'min(560px, 94vw)';
    dialogEl.innerHTML = `
      <div class="dlg-head">
        <svg class="i"><use href="#i-loop"/></svg>
        <h2 id="bulkMediaTitle">Replace media everywhere</h2>
        <button aria-label="Close" class="btn ghost icon" id="bulkMediaClose" type="button">
          <svg class="i"><use href="#i-x"/></svg>
        </button>
      </div>
      <div class="dlg-body">
        <div class="card" id="bulkMediaCard">
          <div class="hint">Pick a media file used in this project, then choose its
            replacement. Every layer using it changes at once, including layers
            inside nested scenes. One Undo reverts the whole change.</div>
          <label class="field">Media in use
            <select id="bulkMediaSource"></select>
          </label>
          <button class="btn primary block" id="bulkMediaPick" type="button">
            <svg class="i sm"><use href="#i-image"/></svg>
            <span>Choose new media from gallery</span>
          </button>
          <label class="btn block">
            <svg class="i sm"><use href="#i-upload"/></svg>
            <span>Upload new media and replace everywhere</span>
            <input accept="image/*,video/*" hidden id="bulkMediaUpload" type="file">
          </label>
          <div class="status-box" id="bulkMediaStatus">No bulk replacement yet.</div>
          <div class="card-head" style="margin-top:6px">
            <svg class="i"><use href="#i-type"/></svg>
            <h2>Project summary</h2>
            <button class="btn sm" id="bulkMediaRefresh" style="margin-left:auto" type="button">Refresh</button>
          </div>
          <div class="stack" id="projectSummary" style="gap:2px"></div>
        </div>
      </div>`;
    document.body.appendChild(dialogEl);

    sourceSelect = byId('bulkMediaSource');
    statusEl = byId('bulkMediaStatus');
    summaryEl = byId('projectSummary');
    pickButton = byId('bulkMediaPick');
    uploadInput = byId('bulkMediaUpload');

    byId('bulkMediaClose').addEventListener('click', () => dialogEl.close());
    pickButton.addEventListener('click', () => {
      const sourceName = selectedSource();
      if (!sourceName) return;
      log('[BULK-MEDIA] picker opened for source "' + sourceName + '"');
      live.openMediaPicker(sourceName, (chosenName) => {
        replaceEverywhere(chosenName)
          .catch((error) => log('[BULK-MEDIA] ' + error.message));
      }, 'Replace everywhere \u2014 ' + sourceName);
    });

    uploadInput.addEventListener('change', async () => {
      const file = uploadInput.files && uploadInput.files[0];
      uploadInput.value = '';
      if (!file) return;
      const before = (live.sampleEntries || []).length;
      await live.importMediaFiles([file]);
      const added = (live.sampleEntries || [])[live.sampleEntries.length - 1];
      if (!added || live.sampleEntries.length === before) {
        statusEl.textContent = 'That file could not be added to the gallery.';
        return;
      }
      log('[BULK-MEDIA] uploaded "' + added.name + '" for bulk replacement');
      await replaceEverywhere(added.name);
    });

    byId('bulkMediaRefresh').addEventListener('click', () => refresh('button'));
    sourceSelect.addEventListener('change', () => {
      log('[BULK-MEDIA] source selected: "' + selectedSource() + '"');
    });
    return true;
  }

  function injectLaunchers() {
    let done = true;
    const playbar = byId('mc-playbar');
    if (playbar && !byId('bulkMediaOpen')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'bulkMediaOpen';
      button.className = 'mc-playbar-btn';
      button.title = 'Replace media everywhere / project summary';
      button.setAttribute('aria-label', 'Replace media everywhere');
      const img = document.createElement('img');
      img.src = './icons/icon-006.svg';
      img.alt = 'Media';
      button.appendChild(img);
      button.addEventListener('click', openDialog);
      const meter = byId('mc-level-meter-view');
      if (meter) playbar.insertBefore(button, meter);
      else playbar.appendChild(button);
      log('[BULK-MEDIA] playbar button added');
    }
    if (!playbar) done = false;

    const dockTabs = document.querySelector('.mc-dock-tabs');
    if (dockTabs && !byId('bulkMediaDockTab')) {
      const tab = document.createElement('div');
      tab.id = 'bulkMediaDockTab';
      tab.className = 'mc-dock-tab';
      tab.title = 'Replace media everywhere / project summary';
      const img = document.createElement('img');
      img.src = './icons/icon-006.svg';
      img.alt = 'Media';
      const label = document.createElement('span');
      label.textContent = 'Media';
      tab.append(img, label);
      tab.addEventListener('click', openDialog);
      dockTabs.appendChild(tab);
      log('[BULK-MEDIA] dock Media tab added');
    }
    if (!dockTabs) done = false;
    return done;
  }

  function init() {
    if (!buildDialog()) return;
    refresh('init');
    // The mobile shell DOM is built after this module initializes, so
    // keep trying to add the launchers until both surfaces exist.
    if (!injectLaunchers()) {
      const observer = new MutationObserver(() => {
        if (injectLaunchers()) observer.disconnect();
      });
      observer.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => observer.disconnect(), 30000);
    }
    // Slot rows are re-rendered on project load, slot replace, and
    // undo/redo, which is exactly when usage and summary can change.
    const rows = byId('mediaRows');
    if (rows && typeof MutationObserver === 'function') {
      new MutationObserver(() => scheduleRefresh('slots-changed'))
        .observe(rows, { childList: true });
    }
    window.addEventListener('mc-scene-restored', () => scheduleRefresh('undo-redo'));
    log('[BULK-MEDIA] ready');
  }

  return { init, refresh, replaceEverywhere };
}
