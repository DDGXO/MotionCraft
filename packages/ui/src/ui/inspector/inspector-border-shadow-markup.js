const SWATCHES = [
  '#ffffff', '#000000', '#ff3b30', '#ff9500', '#ffcc00', '#4cd964', '#007aff', '#af52de',
  '#5ac8fa', '#5856d6', '#ff2d55', '#8e8e93', '#34c759', '#30b0c7', '#a2845e', '#1c1c1e',
];

const CAP_CHOICES = [
  {
    value: 'butt', label: 'Butt', elementId: 'mc-stroke-cap-butt',
    artwork: '<path d="M129 21H40v64h89" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M40 53H124" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="40" cy="53" r="10" fill="currentColor" stroke="currentColor" stroke-width="3"/>',
  },
  {
    value: 'round', label: 'Round', elementId: 'capSelectorRound',
    artwork: '<path d="M129 21C83.7 21 58.7 21 54 21C35 21 24 38 24 53.7C24 69.5 35 85.2 54 85.2C61 85.2 86 85.2 129 85.2" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M50 53.7H124" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="54" cy="53.2" r="10" fill="currentColor" stroke="currentColor" stroke-width="3"/>',
  },
  {
    value: 'square', label: 'Square', elementId: 'capSelectorSquare',
    artwork: '<path d="M129 21H28v64h101" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M62 53.7H124" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="54" cy="53.2" r="10" fill="currentColor" stroke="currentColor" stroke-width="3"/>',
  },
];

const JOIN_CHOICES = [
  {
    value: 'bevel', label: 'Bevel', elementId: 'joinSelectorBevel',
    artwork: '<path d="M108 13L66 14L29 50V92H108" fill="currentColor" fill-opacity="0.25"/><path d="M29 92V52L70 14H111" stroke="currentColor" stroke-width="5"/><path d="M67 53.5H108" stroke="currentColor" stroke-width="4"/><path d="M68.5 51V92" stroke="currentColor" stroke-width="4"/><circle cx="69" cy="54" r="10" fill="currentColor" stroke="currentColor" stroke-width="3"/>',
  },
  {
    value: 'round', label: 'Round', elementId: 'joinSelectorRound',
    artwork: '<path d="M109 14H74C49.7 14 30 33.7 30 58V93H109" fill="currentColor" fill-opacity="0.25"/><path d="M30 93V57C30 33.25 49.25 14 73 14H109" stroke="currentColor" stroke-width="5"/><path d="M68 54.5H109" stroke="currentColor" stroke-width="4"/><path d="M69.5 52V93" stroke="currentColor" stroke-width="4"/><circle cx="70" cy="55" r="10" fill="currentColor" stroke="currentColor" stroke-width="3"/>',
  },
  {
    value: 'miter', label: 'Miter', elementId: 'joinSelectorMiter',
    artwork: '<path d="M111 12H32V91H111" fill="currentColor" fill-opacity="0.25"/><path d="M31 91V11H111" stroke="currentColor" stroke-width="5"/><path d="M70 52.5H111" stroke="currentColor" stroke-width="4"/><path d="M71.5 50V91" stroke="currentColor" stroke-width="4"/><circle cx="72" cy="53" r="10" fill="currentColor" stroke="currentColor" stroke-width="3"/>',
  },
];

function swatchGridMarkup(selectedColor) {
  const chips = SWATCHES.map((color) => `
    <div class="mc-bs-palette-chip${color.toLowerCase() === selectedColor.toLowerCase() ? ' active' : ''}"
      data-color="${color}" style="background:${color};" title="${color}"></div>`).join('');
  return `<div class="mc-bs-palette-grid">${chips}</div>`;
}

function choiceRowMarkup(choices, selectedValue, dataName, kindLabel) {
  return choices.map((choice) => `
    <button type="button" id="${choice.elementId}"
      class="mc-bs-seg-btn${choice.value === selectedValue ? ' active' : ''}"
      data-${dataName}="${choice.value}" title="${choice.label} ${kindLabel}">
      <svg viewBox="0 0 138 106" width="22" height="17" fill="none">${choice.artwork}</svg>
      <span>${choice.label}</span>
    </button>`).join('');
}

function featureHeaderMarkup({ color, inputId, title, heading, enabled }) {
  return `
    <div id="mc-color-switch-holder" class="mc-color-switch-holder">
      <div class="mc-color-switch-left">
        <div class="mc-color-view-wrap">
          <div id="color_view" class="mc-color-view" style="background:${color};" title="${title}"></div>
          <input type="color" id="${inputId}" class="mc-color-view-input" value="${color}">
        </div>
        <span id="feature_title" class="mc-feature-title">${heading}</span>
      </div>
      <label class="mc-switch-toggle">
        <input type="checkbox" id="color_switch" ${enabled ? 'checked' : ''}>
        <span class="mc-switch-slider"></span>
      </label>
    </div>`;
}

function disabledNoteMarkup(message) {
  return `<div style="text-align:center;color:#8c93a7;padding:26px 16px;font-size:12px;background:#181b2a;border-radius:10px;border:1px dashed rgba(255,255,255,0.08);">${message}</div>`;
}

