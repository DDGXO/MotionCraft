export function initRuntimeExportNames() {
  const mediaSchemePattern = /^motioncraft-media:/i;
  const videoExtensionPattern = /\.(mp4|webm|mov|m4v|ogv)$/i;
  const imageExtensionPattern = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
  const audioExtensionPattern = /\.(mp3|m4a|aac|wav|ogg|opus)$/i;

  function detectMediaKind(mimeType, filename) {
    const normalizedMime = String(mimeType || '').toLowerCase();
    if (normalizedMime.startsWith('video/')) return 'video';
    if (normalizedMime.startsWith('image/')) return 'image';
    if (normalizedMime.startsWith('audio/')) return 'audio';
    if (normalizedMime && !normalizedMime.startsWith('application/octet-stream')) return '';

    const name = String(filename || '');
    if (videoExtensionPattern.test(name)) return 'video';
    if (imageExtensionPattern.test(name)) return 'image';
    if (audioExtensionPattern.test(name)) return 'audio';
    return '';
  }

  function collectNameVariants(value) {
    const trimmed = String(value || '').trim();
    if (!trimmed) return [];

    const variants = new Set();
    const addVariant = (candidate) => {
      if (!candidate) return;
      const lowered = String(candidate).toLowerCase();
      variants.add(lowered);
      try {
        variants.add(decodeURIComponent(lowered));
      } catch {}
    };

    addVariant(trimmed);
    const withoutScheme = trimmed.replace(mediaSchemePattern, '');
    addVariant(withoutScheme);
    const baseName = withoutScheme.split(/[\\/]/).pop() || withoutScheme;
    addVariant(baseName);
    addVariant(baseName.replace(/\.[^.]+$/, ''));
    return [...variants];
  }

  function collectAlternateNames(entries, value) {
    const trimmed = String(value ?? '').trim();
    if (!trimmed) return [];

    const alternates = [];
    for (const entry of entries || []) {
      if (!entry) continue;
      if (entry.uri !== trimmed && entry.filename !== trimmed) continue;
      if (entry.filename) alternates.push(entry.filename);
      if (entry.uri && entry.uri !== trimmed) alternates.push(entry.uri);
    }
    return [...new Set(alternates)];
  }

  return {
    detectMediaKind,
    collectNameVariants,
    collectAlternateNames,
  };
}
