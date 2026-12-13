import { escapeHtml } from '../shared/dom-formatting.js';
import { loadEffectCatalog, EFFECT_FAMILIES, effectCategoryIconSvg, effectThumbnail } from '../../catalog/effects/effects-catalog.js';
import { appState, repaint, snapshotForUndo, ensureEffectLoaded, freshParameter } from './inspector-effects-model.js';

export async function openMobileEffectPicker(layer, onAdded) {
  const app = appState();
  const catalog = await loadEffectCatalog();
  const filter = { category: 'all', text: '' };

  const sheet = document.createElement('div');
  sheet.id = 'mc-effect-picker-sheet';
  sheet.innerHTML = `<div class="mc-fx-picker-box">
    <div class="mc-fx-picker-header">
      <span style="font-size:15px;font-weight:700;color:#fff;">Add Effect</span>
      <button id="mc-fx-picker-close" style="background:transparent;border:0;color:#fff;font-size:18px;cursor:pointer;padding:4px 8px;">✕</button>
    </div>
    <div class="mc-fx-search-bar" style="display:flex;align-items:center;gap:8px;">
      <input type="text" id="mc-fx-picker-search" placeholder="Search effects..." class="mc-import-input" style="flex:1;background:#090a0e;border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:8px 12px;color:#fff;font-size:13px;box-sizing:border-box;">
      <button id="mc-fx-search-clear" style="background:transparent;border:0;color:#8c93a7;cursor:pointer;font-size:14px;display:none;padding:4px;">✕</button>
    </div>
    <div class="mc-fx-cats-bar">${EFFECT_FAMILIES.map((category) => `
      <button class="mc-fx-cat-chip ${category.id === 'all' ? 'active' : ''}" data-cat="${category.id}">${effectCategoryIconSvg(category.id)}${category.label}</button>`).join('')}
    </div>
    <div id="mc-fx-grid" class="mc-fx-picker-grid"></div>
  </div>`;
  document.body.appendChild(sheet);

  const grid = sheet.querySelector('#mc-fx-grid');
  const searchField = sheet.querySelector('#mc-fx-picker-search');
  const clearButton = sheet.querySelector('#mc-fx-search-clear');

  sheet.querySelector('#mc-fx-picker-close').onclick = () => sheet.remove();
  sheet.onclick = (event) => {
    if (event.target === sheet) sheet.remove();
  };
  searchField.oninput = () => {
    filter.text = searchField.value.trim().toLowerCase();
    clearButton.style.display = filter.text ? 'block' : 'none';
    drawCards();
  };
  clearButton.onclick = () => {
    searchField.value = '';
    filter.text = '';
    clearButton.style.display = 'none';
    searchField.focus();
    drawCards();
  };
  const chips = [...sheet.querySelectorAll('.mc-fx-cat-chip')];
  chips.forEach((chip) => {
    chip.onclick = () => {
      chips.forEach((other) => other.classList.remove('active'));
      chip.classList.add('active');
      filter.category = chip.dataset.cat;
      drawCards();
    };
  });

  function matchingEffects() {
    return catalog.filter((effect) => {
      if (filter.category !== 'all' && effect.category !== filter.category) return false;
      if (!filter.text) return true;
      const fields = [effect.name, effect.id, effect.desc, ...(effect.tags || [])];
      return fields.some((field) => field?.toLowerCase().includes(filter.text));
    });
  }

  function drawCards() {
    const matches = matchingEffects();
    if (!matches.length) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#8c93a7;padding:30px;font-size:12px;">No matching effects</div>';
      return;
    }
    grid.innerHTML = matches.map((effect) => {
      const badges = [
        `<span class="mc-fx-tag-badge cat">${escapeHtml(effect.categoryLabel || effect.category || 'Effect')}</span>`,
        ...(effect.tags || []).slice(0, 2).map((tag) => `<span class="mc-fx-tag-badge">${escapeHtml(tag)}</span>`),
      ].join('');
      return `<div class="mc-fx-card" data-id="${escapeHtml(effect.id)}">
        <div class="mc-fx-card-thumb">
          <img src="${effect.thumb || effectThumbnail(effect)}" alt="${escapeHtml(effect.name)}">
        </div>
        <div class="mc-fx-card-title">${escapeHtml(effect.name)}</div>
        <div class="mc-fx-card-tags">${badges}</div>
        ${effect.desc ? `<div class="mc-fx-card-desc">${escapeHtml(effect.desc)}</div>` : ''}
      </div>`;
    }).join('');

    grid.querySelectorAll('.mc-fx-card').forEach((card) => {
      card.onclick = () => addChosenEffect(card.dataset.id);
    });
  }

  async function addChosenEffect(effectId) {
    const definition = catalog.find((effect) => effect.id === effectId);
    sheet.remove();
    layer.effects = layer.effects || [];
    const created = {
      id: effectId,
      name: definition ? definition.name : effectId.split('.').pop(),
      shortId: effectId.split('.').pop(),
      enabled: true,
      hidden: false,
      applyLocally: true,
      params: (definition?.settings || [])
        .filter((parameter) => parameter.kind !== 'note')
        .map(freshParameter),
      _meta: definition,
    };
    snapshotForUndo(app);
    layer.effects.push(created);
    await ensureEffectLoaded(app, effectId);
    repaint(app);
    onAdded?.(created);
  }

  drawCards();
}
