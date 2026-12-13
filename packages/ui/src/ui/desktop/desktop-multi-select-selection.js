export function createSelection(S) {
  const live = S.live;
  const selectedIds = S.selectedIds;

  function ensureSelectionStyles() {
    const styleElement = document.getElementById("mc-mc-style") || document.getElementById("mc-feature-style");
    if (!styleElement || styleElement.textContent.includes("#mcMultiBar")) return;
    styleElement.textContent += `
#mcMultiBar{position:fixed;top:52px;left:50%;transform:translateX(-50%);z-index:902;display:flex;gap:8px;background:var(--panel);border:1px solid var(--line2);border-radius:12px;padding:8px 10px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
#mcMultiBar button{background:var(--card);border:1px solid var(--line2);color:var(--text);border-radius:8px;padding:7px 12px;font-size:13px;cursor:pointer}
#mcMultiBar button:hover{background:var(--card2)}
#mcMultiBar .primary{background:var(--accent)!important;color:#052E1B!important;border-color:transparent!important}
.tl-label.mc-multi{outline:2px solid var(--accent);border-radius:6px;background:rgba(47,191,113,.08)}
.tl-eye.mc-multi{color:var(--accent)}
.tl-block.mc-multi{outline:1px solid var(--accent);box-shadow:0 0 0 1px var(--accent)}
`;
  }

  function layerIdForElement(element) {
    const label = element.closest ? element.closest(".tl-label") : null;
    if (label && label.dataset) return label.dataset.key;
    return element.dataset ? element.dataset.key : undefined;
  }

  function buildSelectionBar() {
    const bar = document.createElement("div");
    bar.id = "mcMultiBar";
    const actions = [
      ["mcMGroup", "Group", "primary", () => S.groupSelectedLayers()],
      ["mcMDelete", "Delete", "", () => S.deleteSelectedLayers()],
      ["mcMClear", "Cancel", "", () => clearSelection()]
    ];
    for (const [id, label, className, handler] of actions) {
      const button = document.createElement("button");
      button.type = "button";
      button.id = id;
      button.textContent = label;
      if (className) button.className = className;
      button.addEventListener("click", handler);
      bar.appendChild(button);
    }
    document.body.appendChild(bar);
    return bar;
  }

  function refreshSelectionUi() {
    ensureSelectionStyles();
    const existingBar = document.getElementById("mcMultiBar");
    const showBar = selectedIds.size > 0 && !document.getElementById("mc-mobile-root");
    if (showBar && !existingBar) buildSelectionBar();
    if (!showBar && existingBar) existingBar.remove();

    document.body.classList.toggle("mc-in-multiselect", selectedIds.size > 0);
    document.querySelectorAll(".tl-label, .tl-block, .tl-eye").forEach(element => {
      const id = layerIdForElement(element);
      element.classList.toggle("mc-multi", Boolean(id && selectedIds.has(id)));
    });
    if (typeof window.mcOnMultiSelectChanged === "function") {
      window.mcOnMultiSelectChanged([...selectedIds]);
    }
  }

  function toggleSelection(id) {
    if (!id) return;
    if (selectedIds.has(id)) selectedIds.delete(id);
    else {
      selectedIds.add(id);
      const layer = live.resolveLayer ? live.resolveLayer(id) : null;
      if (layer && live.selectLayer) live.selectLayer(layer);
    }
    refreshSelectionUi();
  }

  function clearSelection() {
    selectedIds.clear();
    refreshSelectionUi();
  }

  function selectedIdList() {
    return [...selectedIds];
  }

  function resolveSelectedLayers() {
    return selectedIdList().map(id => live.resolveLayer(id)).filter(Boolean);
  }

  function layersForAlignment() {
    if (selectedIds.size) return resolveSelectedLayers();
    const current = live.currentLayer();
    return current ? [current] : [];
  }

  function finishSceneEdit(snapshot, options = {}) {
    S.pushUndo(snapshot);
    live.isDirty = true;
    if (options.clearSelection) selectedIds.clear();
    if (options.refreshSelection) refreshSelectionUi();
    if (options.timeline) live.renderTimeline();
    if (live.renderEngine) live.renderEngine.renderAt(live.playheadTimeMs);
    if (options.save) live.scheduleProjectSave();
  }

  return {
    ensureSelectionStyles,
    refreshSelectionUi,
    toggleSelection,
    clearSelection,
    selectedIdList,
    resolveSelectedLayers,
    layersForAlignment,
    finishSceneEdit
  };
}
