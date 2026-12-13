"use strict";

/*
 * Preset XML writer for MotionCraft.
 *
 * This is the reverse direction of translate.cjs: a native
 * MotionCraft project document goes in, an external preset XML
 * document comes out. Saving stays in the native JSON format; XML
 * is only an export option. The identifier tables in id-map.cjs are
 * read backwards here, so an exported document reopens through the
 * import side of this same addon with its layers, timing,
 * keyframes, effects, and parameters intact.
 *
 * A few native fields have no counterpart in the preset schema and
 * are reported as warnings instead of being written: editor-only
 * layer flags (freeze frame, reverse playback, speed curve preset,
 * mask helpers beyond the mask type, and similar), and children
 * nested under a layer that is not a group. Media bytes are not
 * embedded either; the XML carries media references only, exactly
 * like the documents the importer reads.
 */

const tables = require("./id-map.cjs");

const MEDIA_PREFIX = "motioncraft-media:";

/* ------------------------------------------------------------------ */
/* Reverse name tables                                                 */
/* ------------------------------------------------------------------ */

// Native slug -> canonical external name. When several external
// names share one native slug, the first table entry wins unless a
// preferred spelling is listed below; either spelling translates
// back to the same native slug on import.
const PREFERRED_EFFECT_NAMES = {
  "inner-halo": "inner-glow",
};

function reverseNameTable(table, preferred) {
  const reversed = new Map();
  for (const [externalName, slug] of Object.entries(table)) {
    if (!reversed.has(slug)) reversed.set(slug, externalName);
  }
  for (const [slug, externalName] of Object.entries(preferred || {})) {
    if (table[externalName] === slug) reversed.set(slug, externalName);
  }
  return reversed;
}

const EFFECT_BY_SLUG = reverseNameTable(
  tables.EFFECT_NAMES, PREFERRED_EFFECT_NAMES,
);
const SHAPE_BY_SLUG = reverseNameTable(tables.SHAPE_NAMES, null);

// Native parameter key -> preferred external name, used when the
// shared table offers several spellings and the plainest one is not
// the first. Every entry is checked against the tables before use,
// so a stale preference can never change the meaning on re-import.
const PREFERRED_SETTING_NAMES = {
  chosenColour: "color",
  dimensions: "size",
  effectPower: "strength",
  mixingMethod: "blendMode",
  opacity: "alpha",
  quantity: "amount",
  radialReach: "radius",
  shiftAmount: "offset",
};

// Shape property names that carry a side effect in the importer
// (they also set the layer blend mode from the raw value), so a
// plain parameter must never be written under one of these names.
const SHAPE_SIDE_EFFECT_NAMES = new Set(["blendMode", "blending", "blend"]);

function settingNameScore(name) {
  let score = name.length;
  if (/\d/.test(name)) score += 12;
  if (name.includes("_")) score += 6;
  if (/^[A-Z][A-Z0-9]*$/.test(name)) score += 8;
  if (!/[aeiou]/i.test(name)) score += 10;
  if (name.length <= 3) score += 6;
  return score;
}

// Find an external parameter name that the importer maps back to
// this native key for this owner. Per-owner exceptions are checked
// first because they win over the shared defaults on import. A
// native key with no table entry passes through unchanged, matching
// the importer. Returns null when every spelling would change the
// key on re-import.
function externalSettingKey(nativeKey, ownerId, avoidNames) {
  const owner = /^motioncraft\.(effect|shape)\.(.+)$/.exec(ownerId || "");
  const exceptions = owner
    ? tables.SETTING_KEY_EXCEPTIONS[owner[1]][owner[2]]
    : null;
  const avoid = avoidNames || new Set();
  const usable = (externalName) => {
    if (avoid.has(externalName)) return false;
    if (exceptions
        && Object.prototype.hasOwnProperty.call(exceptions, externalName)) {
      return exceptions[externalName] === nativeKey;
    }
    if (Object.prototype.hasOwnProperty.call(
      tables.SETTING_KEY_DEFAULTS, externalName,
    )) {
      return tables.SETTING_KEY_DEFAULTS[externalName] === nativeKey;
    }
    // A name with no table entry passes through unchanged on import.
    return externalName === nativeKey;
  };

  // The canonical spelling for this owner wins over every alias:
  // preset documents write that name, and other spellings are
  // simply not recognised as this parameter on the other side.
  if (owner) {
    const canonicalNames = owner[1] === "effect"
      ? tables.EFFECT_PARAMETER_NAMES[owner[2]]
      : tables.SHAPE_PARAMETER_NAMES[owner[2]];
    for (const externalName of canonicalNames || []) {
      if (usable(externalName)) return externalName;
    }
  }
  if (exceptions) {
    for (const [externalName, mapped] of Object.entries(exceptions)) {
      if (mapped === nativeKey && !avoid.has(externalName)) {
        return externalName;
      }
    }
  }
  const preferred = PREFERRED_SETTING_NAMES[nativeKey];
  if (preferred && usable(preferred)) return preferred;

  let best = null;
  let bestScore = Infinity;
  for (const [externalName, mapped] of Object.entries(
    tables.SETTING_KEY_DEFAULTS,
  )) {
    if (mapped !== nativeKey || !usable(externalName)) continue;
    const score = settingNameScore(externalName);
    if (score < bestScore) {
      best = externalName;
      bestScore = score;
    }
  }
  if (best) return best;

  const passesThrough = !Object.prototype.hasOwnProperty.call(
    tables.SETTING_KEY_DEFAULTS, nativeKey,
  ) && !(exceptions
    && Object.prototype.hasOwnProperty.call(exceptions, nativeKey));
  return passesThrough && !avoid.has(nativeKey) ? nativeKey : null;
}

