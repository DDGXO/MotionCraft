import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';

export function initRuntimePropsFonts(ctx) {
  const renderAtPlayhead = (...args) => ctx.renderAtPlayhead(...args);

  const defaultFonts = [
    'Roboto', 'Space Grotesk', 'Montserrat', 'Poppins', 'Oswald', 'Bebas Neue',
    'Inter', 'Playfair Display', 'Anton', 'Pacifico', 'Caveat', 'Dancing Script',
    'Cinzel', 'Permanent Marker', 'Raleway', 'Merriweather', 'Lobster', 'Roboto Mono',
    'Comic Neue', 'Fredoka', 'Kanit', 'Outfit', 'Comfortaa', 'Rubik', 'Righteous',
    'Bungee', 'Abril Fatface', 'Titan One', 'Alfa Slab One', 'Archivo Black',
    'Syne', 'Work Sans', 'Plus Jakarta Sans', 'DM Sans', 'Urbanist',
  ];

  function getFontList() {
    const customFonts = runtime.renderEngine && runtime.renderEngine.customFonts
      ? Array.from(runtime.renderEngine.customFonts.keys()).filter((font) => !font.includes('/'))
      : [];
    const windowFonts = typeof window !== 'undefined' && window.motioncraftFonts
      ? window.motioncraftFonts.map((font) => font.name)
      : [];
    return Array.from(new Set([...customFonts, ...windowFonts, ...defaultFonts]));
  }

  function ensureGoogleFont(fontName) {
    if (!fontName || fontName === 'Roboto' || fontName === 'sans-serif') return;
    if (runtime.renderEngine && runtime.renderEngine.customFonts
      && runtime.renderEngine.customFonts.has(fontName)) return;
    if (typeof document !== 'undefined' && document.querySelector(`link[data-font="${fontName}"]`)) return;

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.dataset.font = fontName;
    const family = encodeURIComponent(fontName).replace(/%20/g, '+');
    link.href = `https://fonts.googleapis.com/css2?family=${family}:wght@300;400;500;600;700;800;900&display=swap`;
    document.head.appendChild(link);

    if (document.fonts && document.fonts.load) {
      document.fonts.load(`16px "${fontName}"`).then(() => {
        runtime.isDirty = true;
        try {
          renderAtPlayhead();
        } catch {}
      }).catch(() => {});
    }
  }

  async function importFontFile(file) {
    if (!file) return null;
    const fontName = file.name.replace(/\.[^/.]+$/, '');
    await window.MC.loadFont(fontName, file);
    if (runtime.renderEngine) runtime.renderEngine.customFonts.set(fontName, fontName);
    if (typeof window !== 'undefined' && window.motioncraftFonts) {
      window.motioncraftFonts.unshift({ name: fontName, family: fontName, popular: true });
    }
    ensureGoogleFont(fontName);
    return fontName;
  }

  function plainFontName(layer) {
    let name = layer.font || 'Roboto';
    if (name.includes('name=')) {
      const match = name.match(/name=([^&]+)/);
      if (match) name = decodeURIComponent(match[1]).replace(/\.[^/.]+$/, '');
    }
    return name;
  }

  function fontOptionsHtml(fonts, selectedFont) {
    return fonts
      .map((font) => `<option value="${font}"${font === selectedFont ? ' selected' : ''}>${font}</option>`)
      .join('');
  }

  return {
    getFontList,
    ensureGoogleFont,
    importFontFile,
    plainFontName,
    fontOptionsHtml,
  };
}
