import { createRuntimeAudioContext, publishRuntimeAudio } from './runtime-audio-state.js';
import { initRuntimeAudioRows } from './runtime-audio-rows.js';
import { initRuntimeAudioBookmarks } from './runtime-audio-bookmarks.js';
import { initRuntimeAudioTracks } from './runtime-audio-tracks.js';
import { initRuntimeAudioSceneTree } from './runtime-audio-scene-tree.js';

export function initRuntimeAudio() {
  const ctx = createRuntimeAudioContext();

  Object.assign(ctx, initRuntimeAudioRows(ctx));
  Object.assign(ctx, initRuntimeAudioBookmarks(ctx));
  Object.assign(ctx, initRuntimeAudioTracks(ctx));
  Object.assign(ctx, initRuntimeAudioSceneTree(ctx));

  publishRuntimeAudio(ctx);
}
