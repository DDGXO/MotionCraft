import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';

export function initRuntimeScenePrepare(ctx) {
  const renderGallery = (...args) => ctx.renderGallery(...args);
  const refreshSceneAudio = (...args) => ctx.refreshSceneAudio(...args);

  async function loadLibrary({ kind, heading, ids, loadOne, labelFor }) {
    if (kind !== 'fx' && !ids.length) return;
    runtime.startBusyTask(kind, heading);
    try {
      let done = 0;
      const loader = kind === 'fx'
        ? runtime.renderEngine.loadEffectLibrary
        : runtime.renderEngine.loadShapeLibrary;
      await loader.call(runtime.renderEngine, ids, async (id) => {
        const loaded = await loadOne(id);
        done += 1;
        runtime.updateBusyTask(kind, heading, `${done}/${ids.length} ${labelFor(id)}`);
        return loaded;
      });
    } finally {
      runtime.finishBusyTask(kind);
    }
  }

  async function step(name, timeoutMs, work, onTimeout) {
    const startedAt = Date.now();
    runtime.appendLogMessage(`[SCENE] step start: ${name}`);
    let timer = null;
    try {
      const result = await Promise.race([
        work(),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve('__timeout__'), timeoutMs);
        }),
      ]);
      if (result === '__timeout__') {
        runtime.appendLogMessage(
          `[SCENE] step timeout after ${timeoutMs}ms, continuing: ${name}`,
        );
        if (onTimeout) onTimeout();
      } else {
        runtime.appendLogMessage(`[SCENE] step done: ${name} (${Date.now() - startedAt}ms)`);
      }
      return result;
    } catch (error) {
      runtime.appendLogMessage(`[SCENE] step failed: ${name}: ${error.message}`);
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function prepareScene() {
    const scene = runtime.activeScene;
    runtime.appendLogMessage(`[SCENE] prepare start: "${scene.title}"`);
    runtime.collectSceneMediaEntries();
    await step('preload media', 30000, () => runtime.preloadSceneMedia(), () => runtime.finishBusyTask('media'));
    runtime.groupStack = [];
    runtime.expandedGroupKeys.clear();
    runtime.appendLogMessage(`[SCENE] "${scene.title}" ${scene.width}x${scene.height} ${(scene.durationMs / 1000).toFixed(2)}s @ ${scene.fps}fps`);
    runtime.loadBookmarksFromScene();
    runtime.appendLogMessage(`[SCENE] ${scene.layers.length} layer, ${scene.media.length} media, ${scene.audio.length} audio, ${scene.bookmarks.length} bookmark`);
    runtime.subtitleEl.textContent = `${scene.title} - ${scene.layers.length} layer - ${(scene.durationMs / 1000).toFixed(1)}s`;
    runtime.renderEngine.setScene(scene);
    runtime.renderEngine.setImages(runtime.buildImageMediaMap());

    const effectIds = [...runtime.collectEffectIds(scene, new Set())];
    runtime.appendLogMessage(`[SCENE] ${effectIds.length} unique effects used by this preset`);
    await step(`load ${effectIds.length} effects`, 60000, () => loadLibrary({
      kind: 'fx',
      heading: 'Preparing effect shader…',
      ids: effectIds,
      loadOne: (id) => runtime.fetchEffectDefinition(id),
      labelFor: (id) => String(id).split('.').pop(),
    }), () => runtime.finishBusyTask('fx'));

    let shapeIds = [...runtime.collectShapeIds(scene, new Set())];
    try {
      const shapeIndex = await (await fetch('./shape-index.json')).json();
      shapeIds = [...new Set([...Object.keys(shapeIndex), ...shapeIds])];
    } catch {}
    await step(`load ${shapeIds.length} shapes`, 60000, () => loadLibrary({
      kind: 'shape',
      heading: 'Preparing built-in shapes…',
      ids: shapeIds,
      loadOne: (id) => runtime.fetchShapeDefinition(id),
      labelFor: (id) => id,
    }), () => runtime.finishBusyTask('shape'));

    runtime.renderMediaSlots();
    runtime.renderAudioTrackRows();
    renderGallery();
    if (runtime.isSimpleMode) {
      runtime.setLandingVisible(false);
      runtime.selectedTextIndex = -1;
      runtime.renderTextSlots();
      const titleEl = document.getElementById('sTitle');
      if (titleEl) titleEl.textContent = scene.title || 'Preset';
    }

    runtime.selectedLayerKey = null;
    runtime.refreshTimelineLayout();
    refreshSceneAudio();
    runtime.cancelVideoWait();
    runtime.skipVideoWait = false;

    const blockers = runtime.listPendingVideoElements();
    if (blockers.length) runtime.waitForVideosReady(blockers);
    runtime.seekEl.max = String(Math.round(scene.durationMs));
    if (runtime.playheadTimeMs > scene.durationMs) runtime.playheadTimeMs = 0;
    runtime.seekEl.value = String(Math.round(runtime.playheadTimeMs));
    runtime.syncRangeFill(runtime.seekEl);
    runtime.isRenderLoopIdle = false;
    runtime.fitPreviewStage();
    const frameMs = Math.min(runtime.playheadTimeMs, scene.durationMs);
    await step('prepare first frame media', 20000, () => runtime.renderEngine.prepareMedia(frameMs));
    runtime.appendLogMessage(`[SCENE] render first frame at ${frameMs}ms`);
    runtime.renderEngine.renderAt(frameMs);
    runtime.appendLogMessage('[SCENE] first frame rendered');
    runtime.fitPreviewStage();
    runtime.resolutionLabelEl.textContent = `${runtime.renderEngine.workWidth}x${runtime.renderEngine.workHeight} (canvas ${runtime.viewCanvasEl.width}x${runtime.viewCanvasEl.height})`;
    runtime.sizeScaleEl.value = 'auto';
    runtime.isDirty = true;
    runtime.updatePlayheadPosition();
    if (typeof runtime.syncExportRange === 'function') runtime.syncExportRange();
  }
  return { prepareScene };
}
