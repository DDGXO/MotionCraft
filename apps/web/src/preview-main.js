import { parseEffectXml } from './effects/xml/xml-parser.js';
import { EffectPreviewRenderer } from './effects/preview/preview-renderer.js';

const page = {
  canvas: document.getElementById('render-canvas'),
  logPanel: document.getElementById('logs-panel'),
  errorBanner: document.getElementById('error-overlay'),
  effectPicker: document.getElementById('effect-select'),
  imagePicker: document.getElementById('image-upload'),
  uploadName: document.getElementById('upload-filename'),
  parameterPanel: document.getElementById('controls-container')
};

const LOG_KIND_BY_PREFIX = [
  ['[XML]', 'log-xml'],
  ['[PARAM]', 'log-param'],
  ['[SHADER]', 'log-shader'],
  ['[WEBGL]', 'log-webgl'],
  ['[ERROR]', 'log-error']
];

function makeElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function wireTabs() {
  const buttons = document.querySelectorAll('.tab-btn');
  const panes = document.querySelectorAll('.tab-pane');
  buttons.forEach(button => {
    button.addEventListener('click', () => {
      buttons.forEach(entry => entry.classList.remove('active'));
      panes.forEach(entry => entry.classList.remove('active'));
      button.classList.add('active');
      document.getElementById('tab-' + button.dataset.tab).classList.add('active');
    });
  });
}

function showTab(tabName) {
  document.getElementById('tbtn-' + tabName).click();
}

wireTabs();

function appendLog(message) {
  const entry = makeElement('div', 'log-entry', message);
  const kind = LOG_KIND_BY_PREFIX.find(([prefix]) => message.startsWith(prefix));
  if (kind) entry.classList.add(kind[1]);
  page.logPanel.appendChild(entry);
  page.logPanel.scrollTop = page.logPanel.scrollHeight;
}

function paintCheckerboardTexture(renderer) {
  const surface = makeElement('canvas');
  surface.width = 512;
  surface.height = 512;
  const painter = surface.getContext('2d');
  const tileSize = 64;

  for (let column = 0; column < 512; column += tileSize) {
    for (let row = 0; row < 512; row += tileSize) {
      const evenTile = (column / tileSize + row / tileSize) % 2 === 0;
      painter.fillStyle = evenTile ? '#2FBF71' : '#101623';
      painter.fillRect(column, row, tileSize, tileSize);
    }
  }

  painter.fillStyle = '#fff';
  painter.font = 'bold 32px sans-serif';
  painter.textAlign = 'center';
  painter.fillText('MOTIONCRAFT', 256, 250);
  painter.fillText('PREVIEW', 256, 296);
  renderer.setInputImage(surface);
}

let renderer = null;
try {
  renderer = new EffectPreviewRenderer(page.canvas, appendLog);
  paintCheckerboardTexture(renderer);
} catch (error) {
  appendLog('[ERROR] WebGL Init Failed: ' + error.message);
  page.errorBanner.style.display = 'block';
  page.errorBanner.textContent = 'WebGL Init Failed: ' + error.message;
}

async function downloadEffectXml(effectId) {
  let xmlText = null;
  try {
    const response = await fetch('/api/effect-xml?id=' + encodeURIComponent(effectId));
    if (response.ok) xmlText = await response.text();
  } catch {}
  if (xmlText !== null) return xmlText;

  const fileResponse = await fetch('../effects/' + effectId);
  if (!fileResponse.ok) {
    throw new Error('HTTP ' + fileResponse.status + ' loading ../effects/' + effectId);
  }
  return fileResponse.text();
}

function describeLoadFailure(error) {
  if (/no fragment shader|native in MotionCraft|built-in script/i.test(error.message)) {
    return error.message + '\n\nThis effect has no shader or script; it runs in the MotionCraft renderer.';
  }
  if (location.protocol === 'file:') {
    return error.message + '\n\nOpen it through the web server: npm start, then http://localhost:3000/runtime/preview.html';
  }
  return error.message;
}

