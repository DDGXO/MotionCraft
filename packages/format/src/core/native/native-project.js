// MotionCraft native project format.
//
// A saved project is a JSON document:
// {
//   format: "motioncraft-project", version: 2, title,
//   canvas: { width, height, outputWidth, outputHeight, background },
//   timeline: { durationMs, framesPerSecond, bookmarks, bookmarkSets,
//               bookmarkPrevious },
//   media: [{ uri, mimeType, fileName, title, durationMs, width, height, orientation }],
//   audio: [{ id, label, source, startMs, endMs, trimStartMs, trimEndMs }],
//   layers: [layer],
//   addons: { "<addon-id>": { ... } }  // optional addon metadata,
// }                                      // e.g. audio-easing envelopes
// Addon metadata is opaque to the core converter: it roundtrips
// verbatim (runtime scene field: addonData) so addon state survives
// save and reopen. The one exception is audio-easing, whose bindings
// are resolved onto channels on load (see scene/audio-easing.js).
// A layer is { id, kind, name, startMs, endMs, trimStartMs, trimEndMs,
// parentId, hidden, blendMode, speed, source, fill, shape, text, transform,
// gain, camera, border, shadow, path, pathStroke, strokes, effects,
// children, composition, editor, object3d, light }. Kinds are shape, text,
// group, composition, null, camera, audio, drawing, object3d, and light.
// An object3d layer carries { primitive, dimensions, roughness, metalness,
// modelUri, modelName }; a light layer carries { kind, intensity, range }.
// Transform channels rotationX, rotationY, and scaleZ sit beside the 2D
// rotation/scale channels so each 3D axis keyframes independently.
// A composition layer holds
// a nested native document; a group layer holds child layers.
// An animated channel is { value: [...], keyframes: [{ time, value,
// easing }] } where time is in seconds relative to the layer start (so
// extending the layer end never moves keyframes) and easing is a
// MotionCraft easing name with numeric parameters, for example
// "bezier 0.42 0 0.58 1". Media references use motioncraft-media:<name>.
// Effect and shape references use semantic identifiers such as
// motioncraft.effect.halo-glow and motioncraft.shape.rectangle.
//
// The runtime scene uses the same vocabulary: layer tags are the kinds
// above, layer timing is startMs/endMs/trimStartMs/trimEndMs, fill is
// fillKind/fillImageRef/fillVideoRef, the scene carries backgroundColor,
// durationMs, and outputWidth/outputHeight, and an animated channel is
// { value, keyframes: [{ timeSec, value, easing, easingCurve }] } where
// easing is the easing name and easingCurve its parsed form. Runtime
// snapshots and documents written with the older field names are
// migrated on load (see migrateRuntimeScene) and saved with the names
// above, so older projects keep opening.
//
// This module converts between that document and the editor runtime scene.
// It knows nothing about any external project schema. External preset
// documents are translated by the bundled preset support addon, which
// hands this module a native document.

import { readHexColor } from '../easing/easing-values.js';
import { readCurveExpression } from '../easing/easing-curves.js';
import { pathBounds } from '../easing/svg-path.js';
import {
  normalizeBookmarkPrevious,
  normalizeBookmarkSets,
  normalizeBookmarkTimes,
} from './bookmark-sets.js';
import { attachAudioEasingToScene } from '../scene/audio-easing.js';

export const NATIVE_PROJECT_FORMAT = 'motioncraft-project';
export const NATIVE_PROJECT_VERSION = 2;
// Version 1 stored keyframe time normalized to the layer span (0..1).
// Loading a version 1 document converts each keyframe time to seconds
// with its layer duration; saving always writes version 2, so the
// conversion never runs twice.
const LEGACY_NORMALIZED_KEYFRAME_VERSION = 1;
export const NATIVE_MEDIA_SCHEME = 'motioncraft-media:';

const KIND_TO_TAG = {
  shape: 'shape',
  text: 'text',
  group: 'group',
  composition: 'composition',
  null: 'null',
  camera: 'camera',
  audio: 'audio',
  drawing: 'drawing',
  object3d: 'object3d',
  light: 'light',
};
const TAG_TO_KIND = Object.fromEntries(
  Object.entries(KIND_TO_TAG).map(([kind, tag]) => [tag, kind]),
);

// Field names runtime snapshots and documents used before the runtime
// vocabulary was aligned with the native document. They are read at
// the load boundary only; nothing writes them any more.
const LEGACY_TAG_TO_TAG = { embedScene: 'composition', nullobj: 'null' };
const LEGACY_LAYER_FIELDS = {
  startTime: 'startMs',
  endTime: 'endMs',
  inTime: 'trimStartMs',
  outTime: 'trimEndMs',
  fillType: 'fillKind',
  fillImage: 'fillImageRef',
  fillVideo: 'fillVideoRef',
};
const LEGACY_SCENE_FIELDS = {
  bgcolor: 'backgroundColor',
  totalTime: 'durationMs',
  exportWidth: 'outputWidth',
  exportHeight: 'outputHeight',
};

