// Original effect artwork drawn in code.
//
// Category icons are simple hand-drawn SVG strokes, one motif per
// effect family. Thumbnails are generative: a seeded pattern built
// from the effect id and its category motif, so every effect gets a
// stable preview without any bundled image asset.

const CATEGORY_MOTIFS = {
  all: 'grid',
  drawing: 'outline',
  outlines: 'outline',
  color: 'tone',
  colour: 'tone',
  'colour-lab': 'tone',
  tone: 'tone',
  blur: 'soft',
  soft: 'soft',
  'soft-focus': 'soft',
  distort: 'warp',
  warp: 'warp',
  procedural: 'pattern',
  patterns: 'pattern',
  '3d': 'depth',
  depth: 'depth',
  text: 'words',
  words: 'words',
  opacity: 'cutout',
  cutout: 'cutout',
  blend: 'cutout',
  repeat: 'copies',
  copies: 'copies',
  transform: 'motion',
  motion: 'motion',
  glow: 'glow',
  'glow-shadow': 'glow',
  utility: 'sliders',
  internal: 'sliders',
  other: 'sliders',
};

// Motif paths on a 24 by 24 grid, stroked with the current colour.
const MOTIF_PATHS = {
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  outline: '<path d="M5 19 16.5 7.5a2.1 2.1 0 0 1 3 3L8 22H5v-3Z"/><path d="m14.5 9.5 3 3"/>',
  tone: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" stroke="none"/>',
  soft: '<circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="6.4" opacity="0.55"/><circle cx="12" cy="12" r="9.2" opacity="0.28"/>',
  warp: '<path d="M7 3c-2.5 3 2.5 6 0 9s-2.5 6 0 9"/><path d="M12 3c-2.5 3 2.5 6 0 9s-2.5 6 0 9"/><path d="M17 3c-2.5 3 2.5 6 0 9s-2.5 6 0 9"/>',
  pattern: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 4v16M4 12h16"/><path d="M4 4h8v8H4zM12 12h8v8h-8z" fill="currentColor" stroke="none" opacity="0.75"/>',
  depth: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  words: '<path d="M5 6h14M12 6v13"/><path d="M8.5 19h7"/>',
  cutout: '<rect x="4" y="4" width="13" height="13" rx="2"/><circle cx="15.5" cy="15.5" r="5" fill="currentColor" stroke="none" opacity="0.8"/>',
  copies: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  motion: '<path d="M4 7h9M4 12h6M4 17h9"/><path d="m15 8 6 4-6 4V8Z"/>',
  glow: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5 5l2.1 2.1M16.9 16.9 19 19M19 5l-2.1 2.1M7.1 16.9 5 19"/>',
  sliders: '<path d="M4 8h10M18 8h2M4 16h4M12 16h8"/><circle cx="16" cy="8" r="2.2"/><circle cx="10" cy="16" r="2.2"/>',
};

function motifForCategory(category) {
  return CATEGORY_MOTIFS[String(category || '').toLowerCase()] || 'sliders';
}

// Inline SVG icon for an effect category, sized for a filter chip.
function effectCategoryIconSvg(category) {
  const motif = motifForCategory(category);
  return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px;margin-right:6px;">${MOTIF_PATHS[motif]}</svg>`;
}

function seedFromText(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed) {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function round(value) {
  return Math.round(value * 10) / 10;
}

// Seeded background pattern: soft discs, bars, and rings whose
// placement and hue come only from the effect identity.
function patternShapes(random, hue) {
  const shapes = [];
  for (let index = 0; index < 5; index += 1) {
    const x = round(random() * 128);
    const y = round(random() * 72);
    const radius = round(6 + random() * 20);
    const lightness = 45 + Math.round(random() * 25);
    shapes.push(
      `<circle cx="${x}" cy="${y}" r="${radius}" fill="hsl(${hue} 55% ${lightness}%)" opacity="0.16"/>`,
    );
  }
  for (let index = 0; index < 4; index += 1) {
    const x = round(random() * 118);
    const width = round(3 + random() * 7);
    shapes.push(
      `<rect x="${x}" y="0" width="${width}" height="72" fill="#ffffff" opacity="0.05"/>`,
    );
  }
  const ringX = round(14 + random() * 100);
  const ringY = round(10 + random() * 52);
  const ringRadius = round(9 + random() * 14);
  shapes.push(
    `<circle cx="${ringX}" cy="${ringY}" r="${ringRadius}" fill="none" stroke="#ffffff" stroke-width="1.4" opacity="0.22"/>`,
  );
  return shapes.join('');
}

// Generative 16:9 thumbnail for one effect, returned as a data URI
// so cards can use it directly as an image source.
function effectThumbnail(effect) {
  const entry = typeof effect === 'string' ? { id: effect } : effect || {};
  const identity = entry.id || entry.file || entry.name || 'effect';
  const motif = motifForCategory(entry.category);
  const random = seededRandom(seedFromText(`${identity}:${motif}`));
  const hue = Math.floor(random() * 360);
  const angle = Math.floor(random() * 360);
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 72">',
    '<defs>',
    `<linearGradient id="g" gradientTransform="rotate(${angle} 0.5 0.5)">`,
    `<stop offset="0" stop-color="hsl(${hue} 42% 20%)"/>`,
    `<stop offset="1" stop-color="hsl(${(hue + 48) % 360} 48% 34%)"/>`,
    '</linearGradient>',
    '</defs>',
    '<rect width="128" height="72" fill="url(#g)"/>',
    patternShapes(random, hue),
    '<circle cx="64" cy="36" r="21" fill="#000000" opacity="0.28"/>',
    `<g transform="translate(46 18) scale(1.5)" fill="none" stroke="#ffffff" color="#ffffff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${MOTIF_PATHS[motif]}</g>`,
    '</svg>',
  ].join('');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export { effectCategoryIconSvg, effectThumbnail };
