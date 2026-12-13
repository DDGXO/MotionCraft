import { sharedRuntimeState as state } from '../state/runtime-shared.js';
import { parseHexColor } from '../easing/easing.js';

export function initRuntimeFxCatalog(ctx) {
  const log = (message) => state.appendLogMessage(message);
  const markDirty = () => { state.isDirty = true; };

  function renderPreview() {
    try {
      if (state.renderEngine) state.renderEngine.renderAt(state.playheadTimeMs);
    } catch {}
  }

  async function loadEffectCatalog() {
    if (ctx.effectCatalogCache) return ctx.effectCatalogCache;
    const index = await (await fetch('./effect-index.json')).json();
    const seenFiles = new Set();
    const entries = [];
    for (const id of Object.keys(index)) {
      const fileName = index[id];
      if (typeof fileName !== 'string' || !fileName.endsWith('.xml')) continue;
      if (seenFiles.has(fileName)) continue;
      seenFiles.add(fileName);
      entries.push({ id, fileName });
    }

    const catalog = [];
    for (let start = 0; start < entries.length; start += 24) {
      const batch = entries.slice(start, start + 24);
      const loaded = await Promise.all(batch.map(async (entry) => {
        let xml = '';
        try {
          const response = await fetch(`./effects/${entry.fileName}`);
          if (response.ok) xml = await response.text();
        } catch {}
        const nameMatch = /<effectDefinition\b[^>]*\btitle="([^"]*)"/.exec(xml);
        const categoryMatch = /<effectDefinition\b[^>]*\bfamily="([^"]*)"/.exec(xml);
        return {
          id: entry.id,
          fileName: entry.fileName,
          name: nameMatch ? nameMatch[1] : entry.id,
          category: categoryMatch ? categoryMatch[1] : 'utility',
          xml,
        };
      }));
      catalog.push(...loaded);
    }

    ctx.effectCatalogCache = {
      list: catalog,
      byId: new Map(catalog.map((entry) => [entry.id, entry])),
    };
    return ctx.effectCatalogCache;
  }

  function buildEffectFromXml(xml, id) {
    try {
      const documentNode = new DOMParser().parseFromString(xml, 'text/xml');
      const effectElement = documentNode.querySelector('effectDefinition');
      if (!effectElement) return null;

      const params = [];
      effectElement.querySelectorAll('settings > *').forEach((paramElement) => {
        const paramId = paramElement.getAttribute('key');
        if (!paramId) return;
        const tagName = paramElement.tagName;
        const defaultValue = paramElement.getAttribute('value');
        const numericList = (defaultValue || '').split(',').map(Number);

        let dataType;
        let value;
        if (tagName === 'numeric' || tagName === 'range') {
          dataType = 'float';
          value = [Number(defaultValue) || 0];
        } else if (tagName === 'toggle') {
          dataType = 'bool';
          value = [defaultValue === 'true' || defaultValue === '1' ? 1 : 0];
        } else if (tagName === 'color') {
          dataType = 'color';
          value = parseHexColor(defaultValue || '#ffffff');
        } else if (tagName === 'vector2') {
          dataType = 'vec2';
          value = numericList;
        } else if (tagName === 'vector3' || tagName === 'color-wheel') {
          dataType = 'vec3';
          value = numericList;
        } else if (tagName === 'choice') {
          dataType = 'int';
          value = [parseInt(defaultValue) || 0];
        } else if (tagName === 'rotation') {
          dataType = 'rotation';
          value = [0, 0, 0];
        } else {
          return;
        }

        if (!Array.isArray(value)) value = [Number(value) || 0];
        while (dataType === 'vec2' && value.length < 2) value.push(0);
        while (dataType === 'vec3' && value.length < 3) value.push(0);
        params.push({
          id: paramId,
          dataType,
          channel: { value, keyframes: [] },
        });
      });

      return {
        id,
        shortId: String(id).split('.').pop(),
        applyLocally: true,
        hidden: false,
        params,
      };
    } catch {
      return null;
    }
  }

  function readParamDefinition(entry, paramId) {
    if (!entry || !entry.xml) return null;
    const escapedId = paramId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`<[a-z-]+[^>]*\\bkey="${escapedId}"[^>]*>`, 'i').exec(entry.xml);
    if (!match) return null;
    const tagText = match[0];
    const numberAttribute = (name, fallback) => {
      const attributeMatch = tagText.match(new RegExp(`${name}="(-?[\\d.]+)"`));
      return attributeMatch ? Number(attributeMatch[1]) : fallback;
    };
    const choiceBody = new RegExp(
      `<choice\\b[^>]*\\bkey="${escapedId}"[^>]*>([\\s\\S]*?)</choice>`, 'i',
    ).exec(entry.xml);
    const listAttribute = (text, name) => {
      const attributeMatch = text.match(new RegExp(`${name}="([^"]*)"`));
      return attributeMatch
        ? attributeMatch[1].split(',').map((item) => item.trim()).filter(Boolean)
        : [];
    };
    return {
      min: numberAttribute('minimum', 0),
      max: numberAttribute('maximum', 100),
      step: numberAttribute('increment', 0.01),
      choices: choiceBody
        ? [...choiceBody[1].matchAll(/<option\b[^>]*\blabel="([^"]*)"/g)].map((option) => option[1])
        : [],
      choiceActivates: choiceBody
        ? [...choiceBody[1].matchAll(/<option\b[^>]*>/g)]
          .map((option) => listAttribute(option[0], 'activates'))
        : [],
      activates: listAttribute(tagText, 'activates'),
      initiallyEnabled: !/\binitiallyEnabled="false"/.test(tagText),
      isPercent: /\bvalueKind="percentage"/.test(tagText),
      isAngleDegrees: /\bvalueKind="degrees"/.test(tagText),
    };
  }

  function writeChannelValue(channel, value, animate, layer) {
    channel.value = Array.isArray(value) ? value : [value];
    if (!animate && !(channel.keyframes && channel.keyframes.length)) return;
    if (!channel.keyframes) channel.keyframes = [];
    const owner = layer
      || (state.resolveLayer && state.selectedLayerId != null
        ? state.resolveLayer(state.selectedLayerId)
        : null);
    const timeSec = state.playheadTimeMs / 1000
      - ((owner && owner.startMs) || 0) / 1000;
    const existingIndex = channel.keyframes.findIndex(
      (keyframe) => Math.abs(Number(keyframe.timeSec) - timeSec) < 0.001,
    );
    const keyframe = { timeSec: timeSec, value: channel.value, easing: null, easingCurve: null };
    if (existingIndex >= 0) channel.keyframes[existingIndex] = keyframe;
    else channel.keyframes.push(keyframe);
    channel.keyframes.sort((left, right) => left.timeSec - right.timeSec);
  }

  async function addEffectToLayer(layer, entry) {
    const effect = buildEffectFromXml(entry.xml, entry.id);
    if (!effect) {
      log(`[FX] failed to parse effect ${entry.id}`);
      return;
    }
    const snapshot = state.sceneSnapshot();
    layer.effects.push(effect);
    state.pushUndo(snapshot);
    markDirty();
    log(`[FX] Added effect "${entry.name}" to "${layer.label || layer.id}"`);
    await state.refreshMediaKeepingGroup();
    if (state.renderEngine) state.renderEngine.renderAt(state.playheadTimeMs);
  }

  return {
    renderPreview,
    loadEffectCatalog,
    buildEffectFromXml,
    readParamDefinition,
    writeChannelValue,
    addEffectToLayer,
  };
}
