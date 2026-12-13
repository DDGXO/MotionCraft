import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';

export function initRuntimeLayersEditStyle(ops) {
  const { copyLayer, commitEdit, redrawTimeline } = ops;

  function pickFields(source, fields) {
    const picked = {};
    fields.forEach((field) => {
      picked[field] = source[field];
    });
    return picked;
  }

  function clonedOrNull(value) {
    return value ? copyLayer(value) : null;
  }

  function captureLayerStyle(layer) {
    const source = layer || runtime.currentLayer();
    if (!source) return;

    const paint = pickFields(source, ['fillColor', 'fillKind', 'fillImageRef', 'fillVideoRef']);
    paint.gradient = clonedOrNull(source.gradient);
    paint.src = source.src;

    const outline = pickFields(source, [
      'strokeEnabled',
      'strokeColor',
      'strokeWidth',
      'strokeCap',
      'strokeJoin',
      'strokePosition',
      'strokeAlign',
      'strokeDash',
      'shadowEnabled',
      'shadowColor',
      'shadowRadius',
      'shadowX',
      'shadowY',
      'shadowAlpha',
    ]);
    outline.border = clonedOrNull(source.border);
    outline.shadow = clonedOrNull(source.shadow);

    const placement = {
      transform: clonedOrNull(source.transform),
      location: clonedOrNull(source.location),
      scale: clonedOrNull(source.scale),
      rotation: source.rotation != null ? source.rotation : null,
      skew: source.skew != null ? source.skew : null,
      pivot: clonedOrNull(source.pivot),
    };

    window.__mcClipboardStyle = {
      sourceId: source.id,
      sourceLabel: source.label || source.id,
      colorFill: paint,
      borderShadow: outline,
      blendingOpacity: {
        opacity: source.opacity != null ? source.opacity : 1,
        blendMode: source.blendMode || 'normal',
        maskType: source.maskType,
      },
      moveTransform: placement,
      text:
        source.text != null
          ? pickFields(source, [
              'text',
              'fontFamily',
              'fontSize',
              'textAlign',
              'textColor',
              'lineHeight',
              'letterSpacing',
            ])
          : null,
      effects: Array.isArray(source.effects)
        ? copyLayer(source.effects)
        : source.visualEffects
          ? copyLayer(source.visualEffects)
          : [],
      speed: source.speed != null ? source.speed : source.timeScale != null ? source.timeScale : 1.0,
      volume: source.gain != null ? clonedOrNull(source.gain) ?? source.gain : null,
    };
    runtime.appendLogMessage('Layer style copied');
    return window.__mcClipboardStyle;
  }

  function assignDefinedValues(layer, section, fields) {
    fields.forEach((field) => {
      if (section[field] !== undefined) layer[field] = section[field];
    });
  }

  // Capability flags per layer tag. A pasted style section only lands
  // on layer types that support it, so shape paint never sticks to a
  // camera, null object, or audio layer.
  function styleFlagsFor(layer) {
    if (layer.tag === 'audio') {
      return { fill: false, border: false, blending: false, transform: false, effects: false, text: false, volume: true };
    }
    if (layer.tag === 'camera' || layer.tag === 'null') {
      return { fill: false, border: false, blending: false, transform: true, effects: true, text: false, volume: false };
    }
    return {
      fill: true,
      border: true,
      blending: true,
      transform: true,
      effects: true,
      text: layer.tag === 'text',
      volume: true,
    };
  }

  function applyStyleToLayer(layer, style, options) {
    const flags = styleFlagsFor(layer);
    if (flags.fill && options.colorFill !== false && style.colorFill) {
      assignDefinedValues(layer, style.colorFill, ['fillColor', 'fillKind', 'fillImageRef', 'fillVideoRef']);
      if (style.colorFill.gradient) layer.gradient = copyLayer(style.colorFill.gradient);
      assignDefinedValues(layer, style.colorFill, ['src']);
    }
    if (flags.border && options.borderShadow !== false && style.borderShadow) {
      Object.assign(layer, copyLayer(style.borderShadow));
    }
    if (flags.blending && options.blendingOpacity !== false && style.blendingOpacity) {
      assignDefinedValues(layer, style.blendingOpacity, ['opacity', 'blendMode', 'maskType']);
    }
    if (flags.transform && options.moveTransform !== false && style.moveTransform) {
      const placement = style.moveTransform;
      if (placement.transform) layer.transform = copyLayer(placement.transform);
      if (placement.location) layer.location = copyLayer(placement.location);
      if (placement.scale) layer.scale = copyLayer(placement.scale);
      if (placement.rotation !== null) layer.rotation = placement.rotation;
      if (placement.skew !== null) layer.skew = placement.skew;
      if (placement.pivot) layer.pivot = copyLayer(placement.pivot);
    }
    if (flags.text && options.text !== false && style.text) {
      ['fontFamily', 'fontSize', 'textAlign', 'textColor', 'lineHeight', 'letterSpacing'].forEach(
        (field) => {
          if (style.text[field]) layer[field] = style.text[field];
        },
      );
    }
    if (flags.effects && options.effects !== false && style.effects) {
      layer.effects = copyLayer(style.effects);
      if (layer.visualEffects) layer.visualEffects = copyLayer(style.effects);
    }
    if (flags.fill && options.speed !== false && style.speed != null) {
      layer.speed = style.speed;
      layer.timeScale = style.speed;
    }
    if (flags.volume && options.volume !== false && style.volume != null) {
      layer.gain = copyLayer(style.volume);
    }
  }

  function applyClipboardStyle(options = {}) {
    const style = window.__mcClipboardStyle;
    if (!style) {
      runtime.appendLogMessage('No layer style copied yet');
      return;
    }
    const selectedIds = runtime.selectedLayerIds && runtime.selectedLayerIds.size
      ? runtime.selectedIdList()
      : [];
    const targets = selectedIds.length
      ? selectedIds.map((id) => runtime.resolveLayer(id)).filter(Boolean)
      : [runtime.currentLayer()].filter(Boolean);
    if (!targets.length) {
      runtime.appendLogMessage('Choose a target layer first');
      return;
    }

    const snapshot = runtime.sceneSnapshot();
    targets.forEach((layer) => applyStyleToLayer(layer, style, options));
    commitEdit(snapshot);
    redrawTimeline();
    runtime.appendLogMessage('Layer style pasted');
    runtime.scheduleProjectSave();
  }

  function selectEveryLayer() {
    const layers = (runtime.activeScene && runtime.activeScene.layers) || [];
    runtime.selectedLayerIds.clear();
    layers.forEach((layer) => {
      if (layer && layer.id) runtime.selectedLayerIds.add(layer.id);
    });
    runtime.refreshSelectionUi();
  }

  function toggleLayerSelection(layer) {
    if (!layer || !layer.id) return;
    if (!runtime.selectedLayerIds.size) {
      const current = runtime.currentLayer();
      if (current && current.id && current.id !== layer.id) {
        runtime.selectedLayerIds.add(current.id);
      }
    }
    if (runtime.selectedLayerIds.has(layer.id)) runtime.selectedLayerIds.delete(layer.id);
    else {
      runtime.selectedLayerIds.add(layer.id);
      if (runtime.selectLayer) runtime.selectLayer(layer);
    }
    runtime.refreshSelectionUi();
  }

  function removeLayer(layer) {
    const siblings = runtime.findParentArray(layer);
    if (!siblings) return;
    const position = siblings.indexOf(layer);
    if (position < 0) return;

    const snapshot = runtime.sceneSnapshot();
    siblings.splice(position, 1);
    commitEdit(snapshot);
    runtime.appendLogMessage('[EDIT] Delete layer "' + (layer.label || layer.id) + '"');
    try {
      runtime.rebuildAudioTracks();
    } catch {}
    redrawTimeline();
  }

  return {
    captureLayerStyle,
    applyClipboardStyle,
    selectEveryLayer,
    toggleLayerSelection,
    removeLayer,
  };
}
