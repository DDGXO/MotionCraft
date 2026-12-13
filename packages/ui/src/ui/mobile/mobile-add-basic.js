import { openDrawingMode } from '../editor/drawing.js';
import {
  host, contentArea, element, image, freshTransform, sceneSnapshot,
  layerWindow, nextLabel, publishLayer, closeAddPopup
} from './mobile-add-shared.js';

const SHAPE_CHOICES = [
  ['motioncraft.shape.arc-segment', 'Arc Segment', '<svg viewBox="0 0 24 24"><path d="M4 20 A16 16 0 0 1 20 4 L20 20 Z"/></svg>'],
  ['motioncraft.shape.arrow-shape', 'Arrow Shape', '<svg viewBox="0 0 24 24"><polygon points="3,10 14,10 14,5 21,12 14,19 14,14 3,14"/></svg>'],
  ['motioncraft.shape.circle', 'Circle', '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>'],
  ['motioncraft.shape.crescent-moon', 'Crescent Moon', '<svg viewBox="0 0 24 24"><path d="M20 15 A9 9 0 1 1 9 4 A7 7 0 1 0 20 15 Z"/></svg>'],
  ['motioncraft.shape.line', 'Line', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20 L20 4"/></svg>'],
  ['motioncraft.shape.multi-petal', 'Multi Petal', '<svg viewBox="0 0 24 24"><circle cx="12" cy="6" r="4"/><circle cx="18" cy="11" r="4"/><circle cx="15" cy="18" r="4"/><circle cx="9" cy="18" r="4"/><circle cx="6" cy="11" r="4"/></svg>'],
  ['motioncraft.shape.pentagon', 'Pentagon', '<svg viewBox="0 0 24 24"><polygon points="12,3 21,10 18,21 6,21 3,10"/></svg>'],
  ['motioncraft.shape.pie-slice', 'Pie Slice', '<svg viewBox="0 0 24 24"><path d="M12 12 L12 3 A9 9 0 0 1 21 12 Z"/></svg>'],
  ['motioncraft.shape.plus-sign', 'Plus Sign', '<svg viewBox="0 0 24 24"><polygon points="9,3 15,3 15,9 21,9 21,15 15,15 15,21 9,21 9,15 3,15 3,9 9,9"/></svg>'],
  ['motioncraft.shape.polygon', 'Polygon', '<svg viewBox="0 0 24 24"><polygon points="12,3 20,7 20,17 12,21 4,17 4,7"/></svg>'],
  ['motioncraft.shape.quadrilateral', 'Quadrilateral', '<svg viewBox="0 0 24 24"><polygon points="6,4 18,4 21,20 3,20"/></svg>'],
  ['motioncraft.shape.rectangle', 'Rectangle', '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="1"/></svg>'],
  ['motioncraft.shape.rounded-rectangle', 'Rounded Rectangle', '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="4"/></svg>'],
  ['motioncraft.shape.speech-callout', 'Speech Callout', '<svg viewBox="0 0 24 24"><path d="M4 4 H20 V16 H13 L8 21 V16 H4 Z"/></svg>'],
  ['motioncraft.shape.stamp-edge', 'Stamp Edge', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="3 3"><rect x="4" y="4" width="16" height="16"/></svg>'],
  ['motioncraft.shape.star', 'Star', '<svg viewBox="0 0 24 24"><polygon points="12,2 15,9 22,9 17,14 19,21 12,17 5,21 7,14 2,9 9,9"/></svg>'],
  ['motioncraft.shape.teardrop', 'Teardrop', '<svg viewBox="0 0 24 24"><path d="M12 3 C12 3 5 11 5 15 a7 7 0 0 0 14 0 C19 11 12 3 12 3 Z"/></svg>'],
  ['motioncraft.shape.thick-line', 'Thick Line', '<svg viewBox="0 0 24 24"><polygon points="4,17 17,4 20,7 7,20"/></svg>'],
  ['motioncraft.shape.triangle', 'Triangle', '<svg viewBox="0 0 24 24"><polygon points="12,3 22,21 2,21"/></svg>'],
  ['custom_draw', 'Vector Sketch', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><circle cx="11" cy="11" r="2"/></svg>']
];

export function renderAddShapes() {
  const area = contentArea();
  if (!area) return;
  area.replaceChildren();

  for (const [shape, title, artwork] of SHAPE_CHOICES) {
    const card = element('div', 'mc-shape-card');
    card.dataset.shape = shape;
    card.title = title;
    card.innerHTML = artwork;
    card.addEventListener('click', () => {
      closeAddPopup();
      if (shape === 'custom_draw') openDrawingMode();
      else addShapeLayer(shape);
    });
    area.appendChild(card);
  }
}

const OBJECT_CHOICES = [
  { id: 'addCameraObject', dataId: 'mc-add-camera-btn', title: 'Camera', icon: './icons/icon-039.svg', alt: 'Camera' },
  { id: 'addNullObject', dataId: 'mc-add-null-btn', title: 'Null Object', icon: './icons/icon-103.svg', alt: 'Null' },
  { id: 'addEmptyGroup', dataId: 'mc-add-group-btn', title: 'Empty Group', icon: './icons/icon-067.svg', alt: 'Group' },
  { id: 'addElementsProjects', dataId: 'mc-add-elements-btn', title: 'Elements', icon: './icons/icon-004.svg', alt: 'Elements' },
  { id: 'addBox3dObject', dataId: 'mc-add-box3d-btn', title: '3D Box', icon: './icons/icon-067.svg', alt: '3D Box' },
  { id: 'addSphere3dObject', dataId: 'mc-add-sphere3d-btn', title: '3D Sphere', icon: './icons/icon-067.svg', alt: '3D Sphere' },
  { id: 'addPlane3dObject', dataId: 'mc-add-plane3d-btn', title: '3D Plane', icon: './icons/icon-067.svg', alt: '3D Plane' },
  { id: 'addLightObject', dataId: 'mc-add-light-btn', title: 'Light', icon: './icons/icon-039.svg', alt: 'Light' }
];

function wireObjectButton(primaryId, fallbackId, action) {
  const button = document.getElementById(primaryId) || document.getElementById(fallbackId);
  if (button) button.addEventListener('click', action);
}

async function addObjectThrough(method, pickFallback, argument) {
  closeAddPopup();
  const internal = host();
  if (!internal || !internal[method]) return;
  const created = await internal[method](argument);
  const target = created || (pickFallback ? pickFallback(internal) : null);
  if (target && internal.selectLayer) internal.selectLayer(target);
}

export function renderAddObjects() {
  const area = contentArea();
  if (!area) return;

  const grid = element('div', 'mc-objects-grid mc-object-grid');
  for (const choice of OBJECT_CHOICES) {
    const card = element('button', 'mc-object-card');
    card.type = 'button';
    card.id = choice.id;
    card.dataset.id = choice.dataId;
    card.title = choice.title;
    const iconWrap = element('div', 'mc-object-card-icon');
    iconWrap.appendChild(image(choice.icon, choice.alt));
    card.append(iconWrap, element('span', 'mc-object-card-label', choice.title));
    grid.appendChild(card);
  }
  area.replaceChildren(grid);

  wireObjectButton('addNullObject', 'mc-add-null-btn', () => addObjectThrough('addNullLayer'));
  wireObjectButton('addCameraObject', 'mc-add-camera-btn', () => addObjectThrough('addCameraLayer', (internal) => {
    const layers = internal.activeScene && internal.activeScene.layers;
    return layers ? layers[layers.length - 1] : null;
  }));
  wireObjectButton('addEmptyGroup', 'mc-add-group-btn', () => addObjectThrough('addGroupLayer'));
  wireObjectButton('addBox3dObject', 'mc-add-box3d-btn', () => addObjectThrough('addObject3dLayer', null, 'box'));
  wireObjectButton('addSphere3dObject', 'mc-add-sphere3d-btn', () => addObjectThrough('addObject3dLayer', null, 'sphere'));
  wireObjectButton('addPlane3dObject', 'mc-add-plane3d-btn', () => addObjectThrough('addObject3dLayer', null, 'plane'));
  wireObjectButton('addLightObject', 'mc-add-light-btn', () => addObjectThrough('addLightLayer', null, 'point'));

  const elementsButton = document.getElementById('mc-add-elements-btn');
  if (elementsButton) {
    elementsButton.addEventListener('click', () => {
      closeAddPopup();
      const internal = host();
      if (internal && internal.appendLogMessage) {
        internal.appendLogMessage('[ELEMENT] Choose a preset / element to add');
      }
    });
  }
}

export function addShapeLayer(shapeType) {
  const internal = host();
  if (!internal || !internal.activeScene) return;
  const snapshot = sceneSnapshot(internal);
  const scene = internal.activeScene;
  const sceneWidth = Math.round(scene.width || 1080);
  const sceneHeight = Math.round(scene.height || 1920);
  const side = Math.round(Math.min(sceneWidth, sceneHeight) * 0.3);
  const size = { value: [side, side], keyframes: [] };
  const transform = freshTransform([1, 1]);
  transform.location.value = [Math.round(sceneWidth / 2), Math.round(sceneHeight / 2), 0];
  const resolvedType = String(shapeType).startsWith('motioncraft.shape.')
    ? shapeType
    : 'motioncraft.shape.rectangle';
  const shapeProps = {
    dimensions: { dataType: 'vector2', channel: size },
    outerRadialReach: { channel: { value: [side], keyframes: [] } },
    innerRadialReach: { channel: { value: [Math.round(side / 2)], keyframes: [] } }
  };
  const radialShapes = [
    'motioncraft.shape.arc-segment', 'motioncraft.shape.crescent-moon',
    'motioncraft.shape.pie-slice', 'motioncraft.shape.polygon',
    'motioncraft.shape.teardrop'
  ];
  if (radialShapes.includes(resolvedType)) {
    shapeProps.radialReach = { channel: { value: [side], keyframes: [] } };
  }

  publishLayer(internal, {
    id: `shape_${Date.now().toString(36)}`,
    tag: 'shape',
    shapeType: resolvedType,
    label: nextLabel(internal, 'Shape'),
    ...layerWindow(internal, 3000),
    color: '#3366ff',
    fillColor: [0.2, 0.4, 1, 1],
    fillKind: 'color',
    size,
    shapeProps,
    transform,
    effects: []
  }, snapshot);
}

export function addTextLayer() {
  const internal = host();
  if (!internal || !internal.activeScene) return null;
  const snapshot = sceneSnapshot(internal);

  const layer = {
    id: `text_${Date.now().toString(36)}`,
    tag: 'text',
    label: nextLabel(internal, 'Text'),
    textContent: 'MotionCraft Text',
    ...layerWindow(internal, 3000),
    fontSize: 28,
    font: 'Roboto',
    align: 'center',
    letterSpacing: 0,
    lineSpacing: 1,
    color: '#ffffff',
    fillColor: [1, 1, 1, 1],
    fillKind: 'color',
    transform: freshTransform([100, 100]),
    effects: []
  };
  publishLayer(internal, layer, snapshot);
  return layer;
}
