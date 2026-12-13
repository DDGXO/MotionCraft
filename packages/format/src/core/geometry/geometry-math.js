export {
  mediaTrimWindow as resolveMediaTrimRange,
  mediaTimeAt as evaluateMediaTimeSec,
  sceneSize as resolveSceneDimensions,
  mediaOrientation as normalizeMediaOrientation,
  mediaRotation as resolveEffectiveRotationDeg,
  mediaDrawSize as computeMediaDrawSize,
  mediaSourceCrop as computeMediaSourceCrop,
  awaitMediaMetadata as waitForMediaMetadata,
  seekTimeAllowed as isTimeSeekable
} from './geometry-media.js';

export {
  SPEED_MAP_MIN_SPEED,
  normalizeSpeedKeyframes,
  speedKeyframesOf,
  hasSpeedMap,
  speedValueAtSourceMs,
  buildSpeedTimeMapping,
  sourceMsAtItemMs,
  speedAtItemMs,
  layerSpeedMapping,
  layerSourceMsAt,
  speedKeyframesFromProgressCurve,
  freezeSpeedKeyframes
} from './geometry-speed-map.js';

export {
  readFixedNumbers as parseFixedNumberList,
  identity3 as IDENTITY_MAT3,
  identity4 as IDENTITY_MAT4,
  unitScale as UNIT_SCALE_2D,
  firstColorAttachment as COLOR_ATTACHMENT_0,
  identityAffine as IDENTITY_AFFINE_2D,
  affineScratchA as SCRATCH_AFFINE_A,
  affineScratchB as SCRATCH_AFFINE_B,
  defaultLayerSizeScale as resolveAutoLayerSizeScale,
  composeAffine as multiplyAffine2D,
  textureBudgetBytes as estimateTextureBudgetBytes,
  transformedBounds as computeTransformedBounds,
  fillLayerScreenSpace as computeLayerScreenSpace,
  bucketedBounds as snapBoundsToBucket
} from './geometry-transform.js';

export {
  rgbaText as formatRgbaString,
  scaledRgbaText as mcColorToRgba,
  canonicalBlendName as normalizeBlendMode,
  glBlendFactors as WEBGL_BLEND_FACTORS,
  hsvShaderHelpers as GLSL_HSV_HELPERS,
  shaderBlendBodies as GLSL_BLEND_MODES,
  effectParameterTypes as EFFECT_PARAM_GLSL_TYPES,
  canvasBlendNames as CANVAS_BLEND_MODES
} from './geometry-blend.js';

export {
  effectCategories as EFFECT_CATEGORY_IDS,
  experimentStorageKey as EXP_CONFIG_STORAGE_KEY,
  experimentDefaults as DEFAULT_EXP_CONFIG,
  experimentFields as EXP_CONFIG_FIELDS,
  experimentPresets as EXP_CONFIG_PRESETS,
  readExperimentConfig as loadExpConfig,
  writeExperimentConfig as saveExpConfig,
  buildExperimentProfile as compileExpProfile,
  categoryAllowed as shouldRunEffectCategory
} from '../state/experiment-config.js';
