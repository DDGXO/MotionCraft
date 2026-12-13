const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const ID_CHARACTERS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const KNOWN_ASPECTS = [
  { ratio: 16 / 9, className: '16-9' },
  { ratio: 9 / 16, className: '9-16' },
  { ratio: 4 / 5, className: '4-5' },
  { ratio: 1, className: '1-1' },
  { ratio: 4 / 3, className: '4-3' },
];

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

function randomCharacterIndex() {
  return Math.floor(Math.random() * ID_CHARACTERS.length);
}

function generateLayerId(length = 22) {
  const characters = new Array(length);
  const cryptoSource = window.crypto;
  if (cryptoSource?.getRandomValues) {
    const randomBytes = new Uint8Array(length);
    cryptoSource.getRandomValues(randomBytes);
    for (let position = 0; position < length; position += 1) {
      characters[position] = ID_CHARACTERS[randomBytes[position] % ID_CHARACTERS.length];
    }
  } else {
    for (let position = 0; position < length; position += 1) {
      characters[position] = ID_CHARACTERS[randomCharacterIndex()];
    }
  }
  return characters.join('');
}

function getAspectClass(width, height) {
  if (!width || !height) return '9-16';
  const actualRatio = width / height;
  const match = KNOWN_ASPECTS.find(
    (aspect) => Math.abs(actualRatio - aspect.ratio) < 0.15,
  );
  if (match) return match.className;
  return actualRatio > 1 ? '16-9' : '9-16';
}

function evenDimension(value) {
  return Math.round(value / 2) * 2;
}

function calcDimensions(aspect, resolution) {
  const shortSide = parseInt(resolution, 10) || 720;
  const builders = {
    '16:9': () => ({ w: evenDimension((shortSide * 16) / 9), h: shortSide }),
    '9:16': () => ({ w: shortSide, h: evenDimension((shortSide * 16) / 9) }),
    '4:5': () => ({ w: shortSide, h: evenDimension((shortSide * 5) / 4) }),
    '1:1': () => ({ w: shortSide, h: shortSide }),
    '4:3': () => ({ w: evenDimension((shortSide * 4) / 3), h: shortSide }),
  };
  const build = builders[aspect];
  return build ? build() : { w: 720, h: 1280 };
}

export { escapeHtml, generateLayerId, getAspectClass, calcDimensions };