// Preset documents spell effect identifiers with a dotted family
// prefix. Most effects sit under "effects", a few families keep
// their own segment, and a handful carry no family segment at all.
// Writing the bare canonical name produces identifiers the preset
// reader on the other side does not recognise.
const EFFECT_FAMILY_SEGMENTS = [
  ["blend", new Set([
    "color", "colorburn", "colordodge", "colormultiply", "darken",
    "darkercolor", "diff", "divide", "exclusion", "hardlight", "hue",
    "lighten", "lightercolor", "linearburn", "lineardodge",
    "linearlight", "luminance", "overlay", "pinlight", "saturation",
    "softlight", "softoverlay", "subtract", "vividlight",
  ])],
  ["effect", new Set([
    "glass", "glass2", "growparts", "morphpath", "movealongpath",
    "movealongpath2", "movealongpath3", "shakeparts",
  ])],
  ["internal", new Set([
    "border", "border-center", "border-inside", "border-outside",
    "border-three", "border-two", "shadow", "smoothbevel",
  ])],
  ["", new Set([
    "contour", "contourgrad", "fourcolorgradient", "glow",
    "gradientmap", "gradientoverlay", "gradientoverlay2", "inner-glow",
    "mattechoke", "replacecolor", "solidcolor", "solidmatte",
    "spectralmap", "spotcolor", "spotcolor2",
  ])],
];

// Canonical names that are only the final segment of the written
// identifier; the qualifier segment is part of the name.
const EFFECT_QUALIFIERS = {
  echokf: "repeat.echokf",
  line: "repeat.line",
  path: "repeat.path",
  radial: "repeat.radial",
  scatter: "repeat.scatter",
  progress: "drawing.progress",
  strokecolor: "drawing.strokecolor",
  stroketaper: "drawing.stroketaper",
};

function externalEffectId(nativeId) {
  const text = String(nativeId || "");
  const match = /^motioncraft\.effect\.(.+)$/.exec(text);
  if (!match) return text;
  const canonical = EFFECT_BY_SLUG.get(match[1]);
  // Unknown effects keep their native id: the importer passes it
  // through unchanged, so the layer keeps the same effect slot.
  if (!canonical) return text;
  const unqualified = canonical.replace(/^(effects|internal)\./, "");
  const name = EFFECT_QUALIFIERS[unqualified] || unqualified;
  const bare = name.split(".").pop();
  for (const [family, names] of EFFECT_FAMILY_SEGMENTS) {
    if (names.has(bare) && name === bare) {
      return family
        ? `com.alightcreative.${family}.${name}`
        : `com.alightcreative.${name}`;
    }
  }
  return `com.alightcreative.effects.${name}`;
}

function externalShapeId(nativeType) {
  const text = String(nativeType || "");
  if (!text || text === "vector") return text;
  const match = /^motioncraft\.shape\.(.+)$/.exec(text);
  if (!match) return text;
  const externalName = SHAPE_BY_SLUG.get(match[1]);
  return externalName ? `.${externalName}` : text;
}

// Native media references become project media references, the
// spelling preset documents use for files that travel with the
// project. Web, data, blob, and path references already name a
// loadable source and stay as-is.
function externalMediaUri(raw) {
  const text = String(raw || "").trim();
  if (!text) return text;
  if (text.startsWith(MEDIA_PREFIX)) {
    return `amproj:${text.slice(MEDIA_PREFIX.length)}`;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith("/")) return text;
  return `amproj:${text}`;
}

const EXTERNAL_EASING_KINDS = {
  bezier: "cubicBezier",
  spring: "elastic",
  "spring-reverse": "reverse elastic",
  "spring-steps": "elasticStep",
  cycle: "cyclic",
  bounce: "bounce",
  "bounce-reverse": "reverse bounce",
  steps: "step",
  noise: "random",
  linear: "linear",
};

