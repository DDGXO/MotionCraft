import { registerRuntimeExports, defineRuntimeProperty } from '../state/runtime-shared.js';
import { initRuntimeEffectsInspector } from './runtime-effects-inspector.js';
import { initRuntimeEffectsPicker } from './runtime-effects-picker.js';
import { initRuntimeEffectsTimeline } from './runtime-effects-timeline.js';
import { initRuntimeEffectsDefinitions } from './runtime-effects-definitions.js';
import { initRuntimeEffectsMedia } from './runtime-effects-media.js';
import { initRuntimeEffectsVideo } from './runtime-effects-video.js';

export function initRuntimeEffectsLoader() {
  const ctx = {
    effectDefinitionCache: new Map(),
    timedOutVideoElements: new WeakSet(),
  };

  Object.assign(ctx, initRuntimeEffectsInspector(ctx));
  Object.assign(ctx, initRuntimeEffectsPicker(ctx));
  Object.assign(ctx, initRuntimeEffectsTimeline());
  Object.assign(ctx, initRuntimeEffectsDefinitions(ctx));
  Object.assign(ctx, initRuntimeEffectsMedia());
  Object.assign(ctx, initRuntimeEffectsVideo(ctx));

  defineRuntimeProperty('effectDefinitionCache', () => ctx.effectDefinitionCache, (value) => { ctx.effectDefinitionCache = value; });
  defineRuntimeProperty('timedOutVideoElements', () => ctx.timedOutVideoElements, (value) => { ctx.timedOutVideoElements = value; });
  registerRuntimeExports({
    inspectLayerDetails: ctx.inspectLayerDetails,
    openAddEffectModal: ctx.openAddEffectModal,
    refreshLiveInspectorText: ctx.refreshLiveInspectorText,
    bindTimelineControls: ctx.bindTimelineControls,
    fetchShapeDefinition: ctx.fetchShapeDefinition,
    collectEffectIds: ctx.collectEffectIds,
    collectShapeIds: ctx.collectShapeIds,
    fetchEffectDefinition: ctx.fetchEffectDefinition,
    preloadSampleMedia: ctx.preloadSampleMedia,
    preloadSceneMedia: ctx.preloadSceneMedia,
    findVideoElement: ctx.findVideoElement,
    listVideoElements: ctx.listVideoElements,
    listPendingVideoElements: ctx.listPendingVideoElements,
    waitForVideosReady: ctx.waitForVideosReady,
    cancelVideoWait: ctx.cancelVideoWait,
    refreshVideoMuteState: ctx.refreshVideoMuteState,
    syncVideoPlayback: ctx.syncVideoPlayback,
    logVideoAudioState: ctx.logVideoAudioState,
  });
}
