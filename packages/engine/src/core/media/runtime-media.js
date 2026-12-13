import { createRuntimeMediaContext, publishRuntimeMedia } from './runtime-media-state.js';
import { initRuntimeMediaShell } from './runtime-media-shell.js';
import { initRuntimeMediaAudioTracks } from './runtime-media-audiotracks.js';
import { initRuntimeMediaLibrary } from './runtime-media-library.js';

export function initRuntimeMedia() {
  const ctx = createRuntimeMediaContext();

  Object.assign(ctx, initRuntimeMediaShell(ctx));
  Object.assign(ctx, initRuntimeMediaAudioTracks(ctx));
  Object.assign(ctx, initRuntimeMediaLibrary(ctx));

  publishRuntimeMedia(ctx);
}