// Native easing strings are "[local] [reverse] <kind> <numbers...>".
// The dedicated native reverse kinds expand back to the reversed
// external form; every other kind keeps its explicit reverse marker.
function externalEasing(raw) {
  if (!raw) return null;
  const words = String(raw).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const isLocal = words[0] === "local";
  const body = isLocal ? words.slice(1) : words;
  const isReversed = body[0] === "reverse";
  const kind = isReversed ? body[1] : body[0];
  const params = isReversed ? body.slice(2) : body.slice(1);
  const externalKind = EXTERNAL_EASING_KINDS[kind];
  if (!externalKind) return String(raw);
  const parts = [];
  if (isLocal) parts.push("local");
  if (isReversed && !externalKind.startsWith("reverse ")) {
    parts.push("reverse");
  }
  parts.push(externalKind, ...params);
  return parts.join(" ");
}

/* ------------------------------------------------------------------ */
/* Markup writing helpers                                              */
/* ------------------------------------------------------------------ */

function escapeAttribute(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\t/g, "&#9;")
    .replace(/\n/g, "&#10;")
    .replace(/\r/g, "&#13;");
}

function escapeText(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r/g, "&#13;");
}

function formatNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "0";
  return String(Object.is(number, -0) ? 0 : number);
}

function numberList(values) {
  return (Array.isArray(values) ? values : [values])
    .map(formatNumber)
    .join(",");
}

// Channel values and keyframe positions are written with six
// decimal places in preset documents.
function formatFloat(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "0.000000";
  return (Object.is(number, -0) ? 0 : number).toFixed(6);
}

function floatList(values) {
  return (Array.isArray(values) ? values : [values])
    .map(formatFloat)
    .join(",");
}

// Native paint channels are [red, green, blue, alpha]; preset
// documents write colours alpha-first as #AARRGGBB.
function paintToHex(color) {
  const channel = Array.isArray(color) ? color : [0, 0, 0, 1];
  const byte = (component) => Math.round(
    Math.max(0, Math.min(1, Number(component) || 0)) * 255,
  ).toString(16).padStart(2, "0");
  return `#${byte(channel[3] == null ? 1 : channel[3])}`
    + `${byte(channel[0])}${byte(channel[1])}${byte(channel[2])}`;
}

// Byte-exact colours use the preset hex spelling; anything finer
// keeps its exact channel values as a numeric list, which the
// importer reads back without quantization.
function paintValue(color) {
  const channels = Array.isArray(color) ? color : [0, 0, 0, 1];
  const byteExact = channels.every((component) => {
    const scaled = (Number(component) || 0) * 255;
    return Math.abs(scaled - Math.round(scaled)) < 1e-9;
  });
  return byteExact ? paintToHex(channels) : numberList(channels);
}

function attributeList(attributes) {
  const parts = [];
  for (const [name, value] of attributes) {
    if (value === undefined || value === null) continue;
    parts.push(`${name}="${escapeAttribute(value)}"`);
  }
  return parts.length ? ` ${parts.join(" ")}` : "";
}

// One element at a given indent. Children are pre-rendered lines;
// text content is written inline so whitespace stays exact.
function element(indent, name, attributes, children, text) {
  const pad = "  ".repeat(indent);
  const opening = `${pad}<${name}${attributeList(attributes)}`;
  if (text !== undefined && text !== null) {
    return [`${opening}>${escapeText(text)}</${name}>`];
  }
  if (!children || !children.length) return [`${opening} />`];
  return [`${opening}>`, ...children, `${pad}</${name}>`];
}

/* ------------------------------------------------------------------ */
/* Animated channels                                                   */
/*                                                                     */
/* Native keyframe time is layer-relative seconds; preset keyframe   */
/* time is a fraction of the layer span. Version 1 native documents  */
/* stored the fraction directly.                                       */
/* ------------------------------------------------------------------ */

function encodeChannelValue(values, kind) {
  if (kind === "bool") return values && values[0] ? "true" : "false";
  if (kind === "color") return paintValue(values);
  if (kind === "int") return formatNumber(Math.round(Number(values && values[0]) || 0));
  return floatList(values || [0]);
}

function keyframeElements(indent, channel, spanSeconds, kind, context) {
  const lines = [];
  for (const frame of channel.keyframes || []) {
    context.stats.keyframes += 1;
    const seconds = context.legacyFractionTime
      ? (Number(frame.time) || 0) * spanSeconds
      : Number(frame.time) || 0;
    const fraction = spanSeconds > 0 ? seconds / spanSeconds : 0;
    const easing = frame.easing ? externalEasing(frame.easing) : null;
    lines.push(...element(indent, "kf", [
      ["t", formatFloat(fraction)],
      ["v", encodeChannelValue(frame.value, kind)],
      ["e", easing || undefined],
      ["s", frame.smoothing && frame.smoothing !== "none"
        ? frame.smoothing
        : undefined],
    ]));
  }
  return lines;
}

