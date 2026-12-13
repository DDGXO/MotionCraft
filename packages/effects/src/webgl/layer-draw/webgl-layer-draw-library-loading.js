import {
  buildFragmentShaderSource,
  buildParamNameMap,
  buildVertexShaderSource,
} from '../../shader/shader-compiler.js';
import { compileScriptEffect } from '../../script/script-runner.js';
import { compileShapeScript } from '../../../core/geometry/geometry.js';
import { errorHeadline } from './webgl-layer-draw-shared.js';

export function createLibraryLoadingMethods(getFetcher) {
  return {
    async loadEffectLibrary(effectIds, fetchDefinition) {
      this.programs.clear();
      this.failedEffects.clear();
      this.overscanSceneCache = null;
      this.effectBindingCache = new WeakMap();
      let loadedCount = 0;
      const queue = [...effectIds];
      while (queue.length) {
        const effectId = queue.shift();
        if (this.programs.has(effectId)) continue;
        try {
          const definition = await fetchDefinition(effectId);
          this.programs.set(effectId, { ...this.compileEffectPrograms(definition), definition });
          loadedCount += 1;
          for (const pass of definition.passes || []) {
            if (pass.usesEffect && !this.programs.has(pass.usesEffect)) {
              queue.push(pass.usesEffect);
            }
          }
        } catch (error) {
          this.failedEffects.add(effectId);
          this.log('[SCENE] Effect ' + effectId + ' skipped: ' + errorHeadline(error));
        }
      }
      this.log(
        '[SCENE] ' + loadedCount + ' program effect ready, '
        + this.failedEffects.size + ' effect skipped.',
      );
    },

    async loadEffect(id, fetchDefinition) {
      if (!id) return false;
      if (this.programs.has(id)) return true;
      try {
        const fetcher = fetchDefinition || (getFetcher && getFetcher());
        const definition = await fetcher(id);
        if (!definition) return false;
        this.programs.set(id, { ...this.compileEffectPrograms(definition), definition });
        for (const pass of definition.passes || []) {
          if (pass.usesEffect && !this.programs.has(pass.usesEffect)) {
            await this.loadEffect(pass.usesEffect, fetchDefinition);
          }
        }
        return true;
      } catch (error) {
        this.failedEffects.add(id);
        this.log('[SCENE] Effect ' + id + ' skipped: ' + errorHeadline(error));
        return false;
      }
    },

    async loadShapeLibrary(shapeIds, fetchDefinition) {
      this.shapeDefs.clear();
      let loadedCount = 0;
      for (const shapeId of shapeIds) {
        if (!shapeId || !shapeId.startsWith('motioncraft.shape.')) continue;
        if (this.shapeDefs.has(shapeId)) continue;
        try {
          const definition = await fetchDefinition(shapeId);
          if (!definition) continue;
          this.shapeDefs.set(shapeId, compileShapeScript(definition));
          loadedCount += 1;
        } catch (error) {
          this.log('[SCENE] Shape ' + shapeId + ' skipped: ' + errorHeadline(error));
        }
      }
      this.log('[SCENE] ' + loadedCount + ' shape built-in ready.');
    },

    compileEffectPrograms(definition) {
      const shaderList = definition.shaders && definition.shaders.length
        ? definition.shaders
        : (definition.shader ? [definition.shader] : []);
      const animator = definition.script && definition.script.code
        ? compileScriptEffect(definition, this.log)
        : null;

      if (shaderList.length > 0) {
        const buildOptions = { webglVersion: this.webglVersion };
        const programsByGroup = new Map();
        const groupOrder = [];
        for (const shader of shaderList) {
          const groupName = String(shader.group);
          if (programsByGroup.has(groupName)) continue;
          const groupDefinition = { ...definition, shader };
          try {
            const vertexSource = buildVertexShaderSource(groupDefinition, () => {}, buildOptions);
            const fragmentSource = buildFragmentShaderSource(groupDefinition, () => {}, buildOptions);
            const program = this.linkProgram(vertexSource, fragmentSource);
            programsByGroup.set(groupName, {
              program,
              canDiscard: /\bdiscard\b/.test(fragmentSource),
              uniforms: this.collectUniformLocations(program),
              attribs: this.collectAttribLocations(program),
              uniformNames: buildParamNameMap(groupDefinition),
              definition: groupDefinition,
            });
            groupOrder.push(groupName);
          } catch (error) {
            this.log(
              '[SCENE] Shader group ' + groupName + ' from ' + definition.id
              + ' skipped: ' + errorHeadline(error),
            );
          }
        }
        if (programsByGroup.size === 0) {
          throw new Error('all shader groups failed to compile.');
        }
        return {
          ...programsByGroup.get(groupOrder[0]),
          programsByGroup,
          groupOrder,
          animator,
        };
      }

      const fallbackProgram = this.linkProgram(this.getBlitVertexShaderSource(), this.getBlitFragmentShaderSource());
      const fallbackEntry = {
        program: fallbackProgram,
        uniforms: this.collectUniformLocations(fallbackProgram),
        attribs: this.collectAttribLocations(fallbackProgram),
        uniformNames: new Map(),
        programsByGroup: null,
        groupOrder: [],
        animator,
      };
      if (!animator) {
        fallbackEntry.isNative = true;
        fallbackEntry.definition = definition;
      }
      return fallbackEntry;
    },
  };
}
