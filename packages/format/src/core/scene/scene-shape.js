import { directChildren } from '../easing/easing-values.js';
import { parseXmlDocument } from '../native/xml-document.js';
import { evaluateChannelInto } from './scene-channels.js';

// Built-in shape definitions use the MotionCraft shape schema:
// <shapeDefinition identifier="motioncraft.shape.rectangle" title="Rectangle">
//   <settings><vector2 key="dimensions" value="100,100" /></settings>
//   <anchor key="e" setting="dimensions" anchorKind="horizontal" />
//   <behavior language="javascript">buildOutline/buildAnchors</behavior>
// Setting kinds are numeric, range, toggle, and vector2.

function findShapeNode(node) {
  if (!node) return null;
  if (node.tagName === 'shapeDefinition') return node;
  for (const child of node.children || []) {
    const found = findShapeNode(child);
    if (found) return found;
  }
  return null;
}

const POINT_LIKE_TYPES = new Set(['vector2', 'point', 'vec2', 'size', 'offset']);
const BOOLEAN_TYPES = new Set(['toggle', 'switch', 'bool']);

function settingKey(setting) {
  return setting?.key || setting?.id || '';
}

function settingKind(setting) {
  return setting?.kind || setting?.type || '';
}

function settingValue(setting) {
  return setting?.value ?? setting?.defaultValue;
}

function parseShapeXml(xmlText, filename = '') {
  const shapeNode = findShapeNode(parseXmlDocument(xmlText));
  if (!shapeNode) throw new Error(filename + ': invalid shape definition.');
  const settingsNode = directChildren(shapeNode, 'settings')[0];
  const settings = settingsNode
    ? directChildren(settingsNode)
        .filter((settingNode) => settingNode.getAttribute('key'))
        .map((settingNode) => ({
          key: settingNode.getAttribute('key'),
          kind: settingNode.tagName,
          label: settingNode.getAttribute('label') || '',
          value: settingNode.getAttribute('value'),
          minimum: settingNode.getAttribute('minimum'),
          maximum: settingNode.getAttribute('maximum'),
          increment: settingNode.getAttribute('increment'),
          marks: settingNode.getAttribute('marks'),
          valueKind: settingNode.getAttribute('valueKind') || '',
        }))
    : [];
  const anchors = directChildren(shapeNode, 'anchor').map((anchorNode) => ({
    key: anchorNode.getAttribute('key') || '',
    setting: anchorNode.getAttribute('setting') || '',
    anchorKind: anchorNode.getAttribute('anchorKind') || '',
    inverted: anchorNode.getAttribute('inverted') || '',
    keepRatio: anchorNode.getAttribute('keepRatio') === 'true',
    presentation: anchorNode.getAttribute('presentation') || '',
    marker: anchorNode.getAttribute('marker') || '',
  }));
  const behaviorNode = directChildren(shapeNode, 'behavior')[0];
  const code = behaviorNode ? (behaviorNode.textContent || '') : '';

  return {
    id: shapeNode.getAttribute('identifier') || '',
    title: shapeNode.getAttribute('title') || '',
    filename,
    settings,
    anchors,
    code,
  };
}

function getDefaultShapeParamValue(paramDefinition) {
  const rawValue = settingValue(paramDefinition);
  const kind = settingKind(paramDefinition);
  if (POINT_LIKE_TYPES.has(kind)) {
    const [x, y] = String(rawValue || '0,0').split(',').map((token) => parseFloat(token));
    return {
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
    };
  }
  if (BOOLEAN_TYPES.has(kind)) {
    return rawValue === 'true' || rawValue === '1';
  }
  if (kind === 'color') {
    return { r: 0, g: 0, b: 0, a: 1 };
  }
  const numericValue = parseFloat(rawValue);
  return Number.isFinite(numericValue) ? numericValue : 0;
}

function assignShapeParamValue(paramDefinition, channelValues, targetSlot) {
  const kind = settingKind(paramDefinition);
  if (POINT_LIKE_TYPES.has(kind)) {
    const point = targetSlot && typeof targetSlot === 'object' && targetSlot.x !== undefined
      ? targetSlot
      : { x: 0, y: 0 };
    point.x = channelValues[0] || 0;
    point.y = channelValues[1] || 0;
    return point;
  }
  if (kind === 'color') {
    const color = targetSlot && typeof targetSlot === 'object' && targetSlot.r !== undefined
      ? targetSlot
      : { r: 0, g: 0, b: 0, a: 1 };
    color.r = channelValues[0] || 0;
    color.g = channelValues[1] || 0;
    color.b = channelValues[2] || 0;
    color.a = channelValues[3] === undefined ? 1 : channelValues[3];
    return color;
  }
  if (BOOLEAN_TYPES.has(kind)) {
    return Boolean(channelValues[0]);
  }
  return Number.isFinite(channelValues[0]) ? channelValues[0] : 0;
}