function channelElement(indent, name, channel, spanSeconds, kind, context, extraAttributes) {
  if (!channel || typeof channel !== "object") return [];
  const frames = keyframeElements(indent + 1, channel, spanSeconds, kind, context);
  // A channel element carries either a resting value or keyframes,
  // never both; that is the only shape preset documents use.
  if (frames.length) {
    return element(indent, name, [...(extraAttributes || [])], frames);
  }
  const resting = Array.isArray(channel.value) && channel.value.length
    ? channel.value
    : [0];
  return element(indent, name, [
    ...(extraAttributes || []),
    ["value", encodeChannelValue(resting, kind)],
  ]);
}

const EXTERNAL_PROPERTY_TYPES = {
  vector2: "vec2",
  vector3: "vec3",
  vector4: "vec4",
  switch: "bool",
  point: "vec2",
  size: "vec2",
  offset: "vec2",
};

function propertyElement(indent, property, ownerId, spanSeconds, context, booleanTypes) {
  const dataType = EXTERNAL_PROPERTY_TYPES[property.type]
    || property.type || "float";
  const kind = dataType === "color"
    ? "color"
    : booleanTypes.includes(dataType) ? "bool"
      : dataType === "int" ? "int" : "number";
  const avoid = ownerId && ownerId.startsWith("motioncraft.shape.")
    ? SHAPE_SIDE_EFFECT_NAMES
    : null;
  let externalName = externalSettingKey(property.id, ownerId, avoid);
  if (!externalName) {
    externalName = property.id;
    context.warnings.push(
      `parameter "${property.id}" on ${ownerId || "a layer"} has no preset `
      + "spelling and may rename on re-import",
    );
  }
  context.stats.parameters += 1;
  return channelElement(
    indent, "property", property.channel, spanSeconds, kind, context,
    [["name", externalName], ["type", dataType]],
  );
}

/* ------------------------------------------------------------------ */
/* Layer sub-structures                                                */
/* ------------------------------------------------------------------ */

const TRANSFORM_PARTS = [
  ["position", "location"],
  ["scale", "scale"],
  ["rotation", "rotation"],
  ["opacity", "opacity"],
  ["pivot", "pivot"],
  ["skew", "skew"],
];

const TRANSFORM_DEFAULTS = {
  position: "[0,0,0]",
  scale: "[1,1]",
  rotation: "[0]",
  opacity: "[1]",
  pivot: "[0,0]",
  skew: "[0,0]",
};

function transformElement(indent, layer, spanSeconds, context) {
  const children = [];
  for (const [nativeName, externalName] of TRANSFORM_PARTS) {
    const channel = (layer.transform || {})[nativeName];
    // A still channel resting at its default needs no element;
    // preset documents only write the channels that differ.
    if (channel && TRANSFORM_DEFAULTS[nativeName]
        && !(channel.keyframes || []).length
        && JSON.stringify(channel.value) === TRANSFORM_DEFAULTS[nativeName]) {
      continue;
    }
    children.push(...channelElement(
      indent + 1, externalName, channel, spanSeconds, "number", context,
    ));
  }
  return element(indent, "transform", [], children);
}

function gradientElement(indent, gradient) {
  if (!gradient) return [];
  const stops = (gradient.stops || []).flatMap((stop) => element(
    indent + 1, "stop",
    [["t", formatFloat(stop.position)], ["color", paintValue(stop.color)]],
  ));
  return element(indent, "gradient", [
    ["type", gradient.type || "linear"],
    ["startColor", paintValue(gradient.startColor)],
    ["endColor", paintValue(gradient.endColor)],
    ["start", floatList(gradient.start || [])],
    ["end", floatList(gradient.end || [])],
    ["radius", gradient.radius && gradient.radius.length
      ? floatList(gradient.radius)
      : undefined],
  ], stops);
}

function shadowElement(indent, layer, spanSeconds, context) {
  const shadow = layer.shadow;
  const sizeChannel = (layer.keyable || {}).shadow;
  if (!shadow && !sizeChannel) return [];
  const base = shadow || {
    enabled: true, direction: "outside", color: [0, 0, 0, 0.5],
    size: 0, offset: [0, 0],
  };
  const children = [
    ...element(indent + 1, "color", [["value", paintValue(base.color)]]),
    ...channelElement(
      indent + 1, "size",
      sizeChannel || { value: [base.size || 0] },
      spanSeconds, "number", context,
    ),
    ...element(indent + 1, "offset", [
      ["value", numberList(base.offset || [0, 0])],
    ]),
  ];
  return element(indent, "shadow", [
    ["enabled", base.enabled === false ? "false" : undefined],
    ["direction", base.direction || "outside"],
  ], children);
}

