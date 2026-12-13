import { sharedRuntimeState as state } from '../state/runtime-shared.js';

export function initRuntimeEffectsMedia() {

  async function listPresetImageNames() {
    try {
      const response = await fetch('/api/presets');
      if (response.ok) {
        const names = ((await response.json()).images || []).map((image) => image.name);
        if (names.length) return names;
      }
    } catch {}
    return listPresetImageNamesFromIndex();
  }

  async function listPresetImageNamesFromIndex() {
    const listingHtml = await (await fetch(state.presetBaseUrl)).text();
    return [...listingHtml.matchAll(/href="([^"]+\.(?:jpe?g|png|webp))"/gi)]
      .map((match) => decodeURIComponent(match[1]))
      .filter((name) => !name.includes('/') && !name.startsWith('.'));
  }

  async function preloadSampleMedia() {
    const names = [...new Set(await listPresetImageNames())].sort();
    state.setSampleEntries(names.map((name) => ({
      name,
      src: state.presetBaseUrl + encodeURIComponent(name),
    })));
    return state.sampleNames;
  }

  function resolveMediaEntry(media) {
    return state.resolveSlotMediaName(state.mediaRegistry, media, {
      mediaEntries: state.sceneMediaEntries,
      used: new Set(state.mediaChoiceByUri.values()),
    });
  }

  async function preloadSceneMedia() {
    const mediaEntries = [];
    const collectFromScene = (scene) => {
      for (const media of scene.media || []) {
        const type = (media.type || '').toLowerCase();
        if (type.startsWith('audio')) continue;
        if (type.startsWith('image') || type.startsWith('video') || media.uri) {
          mediaEntries.push(media);
        }
      }
      for (const layer of scene.layers || []) {
        if (layer.scene) collectFromScene(layer.scene);
      }
    };
    collectFromScene(state.activeScene);

    mediaEntries.forEach((media, index) => {
      if (state.mediaChoiceByUri.has(media.uri)) return;
      const resolved = resolveMediaEntry(media);
      const fallback = state.sampleNames[
        index % Math.max(1, state.sampleNames.length)
      ];
      state.mediaChoiceByUri.set(media.uri, resolved || fallback);
    });

    const namesToLoad = [...new Set(state.mediaChoiceByUri.values())].filter(Boolean);
    state.startBusyTask('media', 'Loading preset media…');
    try {
      let loadedCount = 0;
      for (const name of namesToLoad) {
        state.updateBusyTask(
          'media',
          'Loading preset media…',
          `${loadedCount}/${namesToLoad.length} ${name}`,
        );
        await state.waitMediaReady(name);
        loadedCount += 1;
      }
    } finally {
      state.finishBusyTask('media');
    }
  }

  return { preloadSampleMedia, preloadSceneMedia };
}
