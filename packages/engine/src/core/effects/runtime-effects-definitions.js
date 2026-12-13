import { sharedRuntimeState as state } from '../state/runtime-shared.js';
import { parseEffectXml } from '../../effects/xml/xml-parser.js';
import { parseShapeXml } from '../geometry/geometry.js';
import { setEffectFetcher } from '../../effects/webgl/engine/webgl-engine.js';

export function initRuntimeEffectsDefinitions(ctx) {
  const missingEffectIds = new Set();
  let shapeIndexPromise = null;

  function loadShapeIndex() {
    if (!shapeIndexPromise) {
      shapeIndexPromise = fetch('./shape-index.json').then((response) => response.json());
    }
    return shapeIndexPromise;
  }

  async function fetchShapeDefinition(shapeId) {
    const shapeIndex = await loadShapeIndex();
    const fileName = shapeIndex[shapeId];
    if (!fileName) throw new Error(`shape file for ${shapeId} not found`);
    try {
      const response = await fetch(`/api/shape-xml?id=${encodeURIComponent(shapeId)}`);
      if (response.ok) return parseShapeXml(await response.text(), fileName);
    } catch {}
    const fallback = await fetch(`../shapes/${fileName}`);
    if (!fallback.ok) throw new Error(`HTTP ${fallback.status} for ${fileName}`);
    return parseShapeXml(await fallback.text(), fileName);
  }

  const looksLikeHtml = (text) => /^\s*<(!doctype\s+html|html)/i.test(text);

  async function fillMissingCategory(definition, effectId, knownXml) {
    let xmlText = knownXml;
    if (xmlText == null
      && state.experimentConfig.enabled
      && state.experimentConfig.categoryMode !== 'off') {
      try {
        const response = await fetch(`/api/effect-xml?id=${encodeURIComponent(effectId)}`);
        if (response.ok) {
          const text = await response.text();
          if (!looksLikeHtml(text)) xmlText = text;
        }
      } catch {}
    }
    if (!xmlText) return;
    const match = /<effectDefinition\b[^>]*\bfamily\s*=\s*"([^"]*)"/i.exec(xmlText);
    definition.category = match ? match[1].trim().toLowerCase() : 'utility';
  }

  async function fetchEffectDefinition(effectId) {
    if (missingEffectIds.has(effectId)) {
      throw new Error(`effect file for ${effectId} not found`);
    }
    if (ctx.effectDefinitionCache.has(effectId)) {
      return ctx.effectDefinitionCache.get(effectId);
    }

    let fileName = String(effectId);
    let definition = null;
    let xmlText = null;

    try {
      const response = await fetch(`/api/effect-xml?id=${encodeURIComponent(effectId)}`);
      if (response.ok) {
        fileName = response.headers.get('X-Effect-File') || fileName;
        const text = await response.text();
        if (!looksLikeHtml(text)) xmlText = text;
      }
    } catch {}

    if (xmlText !== null) {
      definition = parseEffectXml(xmlText, fileName);
    } else {
      const effectIndex = await state.effectIndexPromise;
      const indexedFile = effectIndex[effectId]
        || effectIndex[effectId.split('.').pop()];
      if (!indexedFile) {
        missingEffectIds.add(effectId);
        throw new Error(`effect file for ${effectId} not found`);
      }
      fileName = indexedFile;
      const response = await fetch(`../effects/${indexedFile}`);
      if (!response.ok) {
        missingEffectIds.add(effectId);
        throw new Error(`HTTP ${response.status} for ${indexedFile}`);
      }
      xmlText = await response.text();
      if (looksLikeHtml(xmlText)) {
        missingEffectIds.add(effectId);
        throw new Error(`server returned HTML (not XML) for ../effects/${indexedFile}`);
      }
      definition = parseEffectXml(xmlText, fileName);
    }

    if (definition && definition.category === undefined) {
      await fillMissingCategory(definition, effectId, xmlText);
    }
    ctx.effectDefinitionCache.set(effectId, definition);
    return definition;
  }

  setEffectFetcher(fetchEffectDefinition);

  return { fetchShapeDefinition, fetchEffectDefinition };
}
