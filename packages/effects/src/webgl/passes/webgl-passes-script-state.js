import { makeTextState } from '../../script/script-runner.js';
import {
  channelTimeSeconds,
  evaluateChannelInto,
  evaluateScalarChannel,
  shouldRunEffectCategory,
} from '../../../core/geometry/geometry.js';


// Path geometry handed to behavior scripts (path travel, part effects):
// outline points relative to the path bounds centre, plus the parent
// outline and parent location for linked travel.
function flattenOutline(path) {
  if (!path || !path.commands || !path.bounds) return null;
  const points = [];
  let cursor = null;
  let start = null;
  for (const command of path.commands) {
    const kind = command[0];
    if (kind === 'M' || kind === 'L') {
      cursor = [command[1] - path.bounds.cx, command[2] - path.bounds.cy];
      if (kind === 'M') start = cursor;
      points.push(cursor);
    } else if (kind === 'C' && cursor) {
      const from = cursor;
      for (let step = 1; step <= 24; step += 1) {
        const share = step / 24;
        const rest = 1 - share;
        cursor = [
          rest * rest * rest * from[0]
            + 3 * rest * rest * share * (command[1] - path.bounds.cx)
            + 3 * rest * share * share * (command[3] - path.bounds.cx)
            + share * share * share * (command[5] - path.bounds.cx),
          rest * rest * rest * from[1]
            + 3 * rest * rest * share * (command[2] - path.bounds.cy)
            + 3 * rest * share * share * (command[4] - path.bounds.cy)
            + share * share * share * (command[6] - path.bounds.cy),
        ];
        points.push(cursor);
      }
    } else if (kind === 'Z' && start) {
      points.push(start.slice());
      cursor = start;
    }
  }
  return points.length > 1 ? points : null;
}

