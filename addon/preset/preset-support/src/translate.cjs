"use strict";

/*
 * Preset translator for MotionCraft.
 *
 * Input is an external preset document (XML). Output is a native
 * MotionCraft project document whose identifiers, parameter keys,
 * media URIs, easings, and colours all use MotionCraft vocabulary.
 * The identifier tables in id-map.cjs hold the name mapping.
 * Implementation notes: addon/PROVENANCE.md.
 */

const tables = require("./id-map.cjs");

const FORMAT_TAG = "motioncraft-project";
const FORMAT_REVISION = 2;
const MEDIA_PREFIX = "motioncraft-media:";

/* ------------------------------------------------------------------ */
/* Small value helpers                                                 */
/* ------------------------------------------------------------------ */

// "360,640,0" or "1 0.5" -> [360, 640, 0]; unparsable pieces drop out.
function numericList(raw) {
  if (raw == null) return [];
  const out = [];
  for (const piece of String(raw).trim().split(/[,\s]+/)) {
    const parsed = parseFloat(piece);
    if (!Number.isNaN(parsed)) out.push(parsed);
  }
  return out;
}

// External colours are written alpha-first (#AARRGGBB, or #RRGGBB /
// #RGB without alpha). Native channels are [red, green, blue, alpha].
function paintFromHex(raw) {
  const fallbackPaint = [0, 0, 0, 1];
  if (!raw) return fallbackPaint;
  let hex = String(raw).trim().replace(/^#/, "");
  if (hex.length === 3) hex = Array.from(hex, (ch) => ch + ch).join("");
  if (hex.length === 6) hex = "ff" + hex;
  if (hex.length !== 8) return fallbackPaint;
  const channel = (at) => parseInt(hex.slice(at, at + 2), 16) / 255;
  return [channel(2), channel(4), channel(6), channel(0)];
}

// Force a numeric list to an exact width, padding from a spare list
// first and with zeroes after that.
function padVector(values, width, spare) {
  const out = new Array(width);
  for (let i = 0; i < width; i += 1) {
    out[i] = values[i] !== undefined
      ? values[i]
      : spare[i] !== undefined ? spare[i] : 0;
  }
  return out;
}

// External media references carry a foreign scheme (for example a
// package-local prefix). Native documents keep web/data/blob and
// path-like references untouched and re-home everything else under
// the native media scheme.
function rewriteMediaUri(raw) {
  const text = String(raw || "").trim();
  if (!text || text.startsWith(MEDIA_PREFIX)) return text;
  if (/^(https?:|blob:|data:|\/|\.\/)/i.test(text)) return text;
  return MEDIA_PREFIX + text.replace(/^[a-z][a-z0-9+.-]*:(\/\/)?/i, "");
}

/* ------------------------------------------------------------------ */
/* Identifier, parameter-key, and easing translation                   */
/* ------------------------------------------------------------------ */

function slugOf(text) {
  const slug = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "unknown";
}

// Tables key entries by canonical name while documents spell the
// identifier with extra dotted prefixes (a vendor segment, a family
// segment such as "effects" or "blend"), so progressively shorter
// dotted suffixes are tried as well. A name that stays dotted in the
// table is matched before its final segment can match another entry.
function tableLookup(table, candidate) {
  if (!candidate) return null;
  const segments = candidate.split(".");
  for (let cut = 0; cut < segments.length; cut += 1) {
    const suffix = segments.slice(cut).join(".");
    if (Object.prototype.hasOwnProperty.call(table, suffix)) {
      return table[suffix];
    }
  }
  return null;
}

function resolveEffectId(raw) {
  const text = String(raw || "").trim();
  if (!text) return "";
  if (/^motioncraft\.effect\.[a-z]/.test(text)) return text;
  const stripped = text.replace(/^com\.[^.]+\./, "");
  const slug = tableLookup(tables.EFFECT_NAMES, stripped)
    || tableLookup(tables.EFFECT_NAMES, text);
  if (slug) return "motioncraft.effect." + slug;
  return "motioncraft.effect.unknown-" + slugOf(text.split(".").pop());
}

function resolveShapeId(raw) {
  const text = String(raw || "").trim();
  if (!text || text === "vector") return text;
  if (/^motioncraft\.shape\.[a-z]/.test(text)) return text;
  const stripped = text
    .replace(/^\./, "")
    .replace(/^com\.[^.]+\.shapes\./, "")
    .replace(/^shapes\./, "");
  const slug = tableLookup(tables.SHAPE_NAMES, stripped)
    || tableLookup(tables.SHAPE_NAMES, text.replace(/^\./, ""));
  if (slug) return "motioncraft.shape." + slug;
  return "motioncraft.shape.unknown-" + slugOf(stripped.split(".").pop());
}

// A parameter name means the shared default for its owner, unless
// that owner is listed as an exception. Names with no entry at all
// pass through unchanged.
function resolveSettingKey(raw, ownerId) {
  const text = String(raw || "");
  const owner = /^motioncraft\.(effect|shape)\.(.+)$/.exec(ownerId || "");
  if (owner) {
    const exceptions = tables.SETTING_KEY_EXCEPTIONS[owner[1]][owner[2]];
    if (exceptions
        && Object.prototype.hasOwnProperty.call(exceptions, text)) {
      return exceptions[text];
    }
  }
  if (Object.prototype.hasOwnProperty.call(
    tables.SETTING_KEY_DEFAULTS, text,
  )) {
    return tables.SETTING_KEY_DEFAULTS[text];
  }
  return text;
}

const EASING_ALIASES = new Map(Object.entries({
  cubicBezier: "bezier",
  bezier: "bezier",
  elastic: "spring",
  spring: "spring",
  "spring-reverse": "spring-reverse",
  elasticStep: "spring-steps",
  "spring-steps": "spring-steps",
  cyclic: "cycle",
  cycle: "cycle",
  bounce: "bounce",
  "bounce-reverse": "bounce-reverse",
  step: "steps",
  steps: "steps",
  random: "noise",
  noise: "noise",
  linear: "linear",
  none: "linear",
}));

// Easing strings are "<kind> <numbers...>", optionally prefixed with
// "local" and/or "reverse". Reversing means 1 - base(1 - t): spring
// and bounce have dedicated native reverse kinds, a reversed bezier
// is the same curve with mirrored handles, and every other kind
// keeps an explicit "reverse" marker for the native curve reader.
function resolveEasing(raw) {
  if (!raw) return null;
  const words = String(raw).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;

  const isLocal = words[0] === "local";
  const body = isLocal ? words.slice(1) : words;
  const isReversed = body[0] === "reverse";

  let kind;
  let params;
  if (isReversed && (body[1] === "elastic" || body[1] === "bounce")) {
    kind = body[1] === "elastic" ? "spring-reverse" : "bounce-reverse";
    params = body.slice(2);
  } else if (isReversed) {
    kind = EASING_ALIASES.get(body[1]);
    params = body.slice(2);
  } else {
    kind = EASING_ALIASES.get(body[0]);
    params = body.slice(1);
  }
  if (!kind) return "linear";

  const numbers = params.filter((token) => Number.isFinite(parseFloat(token)));
  const head = isLocal ? "local" : "";
  const assemble = (parts) => parts.filter((part) => Boolean(part)).join(" ");

  if (isReversed && kind === "bezier" && numbers.length >= 4) {
    const [x1, y1, x2, y2] = numbers.map(parseFloat);
    const mirrored = [1 - x2, 1 - y2, 1 - x1, 1 - y1, ...numbers.slice(4)];
    return assemble([head, kind, ...mirrored]);
  }
  if (isReversed && kind !== "spring-reverse" && kind !== "bounce-reverse"
      && kind !== "linear") {
    return assemble([head, "reverse", kind, ...numbers]);
  }
  return assemble([head, kind, ...numbers]);
}

/* ------------------------------------------------------------------ */
/* Minimal XML reader                                                  */
/*                                                                     */
/* Project documents only need elements, attributes, text, CDATA,     */
/* comments, and processing instructions. This reader covers that     */
/* subset with no dependencies, in Node.     */
/* ------------------------------------------------------------------ */

function unescapeMarkup(text) {
  return String(text)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

class MarkupNode {
  constructor(name, attrs) {
    this.name = name;
    this.attrs = attrs;
    this.kids = [];
    this.chunks = [];
  }

  attr(key) {
    return Object.prototype.hasOwnProperty.call(this.attrs, key)
      ? this.attrs[key]
      : null;
  }

  // Own text first, then each child's text in document order.
  get text() {
    let out = this.chunks.join("");
    for (const kid of this.kids) out += kid.text;
    return out;
  }

  named(tag) {
    return this.kids.filter((kid) => kid.name === tag);
  }

  firstNamed(tag) {
    return this.kids.find((kid) => kid.name === tag) || null;
  }
}

function parseMarkup(source) {
  const text = String(source || "");
  const root = new MarkupNode("#document", Object.create(null));
  const openStack = [root];
  const innermost = () => openStack[openStack.length - 1];
  let cursor = 0;

  while (cursor < text.length) {
    const bracket = text.indexOf("<", cursor);
    if (bracket === -1) {
      innermost().chunks.push(unescapeMarkup(text.slice(cursor)));
      break;
    }
    if (bracket > cursor) {
      innermost().chunks.push(unescapeMarkup(text.slice(cursor, bracket)));
    }

    // Comments, CDATA sections, and declarations / instructions.
    const skipPast = (closer, from) => {
      const end = text.indexOf(closer, from);
      return end === -1 ? text.length : end + closer.length;
    };
    if (text.startsWith("<!--", bracket)) {
      cursor = skipPast("-->", bracket + 4);
      continue;
    }
    if (text.startsWith("<![CDATA[", bracket)) {
      const end = text.indexOf("]]>", bracket + 9);
      innermost().chunks.push(text.slice(bracket + 9, end === -1 ? text.length : end));
      cursor = end === -1 ? text.length : end + 3;
      continue;
    }
    if (text.startsWith("<?", bracket) || text.startsWith("<!", bracket)) {
      cursor = skipPast(">", bracket + 2);
      continue;
    }

    const tagEnd = text.indexOf(">", bracket + 1);
    if (tagEnd === -1) break;

    if (text.startsWith("</", bracket)) {
      const closing = text.slice(bracket + 2, tagEnd).trim();
      // Unwind to the matching open element, tolerating stray closers.
      for (let depth = openStack.length - 1; depth > 0; depth -= 1) {
        if (openStack[depth].name === closing) {
          openStack.length = depth;
          break;
        }
      }
      cursor = tagEnd + 1;
      continue;
    }

    let inner = text.slice(bracket + 1, tagEnd);
    const selfClosing = /\/\s*$/.test(inner);
    if (selfClosing) inner = inner.replace(/\/\s*$/, "");
    const nameMatch = inner.match(/^\s*([^\s/>]+)/);
    if (!nameMatch) {
      cursor = tagEnd + 1;
      continue;
    }
    const attrs = Object.create(null);
    for (const m of inner.matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs[m[1]] = unescapeMarkup(m[2] !== undefined ? m[2] : m[3]);
    }
    const node = new MarkupNode(nameMatch[1], attrs);
    innermost().kids.push(node);
    if (!selfClosing) openStack.push(node);
    cursor = tagEnd + 1;
  }
  return root;
}

function findDescendant(node, tag) {
  if (!node) return null;
  if (node.name === tag) return node;
  for (const kid of node.kids) {
    const hit = findDescendant(kid, tag);
    if (hit) return hit;
  }
  return null;
}

function sniffExternalProject(text) {
  return /<scene[\s>]|<element[\s>]/.test(String(text || ""));
}

/* ------------------------------------------------------------------ */
/* SVG-style path data -> absolute native commands                     */
/*                                                                     */
/* Only M, L, C, and Z survive: H/V become lines, quadratic curves    */
/* are raised to cubics, smooth curves reflect the previous control   */
/* point, arcs collapse to a line to their endpoint, and every        */
/* coordinate is made absolute.                                       */
/* ------------------------------------------------------------------ */

function tracePath(pathData) {
  const commands = [];
  if (!pathData) return commands;

  const tokens = [];
  const tokenPattern = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
  for (const m of String(pathData).matchAll(tokenPattern)) {
    tokens.push(m[1] ? m[1] : parseFloat(m[2]));
  }

  const arity = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };
  let at = 0;
  let pending = null;
  let previousKind = "";
  let pen = { x: 0, y: 0 };
  let subpathStart = { x: 0, y: 0 };
  let lastControl = { x: 0, y: 0 };

  const nextNumber = () => (typeof tokens[at] === "number" ? tokens[at++] : 0);
  const absolute = (relative, rawX, rawY) => (relative
    ? { x: pen.x + rawX, y: pen.y + rawY }
    : { x: rawX, y: rawY });

  while (at < tokens.length) {
    if (typeof tokens[at] === "string") {
      pending = tokens[at++];
    } else if (pending) {
      // Repeated argument groups reuse the command; a repeated move
      // degrades into line segments, per the path grammar.
      if (pending === "M") pending = "L";
      else if (pending === "m") pending = "l";
    } else {
      at += 1;
      continue;
    }

    const kind = pending.toUpperCase();
    const relative = pending !== kind;

    if (kind === "Z") {
      commands.push(["Z"]);
      pen = { ...subpathStart };
      previousKind = "Z";
      continue;
    }

    const args = [];
    for (let i = 0; i < (arity[kind] || 0); i += 1) args.push(nextNumber());

    switch (kind) {
      case "M":
      case "L": {
        pen = absolute(relative, args[0], args[1]);
        if (kind === "M") subpathStart = { ...pen };
        commands.push([kind, pen.x, pen.y]);
        break;
      }
      case "H": {
        pen = { x: relative ? pen.x + args[0] : args[0], y: pen.y };
        commands.push(["L", pen.x, pen.y]);
        break;
      }
      case "V": {
        pen = { x: pen.x, y: relative ? pen.y + args[0] : args[0] };
        commands.push(["L", pen.x, pen.y]);
        break;
      }
      case "C":
      case "S": {
        let first;
        let second;
        let end;
        if (kind === "C") {
          first = absolute(relative, args[0], args[1]);
          second = absolute(relative, args[2], args[3]);
          end = absolute(relative, args[4], args[5]);
        } else {
          const smooth = previousKind === "C" || previousKind === "S";
          first = smooth
            ? { x: 2 * pen.x - lastControl.x, y: 2 * pen.y - lastControl.y }
            : { ...pen };
          second = absolute(relative, args[0], args[1]);
          end = absolute(relative, args[2], args[3]);
        }
        commands.push(["C", first.x, first.y, second.x, second.y, end.x, end.y]);
        lastControl = second;
        pen = end;
        break;
      }
      case "Q":
      case "T": {
        let quad;
        let end;
        if (kind === "Q") {
          quad = absolute(relative, args[0], args[1]);
          end = absolute(relative, args[2], args[3]);
        } else {
          const smooth = previousKind === "Q" || previousKind === "T";
          quad = smooth
            ? { x: 2 * pen.x - lastControl.x, y: 2 * pen.y - lastControl.y }
            : { ...pen };
          end = absolute(relative, args[0], args[1]);
        }
        // Degree elevation: cubic handles sit two thirds of the way
        // from each endpoint toward the quadratic control point.
        commands.push([
          "C",
          pen.x + (2 / 3) * (quad.x - pen.x),
          pen.y + (2 / 3) * (quad.y - pen.y),
          end.x + (2 / 3) * (quad.x - end.x),
          end.y + (2 / 3) * (quad.y - end.y),
          end.x,
          end.y,
        ]);
        lastControl = quad;
        pen = end;
        break;
      }
      case "A": {
        pen = absolute(relative, args[5], args[6]);
        commands.push(["L", pen.x, pen.y]);
        break;
      }
      default:
        break;
    }

    previousKind = kind;
    if (kind !== "C" && kind !== "S" && kind !== "Q" && kind !== "T") {
      lastControl = { ...pen };
    }
  }
  return commands;
}

/* ------------------------------------------------------------------ */
/* Attribute accessors                                                 */
/* ------------------------------------------------------------------ */

function textAttr(node, key, fallback = "") {
  const value = node.attr(key);
  return value == null ? fallback : value;
}

function numberAttr(node, key, fallback = 0) {
  const value = parseFloat(node.attr(key));
  return Number.isFinite(value) ? value : fallback;
}

// Numeric "value" attribute of a named child element. A keyframed
// child carries no value; its first keyframe is the resting value.
function childValue(node, tag, fallback) {
  const child = node.firstNamed(tag);
  if (!child) return fallback;
  const declared = parseFloat(child.attr("value"));
  if (Number.isFinite(declared)) return declared;
  const firstFrame = child.firstNamed("kf");
  const frameValue = firstFrame ? parseFloat(firstFrame.attr("v")) : NaN;
  return Number.isFinite(frameValue) ? frameValue : fallback;
}

/* ------------------------------------------------------------------ */
/* Animated channels                                                   */
/*                                                                     */
/* A channel element carries a resting "value" plus optional <kf>     */
/* children. External keyframe time t is a fraction of the layer      */
/* span; native keyframe time is layer-relative seconds.              */
/* ------------------------------------------------------------------ */

function readFrames(node, spanSeconds, decodeValue) {
  const frames = [];
  for (const frameNode of node.named("kf")) {
    const fraction = parseFloat(frameNode.attr("t"));
    if (Number.isNaN(fraction)) continue;
    const frame = {
      time: fraction * spanSeconds,
      value: decodeValue(frameNode.attr("v")),
    };
    const easing = resolveEasing(frameNode.attr("e"));
    if (easing) frame.easing = easing;
    const smoothing = frameNode.attr("s");
    if (smoothing && smoothing !== "none") frame.smoothing = smoothing;
    frames.push(frame);
  }
  frames.sort((a, b) => a.time - b.time);
  return frames;
}

function numericChannel(node, width, spare, spanSeconds) {
  const frames = readFrames(node, spanSeconds, (raw) => {
    const values = numericList(raw);
    return padVector(values.length ? values : [0], width, spare);
  });
  const declared = numericList(node.attr("value"));
  const resting = declared.length
    ? declared
    : frames.length ? frames[0].value : spare;
  const channel = { value: padVector(resting, width, spare) };
  if (frames.length) {
    // Short frame values pad from the resting value, not the spare.
    channel.keyframes = frames.map((frame) => ({
      ...frame,
      value: padVector(frame.value, width, channel.value),
    }));
  }
  return channel;
}

function stillChannel(values) {
  return { value: values.slice() };
}

// Colour values arrive as alpha-first hex or as a numeric list; both
// become [red, green, blue, alpha]. The numeric spelling carries
// channel values finer than one byte, which the XML writer uses
// when a native colour is not byte-exact.
function decodePaint(raw) {
  const text = String(raw || "").trim();
  if (text.startsWith("#")) return paintFromHex(text);
  const numbers = numericList(text);
  return numbers.length ? padVector(numbers, 4, [0, 0, 0, 1]) : [0, 0, 0, 1];
}

function paintChannel(node, spanSeconds) {
  const frames = readFrames(node, spanSeconds, decodePaint);
  // A keyframed channel carries no resting value in preset
  // documents; the first keyframe is the resting value.
  const channel = {
    value: node.attr("value") == null && frames.length
      ? frames[0].value
      : decodePaint(node.attr("value")),
  };
  if (frames.length) channel.keyframes = frames;
  return channel;
}

function booleanChannel(node, spanSeconds) {
  const decode = (raw) => [raw === "true" || raw === "1" ? 1 : 0];
  const frames = readFrames(node, spanSeconds, decode);
  const channel = {
    value: node.attr("value") == null && frames.length
      ? frames[0].value
      : decode(node.attr("value")),
  };
  if (frames.length) channel.keyframes = frames;
  return channel;
}

const VECTOR_WIDTHS = { vec2: 2, vec3: 3, vec4: 4 };
const SHAPE_VECTOR_WIDTHS = { ...VECTOR_WIDTHS, point: 2, size: 2, offset: 2 };

// Typed property channel. Which type names count as boolean depends
// on the context (effect properties versus shape properties).
function typedChannel(node, dataType, widths, booleanTypes, spanSeconds) {
  if (dataType === "color") return paintChannel(node, spanSeconds);
  if (booleanTypes.includes(dataType)) return booleanChannel(node, spanSeconds);
  return numericChannel(node, widths[dataType] || 1, [0], spanSeconds);
}

/* ------------------------------------------------------------------ */
/* Layer sub-structures                                                */
/* ------------------------------------------------------------------ */

// [external element, native key, width, resting value]
const TRANSFORM_PARTS = [
  ["location", "position", 3, [0, 0, 0]],
  ["scale", "scale", 2, [1, 1]],
  ["rotation", "rotation", 1, [0]],
  ["opacity", "opacity", 1, [1]],
  ["pivot", "pivot", 2, [0, 0]],
  ["skew", "skew", 2, [0, 0]],
];

function buildTransform(node, spanSeconds) {
  const transform = {};
  for (const [externalName, nativeName, width, resting] of TRANSFORM_PARTS) {
    const child = node ? node.firstNamed(externalName) : null;
    transform[nativeName] = child
      ? numericChannel(child, width, resting, spanSeconds)
      : stillChannel(resting);
  }
  return transform;
}

function buildGradient(node) {
  return {
    type: textAttr(node, "type", "linear"),
    startColor: decodePaint(node.attr("startColor")),
    endColor: decodePaint(node.attr("endColor")),
    start: numericList(node.attr("start")),
    end: numericList(node.attr("end")),
    radius: numericList(node.attr("radius")),
    stops: node.named("stop").map((stop) => ({
      position: numberAttr(stop, "t"),
      color: decodePaint(stop.attr("color") || stop.attr("value")),
    })),
  };
}

function buildShadow(node) {
  const colorNode = node.firstNamed("color");
  const opacityNode = node.firstNamed("opacity");
  const offsetNode = node.firstNamed("offset");
  const offsetValues = numericList(offsetNode ? offsetNode.attr("value") : "");
  const color = colorNode
    ? decodePaint(colorNode.attr("value"))
    : [0, 0, 0, 1];
  const opacity = opacityNode ? parseFloat(opacityNode.attr("value")) : NaN;
  if (Number.isFinite(opacity)) color[3] *= opacity;
  else if (!colorNode) color[3] = 0.5;
  return {
    enabled: node.attr("enabled") !== "false",
    direction: textAttr(node, "direction", "outside"),
    color,
    size: childValue(node, "size", 0),
    offset: [offsetValues[0] || 0, offsetValues[1] || 0],
  };
}

function buildBorder(node) {
  const colorNode = node.firstNamed("color");
  return {
    direction: textAttr(node, "direction", "outside"),
    color: colorNode ? decodePaint(colorNode.attr("value")) : [1, 1, 1, 1],
    size: childValue(node, "size", 0),
  };
}

function buildPathStroke(node) {
  const colorNode = node.firstNamed("color");
  const sizeNode = node.firstNamed("size");
  return {
    enabled: node.attr("enabled") !== "false",
    direction: textAttr(node, "direction", "centered"),
    cap: textAttr(node, "cap", "round"),
    endSize: parseFloat(node.attr("end-size")) || 1,
    color: decodePaint(colorNode ? colorNode.attr("value") : null),
    size: parseFloat(sizeNode ? sizeNode.attr("value") : "") || 0,
  };
}

// Freehand stroke points are "x,y,pressure;x,y,pressure;...".
function parseStrokePoints(raw) {
  if (!raw) return [];
  const points = [];
  for (const segment of String(raw).split(";")) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    const numbers = trimmed.split(",").map((token) => parseFloat(token));
    if (numbers.length < 2
        || !Number.isFinite(numbers[0])
        || !Number.isFinite(numbers[1])) {
      continue;
    }
    points.push([numbers[0], numbers[1], Number.isFinite(numbers[2]) ? numbers[2] : 1]);
  }
  return points;
}

