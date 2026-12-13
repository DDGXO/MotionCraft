import { sharedRuntimeState } from '../state/runtime-shared.js';
import {
  deleteBookmarkSet as deleteBookmarkSetState,
  mergeBookmarkSet as mergeBookmarkSetState,
  normalizeBookmarkPrevious,
  normalizeBookmarkSets,
  overwriteBookmarkSet as overwriteBookmarkSetState,
  renameBookmarkSet as renameBookmarkSetState,
  restoreBookmarkSet as restoreBookmarkSetState,
  restorePreviousBookmarks as restorePreviousBookmarksState,
  saveBookmarkSet as saveBookmarkSetState,
} from '../native/bookmark-sets.js';

export function initRuntimeAudioBookmarks(ctx) {
  const state = sharedRuntimeState;
  const collectKeyframeTimes = (...args) => ctx.collectKeyframeTimes(...args);
  const scrollPlayheadIntoView = (...args) => ctx.scrollPlayheadIntoView(...args);
  const pixelsPerMs = (...args) => ctx.pixelsPerMs(...args);

  function normalizeBookmarks() {
    ctx.bookmarksMs = [...new Set(ctx.bookmarksMs.map((value) => Math.round(Number(value) || 0)).filter((value) => value >= 0))]
      .sort((a, b) => a - b);
  }

  function loadBookmarksFromScene() {
    ctx.bookmarksMs = (state.activeScene && Array.isArray(state.activeScene.bookmarks) ? state.activeScene.bookmarks : []).slice();
    normalizeBookmarks();
    ensureBookmarkSetData();
    if (state.activeScene) state.activeScene.bookmarks = ctx.bookmarksMs.slice();
  }

  // Named bookmark sets and the previous state live on the scene, so
  // they travel with the native project document (timeline.bookmarkSets
  // and timeline.bookmarkPrevious) and with project undo snapshots.
  function ensureBookmarkSetData() {
    const scene = state.activeScene;
    if (!scene) return null;
    scene.bookmarkSets = normalizeBookmarkSets(scene.bookmarkSets);
    scene.bookmarkPrevious = normalizeBookmarkPrevious(scene.bookmarkPrevious);
    return scene;
  }

  function listBookmarkSets() {
    const scene = ensureBookmarkSetData();
    if (!scene) return { current: ctx.bookmarksMs.slice(), sets: [], previous: null };
    return {
      current: ctx.bookmarksMs.slice(),
      sets: scene.bookmarkSets.map((set) => ({ ...set, bookmarks: set.bookmarks.slice() })),
      previous: scene.bookmarkPrevious
        ? { ...scene.bookmarkPrevious, bookmarks: scene.bookmarkPrevious.bookmarks.slice() }
        : null,
    };
  }

  // Run one pure bookmark-set transition against the scene, wrapped in
  // a project undo snapshot, then sync markers, dirty state, and save.
  function runBookmarkSetOperation(operation, describe) {
    const scene = ensureBookmarkSetData();
    if (!scene) {
      state.appendLogMessage('[BOOKMARK] No active project for bookmark sets (0 bookmarks).');
      return { ok: false, error: 'No active project.', changed: false };
    }
    normalizeBookmarks();
    scene.bookmarks = ctx.bookmarksMs.slice();
    const snapshot = typeof state.sceneSnapshot === 'function' ? state.sceneSnapshot() : null;
    const result = operation(scene);
    if (!result.ok) {
      state.appendLogMessage('[BOOKMARK] ' + result.error + ' (' + ctx.bookmarksMs.length + ' bookmarks, '
        + scene.bookmarkSets.length + ' sets).');
      return result;
    }
    ctx.bookmarksMs = scene.bookmarks.slice();
    normalizeBookmarks();
    scene.bookmarks = ctx.bookmarksMs.slice();
    if (result.changed) {
      if (snapshot && typeof state.pushUndo === 'function') state.pushUndo(snapshot);
      state.isDirty = true;
      if (typeof state.scheduleProjectSave === 'function') state.scheduleProjectSave();
    }
    renderBookmarkMarkers();
    state.appendLogMessage('[BOOKMARK] ' + describe(result));
    return result;
  }

  function saveBookmarkSet(name) {
    return runBookmarkSetOperation(
      (scene) => saveBookmarkSetState(scene, name),
      (result) => 'Set "' + result.set.name + '" saved (' + result.bookmarkCount
        + ' bookmarks, ' + result.setCount + ' sets).',
    );
  }

  function overwriteBookmarkSet(idOrName) {
    return runBookmarkSetOperation(
      (scene) => overwriteBookmarkSetState(scene, idOrName),
      (result) => 'Set "' + result.set.name + '" overwritten (' + result.beforeCount
        + ' -> ' + result.bookmarkCount + ' bookmarks, ' + result.setCount + ' sets).',
    );
  }

  function restoreBookmarkSet(idOrName) {
    return runBookmarkSetOperation(
      (scene) => restoreBookmarkSetState(scene, idOrName),
      (result) => result.changed
        ? 'Set "' + result.set.name + '" restored (' + result.beforeCount + ' -> '
          + result.bookmarkCount + ' bookmarks, previous state kept with '
          + result.previousCount + ' bookmarks).'
        : 'Set "' + result.set.name + '" already matches the current bookmarks ('
          + result.bookmarkCount + ' bookmarks).',
    );
  }

  function mergeBookmarkSet(idOrName) {
    return runBookmarkSetOperation(
      (scene) => mergeBookmarkSetState(scene, idOrName),
      (result) => result.changed
        ? 'Set "' + result.set.name + '" merged (' + result.addedCount + ' added, '
          + result.beforeCount + ' -> ' + result.bookmarkCount
          + ' bookmarks, previous state kept with ' + result.previousCount + ' bookmarks).'
        : 'Set "' + result.set.name + '" merged with nothing new (' + result.bookmarkCount + ' bookmarks).',
    );
  }

  function deleteBookmarkSet(idOrName) {
    return runBookmarkSetOperation(
      (scene) => deleteBookmarkSetState(scene, idOrName),
      (result) => 'Set "' + result.set.name + '" deleted (' + result.bookmarkCount
        + ' bookmarks in set, ' + result.setCount + ' sets left, '
        + ctx.bookmarksMs.length + ' current bookmarks).',
    );
  }

  function renameBookmarkSet(idOrName, name) {
    return runBookmarkSetOperation(
      (scene) => renameBookmarkSetState(scene, idOrName, name),
      (result) => 'Set "' + result.beforeName + '" renamed to "' + result.set.name + '" ('
        + result.bookmarkCount + ' bookmarks, ' + result.setCount + ' sets).',
    );
  }

  function restorePreviousBookmarks() {
    return runBookmarkSetOperation(
      (scene) => restorePreviousBookmarksState(scene),
      (result) => 'Previous bookmark state restored (' + result.beforeCount + ' -> '
        + result.bookmarkCount + ' bookmarks, previous state now holds '
        + result.previousCount + ' bookmarks).',
    );
  }

  function formatBookmarkTime(ms) {
    const seconds = ms / 1000;
    const minutes = Math.floor(seconds / 60);
    if (!minutes) return seconds.toFixed(2) + "s";
    return minutes + ":" + String(Math.floor(seconds % 60)).padStart(2, "0") + "." + String(Math.round((seconds % 1) * 100)).padStart(2, "0");
  }

  function toggleBookmarkAtPlayhead() {
    if (!state.activeScene) return false;
    const roundedMs = Math.round(state.playheadTimeMs);
    const existingIndex = ctx.bookmarksMs.findIndex((value) => Math.abs(value - roundedMs) < 60);
    if (existingIndex >= 0) ctx.bookmarksMs.splice(existingIndex, 1);
    else ctx.bookmarksMs.push(roundedMs);
    normalizeBookmarks();
    if (state.activeScene) state.activeScene.bookmarks = ctx.bookmarksMs.slice();
    renderBookmarkMarkers();
    state.appendLogMessage(existingIndex >= 0
      ? "[BOOKMARK] Bookmark " + formatBookmarkTime(roundedMs) + " deleted (" + ctx.bookmarksMs.length + " remaining)."
      : "[BOOKMARK] Bookmark " + formatBookmarkTime(roundedMs) + " created (" + ctx.bookmarksMs.length + " total).");
    return true;
  }

  function navigationPoints(layer, includeStart) {
    const points = new Set([includeStart ? 0 : (state.activeScene.durationMs || 0)]);
    for (const bookmark of ctx.bookmarksMs) points.add(bookmark);
    const targetLayer = layer || (typeof state.currentLayer === "function" ? state.currentLayer() : null);
    if (targetLayer) {
      points.add(targetLayer.startMs || 0);
      if (targetLayer.endMs != null) points.add(targetLayer.endMs);
      const endMs = targetLayer.endMs != null ? targetLayer.endMs : state.activeScene.durationMs;
      for (const time of collectKeyframeTimes(targetLayer, targetLayer.startMs || 0, endMs)) points.add(time);
    } else if (state.activeScene.layers) {
      for (const sceneLayer of state.activeScene.layers) {
        points.add(sceneLayer.startMs || 0);
        if (sceneLayer.endMs != null) points.add(sceneLayer.endMs);
      }
    }
    return points;
  }

  function jumpPrevKeyframeOrBookmark(layer) {
    if (!state.activeScene) return false;
    const earlier = [...navigationPoints(layer, true)]
      .filter((point) => point < state.playheadTimeMs - 20)
      .sort((a, b) => b - a);
    state.seekTo(earlier.length ? earlier[0] : 0);
    scrollPlayheadIntoView();
    return true;
  }

  function jumpNextKeyframeOrBookmark(layer) {
    if (!state.activeScene) return false;
    const later = [...navigationPoints(layer, false)]
      .filter((point) => point > state.playheadTimeMs + 20)
      .sort((a, b) => a - b);
    state.seekTo(later.length ? later[0] : (state.activeScene.durationMs || 0));
    scrollPlayheadIntoView();
    return true;
  }

  function jumpKeyframeDirection(direction) {
    return direction > 0 ? jumpNextKeyframeOrBookmark() : jumpPrevKeyframeOrBookmark();
  }

  function renderBookmarkMarkers() {
    const ruler = document.getElementById("timeline-ruler");
    const tracksEl = document.getElementById("timeline-tracks");
    if (!ruler) return;
    ruler.querySelectorAll(".tl-bm-flag").forEach((el) => el.remove());
    if (tracksEl) tracksEl.querySelectorAll(".tl-bm-line").forEach((el) => el.remove());
    if (!state.activeScene) {
      ctx.bookmarkFlags = [];
      return;
    }
    const scale = pixelsPerMs();
    ctx.bookmarkFlags = [];
    for (const bookmarkMs of ctx.bookmarksMs) {
      const leftPx = ctx.labelWidthPx + Math.round(bookmarkMs * scale);
      const flag = document.createElement("button");
      flag.type = "button";
      flag.className = "tl-bm-flag";
      flag.style.left = leftPx + "px";
      flag.dataset.time = formatBookmarkTime(bookmarkMs);
      flag.dataset.ms = String(bookmarkMs);
      flag.title = "Go to " + formatBookmarkTime(bookmarkMs) + " - right-click to remove bookmark";
      flag.setAttribute("aria-label", flag.title);
      flag.addEventListener("click", (event) => {
        event.stopPropagation();
        state.seekTo(bookmarkMs);
        scrollPlayheadIntoView();
      });
      flag.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const index = ctx.bookmarksMs.indexOf(bookmarkMs);
        if (index >= 0) ctx.bookmarksMs.splice(index, 1);
        if (state.activeScene) state.activeScene.bookmarks = ctx.bookmarksMs.slice();
        renderBookmarkMarkers();
        state.appendLogMessage("[BOOKMARK] Bookmark " + formatBookmarkTime(bookmarkMs) + " deleted.");
      });
      ruler.appendChild(flag);
      ctx.bookmarkFlags.push(flag);

      if (tracksEl) {
        const line = document.createElement("div");
        line.className = "tl-bm-line";
        line.style.left = leftPx + "px";
        line.dataset.ms = String(bookmarkMs);
        tracksEl.appendChild(line);
      }
    }
    updateBookmarkActiveState();
    if (typeof window.mcOnBookmarksChanged === "function") {
      window.mcOnBookmarksChanged(ctx.bookmarksMs, state.playheadTimeMs);
    }
  }

  function updateBookmarkActiveState() {
    let hasNearBookmark = false;
    ctx.bookmarkFlags.forEach((flag, index) => {
      const bookmarkMs = ctx.bookmarksMs[index];
      const isActive = bookmarkMs !== undefined && Math.abs(bookmarkMs - state.playheadTimeMs) < 60;
      flag.classList.toggle("active", isActive);
      if (isActive) hasNearBookmark = true;
    });
    const tracksEl = document.getElementById("timeline-tracks");
    if (tracksEl) {
      tracksEl.querySelectorAll(".tl-bm-line").forEach((line) => {
        line.classList.toggle("active", Math.abs(Number(line.dataset.ms) - state.playheadTimeMs) < 60);
      });
    }
    if (typeof window.mcOnPlayheadBookmarkState === "function") {
      window.mcOnPlayheadBookmarkState(hasNearBookmark, state.playheadTimeMs);
    }
  }

  function renderWaveformSvgBars(layer, widthPx, heightPx) {
    const barSpacing = 4;
    const barWidth = 2.5;
    const count = Math.max(1, Math.floor(widthPx / barSpacing));
    const midY = heightPx / 2;
    const seedText = (layer.id || "") + (layer.label || "") + (layer.src || "");
    let hash = 0;
    for (let i = 0; i < seedText.length; i++) {
      hash = ((hash << 5) - hash) + seedText.charCodeAt(i);
      hash |= 0;
    }
    const bars = [];
    for (let i = 0; i < count; i++) {
      const x = i * barSpacing + 1;
      const progress = i / Math.max(1, count);
      let amplitude;
      if (layer.peaks && layer.peaks.length > 0) {
        const peakIndex = Math.floor(progress * layer.peaks.length);
        amplitude = Math.max(0.12, Math.min(1, layer.peaks[peakIndex] || 0.12));
      } else {
        const wave = Math.sin(progress * 18.0 + hash * 0.1) * 0.45
          + Math.cos(progress * 42.0 + hash * 0.05) * 0.35
          + Math.sin(progress * 90.0 + (i % 7)) * 0.2;
        const envelope = Math.sin(Math.min(1, Math.max(0, progress)) * Math.PI);
        amplitude = Math.min(1, Math.max(0.12, Math.abs(wave) * (0.4 + 0.6 * envelope)));
      }
      const barHeight = Math.max(3, Math.round(amplitude * (heightPx - 6)));
      const y = Math.round(midY - barHeight / 2);
      bars.push(`<rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="1.2" fill="#d5d5d5" opacity="0.85" />`);
    }
    return bars.join("");
  }

  function decodeAudioPeaks(layer, url) {
    if (!url || layer.peaks) return;
    try {
      if (!window.mcAudioContext) {
        const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
        if (AudioContextCtor) window.mcAudioContext = new AudioContextCtor();
      }
      const audioContext = window.mcAudioContext;
      if (!audioContext) return;
      fetch(url)
        .then((response) => response.arrayBuffer())
        .then((buffer) => audioContext.decodeAudioData(buffer))
        .then((audioBuffer) => {
          const samples = audioBuffer.getChannelData(0);
          const bucketCount = 120;
          const bucketSize = Math.floor(samples.length / bucketCount);
          const peaks = [];
          for (let i = 0; i < bucketCount; i++) {
            let sum = 0;
            for (let j = 0; j < bucketSize; j++) sum += Math.abs(samples[i * bucketSize + j]);
            peaks.push(Math.min(1, (sum / bucketSize) * 2.8));
          }
          layer.peaks = peaks;
          if (state.renderTimeline) state.renderTimeline();
        })
        .catch(() => {});
    } catch {}
  }

  let bookmarkSetsDialog = null;
  let bookmarkSetsEditingId = null;

  function closeBookmarkSetsDialog() {
    if (!bookmarkSetsDialog) return;
    bookmarkSetsDialog.remove();
    bookmarkSetsDialog = null;
    bookmarkSetsEditingId = null;
    document.removeEventListener('keydown', onBookmarkSetsDialogKeydown, true);
  }

  function onBookmarkSetsDialogKeydown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeBookmarkSetsDialog();
    }
  }

  function bookmarkTimesPreview(bookmarks) {
    if (!bookmarks.length) return 'no bookmarks';
    const shown = bookmarks.slice(0, 8).map(formatBookmarkTime).join(', ');
    return bookmarks.length > 8 ? shown + ', +' + (bookmarks.length - 8) + ' more' : shown;
  }

  function renderBookmarkSetsDialog(statusText) {
    if (!bookmarkSetsDialog) return;
    const nameInput = bookmarkSetsDialog.querySelector('#mc-bm-set-name');
    const typedName = nameInput ? nameInput.value : '';
    const renameInput = bookmarkSetsDialog.querySelector('.mc-bm-rename-input');
    const typedRename = renameInput ? renameInput.value : null;
    const { current, sets, previous } = listBookmarkSets();

    const currentEl = bookmarkSetsDialog.querySelector('#mc-bm-sets-current');
    currentEl.textContent = 'Current: ' + current.length + ' bookmark' + (current.length === 1 ? '' : 's')
      + (current.length ? ' (' + bookmarkTimesPreview(current) + ')' : '');
    if (nameInput) nameInput.value = typedName;

    const previousBtn = bookmarkSetsDialog.querySelector('#mc-bm-previous-restore');
    previousBtn.disabled = !previous;
    previousBtn.textContent = previous
      ? 'Restore previous (' + previous.bookmarks.length + ' bookmarks)'
      : 'Restore previous (none)';

    const listEl = bookmarkSetsDialog.querySelector('#mc-bm-set-list');
    listEl.textContent = '';
    if (!sets.length) {
      const empty = document.createElement('div');
      empty.className = 'mc-bm-sets-empty';
      empty.textContent = 'No bookmark sets yet. Name the current bookmarks above and save them as a set.';
      listEl.appendChild(empty);
    }
    for (const set of sets) {
      const row = document.createElement('div');
      row.className = 'mc-bm-set-row';
      row.dataset.setId = set.id;

      const main = document.createElement('div');
      main.className = 'mc-bm-set-main';
      if (bookmarkSetsEditingId === set.id) {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'mc-bm-rename-input';
        input.value = typedRename != null ? typedRename : set.name;
        input.setAttribute('aria-label', 'New set name');
        main.appendChild(input);
      } else {
        const nameEl = document.createElement('span');
        nameEl.className = 'mc-bm-set-name';
        nameEl.textContent = set.name;
        main.appendChild(nameEl);
      }
      const meta = document.createElement('span');
      meta.className = 'mc-bm-set-meta';
      meta.textContent = set.bookmarks.length + ' bookmark' + (set.bookmarks.length === 1 ? '' : 's')
        + ' - ' + bookmarkTimesPreview(set.bookmarks);
      meta.title = set.bookmarks.map(formatBookmarkTime).join(', ');
      main.appendChild(meta);
      row.appendChild(main);

      const actions = document.createElement('div');
      actions.className = 'mc-bm-set-actions';
      const buttons = bookmarkSetsEditingId === set.id
        ? [['rename-save', 'Save name'], ['rename-cancel', 'Cancel']]
        : [['restore', 'Restore'], ['merge', 'Merge'], ['overwrite', 'Overwrite'],
          ['rename', 'Rename'], ['delete', 'Delete']];
      for (const [action, label] of buttons) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn sm' + (action === 'delete' ? ' mc-bm-danger' : '');
        button.dataset.action = action;
        button.dataset.setId = set.id;
        button.textContent = label;
        actions.appendChild(button);
      }
      row.appendChild(actions);
      listEl.appendChild(row);
    }

    if (statusText != null) {
      bookmarkSetsDialog.querySelector('#mc-bm-sets-status').textContent = statusText;
    }
  }

  function openBookmarkSetsDialog() {
    if (typeof document === 'undefined') return false;
    if (bookmarkSetsDialog) {
      renderBookmarkSetsDialog();
      return true;
    }
    const overlay = document.createElement('div');
    overlay.id = 'mc-bm-sets-overlay';
    overlay.className = 'mc-bm-sets-overlay';
    overlay.innerHTML = `
      <div class="mc-bm-sets-dialog" role="dialog" aria-modal="true" aria-label="Bookmark sets">
        <div class="mc-bm-sets-head">
          <h2>Bookmark sets</h2>
          <button type="button" class="btn sm" id="mc-bm-sets-close">Close</button>
        </div>
        <div class="mc-bm-sets-current" id="mc-bm-sets-current"></div>
        <div class="mc-bm-sets-save-row">
          <input type="text" id="mc-bm-set-name" placeholder="Set name" aria-label="Set name">
          <button type="button" class="btn sm" id="mc-bm-set-save">Save set</button>
          <button type="button" class="btn sm" id="mc-bm-previous-restore">Restore previous (none)</button>
        </div>
        <div class="mc-bm-set-list" id="mc-bm-set-list"></div>
        <div class="mc-bm-sets-status" id="mc-bm-sets-status"></div>
      </div>`;
    document.body.appendChild(overlay);
    bookmarkSetsDialog = overlay;

    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) closeBookmarkSetsDialog();
    });
    overlay.querySelector('#mc-bm-sets-close').addEventListener('click', closeBookmarkSetsDialog);
    document.addEventListener('keydown', onBookmarkSetsDialogKeydown, true);

    const saveFromInput = () => {
      const input = overlay.querySelector('#mc-bm-set-name');
      const result = saveBookmarkSet(input.value);
      if (result.ok) input.value = '';
      renderBookmarkSetsDialog(result.ok
        ? 'Saved set "' + result.set.name + '" with ' + result.bookmarkCount + ' bookmarks.'
        : result.error);
    };
    overlay.querySelector('#mc-bm-set-save').addEventListener('click', saveFromInput);
    overlay.querySelector('#mc-bm-set-name').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') saveFromInput();
    });
    overlay.querySelector('#mc-bm-previous-restore').addEventListener('click', () => {
      const result = restorePreviousBookmarks();
      renderBookmarkSetsDialog(result.ok
        ? 'Previous state restored: ' + result.bookmarkCount + ' bookmarks now.'
        : result.error);
    });

    overlay.querySelector('#mc-bm-set-list').addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target.classList.contains('mc-bm-rename-input')) {
        overlay.querySelector('button[data-action="rename-save"]')?.click();
      }
    });
    overlay.querySelector('#mc-bm-set-list').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action]');
      if (!button) return;
      const setId = button.dataset.setId;
      const action = button.dataset.action;
      if (action === 'rename') {
        bookmarkSetsEditingId = setId;
        renderBookmarkSetsDialog('');
        overlay.querySelector('.mc-bm-rename-input')?.focus();
        overlay.querySelector('.mc-bm-rename-input')?.select();
        return;
      }
      if (action === 'rename-cancel') {
        bookmarkSetsEditingId = null;
        renderBookmarkSetsDialog('');
        return;
      }
      if (action === 'rename-save') {
        const input = overlay.querySelector('.mc-bm-rename-input');
        const result = renameBookmarkSet(setId, input ? input.value : '');
        if (result.ok) bookmarkSetsEditingId = null;
        renderBookmarkSetsDialog(result.ok
          ? 'Renamed to "' + result.set.name + '" (' + result.bookmarkCount + ' bookmarks).'
          : result.error);
        return;
      }
      const operations = {
        restore: () => restoreBookmarkSet(setId),
        merge: () => mergeBookmarkSet(setId),
        overwrite: () => overwriteBookmarkSet(setId),
        delete: () => deleteBookmarkSet(setId),
      };
      const result = operations[action] ? operations[action]() : null;
      if (!result) return;
      const statusByAction = {
        restore: result.changed
          ? 'Restored "' + result.set.name + '": ' + result.bookmarkCount + ' bookmarks now.'
          : '"' + result.set.name + '" already matches (' + result.bookmarkCount + ' bookmarks).',
        merge: 'Merged "' + result.set.name + '": ' + result.addedCount + ' added, '
          + result.bookmarkCount + ' bookmarks now.',
        overwrite: 'Overwrote "' + result.set.name + '" with ' + result.bookmarkCount + ' bookmarks.',
        delete: 'Deleted "' + result.set.name + '" (' + result.setCount + ' sets left).',
      };
      renderBookmarkSetsDialog(result.ok ? statusByAction[action] : result.error);
    });

    renderBookmarkSetsDialog('');
    overlay.querySelector('#mc-bm-set-name').focus();
    const { sets, current } = listBookmarkSets();
    state.appendLogMessage('[BOOKMARK] Bookmark sets opened (' + current.length
      + ' current bookmarks, ' + sets.length + ' sets).');
    return true;
  }

  // Project undo/redo replaces the scene contents; reload the marker
  // list (and any open dialog) from the restored scene.
  if (typeof window !== 'undefined' && !ctx.bookmarkSetsListenerBound) {
    ctx.bookmarkSetsListenerBound = true;
    window.addEventListener('mc-scene-restored', () => {
      loadBookmarksFromScene();
      renderBookmarkMarkers();
      renderBookmarkSetsDialog();
    });
  }

  return {
    normalizeBookmarks,
    loadBookmarksFromScene,
    listBookmarkSets,
    saveBookmarkSet,
    overwriteBookmarkSet,
    restoreBookmarkSet,
    mergeBookmarkSet,
    deleteBookmarkSet,
    renameBookmarkSet,
    restorePreviousBookmarks,
    openBookmarkSetsDialog,
    closeBookmarkSetsDialog,
    toggleBookmarkAtPlayhead,
    jumpPrevKeyframeOrBookmark,
    jumpNextKeyframeOrBookmark,
    jumpKeyframeDirection,
    renderBookmarkMarkers,
    updateBookmarkActiveState,
    renderWaveformSvgBars,
    decodeAudioPeaks,
  };
}
