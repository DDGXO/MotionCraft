const effectCategories = [
  'tone', 'colour-lab', 'cutout', 'soft-focus', 'glow-shadow',
  'outlines', 'warp', 'motion', 'copies', 'patterns', 'depth',
  'words', 'utility', 'blend', 'internal'
];
const experimentStorageKey = 'mc.exp.config';
const experimentDefaults = Object.freeze({
  enabled: false,
  profiler: false,
  overdrawCapOn: false,
  overdrawCap: 0.1,
  categoryMode: 'off',
  categorySet: [],
  invalidateTargets: false,
  domainBucket: '0',
  fragPrecision: 'highp'
});
const experimentFields = [
  {
    key: 'profiler',
    label: 'Profiler (CPU + GPU timer)',
    kind: 'bool',
    fidelity: 'identical',
    hint: 'Adds overhead. Result via "Copy profile".'
  },
  {
    key: 'overdrawCapOn',
    label: 'Effect overdraw limit',
    kind: 'bool',
    fidelity: 'edges',
    hint: 'Effects requesting larger overdraw are given this limit (clamped, not rejected).'
  },
  {
    key: 'overdrawCap',
    label: 'Overdraw limit',
    kind: 'num',
    min: 0,
    max: 0.5,
    step: 0.05,
    fidelity: 'edges',
    hint: '0 = no overdraw at all; the overscan surface shrinks as well.'
  },
  {
    key: 'categoryMode',
    label: 'Effect category filter',
    kind: 'select',
    options: ['off', 'only', 'skip'],
    fidelity: 'visible',
    hint: 'only = only selected categories run; skip = selected categories are skipped.'
  },
  {
    key: 'invalidateTargets',
    label: 'Invalidate framebuffer (GPU tile)',
    kind: 'bool',
    fidelity: 'identical',
    hint: 'WebGL2 only. Skips passes that can discard.'
  },
  {
    key: 'domainBucket',
    label: 'Round effect domain size (px)',
    kind: 'select',
    options: ['0', '16', '32', '64'],
    fidelity: 'edges',
    hint: 'Reduces texture creation/removal per frame for overdraw effects.'
  },
  {
    key: 'fragPrecision',
    label: 'Fragment shader precision',
    kind: 'select',
    options: ['highp', 'mediump'],
    fidelity: 'visible',
    hint: 'mediump can cause banding. Applies when the preset is reloaded.'
  }
];
const experimentPresets = {
  safe: { invalidateTargets: true, domainBucket: '64' },
  fast: {
    invalidateTargets: true,
    domainBucket: '64',
    overdrawCapOn: true,
    overdrawCap: 0.1
  },
  extreme: {
    invalidateTargets: true,
    domainBucket: '64',
    overdrawCapOn: true,
    overdrawCap: 0,
    categoryMode: 'skip',
    categorySet: ['soft-focus'],
    fragPrecision: 'mediump'
  },
  profile: { profiler: true }
};

function readExperimentConfig() {
  const config = { ...experimentDefaults, categorySet: [] };
  try {
    if (typeof localStorage === 'undefined') return config;
    const stored = localStorage.getItem(experimentStorageKey);
    if (!stored) return config;
    const parsed = JSON.parse(stored);
    if (parsed && typeof parsed === 'object') {
      for (const key of Object.keys(experimentDefaults)) {
        if (key in parsed) config[key] = parsed[key];
      }
    }
  } catch {}
  return config;
}

function writeExperimentConfig(config) {
  try {
    localStorage.setItem(experimentStorageKey, JSON.stringify(config));
  } catch {}
}

function buildExperimentProfile(config) {
  if (!config || !config.enabled) return null;
  const active = [];
  const capEnabled = Boolean(config.overdrawCapOn);
  const overdrawCap = capEnabled
    ? Math.max(0, Math.min(0.5, Number(config.overdrawCap)))
    : Infinity;
  if (capEnabled && Number.isFinite(overdrawCap)) active.push(`overdraw<=${overdrawCap}`);
  const requestedMode = config.categoryMode === 'only' || config.categoryMode === 'skip'
    ? config.categoryMode
    : 'off';
  const categorySet = new Set(Array.isArray(config.categorySet) ? config.categorySet : []);
  const filtering = requestedMode !== 'off'
    && (requestedMode === 'skip' ? categorySet.size > 0 : true);
  if (filtering) {
    active.push(`category ${requestedMode}: ${[...categorySet].join(',') || '(empty)'}`);
  }
  const bucket = Number(config.domainBucket) || 0;
  if (bucket > 0) active.push(`bucket ${bucket}px`);
  if (config.invalidateTargets) active.push('invalidate');
  const fragPrecision = config.fragPrecision === 'mediump' ? 'mediump' : 'highp';
  if (fragPrecision === 'mediump') active.push('mediump');
  if (config.profiler) active.push('profiler');
  if (!active.length) return null;
  return Object.freeze({
    profiler: Boolean(config.profiler),
    overdrawCap,
    categoryMode: filtering ? requestedMode : 'off',
    categorySet,
    invalidate: Boolean(config.invalidateTargets),
    bucket,
    fragPrecision,
    active
  });
}

function categoryAllowed(effect, profile) {
  if (profile.categoryMode === 'off') return true;
  const category = (effect && effect.category) || 'utility';
  return profile.categoryMode === 'only'
    ? profile.categorySet.has(category)
    : !profile.categorySet.has(category);
}

export {
  effectCategories,
  experimentStorageKey,
  experimentDefaults,
  experimentFields,
  experimentPresets,
  readExperimentConfig,
  writeExperimentConfig,
  buildExperimentProfile,
  categoryAllowed
};
