const PRESET_COLORS = [
  '#ffffff', '#000000', '#808080', '#c0c0c0',
  '#ff3b30', '#ff9500', '#ffcc00', '#34c759',
  '#2fbf71', '#00c7be', '#30b0c7', '#007aff',
  '#5856d6', '#af52de', '#ff2d55', '#a2845e',
];
const FALLBACK = { r: 47, g: 191, b: 113, a: 1 };
const clamp01 = (value) => Math.max(0, Math.min(1, value));
const channelByte = (value) => Math.round(clamp01(value || 0) * 255);

export function readColor(input) {
  if (!input) return { ...FALLBACK };
  if (Array.isArray(input)) {
    return {
      r: channelByte(input[0]),
      g: channelByte(input[1]),
      b: channelByte(input[2]),
      a: input[3] === undefined ? 1 : clamp01(input[3]),
    };
  }
  if (typeof input !== 'string') return { ...FALLBACK };
  let digits = input.trim().replace(/^#/, '');
  if (digits.length === 3) digits = [...digits].map((digit) => digit + digit).join('') + 'ff';
  else if (digits.length === 6) digits += 'ff';
  if (digits.length !== 8) return { ...FALLBACK };
  const byteAt = (offset) => parseInt(digits.slice(offset, offset + 2), 16) || 0;
  return { r: byteAt(0), g: byteAt(2), b: byteAt(4), a: (byteAt(6) || 255) / 255 };
}

export function writeHex(color) {
  const pair = (value) => Math.round(value).toString(16).padStart(2, '0');
  const rgb = `#${pair(color.r)}${pair(color.g)}${pair(color.b)}`;
  return color.a >= 0.999 ? rgb : rgb + pair(clamp01(color.a) * 255);
}

export const cssColor = (color) => `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a.toFixed(3)})`;
export const normalized = (color) => [color.r / 255, color.g / 255, color.b / 255, color.a];

const EYE_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14 7 3 3m-9.5 7.5L3 21l3.5-4.5M14 7l-9 9 2 2 9-9-2-2Zm0 0 2.5-2.5a2.121 2.121 0 0 1 3 3L17 10"/></svg>`;

export function channelRows(color, gap) {
  const rows = [
    ['r', 'Red (R)', color.r, 255, `${color.r}`],
    ['g', 'Green (G)', color.g, 255, `${color.g}`],
    ['b', 'Blue (B)', color.b, 255, `${color.b}`],
    ['a', 'Opacity (Alpha)', Math.round(color.a * 100), 100, `${Math.round(color.a * 100)}%`],
  ];
  return `<div style="display:flex;flex-direction:column;gap:${gap}px;margin-top:${gap === 10 ? 4 : 2}px;">${rows.map(([key, label, value, max, shown]) => `
    <div class="mc-cf-slider-row">
      <div class="mc-cf-slider-header"><span>${label}</span><span id="mc-cf-${key}-val" class="mc-cf-slider-val">${shown}</span></div>
      <input type="range" id="mc-cf-${key}" min="0" max="${max}" value="${value}" class="mc-cf-range mc-cf-range-${key}">
    </div>`).join('')}</div>`;
}

export function hexBar(color) {
  return `<div class="mc-cf-top-bar">
    <div class="mc-cf-color-preview-wrap"><div class="mc-cf-color-preview" style="background:${cssColor(color)};"></div></div>
    <input type="text" id="mc-cf-hex-input" class="mc-cf-hex-input" value="${writeHex(color)}">
    <button id="mc-cf-eyedropper-btn" class="mc-cf-icon-btn" title="Pick Color (Eyedropper)">${EYE_ICON}</button>
  </div>`;
}

export function presetGrid(color) {
  const current = writeHex(color).slice(0, 7).toLowerCase();
  return `<div class="mc-palette-grid" id="mc-cf-swatches">${PRESET_COLORS.map((hex) => `
    <div class="mc-palette-chip ${hex === current ? 'active' : ''}" data-color="${hex}" style="background:${hex};"></div>`).join('')}</div>`;
}
