import { getActiveScene, groupStackRef } from '../../core/state/engine-runtime.js';

export function createGroupActions(S) {
  const live = S.live;

  function buildGroupObject(layers, meta, startMs, endMs) {
    return {
      id: `group_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      tag: "group",
      label: "Group",
      startMs: startMs,
      endMs: endMs,
      trimStartMs: 0,
      trimEndMs: endMs - startMs,
      transform: {
        location: { value: [meta.width / 2, meta.height / 2, 0], keyframes: [] },
        scale: { value: [1, 1], keyframes: [] },
        rotation: { value: [0], keyframes: [] },
        opacity: { value: [1], keyframes: [] }
      },
      scene: {
        title: "Group",
        width: meta.width,
        height: meta.height,
        outputWidth: meta.width,
        outputHeight: meta.height,
        backgroundColor: [0, 0, 0, 1],
        durationMs: endMs - startMs,
        fps: meta.fps,
        media: [],
        audio: [],
        bookmarks: [],
        layers: layers.map(layer => {
          const copy = live.copyLayer(layer);
          copy.startMs = Math.max(0, (copy.startMs || 0) - startMs);
          if (copy.endMs != null) copy.endMs = Math.max(0, copy.endMs - startMs);
          return copy;
        })
      },
      effects: []
    };
  }

  function applyGroupMode(group, mode) {
    if (mode === "mask") {
      group.mask = true;
      group.label = "Masking Group";
      const firstChild = group.scene && group.scene.layers && group.scene.layers[0];
      if (firstChild) {
        firstChild.mask = true;
        firstChild.maskType = "alpha";
      }
    } else if (mode === "exclude") {
      group.blendMode = "exclude";
      group.label = "Exclude Group";
    }
  }

  function groupSelectedLayers(mode) {
    if (!getActiveScene()) {
      S.clearSelection();
      return;
    }
    const layers = S.resolveSelectedLayers();
    if (!layers.length) {
      S.clearSelection();
      return;
    }
    const parents = new Set(layers.map(layer => S.findParentArray(layer)));
    if (parents.size > 1) {
      live.appendLogMessage("[GROUP] choose layers from the same place first");
      return;
    }
    const parentLayers = parents.values().next().value;
    if (!parentLayers) {
      S.clearSelection();
      return;
    }

    const meta = live.currentSceneDimensions();
    const snapshot = S.sceneSnapshot();
    const startMs = Math.min(...layers.map(layer => layer.startMs || 0));
    const endMs = Math.max(...layers.map(layer => layer.endMs != null ? layer.endMs : meta.durationMs));
    const group = buildGroupObject(layers, meta, startMs, endMs);
    applyGroupMode(group, mode);

    const insertionIndex = parentLayers.indexOf(layers[0]);
    for (const layer of layers) {
      const owner = S.findParentArray(layer);
      if (!owner) continue;
      const index = owner.indexOf(layer);
      if (index >= 0) owner.splice(index, 1);
    }
    if (insertionIndex >= 0) parentLayers.splice(insertionIndex, 0, group);
    else parentLayers.push(group);

    S.finishSceneEdit(snapshot, { clearSelection: true, refreshSelection: true, timeline: true });
    live.appendLogMessage(`[GROUP] ${layers.length} layers merged into "${group.label}"`);
    live.selectLayer(group);
  }

  function ungroupLayer(groupLayer) {
    const group = groupLayer || live.currentLayer();
    if (!group || !live.isGroupLayer(group)) {
      live.appendLogMessage("[GROUP] Choose a group layer first");
      return;
    }
    const parentLayers = S.findParentArray(group);
    if (!parentLayers) return;
    const groupIndex = parentLayers.indexOf(group);
    if (groupIndex < 0) return;

    const snapshot = S.sceneSnapshot();
    const children = (group.scene && group.scene.layers) || [];
    const groupStart = group.startMs || 0;
    const released = children.map(child => {
      const copy = live.copyLayer(child);
      copy.startMs = (copy.startMs || 0) + groupStart;
      if (copy.endMs != null) copy.endMs += groupStart;
      return copy;
    });
    parentLayers.splice(groupIndex, 1, ...released);

    S.finishSceneEdit(snapshot, { timeline: true });
    live.appendLogMessage(`[GROUP] Group dissolved into ${children.length} layer`);
    live.selectLayer(null);
  }

  function enterGroup(groupLayer) {
    const group = groupLayer || live.currentLayer();
    if (!group || !live.isGroupLayer(group)) return;
    live.enterGroupScene(group);
    if (typeof window.mcOnGroupStateChanged === "function") {
      window.mcOnGroupStateChanged(groupStackRef.value.length, live.sceneBreadcrumbText());
    }
  }

  function exitGroup() {
    if (!groupStackRef.value.length) return;
    live.exitGroupScene();
    if (typeof window.mcOnGroupStateChanged === "function") {
      window.mcOnGroupStateChanged(groupStackRef.value.length, live.sceneBreadcrumbText());
    }
  }

  function deleteSelectedLayers() {
    if (!getActiveScene()) {
      S.clearSelection();
      return;
    }
    const layers = S.resolveSelectedLayers();
    if (!layers.length) {
      S.clearSelection();
      return;
    }
    const snapshot = S.sceneSnapshot();
    for (const layer of layers) {
      const owner = S.findParentArray(layer);
      if (!owner) continue;
      const index = owner.indexOf(layer);
      if (index >= 0) owner.splice(index, 1);
    }
    S.finishSceneEdit(snapshot, { clearSelection: true, refreshSelection: true, timeline: true });
    live.appendLogMessage(`[EDIT] ${layers.length} layer deleted`);
  }

  return { groupSelectedLayers, ungroupLayer, enterGroup, exitGroup, deleteSelectedLayers };
}
