const PRECISION_ALIASES = { high: 'highp', medium: 'mediump', low: 'lowp' };

let precisionOverride = null;

function setDefaultPrecision(precision) {
  precisionOverride = precision === 'mediump' ? 'mediump' : null;
}

function resolvePrecision(requested) {
  return precisionOverride || PRECISION_ALIASES[requested] || requested || 'mediump';
}

export {
  setDefaultPrecision,
  resolvePrecision
};
