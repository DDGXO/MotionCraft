import { sharedRuntimeState } from '../state/runtime-shared.js';

export function initRuntimeRetimeDialog(actions) {
  const runtime = sharedRuntimeState;
  const {
    currentLayer,
    refreshElementBar,
    focusPanelSection,
    renderAtPlayhead,
    trimLayerSide,
    toggleLayerMute,
  } = actions;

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

  function openTextDialog(layer) {
    const target = layer || currentLayer();
    if (!target || target.tag !== 'text') return;

    const navbarEditor = document.getElementById('mc-navbar-textedit');
    if (typeof window.openTextEditor === 'function' && navbarEditor && navbarEditor.offsetParent !== null) {
      window.openTextEditor(target);
      return;
    }
    if (document.getElementById('mc-txt-back')) return;

    const selectedFont = plainFontName(target);
    const fonts = runtime.getFontList();
    if (!fonts.includes(selectedFont)) fonts.unshift(selectedFont);

    const backdrop = document.createElement('div');
    backdrop.id = 'mc-txt-back';
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:100003;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px';
    backdrop.innerHTML = `
      <div class="mc-dialog" style="max-width:400px;width:100%">
        <h2>Text Editor</h2>
        <div class="mc-field" style="margin-bottom:8px">
          <label>Text</label>
          <textarea id="mc-txt" rows="3" style="width:100%;background:var(--card);border:1px solid var(--line2);border-radius:8px;color:var(--text);padding:8px;font-size:.9rem" spellcheck="false"></textarea>
        </div>
        <div class="mc-field" style="margin-bottom:8px">
          <label>Font Options</label>
          <div style="display:flex;gap:6px">
            <select id="mc-txtfont" style="flex:1;background:var(--card);border:1px solid var(--line2);border-radius:8px;color:var(--text);padding:6px 8px">${fontOptionsHtml(fonts, selectedFont)}</select>
            <input type="file" id="mc-txtfile" accept=".ttf,.otf,.woff,.woff2" style="display:none">
            <button type="button" class="btn sm" id="mc-txtimport" title="Import font file (.ttf, .otf, .woff)">+ Import</button>
          </div>
        </div>
        <div class="mc-row" style="margin-bottom:8px">
          <label class="field" style="flex:1">Size<input type="number" id="mc-txtsize" min="1" max="600" step="1"></label>
          <label class="field" style="flex:1">Align<select id="mc-txtalign"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option><option value="justify">Justify</option></select></label>
        </div>
        <div class="mc-row" style="margin-bottom:12px">
          <label class="field" style="flex:1">Letter Spacing<input type="number" id="mc-txtletsp" step="0.05" value="0"></label>
          <label class="field" style="flex:1">Line Spacing<input type="number" id="mc-txtlinesp" step="0.05" value="1"></label>
        </div>
        <button class="mc-btn primary" type="button" id="mc-txtok">Apply</button>
        <button class="mc-btn" type="button" id="mc-txtcancel" style="margin-top:8px;background:var(--card);color:var(--text)">Cancel</button>
      </div>`;
    document.body.appendChild(backdrop);

    const field = (selector) => backdrop.querySelector(selector);
    const textInput = field('#mc-txt');
    const fontSelect = field('#mc-txtfont');
    const fontFileInput = field('#mc-txtfile');
    textInput.value = target.textContent || '';
    field('#mc-txtsize').value = target.fontSize || 48;
    field('#mc-txtalign').value = target.align || 'center';
    field('#mc-txtletsp').value = target.letterSpacing !== undefined ? target.letterSpacing : 0;
    field('#mc-txtlinesp').value = target.lineSpacing !== undefined ? target.lineSpacing : 1;

    field('#mc-txtimport').addEventListener('click', () => fontFileInput.click());
    fontFileInput.addEventListener('change', async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      try {
        const importedName = await runtime.importFontFile(file);
        if (!importedName) return;
        const availableFonts = runtime.getFontList();
        if (!availableFonts.includes(importedName)) availableFonts.unshift(importedName);
        fontSelect.innerHTML = fontOptionsHtml(availableFonts, importedName);
      } catch (error) {
        alert(`Failed to import font: ${error.message}`);
      }
    });

    const closeDialog = () => backdrop.remove();
    field('#mc-txtcancel').addEventListener('click', closeDialog);
    backdrop.addEventListener('pointerdown', (event) => {
      if (event.target === backdrop) closeDialog();
    });
    field('#mc-txtok').addEventListener('click', () => {
      const editedLayer = currentLayer();
      if (!editedLayer) {
        closeDialog();
        return;
      }
      const snapshot = runtime.sceneSnapshot();
      editedLayer.textContent = textInput.value;
      editedLayer.fontSize = Math.max(1, Number(field('#mc-txtsize').value) || editedLayer.fontSize || 48);
      editedLayer.align = field('#mc-txtalign').value;
      editedLayer.letterSpacing = Number(field('#mc-txtletsp').value) || 0;
      editedLayer.lineSpacing = Math.max(0.1, Number(field('#mc-txtlinesp').value) || 1);

      const chosenFont = fontSelect.value;
      runtime.ensureGoogleFont(chosenFont);
      const isCustomFont = runtime.renderEngine
        && runtime.renderEngine.customFonts
        && runtime.renderEngine.customFonts.has(chosenFont);
      editedLayer.font = isCustomFont ? chosenFont : `googlefonts?name=${encodeURIComponent(chosenFont)}`;

      runtime.pushUndo(snapshot);
      runtime.isDirty = true;
      runtime.appendLogMessage(`[EDIT] Text layer "${editedLayer.label || editedLayer.id}" updated`);
      try {
        renderAtPlayhead();
      } catch {}
      closeDialog();
    });

    setTimeout(() => textInput.focus(), 60);
  }

  function buildElementBar() {
    if (document.getElementById('mc-elembar')) return;

    const style = document.createElement('style');
    style.textContent = '#mc-elembar{position:fixed;left:50%;transform:translateX(-50%);bottom:6px;z-index:9997;display:none;gap:6px;padding:6px 8px;background:var(--panel);border:1px solid var(--line2);border-radius:14px;box-shadow:0 8px 26px rgba(0,0,0,.45);max-width:min(96vw,900px);overflow-x:auto}#mc-elembar.on{display:flex}#mc-elembar button{font-size:.72rem;padding:7px 9px;white-space:nowrap}#mc-elembar button:disabled{opacity:.42;cursor:not-allowed}';
    document.head.appendChild(style);

    const bar = document.createElement('div');
    bar.id = 'mc-elembar';

    const actions = [
      { label: 'Speed', title: 'Speed control coming soon', run: () => {} },
      { label: 'Trim left', run: () => trimLayerSide('l') },
      {
        label: 'Split',
        run: () => {
          const layer = currentLayer();
          if (layer) runtime.splitLayersAtPlayhead(layer);
        },
      },
      { label: 'Trim right', run: () => trimLayerSide('r') },
      { label: 'Mute', title: 'This layer has no audio', run: toggleLayerMute },
      { label: 'Text', run: () => openTextDialog() },
      { label: 'Fill Style', run: () => focusPanelSection('mc-sec-fill') },
      { label: 'Outline & Shadow', run: () => focusPanelSection('mc-sec-bord') },
      { label: 'Blend & Transparency', run: () => focusPanelSection('mc-sec-blend') },
      {
        label: 'Transform',
        run: () => {
          if (typeof window.openMoveTransform === 'function') window.openMoveTransform();
          else focusPanelSection('mc-sec-xf');
        },
      },
      { label: 'Point Editor', title: 'Vector point editor coming soon', run: () => {} },
      { label: 'Effects', title: 'Effect browser coming soon', run: () => {} },
      { label: 'Preset', title: 'Layer presets coming soon', run: () => {} },
    ];

    for (const action of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn sm';
      button.textContent = action.label;
      button.dataset.role = action.label;
      button.disabled = true;
      if (action.title) button.title = action.title;
      button.addEventListener('click', () => {
        try {
          action.run();
        } catch (error) {
          runtime.appendLogMessage(`[EDIT] ${error.message}`);
        }
      });
      bar.appendChild(button);
    }

    document.body.appendChild(bar);
    refreshElementBar(currentLayer());
  }

  return {
    openTextDialog,
    buildElementBar,
  };
}