function renameLegacyFields(target, fields) {
  if (!target || typeof target !== 'object') return target;
  for (const [legacyName, currentName] of Object.entries(fields)) {
    if (target[currentName] === undefined && target[legacyName] !== undefined) {
      target[currentName] = target[legacyName];
    }
    delete target[legacyName];
  }
  return target;
}

function migrateChannel(channel) {
  if (!channel || typeof channel !== 'object') return channel;
  if (!Array.isArray(channel.keyframes) && Array.isArray(channel.kfs)) {
    channel.keyframes = channel.kfs;
  }
  delete channel.kfs;
  for (const frame of channel.keyframes || []) {
    if (!frame || typeof frame !== 'object') continue;
    if (frame.timeSec === undefined && frame.t !== undefined) frame.timeSec = frame.t;
    if (frame.timeSec === undefined && frame.time !== undefined) frame.timeSec = frame.time;
    delete frame.t;
    delete frame.time;
    if (frame.value === undefined && frame.v !== undefined) frame.value = frame.v;
    delete frame.v;
    if ('e' in frame) {
      // Legacy frames stored the easing name in e and its parsed curve
      // in easing; current frames store the name in easing and the
      // parsed curve in easingCurve.
      if (frame.easing && typeof frame.easing !== 'string') {
        frame.easingCurve = frame.easing;
      }
      if (typeof frame.easing !== 'string') frame.easing = frame.e ?? null;
      delete frame.e;
    }
  }
  return channel;
}

export function migrateRuntimeLayer(layer) {
  if (!layer || typeof layer !== 'object') return layer;
  renameLegacyFields(layer, LEGACY_LAYER_FIELDS);
  if (LEGACY_TAG_TO_TAG[layer.tag]) layer.tag = LEGACY_TAG_TO_TAG[layer.tag];
  for (const channel of Object.values(layer.transform || {})) migrateChannel(channel);
  migrateChannel(layer.gain);
  migrateChannel(layer.size);
  migrateChannel(layer.strokeKeyable);
  migrateChannel(layer.shadowKeyable);
  migrateChannel(layer.cornerRadiusKeyable);
  migrateChannel(layer.fillColorKeyable);
  migrateChannel(layer.startAngle);
  migrateChannel(layer.endAngle);
  for (const property of Object.values(layer.shapeProps || {})) {
    migrateChannel(property?.channel);
  }
  for (const effect of layer.effects || []) {
    for (const parameter of effect.params || []) migrateChannel(parameter.channel);
  }
  for (const child of layer.children || []) migrateRuntimeLayer(child);
  if (layer.scene) migrateRuntimeScene(layer.scene);
  return layer;
}

export function migrateRuntimeScene(scene) {
  if (!scene || typeof scene !== 'object') return scene;
  renameLegacyFields(scene, LEGACY_SCENE_FIELDS);
  for (const entry of scene.audio || []) renameLegacyFields(entry, LEGACY_LAYER_FIELDS);
  for (const layer of scene.layers || []) migrateRuntimeLayer(layer);
  return scene;
}

const SPEED_CURVES = {
  ease_in: (t) => t * t,
  ease_out: (t) => t * (2 - t),
  ease_in_out: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  fast_start: (t) => 1 - Math.pow(1 - t, 3),
  slow_motion: (t) => (t < 0.5
    ? 0.5 * Math.pow(2 * t, 0.6)
    : 1 - 0.5 * Math.pow(2 * (1 - t), 0.6)),
  dramatic: (t) => Math.pow(t, 3),
};

function fixedChannel(value) {
  return { value: value.slice(), keyframes: [] };
}

function restingTransform() {
  return {
    location: fixedChannel([0, 0, 0]),
    scale: fixedChannel([1, 1]),
    rotation: fixedChannel([0]),
    opacity: fixedChannel([1]),
  };
}

export function createRuntimeLayer(partial = {}) {
  const input = renameLegacyFields({ ...partial }, LEGACY_LAYER_FIELDS);
  const tag = LEGACY_TAG_TO_TAG[input.tag] || input.tag || 'shape';
  const layer = {
    tag,
    id: '',
    label: '',
    startMs: 0,
    endMs: 0,
    trimStartMs: 0,
    trimEndMs: 0,
    src: '',
    fillKind: '',
    fillImageRef: '',
    fillVideoRef: '',
    mediaScaleMode: 'fill',
    hidden: false,
    shapeType: '',
    cornerRadius: 0,
    shapeProps: {},
    strokes: [],
    cameraType: 'perspective',
    fov: tag === 'camera' ? 60 : 0,
    parentId: '',
    parentLayer: null,
    blendMode: 'normal',
    speed: 1,
    gain: fixedChannel([1]),
    link: '',
    fontSize: 18,
    font: '',
    wrapWidth: 0,
    align: 'center',
    letterSpacing: 0,
    lineSpacing: 1,
    textContent: '',
    transform: restingTransform(),
    fillColor: [1, 1, 1, 1],
    gradient: null,
    path: null,
    pathStroke: null,
    shadow: null,
    border: null,
    focusBlur: null,
    fog: null,
    size: fixedChannel([100, 100]),
    effects: [],
    children: [],
    scene: null,
    object3d: null,
    light: null,
  };
  const { transform, ...rest } = input;
  Object.assign(layer, rest);
  if (transform) layer.transform = { ...restingTransform(), ...transform };
  migrateRuntimeLayer(layer);
  if (layer.endMs <= layer.startMs) layer.endMs = layer.startMs + 1;
  return layer;
}