export const scriptStateMethods = {
  evaluateLayerTransform(layer, progress, layerTimeSec) {
    let state = layer.scriptState;
    if (!state) {
      const element = makeTextState('');
      state = layer.scriptState = {
        element,
        location: element.transform.location,
        scale: element.transform.scale,
        env: {
          time: 0,
          duration: 0,
          index: 0,
          fps: 30,
          absoluteTime: 0,
          startOffset: 0,
          velocity: { x: 0, y: 0 },
          scaleVelocity: 0,
          angularVelocity: 0,
        },
        velocity: { x: 0, y: 0, scale: 0, angle: 0 },
        scratch: [0, 0, 0, 0],
        size: [0, 0],
        pivot: { x: 0, y: 0 },
        skew: { x: 0, y: 0 },
      };
    }
    const element = state.element;
    const scratch = state.scratch;
    if (element.transform.location !== state.location) {
      element.transform.location = state.location;
    }
    if (element.transform.scale !== state.scale) {
      element.transform.scale = state.scale;
    }
    if (element.transform.pivot !== state.pivot) {
      element.transform.pivot = state.pivot;
    }
    if (element.transform.skew !== state.skew) {
      element.transform.skew = state.skew;
    }

    const channelTimeSec = channelTimeSeconds(layer, progress);
    evaluateChannelInto(layer.transform.location, channelTimeSec, scratch);
    state.location.x = scratch[0];
    state.location.y = scratch[1];
    state.location.z = scratch[2];
    evaluateChannelInto(layer.transform.scale, channelTimeSec, scratch);
    state.scale.x = scratch[0];
    state.scale.y = scratch[1];
    if (layer.transform.pivot) {
      evaluateChannelInto(layer.transform.pivot, channelTimeSec, scratch);
      state.pivot.x = scratch[0];
      state.pivot.y = scratch[1];
    } else {
      state.pivot.x = 0;
      state.pivot.y = 0;
    }
    if (layer.transform.skew) {
      evaluateChannelInto(layer.transform.skew, channelTimeSec, scratch);
      state.skew.x = scratch[0];
      state.skew.y = scratch[1];
    } else {
      state.skew.x = 0;
      state.skew.y = 0;
    }
    element.alpha = evaluateScalarChannel(layer.transform.opacity, channelTimeSec);
    element.transform.angle = evaluateScalarChannel(layer.transform.rotation, channelTimeSec);
    element.text = layer.textContent || '';
    if (layer.size) {
      evaluateChannelInto(layer.size, channelTimeSec, state.size);
      layer.evaluatedSize = state.size;
    } else {
      layer.evaluatedSize = null;
    }
    if (layer.fillColorKeyable?.keyframes?.length) {
      layer.evaluatedFillColor = evaluateChannelInto(
        layer.fillColorKeyable, channelTimeSec, [0, 0, 0, 1],
      );
    } else {
      layer.evaluatedFillColor = null;
    }
    if (layer.cornerRadiusKeyable?.keyframes?.length) {
      layer.evaluatedCornerRadius = evaluateScalarChannel(
        layer.cornerRadiusKeyable, channelTimeSec,
      );
    } else {
      layer.evaluatedCornerRadius = undefined;
    }
    layer.sizeEvaluatedFrame = this.frameCounter;
    if (element.programVariants) element.programVariants = null;
    const parentLayer = layer.parentLayer
      || (layer.parentId && this.scene && this.scene.layerById
        ? this.scene.layerById.get(layer.parentId) : null);
    let parentLocation = null;
    if (parentLayer && parentLayer.transform
        && parentLayer.transform.location) {
      evaluateChannelInto(parentLayer.transform.location,
        channelTimeSec, scratch);
      parentLocation = { x: scratch[0], y: scratch[1] };
    }
    element.geometry = {
      outline: flattenOutline(layer.path),
      parentOutline: parentLayer ? flattenOutline(parentLayer.path) : null,
      parentLocation,
    };

    for (const effect of layer.effects) {
      const programEntry = this.programs.get(effect.id);
      if (!programEntry || !programEntry.animator) continue;
      if (this.experimentalProfile && !shouldRunEffectCategory(programEntry.definition, this.experimentalProfile)) continue;
      try {
        const params = this.buildScriptParamValues(programEntry, effect, channelTimeSec, layerTimeSec);
        const env = state.env;
        const fps = (this.scene && this.scene.fps) || 30;
        env.time = progress;
        env.duration = (layer.endMs - layer.startMs) / 1000;
        env.absoluteTime = layer.startMs / 1000 + layerTimeSec;
        env.index = Math.round(env.absoluteTime * fps);
        env.fps = fps;
        env.startOffset = 0;
        const sceneWidth = (this.scene && this.scene.width) || 1;
        const sceneHeight = (this.scene && this.scene.height) || 1;
        env.velocity.x = state.velocity.x / sceneWidth;
        env.velocity.y = state.velocity.y / sceneHeight;
        env.scaleVelocity = state.velocity.scale;
        env.angularVelocity = state.velocity.angle;

        programEntry.animator.evaluateFrame(env, element, params);
        effect.programVariantNames = Array.isArray(element.programVariants)
          ? element.programVariants.map(String)
          : null;
        element.programVariants = null;
      } catch (error) {
        if (!layer.scriptErrorLogged) {
          layer.scriptErrorLogged = true;
          this.log('[SCENE] Script ' + effect.id + ' failed: ' + error.message);
        }
      }
    }
    this.updateLayerVelocity(layer, state, element.transform.angle, layerTimeSec);
    element.velocity = state.velocity;
    layer.evaluatedText = typeof element.text === 'string'
      ? element.text
      : (layer.textContent || '');
    return element;
  },

  updateLayerVelocity(layer, state, angle, layerTimeSec) {
    const velocity = state.velocity;
    const previous = layer.velocityHistory || (layer.velocityHistory = {
      timeMs: NaN,
      locationX: 0,
      locationY: 0,
      scaleX: 0,
      angle: 0,
    });
    const absoluteMs = layer.startMs + layerTimeSec * 1000;
    const frameMs = 1000 / ((this.scene && this.scene.fps) || 30);
    const elapsedMs = absoluteMs - previous.timeMs;
    const withinWindow = previous.timeMs === previous.timeMs
      && elapsedMs >= frameMs * 0.25
      && elapsedMs <= frameMs * 4;
    if (withinWindow) {
      velocity.x = state.location.x - previous.locationX;
      velocity.y = state.location.y - previous.locationY;
      velocity.scale = state.scale.x - previous.scaleX;
      velocity.angle = angle - previous.angle;
    } else {
      velocity.x = 0;
      velocity.y = 0;
      velocity.scale = 0;
      velocity.angle = 0;
    }
    previous.timeMs = absoluteMs;
    previous.locationX = state.location.x;
    previous.locationY = state.location.y;
    previous.scaleX = state.scale.x;
    previous.angle = angle;
  },

  readEffectParamValue(programEntry, effect, paramId, channelTimeSec) {
    for (const item of this.getParamBindings(effect, programEntry).items) {
      if (item.id !== paramId || item.type === 'media') continue;
      if (item.channel) {
        return evaluateChannelInto(item.channel, channelTimeSec, this.channelValueScratch)[0] || 0;
      }
      return item.fallback;
    }
    return 0;
  },

  buildScriptParamValues(programEntry, effect, channelTimeSec, layerTimeSec) {
    const items = this.getParamBindings(effect, programEntry).items;
    const values = effect.scriptParamValues || (effect.scriptParamValues = {});
    const scratch = this.channelValueScratch;
    if (programEntry.scriptUsesFrameTime === undefined) {
      const scriptCode = programEntry.definition
        && programEntry.definition.script
        && programEntry.definition.script.code
        ? programEntry.definition.script.code
        : '';
      programEntry.scriptUsesFrameTime = /frame\s*\.\s*(time|absoluteTime|duration)/.test(scriptCode);
    }
    const scaleHzByTime = !programEntry.scriptUsesFrameTime;

    for (const item of items) {
      if (item.type === 'media' || item.type === 'note') continue;
      const evaluated = item.channel
        ? evaluateChannelInto(item.channel, channelTimeSec, scratch)
        : item.fallback;
      const existing = values[item.id];
      if (item.type === 'vector2') {
        const point = existing && typeof existing === 'object'
          ? existing
          : (values[item.id] = { x: 0, y: 0 });
        point.x = evaluated[0];
        point.y = evaluated[1];
      } else if (item.type === 'vector3') {
        const point = existing && typeof existing === 'object' && existing.z !== undefined
          ? existing
          : (values[item.id] = { x: 0, y: 0, z: 0 });
        point.x = evaluated[0];
        point.y = evaluated[1];
        point.z = evaluated[2];
      } else if (item.type === 'color') {
        const color = existing && typeof existing === 'object'
          ? existing
          : (values[item.id] = { r: 0, g: 0, b: 0, a: 1 });
        color.r = evaluated[0];
        color.g = evaluated[1];
        color.b = evaluated[2];
        color.a = evaluated[3] === undefined ? 1 : evaluated[3];
      } else if (item.type === 'toggle') {
        values[item.id] = Boolean(evaluated[0]);
      } else {
        let scalar = Array.isArray(evaluated) ? evaluated[0] : evaluated;
        if (typeof layerTimeSec === 'number') {
          if (item.valueType === 'hertz' && scaleHzByTime) {
            scalar = scalar * layerTimeSec;
          } else if (item.valueType === 'revolutionsPerMinute') {
            scalar = scalar * 6 * layerTimeSec;
          }
        }
        values[item.id] = scalar;
      }
    }
    return values;
  },
};
