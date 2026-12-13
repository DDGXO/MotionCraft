import { node } from './move-transform-panel.js';

export function createMultiSelectBar(context) {
  const { internal, log, snapshot, drawGizmo } = context;

  const MULTI_ACTIONS = [
    {
      id: 'mcMGroup', title: 'Group into a regular group', label: 'Group',
      artwork: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1"/></svg>',
      run: () => combineSelection('group')
    },
    {
      id: 'mcMMask', title: 'Mask group (top layer cuts the layers below)', label: 'Mask',
      artwork: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6" stroke-dasharray="2 2"/></svg>',
      run: () => combineSelection('mask')
    },
    {
      id: 'mcMExclude', title: 'Exclude group', label: 'Exclude',
      artwork: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="12" height="12"/><rect x="9" y="9" width="12" height="12"/></svg>',
      run: () => combineSelection('exclude')
    },
    {
      id: 'mcMDelete', title: 'Delete selected layers', label: 'Delete', className: 'danger',
      artwork: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 0V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2"/></svg>',
      run: () => { if (typeof window.deleteSelectedLayers === 'function') window.deleteSelectedLayers(); }
    },
    {
      id: 'mcMClear', title: 'Cancel', className: 'ghost-cancel',
      artwork: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
      run: () => { if (typeof window.clearSelection === 'function') window.clearSelection(); }
    }
  ];

  function refreshMultiBar() {
    let bar = document.getElementById('mcMultiBar');
    if (!internal.selectedLayerIds || !internal.selectedLayerIds.size) {
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = node('div');
      bar.id = 'mcMultiBar';
      document.body.appendChild(bar);
    }

    const count = node('span', '', `${internal.selectedLayerIds.size} selected`);
    count.id = 'mcMultiCount';
    const buttons = MULTI_ACTIONS.map((action) => {
      const button = node('button', action.className || '');
      button.type = 'button';
      button.id = action.id;
      button.title = action.title;
      button.innerHTML = action.artwork;
      if (action.label) button.appendChild(node('span', '', action.label));
      button.addEventListener('click', action.run);
      return button;
    });
    bar.replaceChildren(count, ...buttons);
  }

  function combineSelection(kind) {
    if (!internal.activeScene || !internal.selectedLayerIds || !internal.selectedLayerIds.size) return;
    const layers = [...internal.selectedLayerIds]
      .map((id) => (typeof window.resolveLayer === 'function' ? window.resolveLayer(id) : null))
      .filter(Boolean);
    if (!layers.length) return;

    const meta = internal.currentSceneDimensions ? internal.currentSceneDimensions() : { width: 720, height: 1280, durationMs: 10000, fps: 30 };
    const parentOf = (layer) => (internal.findParentArray ? internal.findParentArray(layer) : null);
    const parents = new Set(layers.map(parentOf));
    if (parents.size > 1) {
      log('[GROUP] Choose layers from the same group level');
      return;
    }
    const parent = parents.values().next().value;
    if (!parent) return;

    const before = snapshot();
    const title = kind === 'mask' ? 'Mask Group' : kind === 'exclude' ? 'Exclude Group' : 'Group';
    const copies = layers.map((layer) => {
      try { return structuredClone(layer); } catch { return JSON.parse(JSON.stringify(layer)); }
    });
    if (kind === 'mask' && copies[0]) {
      copies[0].mask = true;
      copies[0].maskType = 'alpha';
    }
    const group = internal.createLayer({
      tag: 'composition',
      id: internal.shortLayerId(),
      label: title,
      startMs: 0,
      endMs: meta.durationMs,
      blendMode: kind === 'exclude' ? 'exclude' : 'normal',
      mask: kind === 'mask' ? true : undefined,
      maskType: kind === 'mask' ? 'alpha' : undefined,
      transform: internal.centeredTransform(Math.round(meta.width / 2), Math.round(meta.height / 2), 1),
      scene: {
        title,
        width: meta.width,
        height: meta.height,
        outputWidth: meta.width,
        outputHeight: meta.height,
        backgroundColor: [0, 0, 0, 1],
        durationMs: meta.durationMs,
        fps: meta.fps,
        media: [],
        audio: [],
        bookmarks: [],
        layers: copies,
      },
    });
    if (!group) return;

    for (const layer of layers) {
      const holder = parentOf(layer);
      if (holder) holder.splice(holder.indexOf(layer), 1);
    }
    parent.push(group);

    if (internal.pushUndo) internal.pushUndo(before);
    internal.isDirty = true;
    internal.selectedLayerIds.clear();
    log(`[GROUP] ${copies.length} layers merged into "${title}"`);
    refreshMultiBar();

    if (internal.refreshMediaKeepingGroup) {
      internal.refreshMediaKeepingGroup().then(() => {
        refreshMultiBar();
        drawGizmo();
      });
    }
  }

  return { refreshMultiBar };
}
