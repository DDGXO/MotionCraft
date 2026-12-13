import { parseHexColor } from '../../../core/easing/easing.js';
import { formatRgbaString } from '../../../core/geometry/geometry.js';

export function errorHeadline(error) {
  return String(error.message).split('\n')[0];
}

export function capStyle(value) {
  if (value === 'square') return 'square';
  if (value === 'butt') return 'butt';
  return 'round';
}

export function joinStyle(value) {
  if (value === 'bevel') return 'bevel';
  if (value === 'miter') return 'miter';
  return 'round';
}

export function strokeSettings(layer) {
  const enabled = layer.strokeEnabled !== undefined
    ? Boolean(layer.strokeEnabled)
    : Boolean(layer.border && layer.border.size > 0);
  const width = layer.strokeWidth !== undefined
    ? Number(layer.strokeWidth)
    : (layer.border ? Number(layer.border.size) : 0);
  let color = '#ffffff';
  if (layer.strokeColor) {
    color = typeof layer.strokeColor === 'string'
      ? layer.strokeColor
      : formatRgbaString(layer.strokeColor);
  } else if (layer.border && layer.border.color) {
    color = formatRgbaString(layer.border.color);
  }
  return {
    enabled,
    width,
    color,
    position: layer.strokePosition || (layer.border ? layer.border.direction : 'outside'),
    cap: capStyle(layer.strokeCap),
    join: joinStyle(layer.strokeJoin),
  };
}

export function shadowSettings(layer) {
  const enabled = layer.shadowEnabled !== undefined
    ? Boolean(layer.shadowEnabled)
    : Boolean(layer.shadow && layer.shadow.enabled !== false);
  const radius = layer.shadowRadius !== undefined
    ? Number(layer.shadowRadius)
    : (layer.shadow ? Number(layer.shadow.size) : 0);
  const offsetX = layer.shadowX !== undefined
    ? Number(layer.shadowX)
    : (layer.shadow && layer.shadow.offset ? layer.shadow.offset[0] : 0);
  const offsetY = layer.shadowY !== undefined
    ? Number(layer.shadowY)
    : (layer.shadow && layer.shadow.offset ? layer.shadow.offset[1] : 0);
  // The shadow colour already carries its alpha (imported layers store
  // it there, the inspector strips it into shadowAlpha). Returning the
  // colour alpha here as well multiplied it twice: 0.6 became 0.36.
  const alpha = layer.shadowAlpha !== undefined
    ? Number(layer.shadowAlpha) / 100
    : 1;
  let color = [0, 0, 0, 1];
  if (layer.shadowColor) {
    color = typeof layer.shadowColor === 'string'
      ? parseHexColor(layer.shadowColor)
      : layer.shadowColor;
  } else if (layer.shadow && layer.shadow.color) {
    color = layer.shadow.color;
  }
  return { enabled, radius, offsetX, offsetY, alpha, color };
}

export function clearFramebuffer(gl) {
  let savedClearColor = null;
  if (typeof gl.getParameter === 'function' && gl.COLOR_CLEAR_VALUE !== undefined) {
    try {
      savedClearColor = gl.getParameter(gl.COLOR_CLEAR_VALUE);
    } catch {
      savedClearColor = null;
    }
  }
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  if (savedClearColor) {
    gl.clearColor(
      savedClearColor[0],
      savedClearColor[1],
      savedClearColor[2],
      savedClearColor[3],
    );
  }
}