export function createRuntimeScene(partial = {}) {
  const input = renameLegacyFields({ ...partial }, LEGACY_SCENE_FIELDS);
  return migrateRuntimeScene({
    title: '',
    width: 1080,
    height: 1920,
    outputWidth: 0,
    outputHeight: 0,
    backgroundColor: [0, 0, 0, 1],
    durationMs: 10000,
    fps: 30,
    media: [],
    audio: [],
    bookmarks: [],
    bookmarkSets: [],
    bookmarkPrevious: null,
    layers: [],
    addonData: {},
    ...input,
  });
}

// Addon metadata is plain JSON data; clone it at the document boundary
// so the saved document and the runtime scene never share references.
function cloneAddonData(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return {};
  }
}

// Turn any media reference into the native scheme. Web, blob, and data
// references stay untouched because they already name a loadable source.
export function nativeMediaUri(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (text.startsWith(NATIVE_MEDIA_SCHEME)) return text;
  if (/^(https?:|blob:|data:|\/|\.\/)/i.test(text)) return text;
  const withoutScheme = text.replace(/^[a-z][a-z0-9+.-]*:(\/\/)?/i, '');
  return NATIVE_MEDIA_SCHEME + withoutScheme;
}

export function isNativeProject(value) {
  return Boolean(
    value
    && typeof value === 'object'
    && value.format === NATIVE_PROJECT_FORMAT
    && (Number(value.version) === NATIVE_PROJECT_VERSION
      || Number(value.version) === LEGACY_NORMALIZED_KEYFRAME_VERSION),
  );
}

export function parseNativeProjectText(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (isNativeProject(parsed)) return parsed;
    // Package and template exports wrap the native document in a
    // { name, isTemplate, exportedAt, project, media } envelope.
    if (parsed && isNativeProject(parsed.project)) return parsed.project;
    return null;
  } catch {
    return null;
  }
}

// Bundled media assets carried by a package/template envelope:
// [{ uri, name, mimeType, dataUrl }]. Older packages only stored media
// metadata, so they return an empty list and open with missing media.
export function parsePackageMediaAssets(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed.startsWith('{')) return [];
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || !isNativeProject(parsed.project)) return [];
    const assets = Array.isArray(parsed.mediaAssets) ? parsed.mediaAssets : [];
    return assets.filter((asset) => asset
      && typeof asset.name === 'string' && asset.name
      && typeof asset.dataUrl === 'string'
      && asset.dataUrl.startsWith('data:'));
  } catch {
    return [];
  }
}

function channelToNative(channel) {
  migrateChannel(channel);
  if (!channel || (!Array.isArray(channel.value) && !(channel.keyframes || []).length)) {
    return undefined;
  }
  const keyframes = (channel.keyframes || []).map((frame) => {
    const entry = { time: frame.timeSec, value: (frame.value || []).slice() };
    if (frame.easing) entry.easing = frame.easing;
    if (frame.smoothing) entry.smoothing = frame.smoothing;
    return entry;
  });
  const native = { value: (channel.value || []).slice() };
  if (keyframes.length) native.keyframes = keyframes;
  return native;
}

function channelFromNative(native, fallback, timeScale = 1) {
  if (!native) return fixedChannel(fallback);
  const legacyFrames = Array.isArray(native.keyframes) ? native.keyframes : native.kfs;
  const keyframes = (legacyFrames || []).map((frame) => ({
    timeSec: (Number(frame.time ?? frame.t) || 0) * timeScale,
    value: Array.isArray(frame.value ?? frame.v) ? (frame.value ?? frame.v).slice() : [0],
    easing: frame.easing && typeof frame.easing === 'string'
      ? frame.easing
      : (frame.e || null),
    easingCurve: readCurveExpression(
      frame.easing && typeof frame.easing === 'string' ? frame.easing : (frame.e || null),
    ),
    ...(frame.smoothing ? { smoothing: frame.smoothing } : {}),
  }));
  keyframes.sort((a, b) => a.timeSec - b.timeSec);
  return {
    value: Array.isArray(native.value) ? native.value.slice() : fallback.slice(),
    keyframes: keyframes,
  };
}

function colorToNative(color) {
  return Array.isArray(color) ? color.slice(0, 4) : [1, 1, 1, 1];
}

function gradientToNative(gradient) {
  if (!gradient) return undefined;
  return {
    type: gradient.type || 'linear',
    startColor: colorToNative(gradient.startColor),
    endColor: colorToNative(gradient.endColor),
    start: (gradient.start || []).slice(),
    end: (gradient.end || []).slice(),
    radius: (gradient.radius || []).slice(),
    stops: (gradient.stops || []).map((stop) => ({
      position: stop.t,
      color: colorToNative(stop.color),
    })),
  };
}

function gradientFromNative(native) {
  if (!native) return null;
  return {
    type: native.type || 'linear',
    startColor: colorToNative(native.startColor),
    endColor: colorToNative(native.endColor),
    start: (native.start || []).slice(),
    end: (native.end || []).slice(),
    radius: (native.radius || []).slice(),
    stops: (native.stops || []).map((stop) => ({
      t: Number(stop.position) || 0,
      color: colorToNative(stop.color),
    })),
  };
}

