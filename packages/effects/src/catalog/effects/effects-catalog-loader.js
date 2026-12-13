import effectCategoryData from '../../../effect-categories.json' with { type: 'json' };
import { effectThumbnail } from './effect-artwork.js';

const EFFECT_FAMILIES = effectCategoryData;

let rememberedCatalog = null;

async function requestJsonDocument(address) {
  try {
    const response = await fetch(address);
    if (!response.ok) return { succeeded: false, payload: null };
    return { succeeded: true, payload: await response.json() };
  } catch {
    return { succeeded: false, payload: null };
  }
}

function titleFromEffectId(effectId) {
  const lastSegment = effectId.split('.').pop();
  return 'Effect ' + lastSegment;
}

function catalogEntryFromIndexPair([effectId, fileName]) {
  return {
    id: effectId,
    file: fileName,
    name: titleFromEffectId(effectId),
    category: 'utility',
    categoryLabel: 'Backdrop and Utility',
    desc: '',
    tags: [],
    thumb: effectThumbnail({ id: effectId, category: 'utility' }),
    settings: []
  };
}

async function buildCatalogFromIndex() {
  const indexReply = await requestJsonDocument('/effect-index.json');
  if (!indexReply.succeeded) return null;
  try {
    return Object.entries(indexReply.payload).map(catalogEntryFromIndexPair);
  } catch {
    return null;
  }
}

async function loadEffectCatalog() {
  if (rememberedCatalog) return rememberedCatalog;

  const catalogReply = await requestJsonDocument('/effects-catalog.json');
  if (catalogReply.succeeded) rememberedCatalog = catalogReply.payload;

  if (!rememberedCatalog || !Array.isArray(rememberedCatalog)) {
    const rebuilt = await buildCatalogFromIndex();
    if (rebuilt) rememberedCatalog = rebuilt;
  }

  if (!rememberedCatalog) rememberedCatalog = [];
  // Thumbnails are generated in code, never loaded from image assets.
  rememberedCatalog = rememberedCatalog.map((entry) => ({
    ...entry,
    thumb: effectThumbnail(entry),
  }));
  return rememberedCatalog;
}

export { loadEffectCatalog, EFFECT_FAMILIES };
