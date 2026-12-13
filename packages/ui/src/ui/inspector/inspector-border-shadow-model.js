function stripAlphaChannel(hex) {
  return /^#[0-9a-f]{8,9}$/i.test(hex) ? hex.slice(0, 7) : hex;
}

export function adoptLegacyOutlineAndShadow(layer, host) {
  if (layer.strokeEnabled === undefined && layer.border) {
    layer.strokeEnabled = layer.border.enabled !== false && layer.border.size > 0;
    layer.strokeWidth = layer.border.size ?? 10;
    layer.strokePosition = layer.border.direction || 'outside';
    if (layer.border.color) {
      layer.strokeColor = stripAlphaChannel(host.colorChannelToHex ? host.colorChannelToHex(layer.border.color) : '#ffffff');
      // The hex picker has no alpha channel; keep the imported border
      // alpha aside so publishing does not silently make it opaque.
      layer.strokeColorAlpha = layer.border.color[3] === undefined
        ? 1
        : layer.border.color[3];
    }
  }
  if (layer.shadowEnabled === undefined && layer.shadow) {
    const offset = layer.shadow.offset;
    layer.shadowEnabled = layer.shadow.enabled !== false
      && (layer.shadow.size > 0 || Boolean(offset && (offset[0] || offset[1])));
    layer.shadowRadius = layer.shadow.size ?? 25;
    if (layer.shadow.color) {
      layer.shadowColor = stripAlphaChannel(host.colorChannelToHex ? host.colorChannelToHex(layer.shadow.color) : '#000000');
      layer.shadowAlpha = Math.round((layer.shadow.color[3] ?? 0.6) * 100);
    }
    if (offset) {
      layer.shadowX = offset[0] || 0;
      layer.shadowY = offset[1] || 10;
    }
  }
  layer.strokeCap ||= 'round';
  layer.strokeJoin ||= 'round';
  layer.strokePosition ||= 'outside';
  layer.strokeWidth ??= 10;
  layer.strokeColor ||= '#ffffff';
  layer.shadowRadius ??= 25;
  layer.shadowAlpha ??= 60;
  layer.shadowX ??= 0;
  layer.shadowY ??= 10;
  layer.shadowColor ||= '#000000';
}

export function publishBorderShadow(layer, host) {
  if (layer.strokeEnabled) {
    const borderColor = (host.parseHexColor
      ? host.parseHexColor(layer.strokeColor || '#ffffff')
      : [1, 1, 1, 1]).slice();
    if (layer.strokeColorAlpha !== undefined) {
      borderColor[3] = layer.strokeColorAlpha;
    }
    layer.border = {
      direction: layer.strokePosition || 'outside',
      color: borderColor,
      size: Number(layer.strokeWidth ?? 10),
      cap: layer.strokeCap || 'round',
      join: layer.strokeJoin || 'round',
      enabled: true,
    };
  } else {
    delete layer.border;
  }
  if (layer.shadowEnabled) {
    const shadowColor = (host.parseHexColor
      ? host.parseHexColor(layer.shadowColor || '#000000')
      : [0, 0, 0, 1]).slice();
    shadowColor[3] = Number(layer.shadowAlpha ?? 60) / 100;
    layer.shadow = {
      enabled: true,
      direction: 'outside',
      color: shadowColor,
      size: Number(layer.shadowRadius ?? 25),
      offset: [Number(layer.shadowX ?? 0), Number(layer.shadowY ?? 10)],
    };
  } else {
    delete layer.shadow;
  }
  layer.userTouched = true;
  host.isDirty = true;
  host.renderEngine?.renderAt?.(host.playheadTimeMs);
}
