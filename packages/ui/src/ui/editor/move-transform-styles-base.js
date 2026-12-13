export const PANEL_BACKGROUND = '#171717';
export const RAISED_BACKGROUND = '#242424';
export const HOVER_BACKGROUND = '#2e2e2e';
export const BORDER_COLOR = '#2e2e2e';
export const PRIMARY_TEXT = '#a9a9a9';
export const MUTED_TEXT = '#8b8b8b';
export const EMPHASIS_TEXT = '#cacaca';
export const PANEL_FONT = "'Space Grotesk', -apple-system, sans-serif";

export function styleRule(selector, declarations) {
  const body = Object.entries(declarations)
    .map(([property, value]) => `${property}:${value};`)
    .join('');
  return `${selector}{${body}}`;
}
