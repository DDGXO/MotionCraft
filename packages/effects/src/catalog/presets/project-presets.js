import projectPresetsData from '../../../project-presets.json' with { type: 'json' };

const aspectRatios = projectPresetsData.ratios;
const resolutionHeights = projectPresetsData.resolutions;
const frameRateOptions = projectPresetsData.fpsOptions;
const backgroundOptions = projectPresetsData.backgrounds;

function evenDimension(value) {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 ? rounded + 1 : rounded;
}

function sizeForRatio(ratioKey, resolutionHeight) {
  const [ratioWidth, ratioHeight] = aspectRatios[ratioKey] || [16, 9];
  if (ratioWidth >= ratioHeight) {
    return {
      w: evenDimension(resolutionHeight * ratioWidth / ratioHeight),
      h: evenDimension(resolutionHeight)
    };
  }
  return {
    w: evenDimension(resolutionHeight),
    h: evenDimension(resolutionHeight * ratioHeight / ratioWidth)
  };
}

export {
  aspectRatios as ASPECT_RATIOS,
  resolutionHeights as RESOLUTION_HEIGHTS,
  frameRateOptions as FRAME_RATE_OPTIONS,
  backgroundOptions as BACKGROUND_OPTIONS,
  evenDimension,
  sizeForRatio
};
