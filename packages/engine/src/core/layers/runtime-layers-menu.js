import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import { SHAPE_TITLES as shapeLabels } from '../../catalog/shapes/shapes-catalog.js';
import { projectFileAccept } from '../native/addon-import-client.js';

export function initRuntimeLayersMenu(ctx) {
  const replaceLayerMedia = (...args) => ctx.replaceLayerMedia(...args);
  const splitLayersAtPlayhead = (...args) => ctx.splitLayersAtPlayhead(...args);
  const duplicateLayers = (...args) => ctx.duplicateLayers(...args);
  const removeLayer = (...args) => ctx.removeLayer(...args);
  const walkSceneTree = (...args) => ctx.walkSceneTree(...args);
  const refreshMediaKeepingGroup = (...args) => ctx.refreshMediaKeepingGroup(...args);
  const commitEdit = (...args) => ctx.commitEdit(...args);
  const addShapeLayer = (...args) => ctx.addShapeLayer(...args);
  const addTextLayer = (...args) => ctx.addTextLayer(...args);
  const addMediaFileLayer = (...args) => ctx.addMediaFileLayer(...args);
  const addAudioFileLayer = (...args) => ctx.addAudioFileLayer(...args);
  const addCameraLayer = (...args) => ctx.addCameraLayer(...args);
  const addNullLayer = (...args) => ctx.addNullLayer(...args);
  const addObject3dLayer = (...args) => ctx.addObject3dLayer(...args);
  const addLightLayer = (...args) => ctx.addLightLayer(...args);
  const addModelFileLayer = (...args) => ctx.addModelFileLayer(...args);
  const addGroupLayer = (...args) => ctx.addGroupLayer(...args);
  const addElementFileLayer = (...args) => ctx.addElementFileLayer(...args);

  function closeLayerMenu() {
    if (ctx.layerMenu.element) {
      ctx.layerMenu.element.remove();
      ctx.layerMenu.element = null;
    }
    ctx.layerMenu.layer = null;
  }

  function ensureMediaPicker(layer) {
    if (ctx.layerMenu.filePicker) return ctx.layerMenu.filePicker;
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/*,video/*';
    picker.classList.add('tl-ctx-input');
    picker.style.display = 'none';
    picker.addEventListener('change', () => {
      const picked = picker.files && picker.files[0];
      if (picked) replaceLayerMedia(layer, picked).then(() => (picker.value = ''));
    });
    document.body.appendChild(picker);
    ctx.layerMenu.filePicker = picker;
    return picker;
  }

  function openMoveToGroupDialog(layer) {
    const groups = [];
    walkSceneTree(runtime.activeScene, (scene) => {
      (scene.layers || []).forEach((candidate) => {
        if (candidate.tag === 'composition') groups.push(candidate);
      });
    });
    if (!groups.length) {
      return runtime.appendLogMessage('[GROUP] no group to add to yet');
    }

    const backdrop = document.createElement('div');
    backdrop.id = 'mc-move-group-back';
    backdrop.style.cssText =
      'position:fixed;inset:0;z-index:100006;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:14px';
    backdrop.innerHTML =
      '<div class="mc-dialog" style="max-width:320px;width:100%"><h2>Move to Group</h2><label class="field">Choose group<select id="mc-move-grp"></select></label><div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px"><button class="btn" type="button" id="mc-move-cancel">Cancel</button><button class="btn primary" type="button" id="mc-move-ok">Move</button></div></div>';
    document.body.appendChild(backdrop);

    const groupSelect = backdrop.querySelector('#mc-move-grp');
    groups.forEach((group, index) => {
      const option = document.createElement('option');
      option.value = group.id || String(index);
      option.textContent = group.label || group.id || 'Group ' + (index + 1);
      groupSelect.appendChild(option);
    });
    backdrop.querySelector('#mc-move-cancel').addEventListener('click', () => backdrop.remove());
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) backdrop.remove();
    });
    backdrop.querySelector('#mc-move-ok').addEventListener('click', () => {
      const chosenId = groupSelect.value;
      const group =
        groups.find((candidate) => candidate.id === chosenId) ||
        groups[Number(chosenId)] ||
        groups[0];
      if (!group || !group.scene || !Array.isArray(group.scene.layers)) {
        backdrop.remove();
        return;
      }
      const snapshot = runtime.sceneSnapshot();
      const previousSiblings = runtime.findParentArray(layer);
      if (previousSiblings) {
        const position = previousSiblings.indexOf(layer);
        if (position >= 0) previousSiblings.splice(position, 1);
      }
      group.scene.layers.push(layer);
      commitEdit(snapshot);
      backdrop.remove();
      runtime.appendLogMessage('[GROUP] ' + (layer.label || layer.id) + ' moved into the group');
      refreshMediaKeepingGroup().then(() => {
        if (runtime.renderEngine) runtime.renderEngine.renderAt(runtime.playheadTimeMs);
      });
    });
  }

  function openLayerMenu(layer, clientX, clientY) {
    closeLayerMenu();
    ctx.layerMenu.layer = layer;

    const menu = document.createElement('div');
    menu.className = 'tl-ctx';
    menu.style.left = Math.max(4, Math.min(clientX, innerWidth - 220)) + 'px';
    menu.style.top = Math.max(4, Math.min(clientY, innerHeight - 220)) + 'px';

    const addMenuItem = (label, action) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => {
        closeLayerMenu();
        try {
          action();
        } catch (error) {
          runtime.appendLogMessage('[EDIT] ' + error.message);
        }
      });
      menu.appendChild(button);
    };

    if (layer.fillKind === 'media') {
      addMenuItem('Replace photo/video…', () => {
        const picker = ensureMediaPicker(layer);
        ctx.layerMenu.layer = layer;
        picker.click();
      });
    }
    addMenuItem('Split in playhead', () => splitLayersAtPlayhead(layer));
    addMenuItem('Duplikat layer', () => duplicateLayers(layer));
    addMenuItem('Delete layer', () => removeLayer(layer));
    if (runtime.isGroupLayer(layer)) {
      addMenuItem('Open group', () => runtime.enterGroupScene(layer));
    }
    if (runtime.groupStack.length) {
      addMenuItem('Back to parent group', () => runtime.exitGroupScene());
    }
    if (!runtime.isGroupLayer(layer) && !runtime.groupStack.length) {
      addMenuItem('Move to group…', () => openMoveToGroupDialog(layer));
    }

    document.body.appendChild(menu);
    ctx.layerMenu.element = menu;
    setTimeout(() => {
      const dismissFromOutside = (event) => {
        if (event && event.target && ctx.layerMenu.element && ctx.layerMenu.element.contains(event.target)) {
          return;
        }
        closeLayerMenu();
        window.removeEventListener('pointerdown', dismissFromOutside);
        window.removeEventListener('scroll', dismissFromOutside, true);
        window.removeEventListener('contextmenu', dismissFromOutside);
      };
      window.addEventListener('pointerdown', dismissFromOutside);
      window.addEventListener('scroll', dismissFromOutside, true);
      window.addEventListener('contextmenu', dismissFromOutside);
    }, 0);
  }

  function installTimelineStyles() {
    if (document.getElementById('mc-feature-style')) return;
    const styleElement = document.createElement('style');
    styleElement.id = 'mc-feature-style';
    styleElement.textContent = `
.tl-track.tl-drop { outline: 2px dashed var(--accent); outline-offset: -2px; border-radius: 8px; box-shadow: inset 0 0 0 999px rgba(31,200,238,.08); }
.tl-ctx { position: fixed; z-index: 9999; background: var(--card); border: 1px solid var(--line2); border-radius: 10px; padding: 4px; box-shadow: 0 8px 24px rgba(0,0,0,.5); min-width: 200px; }
.tl-ctx button { display: block; width: 100%; text-align: left; background: none; border: 0; color: var(--text); padding: 8px 10px; border-radius: 6px; cursor: pointer; font-size: 13px; }
.tl-ctx button:hover { background: var(--card2); color: var(--accent); }
.tl-edge { position: absolute; top: 0; bottom: 0; width: 9px; cursor: col-resize; touch-action: none; z-index: 3; }
.tl-edge-l { left: 0; }
.tl-edge-r { right: 0; }
.tl-edge:hover, .tl-edge:active { background: rgba(31,200,238,.4); }
.tl-track.tl-reorder { outline: 2px dashed var(--accent); outline-offset: -2px; opacity: .92; box-shadow: 0 6px 18px rgba(0,0,0,.45); }
.tl-block { cursor: move; touch-action: none; }
.tl-label { cursor: grab; touch-action: none; }
.tl-label:active { cursor: grabbing; }`;
    document.head.appendChild(styleElement);
  }

  function installDialogStyles() {
    const styleElement = document.getElementById('mc-feature-style');
    if (!styleElement) return;
    styleElement.textContent += `
#mc-landing { position: fixed; inset: 0; z-index: 100000; background: linear-gradient(160deg,#090a0e,#121524 60%,#0b1418); display: flex; align-items: center; justify-content: center; }
.mc-card { text-align: center; padding: 36px; max-width: 420px; }
.mc-logo { font-size: 2.1rem; font-weight: 700; letter-spacing: .5px; background: linear-gradient(90deg,#2FBF71,#2FBF71); -webkit-background-clip: text; background-clip: text; color: transparent; }
.mc-sub { color: var(--muted); margin: 10px 0 26px; font-size: .9rem; }
.mc-btn { display: block; width: 100%; padding: 13px; border: 0; border-radius: 12px; font-weight: 700; font-size: 1rem; cursor: pointer; }
.mc-btn.primary { background: var(--accent); color: var(--accent-ink); }
#mc-dialog-back { position: fixed; inset: 0; z-index: 100001; background: rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; padding: 16px; }
.mc-dialog { width: 100%; max-width: 460px; max-height: 88vh; overflow: auto; background: var(--panel); border: 1px solid var(--line2); border-radius: 16px; padding: 18px; }
.mc-dialog h2 { font-size: 1.05rem; margin-bottom: 14px; }
.mc-field { margin-bottom: 14px; }
.mc-field > label { display: block; font-size: .78rem; color: var(--muted); margin-bottom: 6px; }
.mc-row { display: flex; gap: 6px; align-items: center; }
.mc-row input[type="text"], .mc-row input[type="number"] { flex: 1; min-width: 0; background: var(--card); border: 1px solid var(--line2); border-radius: 9px; color: var(--text); padding: 9px 10px; }
.mc-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.mc-chip { padding: 7px 11px; border-radius: 9px; border: 1px solid var(--line2); background: var(--card); color: var(--text); font-size: .78rem; cursor: pointer; }
.mc-chip.on { background: var(--accent); color: var(--accent-ink); border-color: transparent; font-weight: 700; }
.mc-sw { width: 34px; height: 34px; border-radius: 9px; border: 2px solid var(--line2); cursor: pointer; padding: 0; }
.mc-sw.on { border-color: #fff; outline: 2px solid var(--accent); }
.iconbtn { border: 1px solid var(--line2); background: var(--card); color: var(--text); border-radius: 9px; width: 36px; height: 36px; cursor: pointer; flex: none; }
.iconbtn.on { background: var(--accent); color: var(--accent-ink); border-color: transparent; }
.mc-sizeinfo { font-size: .8rem; color: var(--muted); margin-top: 8px; }
.mc-sizeinfo b { color: var(--text); }
#mc-add-menu { position: fixed; z-index: 9999; background: var(--panel); border: 1px solid var(--line2); border-radius: 14px; box-shadow: 0 12px 34px rgba(0,0,0,.5); padding: 10px; width: 330px; max-height: 72vh; overflow: auto; }
#mc-add-menu h4 { font-size: .7rem; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin: 10px 2px 6px; }
.mc-shapes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.mc-shapes button { padding: 8px 3px; font-size: .68rem; }
.mc-items { display: flex; flex-direction: column; gap: 6px; }
.mc-items button { text-align: left; padding: 9px 10px; }
.mc-recent { margin-top: 22px; text-align: left; max-height: 32vh; overflow: auto; }
.mc-recent h4 { font-size: .72rem; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin: 0 0 8px; }
.mc-recent button { width: 100%; text-align: left; margin-bottom: 6px; }`;
  }

  function installTimelineWheelZoom() {
    const timelineWrap = document.getElementById('timeline-wrap');
    if (!timelineWrap || timelineWrap.zoomWheelInstalled) return;
    timelineWrap.zoomWheelInstalled = true;
    timelineWrap.addEventListener(
      'wheel',
      (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        runtime.setTimelineZoom(runtime.timelineZoomLevel * (event.deltaY < 0 ? 1.25 : 0.8), true);
      },
      { passive: false },
    );
  }

  function closeAddMenu() {
    if (ctx.addMenu.element) {
      ctx.addMenu.element.remove();
      ctx.addMenu.element = null;
    }
  }

  function openFilePicker(kind, accept, onPicked) {
    let picker = document.querySelector('input.mc-' + kind);
    if (!picker) {
      picker = document.createElement('input');
      picker.type = 'file';
      picker.accept = accept;
      picker.className = 'mc-' + kind;
      picker.style.display = 'none';
      document.body.appendChild(picker);
      picker.addEventListener('change', () => {
        const picked = picker.files && picker.files[0];
        picker.value = '';
        if (picked) onPicked(picked);
      });
    }
    picker.accept = accept;
    picker.click();
  }

  function openAddMenu(anchorButton) {
    closeAddMenu();
    const menu = document.createElement('div');
    menu.id = 'mc-add-menu';
    menu.innerHTML = '<h4>Shape</h4><div class="mc-shapes"></div><h4>Layer</h4><div class="mc-items"></div>';

    const shapeGrid = menu.querySelector('.mc-shapes');
    Object.keys(shapeLabels).forEach((shapeKey) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn sm';
      button.textContent = shapeLabels[shapeKey];
      button.addEventListener('click', () => {
        closeAddMenu();
        addShapeLayer(shapeKey);
      });
      shapeGrid.appendChild(button);
    });

    const itemList = menu.querySelector('.mc-items');
    const entries = [
      ['Text', () => addTextLayer()],
      ['Media (Image / Video)', () => openFilePicker('media', 'image/*,video/*', (file) => addMediaFileLayer(file))],
      ['Audio / Music', () => openFilePicker('audio', 'audio/*', (file) => addAudioFileLayer(file))],
      ['Camera', () => addCameraLayer()],
      ['Null Object', () => addNullLayer()],
      ['3D Box (experimental)', () => addObject3dLayer('box')],
      ['3D Sphere (experimental)', () => addObject3dLayer('sphere')],
      ['3D Plane (experimental)', () => addObject3dLayer('plane')],
      ['3D Model GLB (experimental)', () => openFilePicker('model3d', '.glb,model/gltf-binary', (file) => addModelFileLayer(file))],
      ['Light (experimental)', () => addLightLayer('point')],
      ['Directional Light (experimental)', () => addLightLayer('directional')],
      ['Empty Group', () => addGroupLayer()],
      ['Composition / Project', async () => openFilePicker('elem', await projectFileAccept().catch(() => '.json,application/json'), (file) => addElementFileLayer(file))],
    ];
    entries.forEach(([label, action]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn sm';
      button.textContent = label;
      button.addEventListener('click', () => {
        closeAddMenu();
        action();
      });
      itemList.appendChild(button);
    });

    document.body.appendChild(menu);
    const anchorRect = anchorButton.getBoundingClientRect();
    menu.style.left = Math.max(4, Math.min(anchorRect.left, innerWidth - 344)) + 'px';
    menu.style.top = Math.max(4, Math.min(anchorRect.bottom + 6, innerHeight - 430)) + 'px';
    ctx.addMenu.element = menu;
    setTimeout(() => {
      const dismissFromOutside = (event) => {
        if (event && event.target && menu.contains(event.target)) return;
        closeAddMenu();
        window.removeEventListener('pointerdown', dismissFromOutside);
      };
      window.addEventListener('pointerdown', dismissFromOutside);
    }, 0);
  }

  installTimelineStyles();
  installDialogStyles();
  installTimelineWheelZoom();

  window.initializeAddButton = function initializeAddButton() {
    const toolbar = document.querySelector('#pane-layer .tl-toolbar');
    if (!toolbar || document.getElementById('mc-add')) return;
    const button = document.createElement('button');
    button.id = 'mc-add';
    button.type = 'button';
    button.className = 'btn sm';
    button.textContent = '＋ Add';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      openAddMenu(button);
    });
    const countLabel = toolbar.querySelector('#layers-count');
    if (countLabel && countLabel.parentNode) {
      countLabel.parentNode.insertBefore(button, countLabel.nextSibling);
    } else {
      toolbar.insertBefore(button, toolbar.firstChild);
    }
  };

  return {
    openLayerMenu,
  };
}