const EDITOR_FIELDS = [
  'mask', 'maskType', 'opaque', 'cameraZoom', 'freezeTime', 'freezeFrame',
  'freezeTimeSec', 'reversed', 'reverseSpanMs', 'speedCurvePreset',
  'speedCurveSpanMs',
  'speedCurveOffsetMs', 'timeStretchMode', 'link', 'fillAudio',
];

function speedMapToNative(layer) {
  const raw = Array.isArray(layer.speedMap)
    ? layer.speedMap
    : layer.speedMap && layer.speedMap.keyframes;
  if (!Array.isArray(raw) || raw.length < 2) return undefined;
  return {
    keyframes: raw.map((frame) => ({
      sourceMs: Number(frame.sourceMs) || 0,
      speed: Number(frame.speed) || 1,
      ...(frame.easing ? { easing: frame.easing } : {}),
    })),
  };
}

function speedMapFromNative(native) {
  const raw = native && native.speedMap && native.speedMap.keyframes;
  if (!Array.isArray(raw) || raw.length < 2) return undefined;
  return {
    keyframes: raw
      .map((frame) => ({
        sourceMs: Number(frame.sourceMs),
        speed: Number(frame.speed),
        easing: frame.easing || null,
      }))
      .filter((frame) => Number.isFinite(frame.sourceMs) && Number.isFinite(frame.speed))
      .sort((left, right) => left.sourceMs - right.sourceMs),
  };
}

function layerToNative(layer) {
  migrateRuntimeLayer(layer);
  const transform = layer.transform || {};
  const nativeTransform = {
    position: channelToNative(transform.location),
    scale: channelToNative(transform.scale),
    rotation: channelToNative(transform.rotation),
    opacity: channelToNative(transform.opacity),
  };
  if (transform.pivot) nativeTransform.pivot = channelToNative(transform.pivot);
  if (transform.skew) nativeTransform.skew = channelToNative(transform.skew);
  if (transform.rotationX) nativeTransform.rotationX = channelToNative(transform.rotationX);
  if (transform.rotationY) nativeTransform.rotationY = channelToNative(transform.rotationY);
  if (transform.scaleZ) nativeTransform.scaleZ = channelToNative(transform.scaleZ);

  const shapeProperties = {};
  for (const [name, property] of Object.entries(layer.shapeProps || {})) {
    if (!property) continue;
    shapeProperties[name] = {
      type: property.dataType || 'float',
      channel: channelToNative(property.channel),
    };
  }

  const editor = {};
  for (const field of EDITOR_FIELDS) {
    if (layer[field] !== undefined && layer[field] !== null && layer[field] !== '') {
      editor[field] = layer[field];
    }
  }
  if (layer.speedCurve && layer.speedCurve.type) {
    editor.speedCurveType = layer.speedCurve.type;
  }

  const native = {
    id: layer.id || '',
    kind: TAG_TO_KIND[layer.tag] || layer.tag || 'shape',
    name: layer.label || '',
    startMs: layer.startMs || 0,
    endMs: layer.endMs || 0,
    trimStartMs: layer.trimStartMs || 0,
    trimEndMs: layer.trimEndMs || 0,
    parentId: layer.parentId || '',
    hidden: Boolean(layer.hidden),
    blendMode: layer.blendMode || 'normal',
    speed: layer.speed == null ? 1 : layer.speed,
    speedMap: speedMapToNative(layer),
    source: layer.src ? nativeMediaUri(layer.src) : '',
    fill: {
      mode: layer.fillKind || '',
      image: layer.fillImageRef ? nativeMediaUri(layer.fillImageRef) : '',
      video: layer.fillVideoRef ? nativeMediaUri(layer.fillVideoRef) : '',
      mediaScale: layer.mediaScaleMode || 'fill',
      color: colorToNative(layer.fillColor),
      gradient: gradientToNative(layer.gradient),
    },
    shape: {
      type: layer.shapeType || '',
      cornerRadius: layer.cornerRadius || 0,
      size: channelToNative(layer.size),
      properties: shapeProperties,
    },
    text: {
      content: layer.textContent || '',
      font: layer.font || '',
      size: layer.fontSize == null ? 18 : layer.fontSize,
      align: layer.align || 'center',
      wrapWidth: layer.wrapWidth || 0,
      letterSpacing: layer.letterSpacing || 0,
      lineSpacing: layer.lineSpacing == null ? 1 : layer.lineSpacing,
    },
    transform: nativeTransform,
    gain: channelToNative(layer.gain),
    keyable: (() => {
      const keyable = {
        stroke: channelToNative(layer.strokeKeyable),
        shadow: channelToNative(layer.shadowKeyable),
        cornerRadius: channelToNative(layer.cornerRadiusKeyable),
        fillColor: channelToNative(layer.fillColorKeyable),
      };
      return Object.values(keyable).some(Boolean) ? keyable : undefined;
    })(),
    camera: {
      type: layer.cameraType || 'perspective',
      fieldOfView: layer.fov || 0,
      focusBlur: layer.focusBlur || undefined,
      fog: layer.fog
        ? { ...layer.fog, color: colorToNative(layer.fog.color) }
        : undefined,
    },
    border: layer.border
      ? { ...layer.border, color: colorToNative(layer.border.color) }
      : undefined,
    shadow: layer.shadow
      ? { ...layer.shadow, color: colorToNative(layer.shadow.color) }
      : undefined,
    path: layer.path && layer.path.commands
      ? { commands: layer.path.commands.map((command) => command.slice()) }
      : undefined,
    pathStroke: layer.pathStroke
      ? { ...layer.pathStroke, color: colorToNative(layer.pathStroke.color) }
      : undefined,
    strokes: (layer.strokes || []).map((stroke) => ({
      color: colorToNative(stroke.color),
      width: stroke.width || 0,
      type: stroke.type || 'pen',
      points: (stroke.points || []).map((point) => point.slice()),
    })),
    effects: (layer.effects || []).map((effect) => ({
      id: effect.id || '',
      applyLocally: effect.applyLocally !== false,
      hidden: Boolean(effect.hidden),
      properties: (effect.params || []).map((parameter) => ({
        id: parameter.id,
        type: parameter.dataType || 'float',
        channel: channelToNative(parameter.channel),
      })),
    })),
    children: (layer.children || []).map(layerToNative),
    composition: layer.scene ? sceneToNativeProject(layer.scene) : undefined,
    editor: Object.keys(editor).length ? editor : undefined,
    object3d: layer.object3d
      ? {
        primitive: layer.object3d.primitive || 'box',
        dimensions: (layer.object3d.dimensions || [200, 200, 200]).slice(0, 3),
        roughness: layer.object3d.roughness,
        metalness: layer.object3d.metalness,
        modelUri: layer.object3d.modelUri || '',
        modelName: layer.object3d.modelName || '',
      }
      : undefined,
    light: layer.light
      ? {
        kind: layer.light.kind || 'point',
        intensity: layer.light.intensity === undefined ? 1 : layer.light.intensity,
        range: layer.light.range || 0,
      }
      : undefined,
  };
  return native;
}