function borderElement(indent, layer, spanSeconds, context) {
  const border = layer.border;
  const sizeChannel = (layer.keyable || {}).stroke;
  if (!border && !sizeChannel) return [];
  const base = border || { direction: "outside", color: [1, 1, 1, 1], size: 0 };
  const children = [
    ...element(indent + 1, "color", [["value", paintValue(base.color)]]),
    ...channelElement(
      indent + 1, "size",
      sizeChannel || { value: [base.size || 0] },
      spanSeconds, "number", context,
    ),
  ];
  return element(indent, "border", [
    ["direction", base.direction || "outside"],
  ], children);
}

function pathStrokeElement(indent, pathStroke) {
  if (!pathStroke) return [];
  return element(indent, "path-stroke", [
    ["enabled", pathStroke.enabled === false ? "false" : "true"],
    ["direction", pathStroke.direction || "centered"],
    ["cap", pathStroke.cap && pathStroke.cap !== "round"
      ? pathStroke.cap
      : undefined],
    ["join", pathStroke.join || undefined],
    ["end-size", formatNumber(
      pathStroke.endSize == null ? 1 : pathStroke.endSize,
    )],
  ], [
    ...element(indent + 1, "color", [["value", paintValue(pathStroke.color)]]),
    ...element(indent + 1, "size", [
      ["value", formatNumber(pathStroke.size || 0)],
    ]),
  ]);
}

function pathElement(indent, path) {
  const commands = path && Array.isArray(path.commands) ? path.commands : [];
  if (!commands.length) return [];
  const data = commands
    .map((command) => [command[0], ...command.slice(1).map(formatNumber)].join(" "))
    .join(" ");
  return element(indent, "path", [["d", data]]);
}

function strokeElements(indent, layer) {
  return (layer.strokes || []).flatMap((stroke) => element(indent, "stroke", [
    ["color", paintValue(stroke.color)],
    ["width", formatNumber(stroke.width || 0)],
    ["type", stroke.type || "pen"],
    ["points", (stroke.points || [])
      .map((point) => point.map(formatNumber).join(","))
      .join(";")],
  ]));
}

function speedMapElement(indent, layer, context) {
  const frames = layer.speedMap && Array.isArray(layer.speedMap.keyframes)
    ? layer.speedMap.keyframes
    : [];
  if (!frames.length) return [];
  const children = frames.flatMap((frame) => {
    context.stats.keyframes += 1;
    const easing = frame.easing && frame.easing !== "linear"
      ? externalEasing(frame.easing)
      : null;
    return element(indent + 1, "kf", [
      ["t", formatNumber(frame.sourceMs)],
      ["v", formatNumber(frame.speed)],
      ["e", easing || undefined],
    ]);
  });
  return element(indent, "speedMap", [], children);
}

function cameraElements(indent, layer) {
  const camera = layer.camera || {};
  const lines = [];
  const restingFov = layer.kind === "camera" ? 60 : 0;
  if (camera.fieldOfView && camera.fieldOfView !== restingFov) {
    lines.push(...element(indent, "fov", [
      ["value", formatNumber(camera.fieldOfView)],
    ]));
  }
  if (camera.focusBlur) {
    const blur = camera.focusBlur;
    lines.push(...element(indent, "focus-blur", [
      ["enabled", blur.enabled === false ? "false" : "true"],
    ], [
      ...element(indent + 1, "distance", [
        ["value", formatNumber(blur.distance == null ? 500 : blur.distance)],
      ]),
      ...element(indent + 1, "depth-of-field", [
        ["value", formatNumber(
          blur.depthOfField == null ? 100 : blur.depthOfField,
        )],
      ]),
      ...element(indent + 1, "strength", [
        ["value", formatNumber(blur.strength == null ? 0.5 : blur.strength)],
      ]),
    ]));
  }
  if (camera.fog) {
    const fog = camera.fog;
    lines.push(...element(indent, "fog", [
      ["enabled", fog.enabled === false ? "false" : "true"],
    ], [
      ...element(indent + 1, "color", [["value", paintValue(fog.color)]]),
      ...element(indent + 1, "near-z", [
        ["value", formatNumber(fog.nearZ || 0)],
      ]),
      ...element(indent + 1, "far-z", [
        ["value", formatNumber(fog.farZ == null ? 500 : fog.farZ)],
      ]),
    ]));
  }
  return lines;
}

function effectElement(indent, effect, spanSeconds, context) {
  context.stats.effects += 1;
  const children = (effect.properties || []).flatMap((property) => (
    propertyElement(
      indent + 1, property, effect.id, spanSeconds, context, ["bool"],
    )
  ));
  return element(indent, "effect", [
    ["id", externalEffectId(effect.id)],
    ["locallyApplied", effect.applyLocally === false ? "false" : "true"],
    ["hidden", effect.hidden ? "true" : undefined],
  ], children);
}