function buildEffect(node, spanSeconds) {
  const effectId = resolveEffectId(node.attr("id") || "");
  return {
    id: effectId,
    applyLocally: node.attr("locallyApplied") !== "false",
    hidden: node.attr("hidden") === "true",
    properties: node.named("property").map((propertyNode) => {
      const dataType = propertyNode.attr("type");
      return {
        id: resolveSettingKey(propertyNode.attr("name"), effectId),
        type: dataType || "float",
        channel: typedChannel(
          propertyNode, dataType, VECTOR_WIDTHS, ["bool"], spanSeconds,
        ),
      };
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Layers                                                              */
/* ------------------------------------------------------------------ */

const LAYER_KINDS = new Map(Object.entries({
  shape: "shape",
  embedScene: "composition",
  group: "group",
  text: "text",
  nullobj: "null",
  camera: "camera",
  audio: "audio",
  drawing: "drawing",
}));

function attachKeyable(layer, key, channel) {
  layer.keyable = { ...(layer.keyable || {}), [key]: channel };
}

function buildLayer(node) {
  const layer = {
    id: textAttr(node, "id"),
    kind: LAYER_KINDS.get(node.name) || node.name,
    name: textAttr(node, "label"),
    startMs: numberAttr(node, "startTime"),
    endMs: numberAttr(node, "endTime"),
    trimStartMs: numberAttr(node, "inTime"),
    trimEndMs: numberAttr(node, "outTime"),
    parentId: textAttr(node, "parent"),
    hidden: node.attr("hidden") === "true",
    blendMode: node.attr("blending") || node.attr("blendMode") || "normal",
    speed: numberAttr(node, "speed", 1),
    source: rewriteMediaUri(textAttr(node, "src")),
    fill: {
      mode: textAttr(node, "fillType"),
      image: rewriteMediaUri(textAttr(node, "fillImage")),
      video: rewriteMediaUri(textAttr(node, "fillVideo")),
      mediaScale: textAttr(node, "mediaFillMode", "fill"),
      color: [1, 1, 1, 1],
      gradient: undefined,
    },
    shape: {
      type: resolveShapeId(textAttr(node, "s").trim()),
      cornerRadius: 0,
      size: stillChannel([100, 100]),
      properties: {},
    },
    text: {
      content: "",
      font: textAttr(node, "font"),
      size: numberAttr(node, "size", 18),
      align: textAttr(node, "align", "center"),
      wrapWidth: numberAttr(node, "wrapWidth"),
      letterSpacing: numberAttr(node, "letterSpacing"),
      lineSpacing: numberAttr(node, "lineSpacing", 1),
    },
    transform: buildTransform(null, 0),
    gain: stillChannel([1]),
    camera: {
      type: textAttr(node, "type", "perspective"),
      fieldOfView: node.name === "camera" ? 60 : 0,
      focusBlur: undefined,
      fog: undefined,
    },
    border: undefined,
    shadow: undefined,
    path: undefined,
    pathStroke: undefined,
    strokes: [],
    effects: [],
    children: [],
    composition: undefined,
    editor: undefined,
  };
  if (layer.endMs <= layer.startMs) layer.endMs = layer.startMs + 1;
  const spanSeconds = (layer.endMs - layer.startMs) / 1000;

  const editor = {};
  if (textAttr(node, "link")) editor.link = textAttr(node, "link");
  const mask = textAttr(node, "mask");
  if (mask) {
    editor.mask = true;
    editor.maskType = mask;
  }

  const applyFillColor = (child) => {
    const channel = paintChannel(child, spanSeconds);
    layer.fill.color = channel.value;
    if (channel.keyframes) attachKeyable(layer, "fillColor", channel);
  };

  // One handler per child element kind, applied in document order so
  // later elements override earlier ones exactly as written.
  const handlers = new Map(Object.entries({
    content(child) {
      layer.text.content = child.text || "";
    },
    transform(child) {
      layer.transform = buildTransform(child, spanSeconds);
    },
    fillType(child) {
      const declared = child.attr("value");
      if (declared) layer.fill.mode = declared;
      const colorNode = child.firstNamed("fillColor");
      if (colorNode) applyFillColor(colorNode);
    },
    fillColor: applyFillColor,
    gradient(child) {
      layer.fill.gradient = buildGradient(child);
    },
    path(child) {
      layer.path = { commands: tracePath(child.attr("d")) };
    },
    "path-stroke"(child) {
      layer.pathStroke = buildPathStroke(child);
    },
    shadow(child) {
      layer.shadow = buildShadow(child);
      const sizeNode = child.firstNamed("size");
      if (sizeNode && sizeNode.named("kf").length) {
        attachKeyable(
          layer, "shadow",
          numericChannel(sizeNode, 1, [layer.shadow.size], spanSeconds),
        );
      }
    },
    border(child) {
      layer.border = buildBorder(child);
      const sizeNode = child.firstNamed("size");
      if (sizeNode && sizeNode.named("kf").length) {
        attachKeyable(
          layer, "stroke",
          numericChannel(sizeNode, 1, [layer.border.size], spanSeconds),
        );
      }
    },
    effect(child) {
      layer.effects.push(buildEffect(child, spanSeconds));
    },
    stroke(child) {
      if (node.name !== "drawing") return;
      layer.strokes.push({
        color: decodePaint(child.attr("color")),
        width: numberAttr(child, "width"),
        type: textAttr(child, "type", "pen"),
        points: parseStrokePoints(child.attr("points")),
      });
    },
    speedMap(child) {
      // Speed keyframes sit on the source timeline: t is a source
      // position in milliseconds (not a layer fraction like every
      // other keyframe) and v is the playback speed there. A lone
      // keyframe is just the scalar speed.
      const frames = [];
      for (const frameNode of child.named("kf")) {
        const sourceMs = parseFloat(frameNode.attr("t"));
        const speed = parseFloat(frameNode.attr("v"));
        if (!Number.isFinite(sourceMs) || !Number.isFinite(speed)) continue;
        const frame = { sourceMs, speed };
        const easing = resolveEasing(frameNode.attr("e"));
        if (easing && easing !== "linear") frame.easing = easing;
        frames.push(frame);
      }
      frames.sort((a, b) => a.sourceMs - b.sourceMs);
      if (frames.length > 1) layer.speedMap = { keyframes: frames };
      else if (frames.length === 1) layer.speed = frames[0].speed;
    },
    gain(child) {
      layer.gain = numericChannel(child, 1, [1], spanSeconds);
    },
    fov(child) {
      const fieldOfView = parseFloat(child.attr("value"));
      if (Number.isFinite(fieldOfView) && fieldOfView > 0) {
        layer.camera.fieldOfView = fieldOfView;
      }
    },
    "focus-blur"(child) {
      layer.camera.focusBlur = {
        enabled: child.attr("enabled") !== "false",
        distance: childValue(child, "distance", 500),
        depthOfField: childValue(child, "depth-of-field", 100),
        strength: childValue(child, "strength", 0.5),
      };
    },
    fog(child) {
      const colorNode = child.firstNamed("color");
      layer.camera.fog = {
        enabled: child.attr("enabled") !== "false",
        color: colorNode ? decodePaint(colorNode.attr("value")) : [1, 1, 1, 1],
        nearZ: childValue(child, "near-z", 0),
        farZ: childValue(child, "far-z", 500),
      };
    },
    property(child) {
      const name = child.attr("name");
      if (!name) return;
      const dataType = child.attr("type") || "float";
      const channel = typedChannel(
        child, dataType, SHAPE_VECTOR_WIDTHS, ["bool", "switch"], spanSeconds,
      );
      layer.shape.properties[resolveSettingKey(name, layer.shape.type)] = {
        type: dataType,
        channel,
      };
      if (name === "size") {
        layer.shape.size = numericChannel(child, 2, [0, 0], spanSeconds);
      } else if (name === "cornerRadius") {
        const firstFrame = child.firstNamed("kf");
        layer.shape.cornerRadius = child.attr("value") == null && firstFrame
          ? numberAttr(firstFrame, "v")
          : numberAttr(child, "value");
        if (child.named("kf").length) {
          attachKeyable(
            layer, "cornerRadius",
            numericChannel(child, 1, [layer.shape.cornerRadius], spanSeconds),
          );
        }
      } else if (name === "blendMode" || name === "blending" || name === "blend") {
        const blendMode = child.attr("value");
        if (blendMode) layer.blendMode = blendMode;
      }
    },
    scene(child) {
      layer.composition = buildScene(child);
    },
  }));

  for (const child of node.kids) {
    const handler = handlers.get(child.name);
    if (handler) handler(child);
    else if (node.name === "group" && LAYER_KINDS.has(child.name)) {
      layer.children.push(buildLayer(child));
    }
  }
  if (Object.keys(editor).length) layer.editor = editor;
  return layer;
}

/* ------------------------------------------------------------------ */
/* Scenes and whole documents                                          */
/* ------------------------------------------------------------------ */

function emptyDocument({ title, canvas, timeline }) {
  return {
    format: FORMAT_TAG,
    version: FORMAT_REVISION,
    title,
    canvas,
    timeline,
    media: [],
    audio: [],
    layers: [],
  };
}

function buildScene(node) {
  const document = emptyDocument({
    title: textAttr(node, "title"),
    canvas: {
      width: numberAttr(node, "width", 1080),
      height: numberAttr(node, "height", 1920),
      outputWidth: numberAttr(node, "exportWidth") || numberAttr(node, "width", 1080),
      outputHeight: numberAttr(node, "exportHeight") || numberAttr(node, "height", 1920),
      background: decodePaint(node.attr("bgcolor")),
    },
    timeline: {
      durationMs: numberAttr(node, "totalTime"),
      framesPerSecond: numberAttr(node, "fps", 30),
      bookmarks: [],
    },
  });

  for (const child of node.kids) {
    switch (child.name) {
      case "media":
        document.media.push({
          uri: rewriteMediaUri(textAttr(child, "uri")),
          mimeType: textAttr(child, "type"),
          fileName: textAttr(child, "filename"),
          title: textAttr(child, "title"),
          // External media duration is microseconds (a 27.456 second
          // clip is written 27456006); native durationMs is millis.
          durationMs: numberAttr(child, "duration") / 1000,
          width: numberAttr(child, "width"),
          height: numberAttr(child, "height"),
          orientation: numberAttr(child, "orientation"),
          ...(child.attr("size") ? { size: numberAttr(child, "size") } : {}),
          ...(child.attr("sig") ? { sig: textAttr(child, "sig") } : {}),
        });
        break;
      case "audio":
        document.audio.push({
          id: textAttr(child, "id"),
          label: textAttr(child, "label"),
          source: rewriteMediaUri(textAttr(child, "src")),
          startMs: numberAttr(child, "startTime"),
          endMs: numberAttr(child, "endTime"),
          trimStartMs: numberAttr(child, "inTime"),
          trimEndMs: numberAttr(child, "outTime"),
        });
        document.layers.push(buildLayer(child));
        break;
      case "bookmark":
        document.timeline.bookmarks.push(numberAttr(child, "t"));
        break;
      default:
        if (LAYER_KINDS.has(child.name)) {
          document.layers.push(buildLayer(child));
        }
        break;
    }
  }
  return document;
}

function convertPresetDocument(xmlText, filename = "", options = {}) {
  const parsed = parseMarkup(xmlText);
  const sceneNode = findDescendant(parsed, "scene");
  if (sceneNode) return buildScene(sceneNode);

  // A fragment without a scene element (for example a group file)
  // becomes a document using the caller's canvas and timeline setup.
  const fallback = options.fallback || {};
  const document = emptyDocument({
    title: fallback.title || filename.replace(/\.[^.]+$/, ""),
    canvas: {
      width: fallback.width || 1080,
      height: fallback.height || 1920,
      outputWidth: fallback.outputWidth || fallback.exportWidth || fallback.width || 1080,
      outputHeight: fallback.outputHeight || fallback.exportHeight || fallback.height || 1920,
      background: [0, 0, 0, 0],
    },
    timeline: {
      durationMs: fallback.durationMs || fallback.totalTime || 10000,
      framesPerSecond: fallback.framesPerSecond || fallback.fps || 30,
      bookmarks: [],
    },
  });
  const collectLayers = (node) => {
    for (const child of node.kids) {
      if (LAYER_KINDS.has(child.name)) document.layers.push(buildLayer(child));
      else collectLayers(child);
    }
  };
  collectLayers(parsed);
  if (!document.layers.length) {
    throw new Error(`${filename || "project"}: could not find a scene element.`);
  }
  return document;
}

module.exports = {
  importExternalProject: convertPresetDocument,
  mapExternalEffectId: resolveEffectId,
  mapExternalShapeId: resolveShapeId,
  mapExternalSettingKey: resolveSettingKey,
  mapExternalEasing: resolveEasing,
  looksLikeExternalProject: sniffExternalProject,
};