function layerFromNative(native, documentVersion = NATIVE_PROJECT_VERSION) {
  const kind = LEGACY_TAG_TO_TAG[native.kind] || native.kind;
  const tag = KIND_TO_TAG[kind] || kind || 'shape';
  const fill = native.fill || {};
  const shape = native.shape || {};
  const text = native.text || {};
  const camera = native.camera || {};
  const transform = native.transform || {};

  const startMs = Number(native.startMs ?? native.startTime) || 0;
  const endMs = Number(native.endMs ?? native.endTime) || 0;
  // Legacy documents stored keyframe time as a fraction of the layer
  // span; convert to layer-relative seconds with this layer's duration.
  const keyframeTimeScale = documentVersion === LEGACY_NORMALIZED_KEYFRAME_VERSION
    ? Math.max(0, endMs - startMs) / 1000
    : 1;
  const readChannel = (channel, fallback) => (
    channelFromNative(channel, fallback, keyframeTimeScale)
  );

  const shapeProps = {};
  for (const [name, property] of Object.entries(shape.properties || {})) {
    shapeProps[name] = {
      dataType: property.type || 'float',
      channel: readChannel(property.channel, [0]),
    };
  }

  const layer = createRuntimeLayer({
    tag,
    id: native.id || '',
    label: native.name || '',
    startMs,
    endMs,
    trimStartMs: Number(native.trimStartMs ?? native.inTime) || 0,
    trimEndMs: Number(native.trimEndMs ?? native.outTime) || 0,
    src: native.source || '',
    fillKind: fill.mode ?? fill.fillKind ?? fill.fillType ?? '',
    fillImageRef: fill.image ?? fill.fillImageRef ?? fill.fillImage ?? '',
    fillVideoRef: fill.video ?? fill.fillVideoRef ?? fill.fillVideo ?? '',
    mediaScaleMode: fill.mediaScale || 'fill',
    hidden: Boolean(native.hidden),
    shapeType: shape.type || '',
    cornerRadius: Number(shape.cornerRadius) || 0,
    shapeProps,
    strokes: (native.strokes || []).map((stroke) => ({
      color: colorToNative(stroke.color),
      width: Number(stroke.width) || 0,
      type: stroke.type || 'pen',
      points: (stroke.points || []).map((point) => point.slice()),
    })),
    cameraType: camera.type || 'perspective',
    fov: Number(camera.fieldOfView) || (tag === 'camera' ? 60 : 0),
    parentId: native.parentId || '',
    blendMode: native.blendMode || 'normal',
    speed: native.speed == null ? 1 : Number(native.speed),
    speedMap: speedMapFromNative(native),
    gain: readChannel(native.gain, [1]),
    fontSize: text.size == null ? 18 : Number(text.size),
    font: text.font || '',
    wrapWidth: Number(text.wrapWidth) || 0,
    align: text.align || 'center',
    letterSpacing: Number(text.letterSpacing) || 0,
    lineSpacing: text.lineSpacing == null ? 1 : Number(text.lineSpacing),
    textContent: text.content || '',
    transform: {
      location: readChannel(transform.position, [0, 0, 0]),
      scale: readChannel(transform.scale, [1, 1]),
      rotation: readChannel(transform.rotation, [0]),
      opacity: readChannel(transform.opacity, [1]),
      ...(transform.pivot
        ? { pivot: readChannel(transform.pivot, [0, 0]) }
        : {}),
      ...(transform.skew
        ? { skew: readChannel(transform.skew, [0, 0]) }
        : {}),
      ...(transform.rotationX
        ? { rotationX: readChannel(transform.rotationX, [0]) }
        : {}),
      ...(transform.rotationY
        ? { rotationY: readChannel(transform.rotationY, [0]) }
        : {}),
      ...(transform.scaleZ
        ? { scaleZ: readChannel(transform.scaleZ, [1]) }
        : {}),
    },
    fillColor: colorToNative(fill.color),
    gradient: gradientFromNative(fill.gradient),
    path: native.path && native.path.commands
      ? {
          commands: native.path.commands.map((command) => command.slice()),
          bounds: pathBounds(native.path.commands),
        }
      : null,
    pathStroke: native.pathStroke
      ? { ...native.pathStroke, color: colorToNative(native.pathStroke.color) }
      : null,
    shadow: native.shadow
      ? { ...native.shadow, color: colorToNative(native.shadow.color) }
      : null,
    border: native.border
      ? { ...native.border, color: colorToNative(native.border.color) }
      : null,
    focusBlur: camera.focusBlur || null,
    fog: camera.fog
      ? { ...camera.fog, color: colorToNative(camera.fog.color) }
      : null,
    size: readChannel(shape.size, [100, 100]),
    effects: (native.effects || []).map((effect) => ({
      id: effect.id || '',
      shortId: String(effect.id || '').split('.').pop(),
      applyLocally: effect.applyLocally !== false,
      hidden: Boolean(effect.hidden),
      params: (effect.properties || []).map((parameter) => ({
        id: parameter.id,
        dataType: parameter.type || 'float',
        channel: readChannel(parameter.channel, [0]),
      })),
    })),
    children: (native.children || []).map(
      (child) => layerFromNative(child, documentVersion),
    ),
    scene: native.composition ? sceneFromNativeProject(native.composition) : null,
    object3d: native.object3d
      ? {
        primitive: native.object3d.primitive || 'box',
        dimensions: Array.isArray(native.object3d.dimensions)
          ? native.object3d.dimensions.slice(0, 3).map(Number)
          : [200, 200, 200],
        roughness: native.object3d.roughness,
        metalness: native.object3d.metalness,
        modelUri: native.object3d.modelUri || '',
        modelName: native.object3d.modelName || '',
      }
      : null,
    light: native.light
      ? {
        kind: native.light.kind || 'point',
        intensity: native.light.intensity === undefined
          ? 1 : Number(native.light.intensity),
        range: Number(native.light.range) || 0,
      }
      : null,
  });

  const keyable = native.keyable || {};
  if (keyable.stroke) layer.strokeKeyable = readChannel(keyable.stroke, [0]);
  if (keyable.shadow) layer.shadowKeyable = readChannel(keyable.shadow, [0]);
  if (keyable.cornerRadius) {
    layer.cornerRadiusKeyable = readChannel(keyable.cornerRadius, [layer.cornerRadius || 0]);
  }
  if (keyable.fillColor) {
    layer.fillColorKeyable = readChannel(keyable.fillColor, layer.fillColor);
  }

  if (shapeProps.startingPoint) layer.startAngle = shapeProps.startingPoint.channel;
  if (shapeProps.endingPoint) layer.endAngle = shapeProps.endingPoint.channel;
  if (shapeProps.dimensions) layer.size = shapeProps.dimensions.channel;

  const editor = native.editor || {};
  for (const field of EDITOR_FIELDS) {
    if (editor[field] !== undefined) layer[field] = editor[field];
  }
  if (editor.speedCurveType && SPEED_CURVES[editor.speedCurveType]) {
    layer.speedCurve = {
      type: editor.speedCurveType,
      evaluate: SPEED_CURVES[editor.speedCurveType],
    };
  }
  return layer;
}

