import { sharedRuntimeState as runtime } from '../state/runtime-shared.js';

export function initRuntimePropsPanel(ctx) {
  const renderAtPlayhead = (...args) => ctx.renderAtPlayhead(...args);

  const blendGroups = [
    ['Normal', ['normal']],
    ['Darken', ['multiply', 'darken', 'color-burn', 'linear-burn', 'darker-color']],
    ['Lighten', ['screen', 'lighten', 'color-dodge', 'linear-dodge', 'lighter-color', 'add', 'plus']],
    ['Difference', ['difference', 'diff', 'exclusion', 'subtract', 'divide']],
    ['Contrast', ['overlay', 'soft-overlay', 'soft-light', 'hard-light', 'vivid-light', 'pin-light', 'linear-light']],
    ['Color', ['hue', 'saturation', 'color', 'luminance']],
    ['Mask', ['mask', 'clipping-mask', 'mask-fill', 'mask-exclude', 'exclude', 'dst-in', 'dst-out']],
  ];

  function blendOptionsHtml() {
    return blendGroups.map(([group, modes]) => {
      const options = modes.map((mode) => `<option value="${mode}">${mode}</option>`).join('');
      return `<optgroup label="${group}">${options}</optgroup>`;
    }).join('');
  }

  function propsPanelHtml() {
    return `
      <div class="mc-props-head"><strong id="mc-pname2">-</strong><span id="mc-ptype2"></span><button class="iconbtn" type="button" id="mc-pclose" style="width:28px;height:28px">✕</button></div>
      <div class="mc-props-sec" id="mc-sec-text" style="display:none">Text Style</div>
      <div id="mc-propTextRow" style="display:none">
        <label class="field">Text Content<textarea id="mc-propText" rows="2" style="width:100%;background:var(--card);border:1px solid var(--line2);border-radius:8px;color:var(--text);padding:6px 8px;font-size:.82rem" spellcheck="false"></textarea></label>
        <label class="field" style="margin-top:6px">Font Options<div style="display:flex;gap:6px"><select id="mc-propFont" style="flex:1"></select><input type="file" id="mc-propFontFile" accept=".ttf,.otf,.woff,.woff2" style="display:none"><button type="button" class="btn sm" id="mc-propFontImport" title="Import font file (.ttf, .otf, .woff)" style="white-space:nowrap">+ Import</button></div></label>
        <div class="mc-props-row" style="margin-top:6px"><label class="field" style="flex:1">Size<input type="number" id="mc-propFontSize" min="6" max="600" step="1"></label><label class="field" style="flex:1">Align<select id="mc-propTextAlign"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option><option value="justify">Justify</option></select></label></div>
        <div class="mc-props-row" style="margin-top:6px"><label class="field" style="flex:1">Letter Spacing<input type="number" id="mc-propLetterSpacing" step="0.05" value="0"></label><label class="field" style="flex:1">Line Spacing<input type="number" id="mc-propLineSpacing" step="0.05" value="1"></label></div>
      </div>
      <div class="mc-props-sec" id="mc-sec-blend">Blend &amp; Transparency</div>
      <label class="field mc-props-row"><span style="width:56px">Opacity</span><input type="range" id="mc-propOp" min="0" max="100" step="1" value="100"><span id="mc-propOpv">100%</span></label>
      <label class="field">Blend mode<select id="mc-propBlend">${blendOptionsHtml()}</select></label>
      <div class="mc-props-sec" id="mc-sec-fill">Fill Style</div>
      <div id="mc-propFillRow"><div class="mc-props-row"><input type="color" id="mc-propColor" title="Choose color"><input type="text" id="mc-propFill" placeholder="#000000ff" spellcheck="false"></div><div id="mc-propSw"></div></div>
      <div class="mc-props-sec" id="mc-sec-xf">Transform</div>
      <div class="mc-props-row"><label class="field" style="flex:1">X<input type="number" id="mc-propX" step="1"></label><label class="field" style="flex:1">Y<input type="number" id="mc-propY" step="1"></label></div>
      <div class="mc-props-row"><label class="field" style="flex:1">Rot °<input type="number" id="mc-propR" step="0.1"></label><label class="field" style="flex:1">Scale X %<input type="number" id="mc-propSX" step="0.1"></label></div>
      <div class="mc-props-row"><label class="field" style="flex:1">Scale Y %<input type="number" id="mc-propSY" step="0.1"></label><button class="iconbtn on" type="button" id="mc-propLink" title="Lock X &amp; Y scale to stay in proportion" style="width:44px;height:34px">🔗</button></div>
      <div id="mc-sec-3d" style="display:none">
      <div class="mc-props-sec">3D (experimental)</div>
      <div class="mc-props-row"><label class="field" style="flex:1">Z<input type="number" id="mc-propZ" step="1"></label><label class="field" style="flex:1">Scale Z %<input type="number" id="mc-propSZ" step="0.1"></label></div>
      <div class="mc-props-row"><label class="field" style="flex:1">Rot X °<input type="number" id="mc-propRX" step="0.1"></label><label class="field" style="flex:1">Rot Y °<input type="number" id="mc-propRY" step="0.1"></label></div>
      <div id="mc-prop3dObject">
      <label class="field">Primitive<select id="mc-propPrimitive"><option value="box">Box</option><option value="sphere">Sphere</option><option value="plane">Plane</option><option value="model">GLB Model</option></select></label>
      <div class="mc-props-row"><label class="field" style="flex:1">Size X<input type="number" id="mc-propDimX" step="1" min="1"></label><label class="field" style="flex:1">Size Y<input type="number" id="mc-propDimY" step="1" min="1"></label><label class="field" style="flex:1">Size Z<input type="number" id="mc-propDimZ" step="1" min="1"></label></div>
      <div class="mc-props-row"><label class="field" style="flex:1">Roughness<input type="number" id="mc-propRough" step="0.05" min="0" max="1"></label><label class="field" style="flex:1">Metalness<input type="number" id="mc-propMetal" step="0.05" min="0" max="1"></label></div>
      </div>
      <div id="mc-prop3dLight">
      <label class="field">Light type<select id="mc-propLightKind"><option value="point">Point</option><option value="directional">Directional</option><option value="ambient">Ambient</option></select></label>
      <div class="mc-props-row"><label class="field" style="flex:1">Intensity<input type="number" id="mc-propLightIntensity" step="0.1" min="0"></label><label class="field" style="flex:1">Range (0 = auto)<input type="number" id="mc-propLightRange" step="10" min="0"></label></div>
      </div>
      </div>
      <div class="mc-props-sec" id="mc-sec-bord">Outline &amp; Shadow</div>
      <label class="check"><input type="checkbox" id="mc-propBord"><span>Border (stroke)</span></label>
      <div class="mc-props-row" id="mc-propBordRow"><label class="field" style="flex:1">Width<input type="number" id="mc-propBordSize" min="0" step="1"></label><input type="color" id="mc-propBordColor" title="Border color"><select id="mc-propBordDir" style="width:92px"><option value="outside">Outside</option><option value="center">Center</option><option value="inside">Inside</option></select></div>
      <label class="check"><input type="checkbox" id="mc-propShad"><span>Shadow</span></label>
      <div class="mc-props-row" id="mc-propShadRow"><label class="field" style="flex:1">Size<input type="number" id="mc-propShadSize" min="0" step="1"></label><input type="color" id="mc-propShadColor" title="Shadow color"><label class="field" style="flex:1">X<input type="number" id="mc-propShadX" step="1"></label><label class="field" style="flex:1">Y<input type="number" id="mc-propShadY" step="1"></label></div>`;
  }

  function buildPropsPanel() {
    if (document.getElementById('mc-props')) return;

    const style = document.createElement('style');
    style.textContent = '#mc-props{position:fixed;top:56px;right:8px;width:268px;max-height:calc(100vh - 200px);overflow:auto;background:var(--panel);border:1px solid var(--line2);border-radius:14px;z-index:9998;display:none;box-shadow:0 10px 30px rgba(0,0,0,.45);padding:10px 12px 14px}#mc-props.on{display:block}.mc-props-head{display:flex;gap:6px;align-items:center;justify-content:space-between}.mc-props-head strong{font-size:.9rem}.mc-props-head span{font-size:.64rem;color:var(--muted);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mc-props-sec{font-size:.68rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:12px 0 6px;border-top:1px solid var(--line2);padding-top:10px}.mc-props-sec:first-of-type{border-top:0;padding-top:0;margin-top:4px}.mc-props-row{display:flex;gap:6px;align-items:center}.mc-props-row input[type=text]{flex:1;min-width:0;background:var(--card);border:1px solid var(--line2);border-radius:8px;color:var(--text);padding:7px 8px;font-size:.8rem}#mc-propColor{width:36px;height:32px;padding:0;border:1px solid var(--line2);border-radius:8px;background:var(--card);cursor:pointer}#mc-propBlend,#mc-propOp{width:100%}#mc-propSw{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px}#mc-propSw i{width:20px;height:20px;border-radius:5px;cursor:pointer;border:1px solid rgba(255,255,255,.3);display:block}#mc-propOpv{font-size:.78rem;min-width:38px;text-align:right}';
    document.head.appendChild(style);

    const panel = document.createElement('div');
    panel.id = 'mc-props';
    panel.innerHTML = propsPanelHtml();
    document.body.appendChild(panel);

    const field = (selector) => panel.querySelector(selector);
    const liveRender = () => {
      runtime.isDirty = true;
      try {
        renderAtPlayhead();
      } catch {}
    };

    ctx.bindPropsAppearance(panel, field, liveRender);
    ctx.bindPropsTransform(panel, field);
    if (ctx.bindProps3d) ctx.bindProps3d(panel, field);
    ctx.bindPropsBorderShadow(panel, field);
    ctx.bindPropsText(panel, field, liveRender);
    ctx.appendPropsKeyframeRow(panel);
  }

  return { buildPropsPanel };
}
