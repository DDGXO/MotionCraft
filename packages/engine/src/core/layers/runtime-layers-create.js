import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import {
  createRuntimeLayer,
  createRuntimeScene,
  parseNativeProjectText,
  sceneFromProjectText,
} from '../native/native-project.js';
import {
  looksLikeExternalXml,
  translateExternalProjectText,
} from '../native/addon-import-client.js';
import { SHAPE_TITLES as shapeLabels } from '../../catalog/shapes/shapes-catalog.js';

export function initRuntimeLayersCreate(ctx) {
  const commitEdit = (...args) => ctx.commitEdit(...args);

  function shortLayerId() {
    return 'layer_' + Math.random().toString(36).slice(2, 9);
  }

  function sceneContext() {
    return typeof runtime.currentSceneContext === 'function' ? runtime.currentSceneContext() : null;
  }

  function currentSceneDimensions() {
    const context = sceneContext();
    const scene = (context && context.scene) || null;
    const root = runtime.activeScene;
    return {
      width: Math.round((scene && scene.width) || (root && root.width) || 1080),
      height: Math.round((scene && scene.height) || (root && root.height) || 1920),
      durationMs: Math.round((scene && scene.durationMs) || (root && root.durationMs) || 10000),
      fps: Math.round((scene && scene.fps) || (root && root.fps) || 30),
    };
  }

  function layersInCurrentScene() {
    const context = sceneContext();
    if (context && context.scene && Array.isArray(context.scene.layers)) {
      return context.scene.layers;
    }
    return runtime.activeScene ? runtime.activeScene.layers : [];
  }

  function sceneInCurrentContext() {
    const context = sceneContext();
    return context && context.scene && Array.isArray(context.scene.layers)
      ? context.scene
      : runtime.activeScene;
  }

  async function refreshMediaKeepingGroup() {
    const savedGroupStack = runtime.groupStack.slice();
    const savedHiddenIds = new Set(runtime.expandedGroupKeys);
    await runtime.prepareScene();
    if (savedGroupStack.length) {
      runtime.groupStack = savedGroupStack;
      runtime.expandedGroupKeys = savedHiddenIds;
      runtime.rerenderTimeline();
    }
  }

  function walkSceneTree(scene, visit) {
    if (!scene) return;
    visit(scene);
    (scene.layers || []).forEach((layer) => {
      if (layer.scene) walkSceneTree(layer.scene, visit);
      (layer.children || []).forEach((child) => {
        if (child.scene) walkSceneTree(child.scene, visit);
      });
    });
  }

  function fixedChannel(value) {
    return { value: value.slice(), keyframes: [] };
  }

  function centeredTransform(centerX, centerY, scale) {
    return {
      location: fixedChannel([centerX, centerY, 0]),
      scale: fixedChannel([scale, scale]),
      rotation: fixedChannel([0]),
      opacity: fixedChannel([1]),
    };
  }

  function createLayer(partial) {
    return createRuntimeLayer(partial);
  }

  async function appendLayerToScene(layer, label) {
    if (!runtime.activeScene) return runtime.appendLogMessage('[EDIT] No project yet');
    if (!layer) return runtime.appendLogMessage('[EDIT] failed to create layer');
    const snapshot = runtime.sceneSnapshot();
    layersInCurrentScene().push(layer);
    commitEdit(snapshot);
    runtime.appendLogMessage(
      '[EDIT] Add layer "' +
        (layer.label || label || layer.id) +
        '"' +
        (runtime.groupStack.length ? ' (inside group)' : ''),
    );
    await refreshMediaKeepingGroup();
    if (runtime.saveProjectToServer) runtime.saveProjectToServer();
    else runtime.scheduleProjectSave();
    return layer;
  }

  function sceneCenterTransform(dimensions) {
    return centeredTransform(
      Math.round(dimensions.width / 2),
      Math.round(dimensions.height / 2),
      1,
    );
  }

  function baseLayer(tag, label, dimensions, partial = {}) {
    return createRuntimeLayer({
      tag,
      id: shortLayerId(),
      label,
      startMs: 0,
      endMs: dimensions.durationMs,
      transform: sceneCenterTransform(dimensions),
      ...partial,
    });
  }

  function addShapeLayer(shapeKey) {
    const dimensions = currentSceneDimensions();
    const side = Math.round(Math.min(dimensions.width, dimensions.height) * 0.3);
    const shapeType = String(shapeKey || '').startsWith('motioncraft.shape.')
      ? shapeKey
      : 'motioncraft.shape.rectangle';
    const label = shapeLabels[shapeType] || shapeLabels[shapeKey] || shapeType;
    const size = fixedChannel([side, side]);
    const layer = baseLayer('shape', label, dimensions, {
      fillKind: 'color',
      shapeType,
      size,
      shapeProps: { dimensions: { dataType: 'vector2', channel: size } },
      fillColor: [0.2, 0.4, 1, 1],
    });
    return appendLayerToScene(layer, label);
  }

  function addTextLayer() {
    const dimensions = currentSceneDimensions();
    const fontSize = Math.round(Math.min(dimensions.width, dimensions.height) * 0.12);
    const layer = baseLayer('text', 'Text', dimensions, {
      fontSize,
      align: 'center',
      textContent: 'Text',
      fillColor: [1, 1, 1, 1],
    });
    return appendLayerToScene(layer, 'Text');
  }

  function addSimpleLayer(tagName, label, partial = {}) {
    const dimensions = currentSceneDimensions();
    return appendLayerToScene(baseLayer(tagName, label, dimensions, partial), label);
  }

  function addCameraLayer() {
    const dimensions = currentSceneDimensions();
    const fieldOfView = 60;
    const workHeight =
      runtime.renderEngine && runtime.renderEngine.workHeight
        ? runtime.renderEngine.workHeight
        : dimensions.height;
    const heightRatio = workHeight / dimensions.height;
    const depth = +(workHeight / (2 * Math.tan((fieldOfView * Math.PI) / 360))).toFixed(2);
    const centerX = +((dimensions.width / 2) * heightRatio).toFixed(2);
    const centerY = +((dimensions.height / 2) * heightRatio).toFixed(2);
    const layer = baseLayer('camera', 'Camera', dimensions, {
      fillKind: 'none',
      opaque: false,
      cameraType: 'perspective',
      fov: fieldOfView,
      cameraZoom: depth,
      transform: {
        location: fixedChannel([centerX, centerY, depth]),
        scale: fixedChannel([1, 1]),
        rotation: fixedChannel([0]),
        opacity: fixedChannel([1]),
      },
      focusBlur: {
        enabled: false,
        distance: depth,
        depthOfField: 100,
        strength: 0.5,
      },
      fog: {
        enabled: false,
        color: [1, 1, 1, 1],
        nearZ: 0,
        farZ: Math.round(depth * 1.5),
      },
    });
    return appendLayerToScene(layer, 'Camera');
  }

  function addNullLayer() {
    return addSimpleLayer('null', 'Null Object');
  }

  function addGroupLayer() {
    const dimensions = currentSceneDimensions();
    const innerScene = createRuntimeScene({
      title: 'Group',
      width: dimensions.width,
      height: dimensions.height,
      outputWidth: dimensions.width,
      outputHeight: dimensions.height,
      backgroundColor: [0, 0, 0, 1],
      durationMs: dimensions.durationMs,
      fps: dimensions.fps,
    });
    return addSimpleLayer('composition', 'Group', { scene: innerScene });
  }

  async function addMediaFileLayer(file) {
    if (!runtime.activeScene) return;
    const dimensions = currentSceneDimensions();
    const videoFile = /^video\//.test(file.type || '');
    const mediaUri = 'motioncraft-media:user-' + Date.now() + '-' + Math.floor(Math.random() * 1e5);
    const uploaded = await runtime.uploadProjectFile(file);
    const sourceUrl = uploaded ? uploaded.url : URL.createObjectURL(file);
    if (uploaded) {
      runtime.uploadedFiles.push({
        uri: mediaUri,
        name: file.name,
        file: uploaded.name,
        url: uploaded.url,
      });
    }

    runtime.mediaByName.set(file.name, { name: file.name, src: sourceUrl });
    runtime.sampleEntries.push(runtime.mediaByName.get(file.name));
    if (!runtime.sampleNames.includes(file.name)) runtime.sampleNames.push(file.name);
    runtime.mediaChoiceByUri.set(mediaUri, file.name);
    runtime.activeScene.media.push({
      uri: mediaUri,
      type: file.type || 'image/png',
      filename: file.name,
      title: file.name,
      duration: 0,
      width: 0,
      height: 0,
      orientation: 0,
    });

    const side = Math.round(Math.min(dimensions.width, dimensions.height) * 0.7);
    const size = fixedChannel([side, side]);
    const layer = baseLayer('shape', file.name, dimensions, {
      fillKind: 'media',
      fillImageRef: mediaUri,
      mediaScaleMode: videoFile ? 'fit' : 'fill',
      shapeType: 'motioncraft.shape.rectangle',
      size,
      shapeProps: { dimensions: { dataType: 'vector2', channel: size } },
    });
    try {
      await runtime.waitMediaReady(file.name);
    } catch {}
    await appendLayerToScene(layer, file.name);
  }

  async function addAudioFileLayer(file) {
    if (!runtime.activeScene) return;
    const dimensions = currentSceneDimensions();
    const sourceUrl = URL.createObjectURL(file);
    const layer = baseLayer('audio', file.name, dimensions, { src: sourceUrl });

    const scene = sceneInCurrentContext();
    if (!Array.isArray(scene.audio)) scene.audio = [];
    const snapshot = runtime.sceneSnapshot();
    const audioEntry = {
      id: layer.id,
      label: file.name,
      src: sourceUrl,
      startMs: 0,
      endMs: dimensions.durationMs,
      trimStartMs: 0,
      trimEndMs: 0,
    };
    layersInCurrentScene().push(layer);
    scene.audio.push(audioEntry);
    if (scene !== runtime.activeScene) runtime.activeScene.audio.push({ ...audioEntry });
    commitEdit(snapshot);
    runtime.appendLogMessage(
      '[EDIT] Add audio "' + file.name + '"' +
        (runtime.groupStack.length ? ' (inside group)' : ''),
    );
    await refreshMediaKeepingGroup();
    if (runtime.rebuildAudioTracks) runtime.rebuildAudioTracks();

    runtime
      .uploadProjectFile(file)
      .then((uploaded) => {
        if (!uploaded) return;
        runtime.uploadedFiles.push({
          kind: 'audio',
          layerId: layer.id,
          name: file.name,
          file: uploaded.name,
          url: uploaded.url,
        });
        walkSceneTree(runtime.activeScene, (visitedScene) => {
          (visitedScene.layers || []).forEach((candidate) => {
            if (candidate.id === layer.id) candidate.src = uploaded.url;
          });
          (visitedScene.audio || []).forEach((entry) => {
            if (entry.id === layer.id) entry.src = uploaded.url;
          });
        });
        runtime.scheduleProjectSave();
      })
      .catch(() => {});
  }

  async function addElementFileLayer(file) {
    try {
      const text = await file.text();
      const dimensions = currentSceneDimensions();
      let projectText = text;
      if (!parseNativeProjectText(projectText) && looksLikeExternalXml(projectText)) {
        const translated = await translateExternalProjectText(projectText, file.name, {
          title: file.name,
          width: dimensions.width,
          height: dimensions.height,
          durationMs: dimensions.durationMs,
          framesPerSecond: dimensions.fps,
        });
        projectText = translated.text;
      }
      const importedScene = sceneFromProjectText(projectText, file.name);
      const wrapper = baseLayer(
        'composition',
        importedScene.title || file.name,
        dimensions,
        { scene: importedScene },
      );
      await appendLayerToScene(wrapper, importedScene.title || file.name);
    } catch (error) {
      runtime.appendLogMessage('[EDIT] Element failed: ' + error.message);
    }
  }

  return {
    shortLayerId,
    currentSceneDimensions,
    refreshMediaKeepingGroup,
    walkSceneTree,
    centeredTransform,
    createLayer,
    appendLayerToScene,
    addShapeLayer,
    addTextLayer,
    addCameraLayer,
    addNullLayer,
    addGroupLayer,
    addMediaFileLayer,
    addAudioFileLayer,
    addElementFileLayer,
  };
}