export function sceneToNativeProject(scene, options = {}) {
  migrateRuntimeScene(scene);
  const mediaByUri = new Map();
  for (const media of scene.media || []) {
    if (!media.uri) continue;
    const uri = nativeMediaUri(media.uri);
    mediaByUri.set(uri, {
      uri,
      mimeType: media.type || '',
      fileName: media.filename || '',
      title: media.title || '',
      durationMs: media.duration || 0,
      width: media.width || 0,
      height: media.height || 0,
      orientation: media.orientation || 0,
    });
  }
  for (const upload of options.uploadedFiles || []) {
    if (!upload.uri) continue;
    const uri = nativeMediaUri(upload.uri);
    if (!mediaByUri.has(uri)) {
      mediaByUri.set(uri, {
        uri,
        mimeType: 'image/png',
        fileName: upload.name || '',
        title: upload.name || '',
        durationMs: 0,
        width: 0,
        height: 0,
        orientation: 0,
      });
    }
  }

  return {
    format: NATIVE_PROJECT_FORMAT,
    version: NATIVE_PROJECT_VERSION,
    title: scene.title || '',
    canvas: {
      width: scene.width || 1080,
      height: scene.height || 1920,
      outputWidth: scene.outputWidth || scene.width || 1080,
      outputHeight: scene.outputHeight || scene.height || 1920,
      background: colorToNative(scene.backgroundColor),
    },
    timeline: {
      durationMs: scene.durationMs || 10000,
      framesPerSecond: scene.fps || 30,
      bookmarks: normalizeBookmarkTimes(scene.bookmarks),
      bookmarkSets: normalizeBookmarkSets(scene.bookmarkSets),
      ...(normalizeBookmarkPrevious(scene.bookmarkPrevious)
        ? { bookmarkPrevious: normalizeBookmarkPrevious(scene.bookmarkPrevious) }
        : {}),
    },
    media: [...mediaByUri.values()],
    audio: (scene.audio || []).map((entry) => ({
      id: entry.id || '',
      label: entry.label || '',
      source: entry.src ? nativeMediaUri(entry.src) : '',
      startMs: entry.startMs || 0,
      endMs: entry.endMs || 0,
      trimStartMs: entry.trimStartMs || 0,
      trimEndMs: entry.trimEndMs || 0,
    })),
    layers: (scene.layers || []).map(layerToNative),
    ...(scene.addonData && Object.keys(scene.addonData).length
      ? { addons: cloneAddonData(scene.addonData) }
      : {}),
  };
}

