import { sharedRuntimeState } from './runtime-shared.js';
import { initRuntimeSceneLoader } from '../scene/runtime-scene-loader.js';
import { initRuntimeProject } from '../project/runtime-project.js';
import { initRuntimeLayers } from '../layers/runtime-layers.js';
import { initRuntimeMedia } from '../media/runtime-media.js';
import { initRuntimeAudio } from '../audio/runtime-audio.js';
import { initRuntimeEffectsLoader } from '../effects/runtime-effects-loader.js';
import { initRuntimeRender } from '../render/runtime-render.js';
import { initRuntimeControls } from '../controls/runtime-controls.js';
import { initRuntimeProps } from '../layers/runtime-props.js';
import { initRuntimeRetime } from '../controls/runtime-retime.js';
import { initRuntimeFxKf } from '../effects/runtime-fx-kf.js';
import { initRuntimeExport } from '../export/runtime-export.js';
import { initRuntimeAudioEasing } from '../audio-easing/runtime-audio-easing.js';
import { initRuntimeAudioStudio } from '../audio-studio/runtime-audio-studio.js';

const bootSequence = [
  initRuntimeExport,
  initRuntimeMedia,
  initRuntimeAudio,
  initRuntimeEffectsLoader,
  initRuntimeSceneLoader,
  initRuntimeRender,
  initRuntimeControls,
  initRuntimeLayers,
  initRuntimeProject,
  initRuntimeProps,
  initRuntimeRetime,
  initRuntimeFxKf,
  // Audio easing addon panel: core-hosted until the addon system can
  // contribute editor panels (see addon/preset/audio-easing).
  initRuntimeAudioEasing,
  // Audio Studio addon panel: core-hosted, shown only while the
  // audio-studio panel contribution is registered (addon enabled).
  initRuntimeAudioStudio,
];

for (const bootModule of bootSequence) {
  bootModule();
}

function sharedValue(key) {
  return sharedRuntimeState[key];
}

function sharedRef(key) {
  return {
    get value() {
      return sharedValue(key);
    },
    set value(next) {
      sharedRuntimeState[key] = next;
    },
  };
}

export function getActiveScene() {
  return sharedValue('activeScene');
}

export const groupStackRef = sharedRef('groupStack');

export function getRuntimeRegistry() {
  return sharedRuntimeState;
}

export function getRuntimeState() {
  return sharedRuntimeState;
}
