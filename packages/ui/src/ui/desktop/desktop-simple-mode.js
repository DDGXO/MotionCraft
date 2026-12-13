import { createSimpleControls } from './desktop-simple-controls.js';
import { createSimpleMedia } from './desktop-simple-media.js';
import { createSimpleText } from './desktop-simple-text.js';

export function createSimpleMode(live, byId) {
  const media = createSimpleMedia(live, byId);
  const text = createSimpleText(live, byId);
  const controls = createSimpleControls(live, byId, media, text);

  return {
    renderMediaSlots: media.renderMediaSlots,
    renderAudioSlots: media.renderAudioSlots,
    renderTextSlots: text.renderTextSlots,
    setSimpleModeInUrl: controls.setSimpleModeInUrl,
    setLandingVisible: controls.setLandingVisible,
    bindSimpleModeControls: controls.bindSimpleModeControls,
    getSelectedTextIndex: text.getSelectedTextIndex,
    setSelectedTextIndex: text.setSelectedTextIndex
  };
}
