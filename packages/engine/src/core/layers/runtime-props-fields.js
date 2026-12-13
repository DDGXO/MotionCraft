import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import { normalizeBlendMode } from '../geometry/geometry.js';

export function initRuntimePropsFields(ctx) {
  const resolveLayer = (...args) => ctx.resolveLayer(...args);
  const getFontList = (...args) => ctx.getFontList(...args);
  const ensureGoogleFont = (...args) => ctx.ensureGoogleFont(...args);
  const plainFontName = (...args) => ctx.plainFontName(...args);
  const fontOptionsHtml = (...args) => ctx.fontOptionsHtml(...args);

  function colorInputValue(hex) {
    return /^#[0-9a-f]{9}$/i.test(hex) ? hex.slice(0, 7) : hex;
  }

  function fillTransformFields(panel, layer) {
    const transform = layer.transform || {};
    const location = (transform.location && transform.location.value) || [0, 0];
    const rotation = (transform.rotation && transform.rotation.value) || [0];
    const scale = (transform.scale && transform.scale.value) || [1, 1];
    const field = (selector) => panel.querySelector(selector);
    field('#mc-propX').value = Math.round(Number(location[0]) || 0);
    field('#mc-propY').value = Math.round(Number(location[1]) || 0);
    field('#mc-propR').value = (Number(rotation[0]) || 0).toFixed(1);
    field('#mc-propSX').value = (Number(scale[0]) * 100).toFixed(1);
    field('#mc-propSY').value = (Number(scale[1]) * 100).toFixed(1);
  }

  function fillBorderAndShadowFields(panel, layer) {
    const field = (selector) => panel.querySelector(selector);
    const border = layer.border;
    field('#mc-propBord').checked = Boolean(border && border.size > 0);
    field('#mc-propBordRow').style.display = field('#mc-propBord').checked ? '' : 'none';
    if (border) {
      field('#mc-propBordSize').value = border.size || 0;
      field('#mc-propBordDir').value = border.direction || 'outside';
      field('#mc-propBordColor').value = colorInputValue(runtime.colorChannelToHex(border.color));
    }

    const shadow = layer.shadow;
    field('#mc-propShad').checked = Boolean(
      shadow && shadow.enabled !== false
      && (shadow.size > 0 || (shadow.offset && (shadow.offset[0] || shadow.offset[1]))),
    );
    field('#mc-propShadRow').style.display = field('#mc-propShad').checked ? '' : 'none';
    if (shadow) {
      field('#mc-propShadSize').value = shadow.size || 0;
      field('#mc-propShadX').value = (shadow.offset || [0, 0])[0];
      field('#mc-propShadY').value = (shadow.offset || [0, 0])[1];
      field('#mc-propShadColor').value = colorInputValue(runtime.colorChannelToHex(shadow.color));
    }
  }

  function fillTextFields(panel, layer) {
    const isText = layer.tag === 'text';
    const section = panel.querySelector('#mc-sec-text');
    const row = panel.querySelector('#mc-propTextRow');
    if (section) section.style.display = isText ? '' : 'none';
    if (row) row.style.display = isText ? '' : 'none';
    if (!isText) return;

    const setValue = (selector, value) => {
      const input = panel.querySelector(selector);
      if (input) input.value = value;
    };
    setValue('#mc-propText', layer.textContent || '');
    setValue('#mc-propFontSize', layer.fontSize || 28);
    setValue('#mc-propTextAlign', layer.align || 'center');
    setValue('#mc-propLetterSpacing', layer.letterSpacing !== undefined ? layer.letterSpacing : 0);
    setValue('#mc-propLineSpacing', layer.lineSpacing !== undefined ? layer.lineSpacing : 1);

    const currentFont = plainFontName(layer);
    const fontSelect = panel.querySelector('#mc-propFont');
    if (fontSelect) {
      const fonts = getFontList();
      if (!fonts.includes(currentFont)) fonts.unshift(currentFont);
      fontSelect.innerHTML = fontOptionsHtml(fonts, currentFont);
    }
    ensureGoogleFont(currentFont);
  }

  function fillFillFields(panel, layer) {
    const hideFill = layer.tag === 'audio' || layer.fillKind === 'media';
    panel.querySelector('#mc-propFillRow').style.display = hideFill ? 'none' : '';
    if (hideFill) return;
    const hex = runtime.colorChannelToHex(layer.fillColor);
    panel.querySelector('#mc-propFill').value = hex;
    if (/^#[0-9a-f]{8}$/i.test(hex)) {
      panel.querySelector('#mc-propColor').value = hex.slice(0, 7);
    }
  }

  function fill3dFields(panel, layer) {
    const section = panel.querySelector('#mc-sec-3d');
    if (!section) return;
    const is3d = layer.tag === 'object3d' || layer.tag === 'light'
      || layer.tag === 'camera';
    section.style.display = is3d ? '' : 'none';
    if (!is3d) return;
    const transform = layer.transform || {};
    const channelValue = (channel, fallback) => (
      channel && Array.isArray(channel.value) && channel.value[0] !== undefined
        ? Number(channel.value[0]) : fallback
    );
    const setValue = (selector, value) => {
      const input = panel.querySelector(selector);
      if (input) input.value = value;
    };
    const location = (transform.location && transform.location.value) || [0, 0, 0];
    setValue('#mc-propZ', Math.round(Number(location[2]) || 0));
    setValue('#mc-propRX', channelValue(transform.rotationX, 0).toFixed(1));
    setValue('#mc-propRY', channelValue(transform.rotationY, 0).toFixed(1));
    setValue('#mc-propSZ', (channelValue(transform.scaleZ, 1) * 100).toFixed(1));

    const objectRow = panel.querySelector('#mc-prop3dObject');
    const lightRow = panel.querySelector('#mc-prop3dLight');
    if (objectRow) objectRow.style.display = layer.tag === 'object3d' ? '' : 'none';
    if (lightRow) lightRow.style.display = layer.tag === 'light' ? '' : 'none';
    if (layer.tag === 'object3d') {
      const settings = layer.object3d || {};
      const dimensions = settings.dimensions || [200, 200, 200];
      setValue('#mc-propPrimitive', settings.primitive || 'box');
      setValue('#mc-propDimX', Math.round(dimensions[0] || 200));
      setValue('#mc-propDimY', Math.round(dimensions[1] || 200));
      setValue('#mc-propDimZ', Math.round(dimensions[2] || 200));
      setValue('#mc-propRough',
        settings.roughness === undefined ? 0.55 : settings.roughness);
      setValue('#mc-propMetal',
        settings.metalness === undefined ? 0.05 : settings.metalness);
    }
    if (layer.tag === 'light') {
      const settings = layer.light || {};
      setValue('#mc-propLightKind', settings.kind || 'point');
      setValue('#mc-propLightIntensity',
        settings.intensity === undefined ? 1 : settings.intensity);
      setValue('#mc-propLightRange', settings.range || 0);
    }
  }

  function refreshPropsPanel() {
    const panel = document.getElementById('mc-props');
    if (!panel) return;
    const layer = ctx.selectedLayerId != null ? resolveLayer(ctx.selectedLayerId) : null;
    const elementBar = document.getElementById('mc-elembar');

    if (!layer) {
      panel.classList.remove('on');
      if (elementBar) elementBar.classList.remove('on');
      try {
        runtime.refreshElementBar(null);
      } catch {}
      return;
    }

    panel.classList.add('on');
    if (elementBar) elementBar.classList.add('on');
    try {
      runtime.refreshElementBar(layer);
    } catch {}

    fillTransformFields(panel, layer);
    try {
      runtime.refreshKeyframeButtons();
    } catch {}
    fillBorderAndShadowFields(panel, layer);

    panel.querySelector('#mc-pname2').textContent = layer.label || layer.id || 'Layer';
    panel.querySelector('#mc-ptype2').textContent = (layer.tag || '')
      + (layer.shapeType ? ` · ${layer.shapeType}` : '');

    const opacity = layer.transform && layer.transform.opacity && layer.transform.opacity.value
      ? Number(layer.transform.opacity.value[0])
      : 1;
    panel.querySelector('#mc-propOp').value = Math.round(opacity * 100);
    panel.querySelector('#mc-propOpv').textContent = `${Math.round(opacity * 100)}%`;
    panel.querySelector('#mc-propBlend').value = normalizeBlendMode(layer.blendMode);

    fillTextFields(panel, layer);
    fillFillFields(panel, layer);
    fill3dFields(panel, layer);
  }

  return { refreshPropsPanel };
}
