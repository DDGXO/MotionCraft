const TAB_CHOICES = [
  { tab: 'pos', title: 'Position / Location (Click again for Anchor / Pivot)', icon: './icons/icon-096.svg', alt: 'Position', label: 'Position', iconId: 'mcMtPosIcon', labelId: 'mcMtPosLabel' },
  { tab: 'rot', title: 'Rotation', icon: './icons/icon-131.svg', alt: 'Rotation', label: 'Rotation' },
  { tab: 'scale', title: 'Scale', icon: './icons/icon-132.svg', alt: 'Scale', label: 'Scale' },
  { tab: 'skew', title: 'Skew', icon: './icons/icon-142.svg', alt: 'Skew', label: 'Skew' }
];

const RAIL_CHOICES = [
  { id: 'mcMtKfBtn', title: 'Add / Remove Keyframe', icon: './icons/icon-083.svg', alt: 'Keyframe', iconId: 'mcMtKfIcon' },
  { id: 'mcMtKfPrevBtn', title: 'Keyframe Previous', icon: './icons/icon-116.svg', alt: 'Prev' },
  { id: 'mcMtKfNextBtn', title: 'Next Keyframe', icon: './icons/icon-100.svg', alt: 'Next' },
  { id: 'mcMtCurveBtn', title: 'Animation Curve (Easing)', icon: './icons/icon-028.svg', alt: 'Curve' },
  { id: 'mcMtResetBtn', title: 'Reset Transform', icon: './icons/icon-125.svg', alt: 'Reset' }
];

export function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function iconImage(src, alt, id) {
  const image = node('img');
  image.src = src;
  image.alt = alt;
  if (id) image.id = id;
  return image;
}

export function buildPanel() {
  const panel = node('div');
  panel.id = 'mcMtPanel';

  const header = node('div', 'mc-mt-header');
  const titleRow = node('div', 'mc-mt-title-row');
  const closeButton = node('button', 'mc-mt-close');
  closeButton.type = 'button';
  closeButton.id = 'mcMtClose';
  closeButton.title = 'Done';
  closeButton.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>';
  const layerName = node('span', 'mc-mt-layer-name', '-');
  layerName.id = 'mcMtLayerName';
  titleRow.append(closeButton, node('span', 'mc-mt-title', 'Transform'), layerName);
  const readout = node('div', 'mc-mt-readout');
  readout.id = 'mcMtReadout';
  header.append(titleRow, readout);

  const body = node('div', 'mc-mt-body');
  const tabs = node('div', 'mc-mt-left-rail');
  tabs.id = 'mcMtTabs';
  for (const choice of TAB_CHOICES) {
    const button = node('button', `mc-mt-tab-btn${choice.tab === 'pos' ? ' active' : ''}`);
    button.type = 'button';
    button.dataset.tab = choice.tab;
    button.title = choice.title;
    const label = node('span', '', choice.label);
    if (choice.labelId) label.id = choice.labelId;
    button.append(iconImage(choice.icon, choice.alt, choice.iconId), label);
    tabs.appendChild(button);
  }

  const center = node('div', 'mc-mt-center');
  center.id = 'mcMtCenter';

  const rail = node('div', 'mc-mt-right-rail');
  for (const choice of RAIL_CHOICES) {
    const button = node('button', 'mc-mt-rail-btn');
    button.type = 'button';
    button.id = choice.id;
    button.title = choice.title;
    button.appendChild(iconImage(choice.icon, choice.alt, choice.iconId));
    rail.appendChild(button);
  }

  body.append(tabs, center, rail);
  panel.append(header, body);
  return panel;
}

function dragPad(element, onDelta) {
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const finish = (event) => {
    dragging = false;
    try { element.releasePointerCapture(event.pointerId); } catch (error) {}
  };
  element.addEventListener('pointerdown', (event) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    element.setPointerCapture(event.pointerId);
  });
  element.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const deltaX = event.clientX - lastX;
    const deltaY = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    onDelta(deltaX, deltaY);
  });
  element.addEventListener('pointerup', finish);
  element.addEventListener('pointercancel', finish);
}

