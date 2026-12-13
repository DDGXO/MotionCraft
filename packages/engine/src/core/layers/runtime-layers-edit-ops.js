import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import { shiftLayerKeyframes, layerSourceMsAt } from '../geometry/geometry.js';

export function initRuntimeLayersEditOps() {
  function copyLayer(layer) {
    try {
      return structuredClone(layer);
    } catch {
      return JSON.parse(JSON.stringify(layer));
    }
  }

  function freshLayerId() {
    return 'layer_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function chosenLayers(fallbackLayer) {
    const selectedIds = runtime.selectedLayerIds.size ? runtime.selectedIdList() : [];
    if (selectedIds.length) {
      return selectedIds.map((id) => runtime.resolveLayer(id)).filter(Boolean);
    }
    return [fallbackLayer || runtime.currentLayer()].filter(Boolean);
  }

  function redrawTimeline() {
    runtime.renderTimeline();
    if (runtime.renderEngine) runtime.renderEngine.renderAt(runtime.playheadTimeMs);
  }

  function commitEdit(snapshot) {
    runtime.pushUndo(snapshot);
    runtime.isDirty = true;
  }

  function selectCreatedLayers(created, selectManyWhenEmpty) {
    if (created.length === 1) {
      runtime.selectLayer(created[0]);
    } else if (created.length > 1 || selectManyWhenEmpty) {
      runtime.selectedLayerIds.clear();
      created.forEach((layer) => runtime.selectedLayerIds.add(layer.id));
      runtime.refreshSelectionUi();
    }
  }

  function mediaTargetsFor(layer) {
    if (layer.tag === 'composition' && layer.scene && layer.scene.layers) {
      const firstMedia = layer.scene.layers.find(
        (child) => child.fillKind === 'media' || child.fillImageRef || child.fillVideoRef,
      );
      return firstMedia ? [firstMedia] : [layer];
    }
    return [layer];
  }

  function applyMediaToLayer(layer, mediaUri, objectUrl, videoFile) {
    layer.fillKind = 'media';
    if (videoFile) {
      layer.fillVideoRef = mediaUri;
      layer.fillImageRef = '';
    } else {
      layer.fillImageRef = mediaUri;
      layer.fillVideoRef = '';
    }
    layer.mediaUrl = objectUrl;
  }

  function replaceLayerMedia(layer, pickedFile) {
    if (!layer || !pickedFile) return Promise.resolve(false);

    const snapshot = runtime.sceneSnapshot ? runtime.sceneSnapshot() : null;
    const stamp = Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e5);
    const safeFileName = (pickedFile.name || 'media').replace(/[^a-zA-Z0-9._-]/g, '_');
    const storedName = stamp + '_' + safeFileName;
    const objectUrl = URL.createObjectURL(pickedFile);
    const mediaUri = 'motioncraft-media:user-' + stamp;
    const videoFile =
      /^video\//.test(pickedFile.type) || /\.(mp4|webm|ogv|mov|m4v)$/i.test(pickedFile.name);

    runtime.mediaByName.set(storedName, { name: storedName, src: objectUrl });
    if (!runtime.sampleEntries.some((entry) => entry.name === storedName)) {
      runtime.sampleEntries.push(runtime.mediaByName.get(storedName));
    }
    if (!runtime.sampleNames.includes(storedName)) {
      runtime.sampleNames.push(storedName);
    }
    runtime.mediaChoiceByUri.set(mediaUri, storedName);

    if (!runtime.activeScene.media) runtime.activeScene.media = [];
    runtime.activeScene.media.push({
      uri: mediaUri,
      type: pickedFile.type || (videoFile ? 'video/mp4' : 'image/png'),
      filename: storedName,
      title: pickedFile.name,
      duration: 0,
      width: 0,
      height: 0,
      orientation: 0,
    });

    mediaTargetsFor(layer).forEach((target) =>
      applyMediaToLayer(target, mediaUri, objectUrl, videoFile),
    );

    return runtime
      .waitMediaReady(storedName)
      .then(() => {
        runtime.renderEngine.setImages(runtime.buildImageMediaMap());
        runtime.isDirty = true;
        runtime.renderMediaSlots();
        runtime.renderGallery();
        if (snapshot && runtime.pushUndo) runtime.pushUndo(snapshot);
        runtime.appendLogMessage(
          '[REPLACE] Layer "' + (layer.label || layer.id) + '" replaced: ' + pickedFile.name,
        );
        runtime
          .uploadProjectFile(pickedFile, storedName)
          .then((uploaded) => {
            if (!uploaded) return;
            runtime.uploadedFiles = runtime.uploadedFiles.filter((entry) => entry.uri !== mediaUri);
            runtime.uploadedFiles.push({
              uri: mediaUri,
              name: storedName,
              file: uploaded.name,
              url: uploaded.url,
            });
            const registered = runtime.mediaByName.get(storedName);
            if (registered) registered.src = uploaded.url;
            runtime.renderEngine.setImages(runtime.buildImageMediaMap());
            runtime.scheduleProjectSave();
          })
          .catch(() => {});
        return true;
      })
      .catch((error) => {
        runtime.appendLogMessage('[REPLACE] ' + error.message);
        return false;
      });
  }

  function splitLayersAtPlayhead(layer) {
    const targets = chosenLayers(layer);
    if (!targets.length) {
      return runtime.appendLogMessage('[EDIT] split: choose a layer first');
    }

    const snapshot = runtime.sceneSnapshot();
    const playhead = runtime.playheadTimeMs;
    let splitCount = 0;
    let newestCopy = null;

    for (const target of targets) {
      const siblings = runtime.findParentArray(target);
      if (!siblings) continue;
      const startsAt = target.startMs || 0;
      const endsAt =
        target.endMs != null
          ? target.endMs
          : runtime.activeScene
            ? runtime.activeScene.durationMs
            : 0;
      if (playhead < startsAt + 1 || playhead > endsAt - 1) continue;

      const laterHalf = copyLayer(target);
      laterHalf.id = freshLayerId();
      laterHalf.startMs = playhead;
      target.endMs = playhead;

      const elapsedInside = playhead - startsAt;
      // Keyframe time is relative to the layer start, so the later
      // half shifts its keyframes back by the split offset to keep
      // them at the same timeline position.
      shiftLayerKeyframes(laterHalf, -elapsedInside / 1000);
      // Absolute shaping anchors shift with the later half so
      // freeze, reverse and speed curve mappings stay continuous
      // across the split.
      if (laterHalf.freezeTimeSec != null) {
        laterHalf.freezeTimeSec -= elapsedInside / 1000;
      }
      if (laterHalf.speedCurveOffsetMs != null) {
        laterHalf.speedCurveOffsetMs -= elapsedInside;
      }
      if (laterHalf.reverseSpanMs != null) {
        laterHalf.reverseSpanMs -= elapsedInside;
      }
      if (target.trimStartMs != null || target.trimEndMs != null || target.src || target.fillVideoRef) {
        // The split source position comes from the speed map
        // when present; both halves keep the same keyframes and
        // the later half anchors its mapping at that position.
        const mappedSourceMs = layerSourceMsAt(target, elapsedInside);
        const sourceAtSplit = mappedSourceMs != null
          ? mappedSourceMs
          : (target.trimStartMs || 0) + elapsedInside * (target.speed || 1);
        laterHalf.trimStartMs = sourceAtSplit;
        target.trimEndMs = sourceAtSplit;
      }

      const position = siblings.indexOf(target);
      if (position >= 0) {
        siblings.splice(position + 1, 0, laterHalf);
        splitCount += 1;
        newestCopy = laterHalf;
      }
    }

    if (!splitCount) {
      return runtime.appendLogMessage(
        '[EDIT] split: drag the playhead into the layer first',
      );
    }
    commitEdit(snapshot);
    runtime.appendLogMessage(
      '[EDIT] Split ' + splitCount + ' layer in ' + Math.round(runtime.playheadTimeMs) + ' ms',
    );
    redrawTimeline();
    if (newestCopy) runtime.selectLayer(newestCopy);
  }

  function duplicateLayers(layer) {
    const targets = chosenLayers(layer);
    if (!targets.length) return;

    const snapshot = runtime.sceneSnapshot();
    const created = [];
    targets.forEach((target) => {
      const siblings = runtime.findParentArray(target);
      if (!siblings) return;
      const copy = copyLayer(target);
      copy.id = freshLayerId();
      const position = siblings.indexOf(target);
      if (position >= 0) siblings.splice(position + 1, 0, copy);
      else siblings.push(copy);
      created.push(copy);
    });
    if (!created.length) return;

    commitEdit(snapshot);
    runtime.appendLogMessage(
      created.length === 1 ? 'Duplicated 1 layer' : `Duplicated ${created.length} layers`,
    );
    redrawTimeline();
    selectCreatedLayers(created, true);
    runtime.scheduleProjectSave();
    return created;
  }

  function copyLayersToClipboard(layers) {
    const targets = layers && layers.length ? layers : chosenLayers(null);
    if (!targets.length) return [];
    window.mcClipboardLayers = targets.map((layer) => copyLayer(layer));
    if (runtime.captureLayerStyle) runtime.captureLayerStyle(targets[0]);
    const count = window.mcClipboardLayers.length;
    runtime.appendLogMessage(
      count === 1 ? '1 layer copied to clipboard' : `${count} layers copied to clipboard`,
    );
    return window.mcClipboardLayers;
  }

  function pasteLayersFromClipboard() {
    const clipboard = window.mcClipboardLayers;
    if (!clipboard || !clipboard.length) return;
    const destination = (runtime.activeScene && runtime.activeScene.layers) || [];
    if (!destination) return;

    const snapshot = runtime.sceneSnapshot();
    const earliestStart = Math.min(...clipboard.map((layer) => layer.startMs || 0));
    const shift = runtime.playheadTimeMs - earliestStart;
    const created = clipboard.map((original) => {
      const copy = copyLayer(original);
      copy.id = freshLayerId();
      const originalEnd =
        copy.endMs != null
          ? copy.endMs
          : runtime.activeScene
            ? runtime.activeScene.durationMs
            : 0;
      const duration = originalEnd - (copy.startMs || 0);
      copy.startMs = Math.max(0, (copy.startMs || 0) + shift);
      copy.endMs = copy.startMs + Math.max(100, duration);
      destination.push(copy);
      return copy;
    });

    commitEdit(snapshot);
    redrawTimeline();
    selectCreatedLayers(created, false);
    runtime.appendLogMessage(
      created.length === 1 ? '1 layer pasted' : `${created.length} layers pasted`,
    );
    runtime.scheduleProjectSave();
    return created;
  }

  return {
    copyLayer,
    redrawTimeline,
    commitEdit,
    replaceLayerMedia,
    splitLayersAtPlayhead,
    duplicateLayers,
    copyLayersToClipboard,
    pasteLayersFromClipboard,
  };
}
