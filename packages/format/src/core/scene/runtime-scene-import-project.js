import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import {
  sceneFromProjectText,
  parseNativeProjectText,
  parsePackageMediaAssets,
} from '../native/native-project.js';
import {
  looksLikeExternalXml,
  translateExternalProjectText,
} from '../native/addon-import-client.js';

export function initRuntimeSceneImportProject(ctx) {
  const prepareScene = (...args) => ctx.prepareScene(...args);

  function updateImportSummary(extraMessage) {
    const parts = [];
    if (ctx.presetSummary) parts.push(`preset: ${ctx.presetSummary}`);
    if (ctx.audioSummary) parts.push(`audio: ${ctx.audioSummary}`);
    if (ctx.mediaSummary) parts.push(`photo: ${ctx.mediaSummary}`);
    if (runtime.activeScene) {
      const scene = runtime.activeScene;
      parts.push(`${scene.layers.length} layer, ${(scene.durationMs / 1000).toFixed(1)}s, ${scene.width}x${scene.height}`);
    }
    if (extraMessage) parts.push(extraMessage);
    runtime.importStateEl.textContent = parts.join('\n')
      || 'choose project files (MotionCraft .json; external preset .xml needs the preset support addon), audio (mp4 allowed), and your own photos';
  }

  function uploadedPresetAt(index) {
    return index >= 0 && runtime.uploadedSceneFiles[index]
      ? runtime.uploadedSceneFiles[index]
      : null;
  }

  async function assembleScene(selectedIndex, extraMessages) {
    const problems = [];
    runtime.startBusyTask('scene', 'Arrange scene…');
    try {
      await runtime.waitNextFrame();

      const uploaded = uploadedPresetAt(selectedIndex) || uploadedPresetAt(runtime.selectedSceneFileIndex);
      let scene;
      let chosenName = '';
      if (uploaded) {
        chosenName = uploaded.name;
        scene = sceneFromProjectText(uploaded.text, uploaded.name);
        if (!scene.title) scene.title = uploaded.name.replace(/\.[^.]+$/, '');
      } else {
        chosenName = runtime.loadedProjectFilename;
        scene = sceneFromProjectText(runtime.loadedProjectText, runtime.loadedProjectFilename);
      }

      let addedGroupLayers = 0;
      for (const groupFile of runtime.uploadedGroupFiles) {
        if (groupFile.name === chosenName) continue;
        try {
          let groupText = groupFile.text;
          if (!parseNativeProjectText(groupText) && looksLikeExternalXml(groupText)) {
            const translated = await translateExternalProjectText(groupText, groupFile.name, {
              title: groupFile.name,
              width: scene.width,
              height: scene.height,
              durationMs: scene.durationMs,
              framesPerSecond: scene.fps,
            });
            groupText = translated.text;
          }
          const groupScene = sceneFromProjectText(groupText, groupFile.name);
          scene.layers.push(...groupScene.layers);
          for (const media of groupScene.media) {
            if (!scene.media.some((existing) => existing.uri === media.uri)) {
              scene.media.push(media);
            }
          }
          addedGroupLayers += groupScene.layers.length;
        } catch (error) {
          problems.push(`${groupFile.name}: ${error.message}`);
        }
      }

      runtime.appendLogMessage(
        `[IMPORT] scene built: "${scene.title}" ${scene.layers.length} layers, `
        + `${scene.media.length} media, ${scene.audio.length} audio`,
      );
      runtime.setPlaying(false);
      runtime.activeScene = scene;
      runtime.selectedSceneFileIndex = selectedIndex >= 0 ? selectedIndex : runtime.selectedSceneFileIndex;
      runtime.mediaChoiceByUri.clear();
      runtime.chosenAudioByLayerId.clear();
      if (runtime.uploadedFiles && runtime.uploadedFiles.length
        && typeof runtime.restoreUploadedMedia === 'function') {
        runtime.restoreUploadedMedia(runtime.uploadedFiles);
      }
      runtime.playheadTimeMs = 0;
      runtime.updatePlayheadCursor(0);
      await prepareScene();
      if (runtime.mainAudioEl && !runtime.mainAudioBlocked) runtime.seekMainAudioToPlayhead();
      if (runtime.renderEngine) runtime.renderEngine.renderAt(0);
      runtime.isDirty = true;

      ctx.presetSummary = chosenName;
      if (runtime.uploadedSceneFiles.length > 1) {
        ctx.presetSummary += ` + ${runtime.uploadedSceneFiles.length - 1} other project`;
      }
      if (addedGroupLayers) ctx.presetSummary += ` + ${addedGroupLayers} group layers`;
      updateImportSummary(problems.concat(extraMessages || []).join('\n'));
      runtime.appendLogMessage(`[IMPORT] "${scene.title}" loaded: ${scene.layers.length} layer, ${scene.media.length} media, ${scene.audio.length} audio.`);
      return true;
    } catch (error) {
      updateImportSummary(`failed to load: ${error.message}`);
      runtime.appendLogMessage(`[IMPORT] Failed: ${error.message}`);
      runtime.showBusyError(`Failed to arrange scene: ${error.message}`);
      return false;
    } finally {
      runtime.finishBusyTask('scene');
    }
  }

  async function importProjectFiles(files) {
    const list = [...files];
    if (!list.length) return;
    const importStartedAt = Date.now();
    runtime.appendLogMessage(
      `[IMPORT] start: ${list.map((file) => `${file.name} (${file.size} bytes)`).join(', ')}`,
    );

    runtime.startBusyTask('read', 'Reading project files…');
    const sceneFiles = [];
    const groupFiles = [];
    const problems = [];
    try {
      await runtime.waitNextFrame();
      let done = 0;
      for (const file of list) {
        done += 1;
        runtime.updateBusyTask('read', 'Reading project files…', `${done}/${list.length} ${file.name}`);
        let text = '';
        try {
          const readStartedAt = Date.now();
          text = await file.text();
          runtime.appendLogMessage(
            `[IMPORT] read ${file.name}: ${text.length} chars (${Date.now() - readStartedAt}ms)`,
          );
        } catch (error) {
          runtime.appendLogMessage(`[IMPORT] read failed ${file.name}: ${error.message}`);
          problems.push(`${file.name}: ${error.message}`);
          continue;
        }
        let entry = { name: file.name, text };
        if (parseNativeProjectText(text)) {
          // Package/template files bundle their media bytes; register
          // them before the scene assembles so slots resolve locally
          // instead of opening as missing media on another machine.
          const assets = parsePackageMediaAssets(text);
          if (assets.length && typeof runtime.registerPackageMedia === 'function') {
            runtime.registerPackageMedia(assets.map((asset) => ({
              name: asset.name,
              url: asset.dataUrl,
              mime: asset.mimeType || '',
            })));
          }
          runtime.appendLogMessage(`[IMPORT] native project: ${file.name}`);
          sceneFiles.push(entry);
        } else if (looksLikeExternalXml(text)) {
          runtime.appendLogMessage(`[IMPORT] external preset, translating: ${file.name}`);
          // External preset documents only open through an installed
          // preset support addon; the core reads native documents.
          try {
            const translated = await translateExternalProjectText(text, file.name);
            if (translated.media.length && typeof runtime.registerPackageMedia === 'function') {
              runtime.registerPackageMedia(translated.media);
            }
            entry = { name: translated.name, text: translated.text };
            runtime.appendLogMessage(
              `[IMPORT] translated ${file.name} -> ${translated.name} (${translated.text.length} chars)`,
            );
            sceneFiles.push(entry);
          } catch (error) {
            runtime.appendLogMessage(`[IMPORT] translate failed ${file.name}: ${error.message}`);
            problems.push(error.message);
          }
        } else {
          groupFiles.push(entry);
        }
      }
    } finally {
      runtime.finishBusyTask('read');
    }

    if (!sceneFiles.length && !groupFiles.length) {
      updateImportSummary(problems.join('\n') || 'no readable project file');
      return;
    }

    runtime.uploadedSceneFiles = sceneFiles;
    runtime.uploadedGroupFiles = groupFiles;
    runtime.importPickEl.innerHTML = '';
    sceneFiles.forEach((entry, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = entry.name;
      runtime.importPickEl.appendChild(option);
    });
    runtime.importPickRowEl.style.display = sceneFiles.length > 1 ? '' : 'none';

    let bestIndex = -1;
    let bestShapeCount = -1;
    sceneFiles.forEach((entry, index) => {
      const shapeCount = (entry.text.match(/<shape |"kind":\s*"shape"/g) || []).length;
      if (shapeCount > bestShapeCount) {
        bestShapeCount = shapeCount;
        bestIndex = index;
      }
    });
    if (bestIndex >= 0) runtime.importPickEl.value = String(bestIndex);
    runtime.appendLogMessage(`[IMPORT] ${sceneFiles.length} preset + ${groupFiles.length} group project files read.`);
    runtime.appendLogMessage('[IMPORT] opening project in editor');
    await assembleScene(bestIndex, problems);
    runtime.appendLogMessage(`[IMPORT] finished (${Date.now() - importStartedAt}ms total)`);
  }
  return { updateImportSummary, assembleScene, importProjectFiles };
}