async function loadEffectById(effectId) {
  page.errorBanner.style.display = 'none';
  page.parameterPanel.innerHTML = '';
  if (!renderer) {
    appendLog('[ERROR] Renderer not available');
    return;
  }

  try {
    const effect = parseEffectXml(await downloadEffectXml(effectId), effectId);
    renderer.loadEffect(effect);
    renderParamControls(effect);
    renderer.startRenderLoop();
    showTab('params');
  } catch (error) {
    appendLog('[ERROR] ' + error.message);
    page.errorBanner.style.display = 'block';
    page.errorBanner.textContent = describeLoadFailure(error);
  }
}

const HUE_DISC_RANGES = [
  [0, 360, 1],
  [0, 1, 0.01],
  [-1, 1, 0.01]
];

function sliderRangeFor(param, axisIndex, currentValue) {
  const step = typeof param.step == 'number' && param.step > 0 ? param.step : 0.01;
  if (param.min !== null && param.max !== null && param.min !== param.max) {
    return [param.min, param.max, step];
  }
  if (param.type === 'hue-disc') {
    return HUE_DISC_RANGES[axisIndex] || [-1, 1, 0.01];
  }
  if (param.type === 'color') {
    return [0, 1, 0.01];
  }
  if (param.type === 'xyz' && (param.valueType === 'rotate' || /rotat/i.test(param.id))) {
    return [-180, 180, 0.5];
  }
  const bound = Math.max(100, Math.abs(Number(currentValue) || 0) * 4);
  return [-bound, bound, step];
}

function buildParameterRow(label, valueText, control) {
  const heading = makeElement('div', 'param-header');
  const readout = makeElement('span', 'param-val', valueText);
  heading.append(makeElement('span', 'param-label', label), readout);

  const row = makeElement('div', 'param-row');
  row.appendChild(heading);
  if (control) row.appendChild(control);
  return { row, readout };
}

function buildRangeRow(param, label, currentValue, axisIndex, onChange) {
  const [minimum, maximum, step] = sliderRangeFor(param, axisIndex, currentValue);
  const slider = makeElement('input');
  slider.type = 'range';
  slider.min = minimum;
  slider.max = maximum;
  slider.step = step;
  slider.value = currentValue;

  const { row, readout } = buildParameterRow(label, Number(currentValue).toFixed(3), slider);
  slider.addEventListener('input', event => {
    const nextValue = parseFloat(event.target.value);
    readout.textContent = nextValue.toFixed(3);
    onChange(nextValue);
  });
  return row;
}

function addRow(row) {
  page.parameterPanel.appendChild(row);
}

function displayLabelFor(param) {
  return param.label && !param.label.startsWith('@') ? param.label : param.id;
}

function addTextureControl(label) {
  addRow(buildParameterRow(label, 'from Input Image', null).row);
}

function addNumericControl(param, label, value) {
  addRow(buildRangeRow(param, label, Number(value) || 0, 0, nextValue => {
    renderer.setParamValue(param.id, nextValue);
  }));
}

function addSwitchControl(param, label, value) {
  const toggle = makeElement('input');
  toggle.type = 'checkbox';
  toggle.checked = !!value;
  const { row, readout } = buildParameterRow(label, value ? 'ON' : 'OFF', toggle);
  toggle.addEventListener('change', () => {
    readout.textContent = toggle.checked ? 'ON' : 'OFF';
    renderer.setParamValue(param.id, toggle.checked);
  });
  addRow(row);
}

function addSelectorControl(param, label, value) {
  const picker = makeElement('select', 'inline-select');
  for (const choice of param.choices) {
    const option = makeElement('option', '', choice.label);
    option.value = choice.value;
    picker.appendChild(option);
  }
  picker.value = String(value);
  picker.addEventListener('change', () => {
    renderer.setParamValue(param.id, parseInt(picker.value, 10) || 0);
  });
  addRow(buildParameterRow(label, String(value), picker).row);
}