export function sceneFromNativeProject(document) {
  if (!isNativeProject(document)) {
    throw new Error('Not a MotionCraft native project document.');
  }
  const canvas = document.canvas || {};
  const timeline = document.timeline || {};
  const scene = createRuntimeScene({
    title: document.title || '',
    width: Number(canvas.width) || 1080,
    height: Number(canvas.height) || 1920,
    outputWidth: Number(canvas.outputWidth ?? canvas.exportWidth) || 0,
    outputHeight: Number(canvas.outputHeight ?? canvas.exportHeight) || 0,
    backgroundColor: colorToNative(canvas.background ?? canvas.bgcolor),
    durationMs: Number(timeline.durationMs ?? timeline.totalTime) || 0,
    fps: Number(timeline.framesPerSecond) || 30,
    bookmarks: normalizeBookmarkTimes(timeline.bookmarks),
    bookmarkSets: normalizeBookmarkSets(timeline.bookmarkSets),
    bookmarkPrevious: normalizeBookmarkPrevious(timeline.bookmarkPrevious),
    media: (document.media || []).map((media) => ({
      uri: media.uri || '',
      type: media.mimeType || '',
      filename: media.fileName || '',
      title: media.title || '',
      // Version 1 documents carried the external media duration in
      // microseconds in this field; version 2 stores milliseconds.
      duration: (Number(media.durationMs) || 0)
        / (Number(document.version) === LEGACY_NORMALIZED_KEYFRAME_VERSION ? 1000 : 1),
      width: Number(media.width) || 0,
      height: Number(media.height) || 0,
      orientation: Number(media.orientation) || 0,
    })),
    audio: (document.audio || []).map((entry) => ({
      id: entry.id || '',
      label: entry.label || '',
      src: entry.source || '',
      startMs: Number(entry.startMs ?? entry.startTime) || 0,
      endMs: Number(entry.endMs ?? entry.endTime) || 0,
      trimStartMs: Number(entry.trimStartMs ?? entry.inTime) || 0,
      trimEndMs: Number(entry.trimEndMs ?? entry.outTime) || 0,
    })),
    layers: (document.layers || []).map(
      (layer) => layerFromNative(layer, Number(document.version)),
    ),
    addonData: cloneAddonData(document.addons),
  });
  attachMediaMetadataToLayers(scene);
  indexSceneHierarchy(scene);
  attachAudioEasingToScene(scene);
  return scene;
}

export function blankNativeProject(settings = {}) {
  const background = settings.background
    || (settings.backgroundHex ? readHexColor(settings.backgroundHex) : [0, 0, 0, 1]);
  return {
    format: NATIVE_PROJECT_FORMAT,
    version: NATIVE_PROJECT_VERSION,
    title: settings.name || settings.title || 'New Project',
    canvas: {
      width: settings.width || 1080,
      height: settings.height || 1920,
      outputWidth: settings.width || 1080,
      outputHeight: settings.height || 1920,
      background: colorToNative(background),
    },
    timeline: {
      durationMs: settings.durationMs || 10000,
      framesPerSecond: settings.fps || settings.framesPerSecond || 30,
      bookmarks: [],
      bookmarkSets: [],
    },
    media: [],
    audio: [],
    layers: [],
  };
}