export function outlineMarkup(layer) {
  const enabled = Boolean(layer.strokeEnabled);
  const color = layer.strokeColor || '#ffffff';
  const width = layer.strokeWidth ?? 10;
  const position = layer.strokePosition || 'outside';
  const header = featureHeaderMarkup({
    color,
    inputId: 'mc-bs-stroke-color-view-input',
    title: 'Choose border color',
    heading: 'Outline',
    enabled,
  });
  if (!enabled) {
    return header + disabledNoteMarkup('Turn on the switch above to add a border (stroke) to this layer.');
  }
  const positionButtons = [
    ['outside', 'Outside', position === 'outside'],
    ['center', 'Center', position === 'center' || position === 'centered'],
    ['inside', 'In (Inside)', position === 'inside'],
  ].map(([value, label, isActive]) => `
      <button type="button" class="mc-bs-seg-btn mc-pos-btn${isActive ? ' active' : ''}" data-pos="${value}">${label}</button>`).join('');
  return `${header}
      <div class="mc-ls-row mc-ls-row-spinner" style="margin-top:4px;">
        <span class="mc-ls-prop-label">Size</span>
        <div class="mc-ls-spinner-wrap"><canvas id="mc-stroke-width-spinner" class="mc-ls-spinner-canvas"></canvas></div>
        <div id="strokeWidthValue" class="mc-ls-prop-value">${width} px</div>
      </div>
      <div class="mc-bs-section">
        <span class="mc-bs-control-label">Line End (Cap)</span>
        <div id="capSelector" class="mc-bs-segmented">${choiceRowMarkup(CAP_CHOICES, layer.strokeCap || 'round', 'cap', 'Cap')}</div>
      </div>
      <div class="mc-bs-section">
        <span class="mc-bs-control-label">Corner Sambungan (Join)</span>
        <div id="joinSelector" class="mc-bs-segmented">${choiceRowMarkup(JOIN_CHOICES, layer.strokeJoin || 'round', 'join', 'Join')}</div>
      </div>
      <div class="mc-bs-section">
        <span class="mc-bs-control-label">Border Position</span>
        <div class="mc-bs-segmented">${positionButtons}</div>
      </div>
      <div class="mc-bs-section">
        <div class="mc-bs-label-row">
          <span class="mc-bs-control-label">Border Color</span>
          <input type="color" id="mc-bs-stroke-color-picker" value="${color}" style="width:28px;height:24px;border:0;background:transparent;cursor:pointer;">
        </div>
        ${swatchGridMarkup(color)}
      </div>`;
}

export function shadowMarkup(layer) {
  const enabled = Boolean(layer.shadowEnabled);
  const color = layer.shadowColor || '#000000';
  const header = featureHeaderMarkup({
    color,
    inputId: 'mc-bs-shadow-color-view-input',
    title: 'Choose shadow color',
    heading: 'Shadow',
    enabled,
  });
  if (!enabled) {
    return header + disabledNoteMarkup('Turn on the switch above to add a drop shadow effect to this layer.');
  }
  const radius = layer.shadowRadius ?? 25;
  const alpha = layer.shadowAlpha ?? 60;
  const offsetX = layer.shadowX ?? 0;
  const offsetY = layer.shadowY ?? 10;
  return `${header}
      <div class="mc-ls-row mc-ls-row-spinner" style="margin-top:4px;">
        <span class="mc-ls-prop-label">Size</span>
        <div class="mc-ls-spinner-wrap"><canvas id="mc-bs-shadow-r" class="mc-ls-spinner-canvas"></canvas></div>
        <div id="mc-bs-shadow-r-val" class="mc-ls-prop-value">${radius} px</div>
      </div>
      <div class="mc-bs-section">
        <div class="mc-bs-label-row">
          <span class="mc-bs-control-label">Opacity (Alpha)</span>
          <span id="mc-bs-shadow-a-val" class="mc-bs-val-box">${alpha}%</span>
        </div>
        <div class="mc-bs-slider-row">
          <input type="range" id="mc-bs-shadow-a" min="0" max="100" value="${alpha}" class="mc-bs-slider">
        </div>
      </div>
      <div class="mc-bs-offset-row">
        <div class="mc-bs-offset-col">
          <div class="mc-bs-label-row">
            <span class="mc-bs-control-label">X Position</span>
            <span id="mc-bs-shadow-x-val" class="mc-bs-val-box">${offsetX} px</span>
          </div>
          <input type="range" id="mc-bs-shadow-x" min="-200" max="200" value="${offsetX}" class="mc-bs-slider">
        </div>
        <div class="mc-bs-offset-col">
          <div class="mc-bs-label-row">
            <span class="mc-bs-control-label">Y Position</span>
            <span id="mc-bs-shadow-y-val" class="mc-bs-val-box">${offsetY} px</span>
          </div>
          <input type="range" id="mc-bs-shadow-y" min="-200" max="200" value="${offsetY}" class="mc-bs-slider">
        </div>
      </div>
      <div class="mc-bs-section">
        <div class="mc-bs-label-row">
          <span class="mc-bs-control-label">Shadow Color</span>
          <input type="color" id="mc-bs-shadow-color-picker" value="${color}" style="width:28px;height:24px;border:0;background:transparent;cursor:pointer;">
        </div>
        ${swatchGridMarkup(color)}
      </div>`;
}