function addColorControl(param, label, value) {
  const channels = Array.isArray(value) ? value.slice() : [1, 1, 1, 1];
  const swatch = makeElement('div', 'color-swatch');
  const refreshSwatch = () => {
    const byte = component => Math.round(Math.max(0, Math.min(1, component)) * 255);
    swatch.style.background = `rgb(${byte(channels[0])},${byte(channels[1])},${byte(channels[2])})`;
    swatch.style.opacity = String(Math.max(0.15, channels[3]));
  };

  refreshSwatch();
  addRow(buildParameterRow(label, 'RGBA', swatch).row);
  ['R', 'G', 'B', 'A'].forEach((channelName, index) => {
    addRow(buildRangeRow(param, label + '.' + channelName, channels[index], index, nextValue => {
      channels[index] = nextValue;
      refreshSwatch();
      renderer.setParamValue(param.id, channels.slice());
    }));
  });
}

function addVectorControl(param, label, value) {
  const axisNames = param.type === 'point' ? ['x', 'y'] : ['x', 'y', 'z'];
  const coordinates = Array.isArray(value) ? value.slice() : axisNames.map(() => 0);
  axisNames.forEach((axisName, index) => {
    addRow(buildRangeRow(param, label + '.' + axisName, coordinates[index], index, nextValue => {
      coordinates[index] = nextValue;
      renderer.setParamValue(param.id, coordinates.slice());
    }));
  });
}

function addFallbackControl(label, value) {
  addRow(buildParameterRow(label, String(value), null).row);
}

function renderParamControls(effect) {
  page.parameterPanel.innerHTML = '';
  if (!effect.params.length) {
    page.parameterPanel.innerHTML = '<div class="layers-empty">No parameters</div>';
    return;
  }

  const builders = {
    texture: (param, label) => addTextureControl(label),
    spinner: addNumericControl,
    slider: addNumericControl,
    float: addNumericControl,
    numeric: addNumericControl,
    range: addNumericControl,
    switch: addSwitchControl,
    toggle: addSwitchControl,
    selector: addSelectorControl,
    color: addColorControl,
    point: addVectorControl,
    xyz: addVectorControl,
    'hue-disc': addVectorControl
  };

  for (const param of effect.params) {
    const label = displayLabelFor(param);
    const value = renderer.paramValues[param.id];
    const builder = builders[param.type];
    if (builder) {
      builder(param, label, value);
    } else {
      addFallbackControl(label, value);
    }
  }
}

function wireImagePicker() {
  page.imagePicker.addEventListener('change', event => {
    const file = event.target.files[0];
    if (!file) return;
    page.uploadName.textContent = file.name;
    document.getElementById('upload-btn-text').textContent = file.name;
    const image = new Image();
    image.onload = () => renderer.setInputImage(image);
    image.src = URL.createObjectURL(file);
  });
}

async function listEffectFiles() {
  try {
    const response = await fetch('/api/effects');
    if (response.ok) {
      const files = ((await response.json()).files || []).map(item => item.name);
      if (files.length) return files;
    }
  } catch {}

  const directoryResponse = await fetch('../effects/');
  if (!directoryResponse.ok) return [];
  const directoryMarkup = await directoryResponse.text();
  return [...directoryMarkup.matchAll(/href="([^"]+\.xml)"/gi)].map(match =>
    decodeURIComponent(match[1].split('/').pop().split('?')[0])
  );
}

async function populateEffectSelector() {
  try {
    const files = [...new Set(await listEffectFiles())].sort((first, second) =>
      first.localeCompare(second)
    );
    if (!files.length) return;

    const previouslySelected = page.effectPicker.value || 'tile.xml';
    page.effectPicker.innerHTML = '';
    for (const filename of files) {
      const option = makeElement('option', '', filename);
      option.value = filename;
      page.effectPicker.appendChild(option);
    }
    page.effectPicker.value = files.includes(previouslySelected) ? previouslySelected : files[0];
    appendLog(files.length + ' effects found');
  } catch (error) {
    appendLog('[XML] Failed to read effect list: ' + error.message);
  }
}

wireImagePicker();
page.effectPicker.addEventListener('change', event => loadEffectById(event.target.value));
populateEffectSelector().then(() => loadEffectById(page.effectPicker.value));