export function attachMediaMetadataToLayers(scene) {
  if (!scene || !Array.isArray(scene.media)) return scene;
  const mediaLookup = new Map();
  for (const item of scene.media) {
    for (const key of [item.uri, item.filename, item.title]) {
      if (key) mediaLookup.set(key, item);
    }
  }
  const visitScene = (container) => {
    if (!container || !Array.isArray(container.layers)) return;
    for (const layer of container.layers) {
      const mediaKey = layer.fillVideoRef || layer.fillImageRef || '';
      const mediaItem = mediaKey ? mediaLookup.get(mediaKey) : null;
      if (mediaItem) {
        layer.mediaNativeWidth = mediaItem.width || 0;
        layer.mediaNativeHeight = mediaItem.height || 0;
        layer.mediaOrientation = (((Number(mediaItem.orientation) || 0) % 360) + 360) % 360;
      }
      if (layer.children) visitScene({ layers: layer.children });
      if (layer.scene) visitScene(layer.scene);
    }
  };
  visitScene(scene);
  return scene;
}

export function indexSceneHierarchy(scene) {
  const layerById = new Map();
  const collectIds = (container) => {
    for (const layer of container.layers || []) {
      if (layer.id) layerById.set(layer.id, layer);
      collectIds(layer);
      if (layer.scene) collectIds(layer.scene);
    }
  };
  collectIds(scene);

  const linkParents = (container) => {
    for (const layer of container.layers || []) {
      const parent = layer.parentId ? layerById.get(layer.parentId) : null;
      layer.parentLayer = parent && parent !== layer ? parent : null;
      linkParents(layer);
      if (layer.scene) linkParents(layer.scene);
    }
  };
  linkParents(scene);

  for (const layer of layerById.values()) {
    let depth = 0;
    let ancestor = layer.parentLayer;
    while (ancestor && depth++ < 64) {
      if (ancestor === layer) {
        layer.parentLayer = null;
        break;
      }
      ancestor = ancestor.parentLayer;
    }
  }
  scene.layerById = layerById;
  return layerById;
}

const NATIVE_EASING_NAMES = new Set([
  'linear', 'bezier', 'spring', 'spring-reverse', 'spring-steps',
  'cycle', 'bounce', 'bounce-reverse', 'steps', 'noise',
]);

function normalizeEasingName(value) {
  if (!value) return value;
  const words = String(value).trim().split(/\s+/).filter(Boolean);
  const local = words[0] === 'local';
  const rest = local ? words.slice(1) : words;
  const name = rest[0] === 'reverse' ? rest[1] : rest[0];
  if (!NATIVE_EASING_NAMES.has(name)) return 'linear';
  return words.join(' ');
}

// Keep a runtime scene inside the native vocabulary before it is saved:
// media references use the native scheme, effect short ids follow the
// semantic effect id, and easing names are native names.
export function normalizeNativeScene(scene) {
  if (!scene) return scene;
  migrateRuntimeScene(scene);
  const visitChannel = (channel) => {
    for (const frame of channel?.keyframes || []) {
      if (frame.easing) frame.easing = normalizeEasingName(frame.easing);
    }
  };
  const visitLayer = (layer) => {
    if (layer.fillImageRef) layer.fillImageRef = nativeMediaUri(layer.fillImageRef);
    if (layer.fillVideoRef) layer.fillVideoRef = nativeMediaUri(layer.fillVideoRef);
    if (layer.src) layer.src = nativeMediaUri(layer.src);
    for (const channel of Object.values(layer.transform || {})) visitChannel(channel);
    visitChannel(layer.gain);
    visitChannel(layer.size);
    visitChannel(layer.strokeKeyable);
    visitChannel(layer.shadowKeyable);
    visitChannel(layer.cornerRadiusKeyable);
    visitChannel(layer.fillColorKeyable);
    visitChannel(layer.startAngle);
    visitChannel(layer.endAngle);
    for (const property of Object.values(layer.shapeProps || {})) {
      visitChannel(property?.channel);
    }
    for (const effect of layer.effects || []) {
      effect.shortId = String(effect.id || '').split('.').pop();
      if (effect.applyLocally === undefined) effect.applyLocally = true;
      for (const parameter of effect.params || []) visitChannel(parameter.channel);
    }
    for (const child of layer.children || []) visitLayer(child);
    if (layer.scene) visitScene(layer.scene);
  };
  const visitScene = (container) => {
    for (const media of container.media || []) {
      if (media.uri) media.uri = nativeMediaUri(media.uri);
    }
    for (const entry of container.audio || []) {
      if (entry.src) entry.src = nativeMediaUri(entry.src);
    }
    for (const layer of container.layers || []) visitLayer(layer);
  };
  visitScene(scene);
  return scene;
}

// Open a project document in the native format. Anything else is not a
// MotionCraft project document; external preset documents are translated
// by an installed preset support addon before they reach the editor.
export function sceneFromProjectText(text, filename = '') {
  const document = parseNativeProjectText(text);
  if (!document) {
    throw new Error(
      `${filename || 'project'}: not a MotionCraft native project. `
      + 'Install the bundled preset support addon to open external preset files.',
    );
  }
  const scene = sceneFromNativeProject(document);
  scene.filename = filename;
  if (!scene.title && filename) scene.title = filename.replace(/\.[^.]+$/, '');
  return scene;
}

export function projectDocumentFromText(text, filename = '') {
  const document = parseNativeProjectText(text);
  if (!document) {
    throw new Error(
      `${filename || 'project'}: not a MotionCraft native project. `
      + 'Install the bundled preset support addon to open external preset files.',
    );
  }
  return document;
}
