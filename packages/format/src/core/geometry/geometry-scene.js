export {
  evaluateChannel,
  evaluateChannelInto,
  evaluateScalarChannel,
  layerDurationSeconds,
  channelTimeSeconds,
  collectLayerChannels,
  shiftLayerKeyframes,
  scaleLayerKeyframes
} from '../scene/scene-channels.js';

export {
  findActiveCamera,
  collectActiveAudioLayers,
  evaluateLayerGain,
  computeNormalizedLayerProgress,
  computeDrawingBounds,
  attachMediaMetadataToLayers,
  indexSceneHierarchy
} from '../scene/scene-layers.js';

export {
  parseShapeXml,
  getDefaultShapeParamValue,
  assignShapeParamValue,
  compileShapeScript,
  evaluateShapeParams,
  convertPointsToPathCommands
} from '../scene/scene-shape.js';

export {
  NATIVE_PROJECT_FORMAT,
  NATIVE_PROJECT_VERSION,
  nativeMediaUri,
  isNativeProject,
  parseNativeProjectText,
  sceneToNativeProject,
  sceneFromNativeProject,
  blankNativeProject,
  createRuntimeLayer,
  createRuntimeScene
} from '../native/native-project.js';

export {
  sceneFromProjectText,
  projectDocumentFromText,
  normalizeNativeScene,
  migrateRuntimeScene,
  migrateRuntimeLayer
} from '../native/native-project.js';

export {
  looksLikeExternalXml,
  translateExternalProjectText
} from '../native/addon-import-client.js';