// Shape properties, with the two names that also drive dedicated
// native fields: dimensions is written as the size property (the
// importer rebuilds both the property and the shape size channel
// from it), and a keyframed or non-zero corner radius is written
// as the cornerRadius property (the importer rebuilds the corner
// radius, its keyable channel, and the radialReach property).
function shapePropertyElements(indent, layer, spanSeconds, context) {
  const shape = layer.shape || {};
  const properties = shape.properties || {};
  const lines = [];
  const handled = new Set();
  const cornerChannel = (layer.keyable || {}).cornerRadius;
  const cornerRadius = Number(shape.cornerRadius) || 0;

  if (properties.dimensions) {
    handled.add("dimensions");
    context.stats.parameters += 1;
    const dimensionsChannel = properties.dimensions.channel || {};
    const dimensionsValue = Array.isArray(dimensionsChannel.value)
      && dimensionsChannel.value.length === 1
      ? [dimensionsChannel.value[0], dimensionsChannel.value[0]]
      : dimensionsChannel.value;
    lines.push(...channelElement(
      indent, "property",
      { ...dimensionsChannel, value: dimensionsValue },
      spanSeconds, "number", context,
      [["name", "size"], ["type", "vec2"]],
    ));
  } else if (shape.size
      && ((shape.size.keyframes || []).length
        || JSON.stringify(shape.size.value) !== "[100,100]")) {
    // A size channel with no dimensions property still needs the
    // size property to survive; re-import adds the property back.
    context.stats.parameters += 1;
    lines.push(...channelElement(
      indent, "property", shape.size, spanSeconds, "number", context,
      [["name", "size"], ["type", "vec2"]],
    ));
  }

  if (cornerRadius !== 0 || cornerChannel) {
    handled.add("radialReach");
    const channel = cornerChannel
      || (properties.radialReach && properties.radialReach.channel)
      || { value: [cornerRadius] };
    context.stats.parameters += 1;
    lines.push(...channelElement(
      indent, "property",
      { value: [cornerRadius], keyframes: channel.keyframes },
      spanSeconds, "number", context,
      [["name", "cornerRadius"], ["type", "float"]],
    ));
  }

  for (const [name, property] of Object.entries(properties)) {
    if (handled.has(name)) continue;
    lines.push(...propertyElement(
      indent,
      { id: name, type: property.type, channel: property.channel },
      shape.type, spanSeconds, context, ["bool", "switch"],
    ));
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/* Layers                                                              */
/* ------------------------------------------------------------------ */

const LAYER_TAGS = {
  shape: "shape",
  composition: "embedScene",
  group: "group",
  text: "text",
  null: "nullobj",
  camera: "camera",
  audio: "audio",
  drawing: "drawing",
};

// Editor-only fields with no preset counterpart. link and mask are
// written as attributes; the rest are reported as warnings.
const UNEXPORTED_EDITOR_FIELDS = [
  "opaque", "cameraZoom", "freezeTime", "freezeFrame", "freezeTimeSec",
  "reversed", "reverseSpanMs", "speedCurvePreset", "speedCurveSpanMs",
  "speedCurveOffsetMs", "speedCurveType", "timeStretchMode", "fillAudio",
];

function layerElement(indent, layer, context) {
  context.stats.layers += 1;
  const tag = LAYER_TAGS[layer.kind] || layer.kind || "shape";
  const startMs = Number(layer.startMs) || 0;
  const endMs = Number(layer.endMs) || 0;
  const spanSeconds = Math.max(0, endMs - startMs) / 1000;
  const fill = layer.fill || {};
  const shape = layer.shape || {};
  const text = layer.text || {};
  const editor = layer.editor || {};

  for (const field of UNEXPORTED_EDITOR_FIELDS) {
    if (editor[field] !== undefined) {
      context.warnings.push(
        `layer "${layer.name || layer.id || tag}": editor field `
        + `"${field}" is not part of the preset format`,
      );
    }
  }

  const isText = layer.kind === "text";
  const attributes = [
    ["id", layer.id || undefined],
    ["label", layer.name || undefined],
    ["startTime", formatNumber(startMs)],
    ["endTime", formatNumber(endMs)],
    ["fillType", ["shape", "text", "composition"].includes(layer.kind)
      ? fill.mode || (layer.kind === "composition" ? "intrinsic" : "color")
      : fill.mode || undefined],
    ["fillImage", fill.image ? externalMediaUri(fill.image) : undefined],
    ["fillVideo", fill.video ? externalMediaUri(fill.video) : undefined],
    ["mediaFillMode", fill.mediaScale || "fill"],
    ["parent", layer.parentId || undefined],
    ["hidden", layer.hidden ? "true" : undefined],
    ["blending", layer.blendMode && layer.blendMode !== "normal"
      ? layer.blendMode
      : undefined],
    ["speed", layer.speed != null && layer.speed !== 1
      ? formatNumber(layer.speed)
      : undefined],
    ["inTime", layer.trimStartMs ? formatNumber(layer.trimStartMs) : undefined],
    ["outTime", layer.trimEndMs ? formatNumber(layer.trimEndMs) : undefined],
    ["src", layer.source ? externalMediaUri(layer.source) : undefined],
    ["s", shape.type ? externalShapeId(shape.type) : undefined],
    ["size", isText ? formatFloat(text.size == null ? 18 : text.size) : undefined],
    ["font", isText ? text.font || undefined : undefined],
    ["wrapWidth", isText ? formatNumber(text.wrapWidth || 0) : undefined],
    ["align", isText ? text.align || "center" : undefined],
    ["letterSpacing", text.letterSpacing
      ? formatNumber(text.letterSpacing)
      : undefined],
    ["lineSpacing", text.lineSpacing != null && text.lineSpacing !== 1
      ? formatNumber(text.lineSpacing)
      : undefined],
    ["type", layer.kind === "null"
      ? (layer.camera && layer.camera.type) || "perspective"
      : layer.camera && layer.camera.type
        && layer.camera.type !== "perspective"
        ? layer.camera.type
        : undefined],
    ["link", editor.link || undefined],
    ["mask", editor.maskType || undefined],
  ];

  // Child order follows preset documents: transform first, then
  // fill, effects, and the remaining structures, with text content
  // last.
  const children = [];
  if (layer.kind !== "audio") {
    children.push(...transformElement(indent + 1, layer, spanSeconds, context));
  }
  const fillColorChannel = (layer.keyable || {}).fillColor;
  const fillColor = fill.color || [1, 1, 1, 1];
  const fillColorKeyframed = fillColorChannel
    && (fillColorChannel.keyframes || []).length;
  if (fillColorKeyframed
      || JSON.stringify(fillColor) !== "[1,1,1,1]") {
    children.push(...channelElement(
      indent + 1, "fillColor",
      fillColorChannel || { value: fillColor },
      spanSeconds, "color", context,
    ));
  }
  children.push(...gradientElement(indent + 1, fill.gradient));
  for (const effect of layer.effects || []) {
    children.push(...effectElement(indent + 1, effect, spanSeconds, context));
  }
  children.push(...shadowElement(indent + 1, layer, spanSeconds, context));
  children.push(...borderElement(indent + 1, layer, spanSeconds, context));
  children.push(...pathStrokeElement(indent + 1, layer.pathStroke));
  children.push(...pathElement(indent + 1, layer.path));
  if (layer.gain
      && ((layer.gain.keyframes || []).length
        || JSON.stringify(layer.gain.value) !== "[1]")) {
    children.push(...channelElement(
      indent + 1, "gain", layer.gain, spanSeconds, "number", context,
    ));
  }
  children.push(...speedMapElement(indent + 1, layer, context));
  children.push(...cameraElements(indent + 1, layer));
  children.push(...shapePropertyElements(indent + 1, layer, spanSeconds, context));
  children.push(...strokeElements(indent + 1, layer));
  if (text.content) {
    children.push(...element(indent + 1, "content", [], null, text.content));
  }

  const nestedChildren = layer.children || [];
  if (nestedChildren.length && layer.kind !== "group") {
    context.warnings.push(
      `layer "${layer.name || layer.id || tag}": ${nestedChildren.length} `
      + "nested layer(s) under a non-group layer are not part of the "
      + "preset format",
    );
  }
  if (layer.kind === "group") {
    for (const child of nestedChildren) {
      children.push(...layerElement(indent + 1, child, context));
    }
  }
  if (layer.composition) {
    children.push(...sceneElement(
      indent + 1, layer.composition, context, layer.name,
    ));
  }

  return element(indent, tag, attributes, children);
}

/* ------------------------------------------------------------------ */
/* Scenes and whole documents                                          */
/* ------------------------------------------------------------------ */

function mediaElement(indent, media, context) {
  context.stats.media += 1;
  // Preset media duration is microseconds; native durationMs is
  // milliseconds (version 1 documents already stored microseconds).
  // A value past an hour in milliseconds is a microsecond value
  // that reached the native document unconverted, so it is written
  // as-is instead of being multiplied a second time.
  const declared = Number(media.durationMs) || 0;
  let duration = context.legacyFractionTime
    ? Math.round(declared)
    : Math.round(declared * 1000);
  if (!context.legacyFractionTime && declared > 3600000) {
    duration = Math.round(declared);
    context.warnings.push(
      `media "${media.fileName || media.uri}" duration was stored `
      + "in microseconds and written unchanged",
    );
  }
  return element(indent, "media", [
    ["uri", externalMediaUri(media.uri)],
    ["filename", media.fileName || undefined],
    ["title", media.title || undefined],
    ["type", media.mimeType || undefined],
    ["duration", duration ? formatNumber(duration) : undefined],
    ["size", media.size ? formatNumber(media.size) : undefined],
    ["sig", media.sig || undefined],
    ["orientation", formatNumber(media.orientation || 0)],
    ["infoUpdated", formatNumber(context.modifiedTime)],
    ["width", media.width ? formatNumber(media.width) : undefined],
    ["height", media.height ? formatNumber(media.height) : undefined],
  ]);
}

function sceneElement(indent, document, context, titleFallback) {
  const canvas = document.canvas || {};
  const timeline = document.timeline || {};
  const width = Number(canvas.width) || 1080;
  const height = Number(canvas.height) || 1920;
  // The scene header carries the format version fields preset
  // documents always declare; without them the document is not
  // recognised as a preset at all.
  const attributes = [
    ["title", document.title || titleFallback || ""],
    ["width", formatNumber(width)],
    ["height", formatNumber(height)],
    ["exportWidth", formatNumber(canvas.outputWidth || width)],
    ["exportHeight", formatNumber(canvas.outputHeight || height)],
    ["precompose", "dynamicResolution"],
    ["bgcolor", paintValue(canvas.background || [0, 0, 0, 1])],
    ["totalTime", formatNumber(timeline.durationMs || 0)],
    ["fps", formatNumber(timeline.framesPerSecond || 30)],
    ["modifiedTime", formatNumber(context.modifiedTime)],
    ["amver", "1028425"],
    ["ffver", "106"],
    ["retime", "freeze"],
    ["retimeAdaptFPS", "false"],
  ];

  const children = [];
  for (const media of document.media || []) {
    children.push(...mediaElement(indent + 1, media, context));
  }
  for (const bookmark of timeline.bookmarks || []) {
    context.stats.bookmarks += 1;
    children.push(...element(indent + 1, "bookmark", [
      ["t", formatNumber(bookmark)],
    ]));
  }

  // An audio layer element rebuilds both the audio track entry and
  // the layer on import, so audio layers are written once, in layer
  // order. A track entry with no matching layer is written as a
  // bare audio element and becomes a layer again on import.
  const layers = document.layers || [];
  const audioLayerIds = new Set(
    layers.filter((layer) => layer.kind === "audio").map((layer) => layer.id),
  );
  for (const layer of layers) {
    if (layer.kind === "audio") context.stats.audio += 1;
    children.push(...layerElement(indent + 1, layer, context));
  }
  for (const entry of document.audio || []) {
    if (entry.id && audioLayerIds.has(entry.id)) continue;
    context.stats.audio += 1;
    context.warnings.push(
      `audio track "${entry.label || entry.id || entry.source}" has no `
      + "matching layer and becomes a layer again on import",
    );
    children.push(...element(indent + 1, "audio", [
      ["id", entry.id || undefined],
      ["label", entry.label || undefined],
      ["startTime", formatNumber(entry.startMs || 0)],
      ["endTime", formatNumber(entry.endMs || 0)],
      ["inTime", entry.trimStartMs ? formatNumber(entry.trimStartMs) : undefined],
      ["outTime", entry.trimEndMs ? formatNumber(entry.trimEndMs) : undefined],
      ["src", entry.source ? externalMediaUri(entry.source) : undefined],
      ["mediaFillMode", "fill"],
    ]));
  }

  return element(indent, "scene", attributes, children);
}

function writeExternalProject(document) {
  if (!document || typeof document !== "object"
      || document.format !== "motioncraft-project"
      || ![1, 2].includes(Number(document.version))
      || !Array.isArray(document.layers)) {
    throw new Error("Export needs a MotionCraft native project document.");
  }
  const context = {
    modifiedTime: Date.now(),
    legacyFractionTime: Number(document.version) === 1,
    stats: {
      layers: 0, effects: 0, parameters: 0, keyframes: 0,
      media: 0, audio: 0, bookmarks: 0,
    },
    warnings: [],
  };
  const lines = [
    "<?xml version='1.0' encoding='UTF-8' ?>",
    ...sceneElement(0, document, context),
  ];
  return {
    xml: `${lines.join("\n")}\n`,
    stats: context.stats,
    warnings: context.warnings,
  };
}

module.exports = {
  writeExternalProject,
  exportNativeProject: writeExternalProject,
  mapNativeEffectId: externalEffectId,
  mapNativeShapeId: externalShapeId,
  mapNativeSettingKey: (nativeKey, ownerId) => (
    externalSettingKey(nativeKey, ownerId, null)
  ),
  mapNativeEasing: externalEasing,
};
