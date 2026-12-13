function stripLeadingHashMark(text) {
  const hashPosition = text.indexOf('#');
  const withoutHash = hashPosition === -1 ? text : text.slice(0, hashPosition) + text.slice(hashPosition + 1);
  return withoutHash.trim();
}

function hexToRgba(hex) {
  const digits = stripLeadingHashMark(String(hex || ''));
  const withAlpha = digits.length === 6 ? digits + 'ff' : digits;
  if (withAlpha.length !== 8) return [1, 1, 1, 1];
  const channels = [];
  for (let offset = 0; offset < 8; offset += 2) {
    channels.push(parseInt(withAlpha.slice(offset, offset + 2), 16) / 255);
  }
  return channels;
}

function channelToHexByte(channelValue) {
  const clamped = Math.max(0, Math.min(1, channelValue || 0));
  return Math.round(clamped * 255).toString(16).padStart(2, '0');
}

function rgbaToHex(channels) {
  if (!Array.isArray(channels)) return '#ffffff';
  const rgb = '#' + channelToHexByte(channels[0]) + channelToHexByte(channels[1]) + channelToHexByte(channels[2]);
  const alpha = channels[3] === undefined ? 1 : channels[3];
  return alpha < 1 ? rgb + channelToHexByte(alpha) : rgb;
}

export { hexToRgba, rgbaToHex };
