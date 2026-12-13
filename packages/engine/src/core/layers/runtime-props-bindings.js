import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';
import { parseHexColor } from '../easing/easing.js';

export function initRuntimePropsBindings(ctx) {
  const selectedLayer = (...args) => ctx.selectedLayer(...args);
  const renderAtPlayhead = (...args) => ctx.renderAtPlayhead(...args);
  const beginEdit = (...args) => ctx.beginEdit(...args);
  const commitEdit = (...args) => ctx.commitEdit(...args);
  const setKeyableValue = (...args) => ctx.setKeyableValue(...args);
  const ensureGoogleFont = (...args) => ctx.ensureGoogleFont(...args);
  const importFontFile = (...args) => ctx.importFontFile(...args);
  const refreshPropsPanel = (...args) => ctx.refreshPropsPanel(...args);

  const colorPalette = [
    '#ffff00', '#ff9900', '#ff0000', '#ff00cc', '#9900ff', '#0066ff',
    '#00ccff', '#00cc66', '#ffffff', '#999999', '#000000',
  ];

  function bindPropsAppearance(panel, field, liveRender) {
    const swatches = field('#mc-propSw');
    for (const color of colorPalette) {
      const swatch = document.createElement('i');
      swatch.style.background = color;
      swatch.title = color;
      swatch.addEventListener('click', () => {
        const layer = selectedLayer();
        if (!layer) return;
        beginEdit();
        layer.fillColor = parseHexColor(color);
        field('#mc-propFill').value = `${color}ff`;
        field('#mc-propColor').value = color;
        commitEdit();
      });
      swatches.appendChild(swatch);
    }

    field('#mc-pclose').addEventListener('click', () => {
      ctx.selectedLayerId = null;
      panel.classList.remove('on');
    });

    const opacityInput = field('#mc-propOp');
    opacityInput.addEventListener('input', () => {
      const layer = selectedLayer();
      if (!layer || !layer.transform) return;
      runtime.activeCurveProperty = 'op';
      beginEdit();
      layer.transform.opacity = layer.transform.opacity || { value: [1], keyframes: [] };
      setKeyableValue(layer.transform.opacity, Number(opacityInput.value) / 100, layer);
      field('#mc-propOpv').textContent = `${opacityInput.value}%`;
      liveRender();
    });
    opacityInput.addEventListener('change', commitEdit);

    field('#mc-propBlend').addEventListener('change', (event) => {
      const layer = selectedLayer();
      if (!layer) return;
      beginEdit();
      layer.blendMode = event.target.value;
      commitEdit();
    });

    const fillTextInput = field('#mc-propFill');
    fillTextInput.addEventListener('change', () => {
      const rawValue = String(fillTextInput.value || '').trim();
      if (!/^#?[0-9a-f]{6,8}$/i.test(rawValue)) {
        refreshPropsPanel();
        return;
      }
      const hex = rawValue[0] === '#' ? rawValue.slice(1) : rawValue;
      const fullHex = hex.length === 6 ? `${hex}ff` : hex;
      const layer = selectedLayer();
      if (!layer) return;
      beginEdit();
      layer.fillColor = parseHexColor(`#${fullHex}`);
      commitEdit();
    });

    const fillColorInput = field('#mc-propColor');
    fillColorInput.addEventListener('input', (event) => {
      const layer = selectedLayer();
      if (!layer) return;
      beginEdit();
      layer.fillColor = parseHexColor(String(event.target.value));
      liveRender();
      fillTextInput.value = `${String(event.target.value)}ff`;
    });
    fillColorInput.addEventListener('change', commitEdit);
  }

  function bindPropsTransform(panel, field) {
    let scaleLinked = true;
    const selectedTransform = () => {
      const layer = selectedLayer();
      return layer && layer.transform ? layer.transform : null;
    };
    const bindTransformChange = (selector, activeProperty, applyChange) => {
      field(selector).addEventListener('change', () => {
        runtime.activeCurveProperty = activeProperty;
        const layer = selectedLayer();
        if (layer) layer.userTouched = true;
        const transform = selectedTransform();
        if (!transform) return;
        applyChange(transform);
      });
    };
    const locationValues = (transform) => [
      Number(field('#mc-propX').value) || 0,
      Number(field('#mc-propY').value) || 0,
      (transform.location.value && transform.location.value[2]) || 0,
    ];

    field('#mc-propLink').addEventListener('click', () => {
      scaleLinked = !scaleLinked;
      field('#mc-propLink').classList.toggle('on', scaleLinked);
    });
    bindTransformChange('#mc-propX', 'loc', (transform) => {
      beginEdit();
      setKeyableValue(transform.location, locationValues(transform));
      commitEdit();
    });
    bindTransformChange('#mc-propY', 'loc', (transform) => {
      beginEdit();
      setKeyableValue(transform.location, locationValues(transform));
      commitEdit();
    });
    bindTransformChange('#mc-propR', 'rot', (transform) => {
      beginEdit();
      setKeyableValue(transform.rotation, Number(field('#mc-propR').value) || 0);
      commitEdit();
    });
    bindTransformChange('#mc-propSX', 'sc', (transform) => {
      const scaleX = (Number(field('#mc-propSX').value) || 0) / 100;
      if (scaleLinked) field('#mc-propSY').value = field('#mc-propSX').value;
      beginEdit();
      setKeyableValue(transform.scale, [
        scaleX,
        scaleLinked ? scaleX : (Number(field('#mc-propSY').value) || 0) / 100,
      ]);
      commitEdit();
    });
    bindTransformChange('#mc-propSY', 'sc', (transform) => {
      const scaleY = (Number(field('#mc-propSY').value) || 0) / 100;
      if (scaleLinked) field('#mc-propSX').value = field('#mc-propSY').value;
      beginEdit();
      setKeyableValue(transform.scale, [
        scaleLinked ? scaleY : (Number(field('#mc-propSX').value) || 0) / 100,
        scaleY,
      ]);
      commitEdit();
    });
  }

  function bindPropsBorderShadow(panel, field) {
    const borderToggle = field('#mc-propBord');
    const applyBorder = (commitAfter) => {
      const layer = selectedLayer();
      if (!layer) return;
      beginEdit();
      if (borderToggle.checked) {
        const size = Math.max(0, Number(field('#mc-propBordSize').value) || 4);
        const color = String(field('#mc-propBordColor').value || '#ffffff');
        layer.border = {
          direction: field('#mc-propBordDir').value || 'outside',
          color: parseHexColor(color),
          size,
          enabled: true,
        };
        field('#mc-propBordSize').value = size;
      } else {
        delete layer.border;
      }
      if (commitAfter) runtime.isDirty = true;
      try {
        renderAtPlayhead();
      } catch {}
      if (commitAfter) commitEdit();
    };
    borderToggle.addEventListener('change', () => {
      field('#mc-propBordRow').style.display = borderToggle.checked ? '' : 'none';
      applyBorder(true);
    });
    field('#mc-propBordSize').addEventListener('change', () => applyBorder(true));
    field('#mc-propBordDir').addEventListener('change', () => applyBorder(true));
    field('#mc-propBordColor').addEventListener('input', () => applyBorder(false));
    field('#mc-propBordColor').addEventListener('change', commitEdit);

    const shadowToggle = field('#mc-propShad');
    const applyShadow = (commitAfter) => {
      const layer = selectedLayer();
      if (!layer) return;
      beginEdit();
      if (shadowToggle.checked) {
        const size = Math.max(0, Number(field('#mc-propShadSize').value) || 8);
        const color = String(field('#mc-propShadColor').value || '#000000');
        layer.shadow = {
          enabled: true,
          direction: 'outside',
          color: parseHexColor(`${color}80`),
          size,
          offset: [
            Number(field('#mc-propShadX').value) || 0,
            Number(field('#mc-propShadY').value) || 4,
          ],
        };
        field('#mc-propShadSize').value = size;
      } else {
        delete layer.shadow;
      }
      if (commitAfter) runtime.isDirty = true;
      try {
        renderAtPlayhead();
      } catch {}
      if (commitAfter) commitEdit();
    };
    shadowToggle.addEventListener('change', () => {
      field('#mc-propShadRow').style.display = shadowToggle.checked ? '' : 'none';
      applyShadow(true);
    });
    field('#mc-propShadSize').addEventListener('change', () => applyShadow(true));
    field('#mc-propShadX').addEventListener('change', () => applyShadow(true));
    field('#mc-propShadY').addEventListener('change', () => applyShadow(true));
    field('#mc-propShadColor').addEventListener('input', () => applyShadow(false));
    field('#mc-propShadColor').addEventListener('change', commitEdit);
  }

  function bindPropsText(panel, field, liveRender) {
    const selectedTextLayer = () => {
      const layer = selectedLayer();
      return layer && layer.tag === 'text' ? layer : null;
    };
    const bindLiveTextInput = (selector, applyValue) => {
      const input = field(selector);
      if (!input) return;
      input.addEventListener('input', () => {
        const layer = selectedTextLayer();
        if (!layer) return;
        beginEdit();
        applyValue(layer, input);
        liveRender();
      });
      input.addEventListener('change', commitEdit);
    };

    bindLiveTextInput('#mc-propText', (layer, input) => {
      layer.textContent = input.value;
    });

    const fontSelect = field('#mc-propFont');
    if (fontSelect) {
      fontSelect.addEventListener('change', () => {
        const layer = selectedTextLayer();
        if (!layer) return;
        beginEdit();
        const chosenFont = fontSelect.value;
        ensureGoogleFont(chosenFont);
        const isCustomFont = runtime.renderEngine
          && runtime.renderEngine.customFonts
          && runtime.renderEngine.customFonts.has(chosenFont);
        layer.font = isCustomFont ? chosenFont : `googlefonts?name=${encodeURIComponent(chosenFont)}`;
        runtime.isDirty = true;
        try {
          renderAtPlayhead();
        } catch {}
        commitEdit();
      });
    }

    const fontImportButton = field('#mc-propFontImport');
    const fontFileInput = field('#mc-propFontFile');
    if (fontImportButton && fontFileInput) {
      fontImportButton.addEventListener('click', () => fontFileInput.click());
      fontFileInput.addEventListener('change', async (event) => {
        const file = event.target.files && event.target.files[0];
        if (!file) return;
        try {
          const fontName = await importFontFile(file);
          if (!fontName) return;
          const layer = selectedTextLayer();
          if (layer) {
            beginEdit();
            layer.font = `imported?name=${encodeURIComponent(file.name)}`;
            commitEdit();
          }
          refreshPropsPanel();
          runtime.appendLogMessage(`[FONT] Font ${fontName} imported successfully.`);
        } catch (error) {
          alert(`Failed to import font: ${error.message}`);
        }
      });
    }

    bindLiveTextInput('#mc-propFontSize', (layer, input) => {
      layer.fontSize = Math.max(1, Number(input.value) || 28);
    });

    const alignSelect = field('#mc-propTextAlign');
    if (alignSelect) {
      alignSelect.addEventListener('change', () => {
        const layer = selectedTextLayer();
        if (!layer) return;
        beginEdit();
        layer.align = alignSelect.value;
        commitEdit();
      });
    }

    bindLiveTextInput('#mc-propLetterSpacing', (layer, input) => {
      layer.letterSpacing = Number(input.value) || 0;
    });
    bindLiveTextInput('#mc-propLineSpacing', (layer, input) => {
      layer.lineSpacing = Math.max(0.1, Number(input.value) || 1);
    });
  }

  function bindProps3d(panel, field) {
    const ensureChannel = (transform, name, fallback) => {
      if (!transform[name]) {
        transform[name] = { value: [fallback], keyframes: [] };
      }
      return transform[name];
    };
    const bindAxis = (selector, property, applyChange) => {
      const input = field(selector);
      if (!input) return;
      input.addEventListener('change', () => {
        runtime.activeCurveProperty = property;
        const layer = selectedLayer();
        if (!layer || !layer.transform) return;
        layer.userTouched = true;
        beginEdit();
        applyChange(layer, Number(input.value) || 0);
        commitEdit();
      });
    };
    bindAxis('#mc-propZ', 'loc', (layer, value) => {
      const location = layer.transform.location;
      const current = Array.isArray(location.value) ? location.value : [0, 0, 0];
      setKeyableValue(location, [current[0] || 0, current[1] || 0, value], layer);
    });
    bindAxis('#mc-propRX', 'rotX', (layer, value) => {
      setKeyableValue(ensureChannel(layer.transform, 'rotationX', 0), value, layer);
    });
    bindAxis('#mc-propRY', 'rotY', (layer, value) => {
      setKeyableValue(ensureChannel(layer.transform, 'rotationY', 0), value, layer);
    });
    bindAxis('#mc-propSZ', 'scZ', (layer, value) => {
      setKeyableValue(ensureChannel(layer.transform, 'scaleZ', 1), value / 100, layer);
    });

    const bindObjectField = (selector, applyChange) => {
      const input = field(selector);
      if (!input) return;
      input.addEventListener('change', () => {
        const layer = selectedLayer();
        if (!layer) return;
        beginEdit();
        applyChange(layer, input);
        commitEdit();
      });
    };
    bindObjectField('#mc-propPrimitive', (layer, input) => {
      layer.object3d = layer.object3d || {};
      layer.object3d.primitive = input.value;
      runtime.appendLogMessage('[3D] Primitive: ' + input.value);
    });
    for (const [selector, axis] of [
      ['#mc-propDimX', 0], ['#mc-propDimY', 1], ['#mc-propDimZ', 2],
    ]) {
      bindObjectField(selector, (layer, input) => {
        layer.object3d = layer.object3d || {};
        const dimensions = Array.isArray(layer.object3d.dimensions)
          ? layer.object3d.dimensions.slice()
          : [200, 200, 200];
        dimensions[axis] = Math.max(1, Number(input.value) || 1);
        layer.object3d.dimensions = dimensions;
      });
    }
    bindObjectField('#mc-propRough', (layer, input) => {
      layer.object3d = layer.object3d || {};
      layer.object3d.roughness = Math.max(0, Math.min(1, Number(input.value) || 0));
    });
    bindObjectField('#mc-propMetal', (layer, input) => {
      layer.object3d = layer.object3d || {};
      layer.object3d.metalness = Math.max(0, Math.min(1, Number(input.value) || 0));
    });
    bindObjectField('#mc-propLightKind', (layer, input) => {
      layer.light = layer.light || {};
      layer.light.kind = input.value;
      runtime.appendLogMessage('[3D] Light type: ' + input.value);
    });
    bindObjectField('#mc-propLightIntensity', (layer, input) => {
      layer.light = layer.light || {};
      layer.light.intensity = Math.max(0, Number(input.value) || 0);
    });
    bindObjectField('#mc-propLightRange', (layer, input) => {
      layer.light = layer.light || {};
      layer.light.range = Math.max(0, Number(input.value) || 0);
    });
  }

  function appendPropsKeyframeRow(panel) {
    const keyframeHeading = document.createElement('div');
    keyframeHeading.className = 'mc-props-sec';
    keyframeHeading.id = 'mc-sec-kf';
    keyframeHeading.textContent = 'Keyframe';

    const keyframeRow = document.createElement('div');
    keyframeRow.className = 'mc-props-row';
    keyframeRow.style.cssText = 'flex-wrap:wrap;gap:5px';

    const keyframeButtons = [
      ['P', 'loc'],
      ['R', 'rot'],
      ['RX', 'rotX'],
      ['RY', 'rotY'],
      ['S', 'sc'],
      ['O', 'op'],
    ];
    for (const [label, property] of keyframeButtons) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.keyframeProperty = property;
      button.textContent = `◇ ${label}`;
      button.title = 'Add keyframe';
      button.addEventListener('click', () => {
        runtime.activeCurveProperty = property;
        runtime.insertKeyframe(property);
      });
      keyframeRow.appendChild(button);
    }

    const curveButton = document.createElement('button');
    curveButton.type = 'button';
    curveButton.className = 'btn sm';
    curveButton.id = 'mc-open-curve';
    curveButton.textContent = 'Curve…';
    curveButton.disabled = true;
    curveButton.title = 'Open curve editor';
    curveButton.addEventListener('click', () => runtime.openCurveEditor());
    keyframeRow.appendChild(curveButton);

    panel.appendChild(keyframeHeading);
    panel.appendChild(keyframeRow);
  }

  return {
    bindPropsAppearance,
    bindPropsTransform,
    bindProps3d,
    bindPropsBorderShadow,
    bindPropsText,
    appendPropsKeyframeRow,
  };
}
