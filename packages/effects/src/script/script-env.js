function makeTextState(text = '') {
  return {
    alpha: 1,
    text,
    transform: {
      angle: 0,
      location: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1 }
    }
  };
}

function makeTimeEnv(absTime) {
  return {
    time: (absTime % 5) / 5,
    duration: 5,
    index: Math.round(absTime * 30),
    fps: 30,
    absoluteTime: absTime,
    startOffset: 0,
    velocity: { x: 0, y: 0 }
  };
}

const PARAM_VALUE_SHAPES = {
  vector2: (value) => ({ x: value[0], y: value[1] }),
  vector3: (value) => ({ x: value[0], y: value[1], z: value[2] }),
  color: (value) => ({ r: value[0], g: value[1], b: value[2], a: value[3] })
};

function buildParamValueMap(effect, values, layerSeconds = 0) {
  const mapped = {};
  const scriptCode = effect.script && effect.script.code
    ? effect.script.code : '';
  const usesFrameTime = /frame\s*\.\s*(time|absoluteTime|duration)/
    .test(scriptCode);
  for (const param of effect.params || []) {
    const shape = PARAM_VALUE_SHAPES[param.type];
    let value = shape ? shape(values[param.id]) : values[param.id];
    if (typeof value === 'number') {
      if (param.valueType === 'hertz' && !usesFrameTime) {
        value = value * layerSeconds;
      } else if (param.valueType === 'revolutionsPerMinute') {
        value = value * 6 * layerSeconds;
      }
    }
    mapped[param.id] = value;
  }
  return mapped;
}

export { makeTextState, makeTimeEnv, buildParamValueMap };
