// Capability flags per layer tag. Only the flags the inspector panel
// and its subpanels consult are listed; a flag that is off removes
// that action from the panel for layers of that type.
const VISUAL = {
  hasTransform: true,
  hasFill: true,
  hasBorderAndShadow: true,
  hasBlendingMode: true,
  hasOpacity: true,
  hasVisualEffects: true,
  hasGain: true,
  hasVolume: false,
  hasText: false,
};

const FLAGS_BY_TAG = {
  shape: VISUAL,
  drawing: VISUAL,
  composition: VISUAL,
  group: VISUAL,
  text: { ...VISUAL, hasText: true },
  audio: {
    hasTransform: false,
    hasFill: false,
    hasBorderAndShadow: false,
    hasBlendingMode: false,
    hasOpacity: false,
    hasVisualEffects: false,
    hasGain: true,
    hasVolume: true,
    hasText: false,
  },
  camera: {
    hasTransform: true,
    hasFill: false,
    hasBorderAndShadow: false,
    hasBlendingMode: false,
    hasOpacity: false,
    hasVisualEffects: true,
    hasGain: false,
    hasVolume: false,
    hasText: false,
  },
  null: {
    hasTransform: true,
    hasFill: false,
    hasBorderAndShadow: false,
    hasBlendingMode: false,
    hasOpacity: false,
    hasVisualEffects: true,
    hasGain: false,
    hasVolume: false,
    hasText: false,
  },
  object3d: { ...VISUAL, hasBorderAndShadow: false, hasGain: false },
  light: {
    hasTransform: true,
    hasFill: true,
    hasBorderAndShadow: false,
    hasBlendingMode: false,
    hasOpacity: false,
    hasVisualEffects: false,
    hasGain: false,
    hasVolume: false,
    hasText: false,
  },
};

export function layerTypeFlags(layer) {
  if (!layer) return VISUAL;
  return FLAGS_BY_TAG[layer.tag] || VISUAL;
}
