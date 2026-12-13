import { triangleWave, simplexNoise } from './script-noise.js';

function compileScriptEffect(effect, log) {
  if (!effect.script || !effect.script.code) {
    throw new Error('Effect has no executable shader or script definition.');
  }
  const host = {
    log: (message) => log('[SCRIPT] ' + message),
    triangle: triangleWave,
    simplexNoise
  };
  const label = effect.filename || effect.id;
  let evaluateFrame;
  try {
    const factory = new Function(
      'motioncraftScript',
      effect.script.code + "\n;return typeof evaluateFrame === 'function' ? evaluateFrame : null;"
    );
    evaluateFrame = factory(host);
  } catch (error) {
    throw new Error('Script error (' + label + '): ' + error.message);
  }
  if (typeof evaluateFrame !== 'function') {
    throw new Error('Script in ' + label + ' must define evaluateFrame(frame, layer, settings).');
  }
  return { evaluateFrame };
}

export { compileScriptEffect };