function compileShapeScript(shapeDefinition) {
  if (!shapeDefinition?.code) {
    throw new Error('Shape ' + (shapeDefinition && shapeDefinition.id) + ': has no behavior script.');
  }
  const entryPoints = new Function(
    shapeDefinition.code
      + "\n;return {"
      + " buildOutline: typeof buildOutline === 'function' ? buildOutline : null,"
      + " buildAnchors: typeof buildAnchors === 'function' ? buildAnchors : null };"
  )();
  if (typeof entryPoints.buildOutline !== 'function') {
    throw new Error('Shape ' + shapeDefinition.id + ': script does not define buildOutline(settings).');
  }
  return {
    definition: shapeDefinition,
    buildOutline: entryPoints.buildOutline,
    buildAnchors: entryPoints.buildAnchors,
  };
}

function evaluateShapeParams(compiledShape, layer, channelTimeSec) {
  const cache = layer.shapeParamCache || (layer.shapeParamCache = {});
  const valuesById = cache.valuesById || (cache.valuesById = {});
  const scratch = cache.scratchValues || (cache.scratchValues = [0, 0, 0, 0]);

  for (const paramDefinition of compiledShape.definition.settings || []) {
    const key = settingKey(paramDefinition);
    const property = layer.shapeProps?.[key];
    if (!property) {
      if (valuesById[key] === undefined) {
        valuesById[key] = getDefaultShapeParamValue(paramDefinition);
      }
      continue;
    }
    const evaluated = property.channel
      ? evaluateChannelInto(property.channel, channelTimeSec, scratch)
      : scratch;
    valuesById[key] = assignShapeParamValue(
      paramDefinition,
      evaluated,
      valuesById[key]
    );
  }
  return valuesById;
}

function readAnchor(item) {
  if (Array.isArray(item)) {
    return { point: [item[0], item[1]], incoming: null, outgoing: null };
  }
  let point = null;
  if (item.p) {
    point = [item.p[0], item.p[1]];
  } else if (item.x !== undefined) {
    point = [item.x, item.y];
  }
  return {
    point,
    incoming: item.in ? [item.in[0], item.in[1]] : null,
    outgoing: item.out ? [item.out[0], item.out[1]] : null
  };
}

function samePoint(first, second) {
  return first[0] === second[0] && first[1] === second[1];
}

function convertPointsToPathCommands(points) {
  const commands = [];
  if (!points?.length) return commands;

  let previousPoint = null;
  let previousOutgoing = null;
  let openingPoint = null;
  let openingIncoming = null;
  let subpathOpen = false;

  const resetSubpath = () => {
    previousPoint = null;
    previousOutgoing = null;
    openingPoint = null;
    openingIncoming = null;
    subpathOpen = false;
  };

  for (const item of points) {
    if (!item) continue;

    if (item.closed) {
      if (subpathOpen && openingPoint) {
        const firstControl = previousOutgoing || previousPoint;
        const secondControl = openingIncoming || openingPoint;
        if (!samePoint(firstControl, previousPoint) || !samePoint(secondControl, openingPoint)) {
          commands.push([
            'C',
            firstControl[0], firstControl[1],
            secondControl[0], secondControl[1],
            openingPoint[0], openingPoint[1]
          ]);
        }
        commands.push(['Z']);
      }
      resetSubpath();
      continue;
    }

    const { point, incoming, outgoing } = readAnchor(item);
    if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;

    if (!subpathOpen) {
      commands.push(['M', point[0], point[1]]);
      subpathOpen = true;
      openingPoint = point;
      openingIncoming = incoming;
    } else {
      const firstControl = previousOutgoing || previousPoint;
      const secondControl = incoming || point;
      if (samePoint(firstControl, previousPoint) && samePoint(secondControl, point)) {
        commands.push(['L', point[0], point[1]]);
      } else {
        commands.push([
          'C',
          firstControl[0], firstControl[1],
          secondControl[0], secondControl[1],
          point[0], point[1]
        ]);
      }
    }

    previousPoint = point;
    previousOutgoing = outgoing;
  }

  return commands;
}

export {
  parseShapeXml,
  getDefaultShapeParamValue,
  assignShapeParamValue,
  compileShapeScript,
  evaluateShapeParams,
  convertPointsToPathCommands
};