function dragWheel(element, onAngle) {
  let dragging = false;
  const measure = (event) => {
    const rect = element.getBoundingClientRect();
    const radians = Math.atan2(
      event.clientY - (rect.top + rect.height / 2),
      event.clientX - (rect.left + rect.width / 2)
    );
    let degrees = radians * (180 / Math.PI) + 90;
    if (degrees < 0) degrees += 360;
    onAngle(degrees);
    const needle = element.querySelector('#mcMtNeedle');
    if (needle) needle.style.transform = `rotate(${degrees}deg)`;
    const value = document.getElementById('mcMtWheelVal');
    if (value) value.textContent = `${degrees.toFixed(1)}°`;
  };
  const finish = (event) => {
    dragging = false;
    try { element.releasePointerCapture(event.pointerId); } catch (error) {}
  };
  element.addEventListener('pointerdown', (event) => {
    dragging = true;
    element.setPointerCapture(event.pointerId);
    measure(event);
  });
  element.addEventListener('pointermove', (event) => {
    if (dragging) measure(event);
  });
  element.addEventListener('pointerup', finish);
  element.addEventListener('pointercancel', finish);
}

export function guidePad(icon, guideText, onDelta) {
  const pad = node('div', 'mc-mt-pad');
  const corners = [
    ['nw', './icons/icon-157.svg'],
    ['ne', './icons/icon-158.svg'],
    ['sw', './icons/icon-155.svg'],
    ['se', './icons/icon-156.svg']
  ];
  for (const [position, src] of corners) {
    const corner = node('div', `mc-mt-corner ${position}`);
    corner.appendChild(iconImage(src, ''));
    pad.appendChild(corner);
  }
  const guide = node('div', 'mc-mt-pad-guide');
  const guideIcon = iconImage(icon, '');
  guideIcon.width = 24;
  guideIcon.height = 24;
  guideIcon.style.opacity = '0.7';
  guide.append(guideIcon, node('span', '', guideText));
  pad.append(
    node('div', 'mc-mt-axis-h'),
    node('div', 'mc-mt-axis-v'),
    node('span', 'mc-mt-axis-tag-x', 'X'),
    node('span', 'mc-mt-axis-tag-y', 'Y'),
    guide
  );
  dragPad(pad, onDelta);
  return pad;
}

export function rotationWheel(transform, onAngle) {
  const wrap = node('div', 'mc-mt-wheel-wrap');
  const degrees = Number(transform.rotation.value ? transform.rotation.value[0] : 0);
  const value = node('div', 'mc-mt-wheel-val', `${degrees.toFixed(1)}°`);
  value.id = 'mcMtWheelVal';
  const wheel = node('div', 'mc-mt-wheel');
  wheel.id = 'mcMtWheel';
  const needle = node('div', 'mc-mt-needle');
  needle.id = 'mcMtNeedle';
  needle.style.transform = `rotate(${degrees}deg)`;
  const dial = node('div');
  dial.innerHTML = '<svg viewBox="0 0 100 100" width="100%" height="100%" style="position:absolute;inset:0;pointer-events:none"><circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.5"/><circle cx="50" cy="50" r="40" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1" stroke-dasharray="2 6"/><line x1="50" y1="4" x2="50" y2="10" stroke="#e5e5e5" stroke-width="2"/><line x1="96" y1="50" x2="90" y2="50" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"/><line x1="50" y1="96" x2="50" y2="90" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"/><line x1="4" y1="50" x2="10" y2="50" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"/></svg>';
  wheel.append(needle, node('div', 'mc-mt-wheel-center'), dial.firstChild);
  wrap.append(value, wheel);
  dragWheel(wheel, onAngle);
  return wrap;
}

export function pill(id, label, value, suffix, step) {
  const wrap = node('label', 'mc-mt-pill');
  const input = node('input');
  input.type = 'number';
  input.id = id;
  input.value = value;
  if (step !== undefined) input.step = step;
  wrap.append(node('span', '', label), input);
  if (suffix) wrap.appendChild(document.createTextNode(suffix));
  return wrap;
}

export function toggleButton(id, label, active, title) {
  const button = node('button', `mc-mt-btn-toggle${active ? ' active' : ''}`, label);
  button.type = 'button';
  button.id = id;
  if (title) button.title = title;
  return button;
}
