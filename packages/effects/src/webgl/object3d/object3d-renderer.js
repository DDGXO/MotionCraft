// Experimental 3D layer rendering.
//
// A 3D layer renders its mesh into a private framebuffer with a
// depth attachment, at the same surface size the 2D pipeline uses,
// then hands the resulting texture to the existing effect chain and
// blend step exactly like a placed composition texture. Preview and
// export share renderAt, so 3D layers appear in both without a
// separate export path. Depth only exists inside one 3D layer:
// stacking order against 2D layers (and other 3D layers) stays the
// timeline order, which keeps the existing compositor untouched.
//
// Camera: the topmost active camera layer, evaluated as a full 3D
// transform (location xyz, rotationX/Y/Z, parent chain). Without a
// camera layer a default camera frames the scene center at fov 60.
// Lights: light layers in the same scene (point, directional,
// ambient), up to four; without any, one default directional light
// plus ambient keeps primitives readable.

import {
  evaluateChannelInto,
  evaluateScalarChannel,
  channelTimeSeconds,
  normalizeBlendMode,
  GLSL_BLEND_MODES,
  IDENTITY_MAT3,
} from '../../../core/geometry/geometry.js';
import { clamp01, parentOf } from '../passes/webgl-passes-shared.js';
import {
  identityMat4,
  multiplyMat4,
  composeMat4,
  invertMat4,
  perspectiveMat4,
  orthographicMat4,
  transformDirection,
  normalMat3,
} from './object3d-math.js';
import { primitiveGeometry } from './object3d-geometry.js';
import { parseGlb, glbFitMatrix } from './object3d-glb.js';

const MAX_LIGHTS = 4;

function vertexShaderSource(isWebGL2) {
  if (isWebGL2) {
    return `#version 300 es
precision highp float;
in vec3 a_position;
in vec3 a_normal;
in vec2 a_uv;
in vec4 a_color;
uniform mat4 u_model;
uniform mat4 u_viewProjection;
uniform mat3 u_normalMatrix;
out vec3 v_worldPosition;
out vec3 v_normal;
out vec2 v_uv;
out vec4 v_color;
void main() {
  vec4 world = u_model * vec4(a_position, 1.0);
  v_worldPosition = world.xyz;
  v_normal = u_normalMatrix * a_normal;
  v_uv = a_uv;
  v_color = a_color;
  gl_Position = u_viewProjection * world;
}
`;
  }
  return `precision highp float;
attribute vec3 a_position;
attribute vec3 a_normal;
attribute vec2 a_uv;
attribute vec4 a_color;
uniform mat4 u_model;
uniform mat4 u_viewProjection;
uniform mat3 u_normalMatrix;
varying vec3 v_worldPosition;
varying vec3 v_normal;
varying vec2 v_uv;
varying vec4 v_color;
void main() {
  vec4 world = u_model * vec4(a_position, 1.0);
  v_worldPosition = world.xyz;
  v_normal = u_normalMatrix * a_normal;
  v_uv = a_uv;
  v_color = a_color;
  gl_Position = u_viewProjection * world;
}
`;
}

function fragmentShaderSource(isWebGL2) {
  const header = isWebGL2
    ? `#version 300 es
precision highp float;
in vec3 v_worldPosition;
in vec3 v_normal;
in vec2 v_uv;
in vec4 v_color;
out vec4 fragmentColorOutput;
`
    : `precision highp float;
varying vec3 v_worldPosition;
varying vec3 v_normal;
varying vec2 v_uv;
varying vec4 v_color;
`;
  const outputName = isWebGL2 ? 'fragmentColorOutput' : 'gl_FragColor';
  const sampleName = isWebGL2 ? 'texture' : 'texture2D';
  return header + `
uniform vec4 u_color;
uniform vec3 u_cameraPosition;
uniform vec3 u_ambient;
uniform float u_roughness;
uniform float u_metalness;
uniform sampler2D u_map;
uniform float u_hasMap;
uniform int u_lightCount;
uniform vec4 u_lightPosition[${MAX_LIGHTS}];
uniform vec4 u_lightColor[${MAX_LIGHTS}];
uniform vec4 u_lightDirection[${MAX_LIGHTS}];
void main() {
  vec4 base = u_color * v_color;
  if (u_hasMap > 0.5) base *= ${sampleName}(u_map, v_uv);
  vec3 normal = normalize(v_normal);
  if (!gl_FrontFacing) normal = -normal;
  vec3 viewDirection = normalize(u_cameraPosition - v_worldPosition);
  vec3 lit = base.rgb * u_ambient;
  float shininess = mix(96.0, 6.0, clamp(u_roughness, 0.0, 1.0));
  vec3 specularTint = mix(vec3(1.0), base.rgb, clamp(u_metalness, 0.0, 1.0));
  for (int index = 0; index < ${MAX_LIGHTS}; index++) {
    if (index >= u_lightCount) break;
    vec4 lightPosition = u_lightPosition[index];
    vec3 lightColor = u_lightColor[index].rgb;
    vec3 toLight;
    float attenuation = 1.0;
    if (lightPosition.w > 0.5) {
      vec3 delta = lightPosition.xyz - v_worldPosition;
      float distanceToLight = length(delta);
      toLight = delta / max(distanceToLight, 0.0001);
      float range = max(u_lightColor[index].a, 1.0);
      float falloff = clamp(1.0 - distanceToLight / range, 0.0, 1.0);
      attenuation = falloff * falloff;
    } else {
      toLight = normalize(u_lightDirection[index].xyz);
    }
    float diffuse = max(dot(normal, toLight), 0.0);
    vec3 halfDirection = normalize(toLight + viewDirection);
    float specular = pow(max(dot(normal, halfDirection), 0.0), shininess)
      * (1.0 - clamp(u_roughness, 0.0, 1.0) * 0.85);
    lit += (base.rgb * diffuse + specularTint * specular * 0.6)
      * lightColor * attenuation;
  }
  float alpha = clamp(base.a, 0.0, 1.0);
  ${outputName} = vec4(lit * alpha, alpha);
}
`;
}

function ensureObject3dState(engine) {
  if (engine.object3dState) return engine.object3dState;
  const gl = engine.gl;
  const program = engine.linkProgram(
    vertexShaderSource(engine.webglVersion >= 2),
    fragmentShaderSource(engine.webglVersion >= 2),
  );
  const state = {
    program,
    uniforms: engine.collectUniformLocations(program),
    attribs: {
      a_position: gl.getAttribLocation(program, 'a_position'),
      a_normal: gl.getAttribLocation(program, 'a_normal'),
      a_uv: gl.getAttribLocation(program, 'a_uv'),
      a_color: gl.getAttribLocation(program, 'a_color'),
    },
    target: null,
    geometryBuffers: new WeakMap(),
    models: new Map(),
    loggedOnce: new Set(),
  };
  engine.object3dState = state;
  engine.log('[3D] Experimental 3D renderer ready (WebGL' + engine.webglVersion + ')');
  return state;
}

function logOnce(engine, state, key, message) {
  if (state.loggedOnce.has(key)) return;
  state.loggedOnce.add(key);
  engine.log(message);
}

function acquireDepthTarget(engine, state, width, height) {
  const gl = engine.gl;
  if (state.target && state.target.width === width && state.target.height === height) {
    return state.target;
  }
  if (state.target) {
    gl.deleteTexture(state.target.tex);
    gl.deleteRenderbuffer(state.target.depth);
    gl.deleteFramebuffer(state.target.fbo);
  }
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0,
    gl.RGBA, gl.UNSIGNED_BYTE, null);
  engine.applyLinearClampTextureParams();
  const depth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D, texture, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT,
    gl.RENDERBUFFER, depth);
  state.target = { tex: texture, depth, fbo: framebuffer, width, height };
  return state.target;
}

function buffersForGeometry(engine, state, geometry) {
  const cached = state.geometryBuffers.get(geometry);
  if (cached) return cached;
  const gl = engine.gl;
  const makeBuffer = (data, target) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return buffer;
  };
  const colors = geometry.colors
    || new Float32Array((geometry.positions.length / 3) * 4).fill(1);
  const entry = {
    position: makeBuffer(geometry.positions, gl.ARRAY_BUFFER),
    normal: makeBuffer(geometry.normals, gl.ARRAY_BUFFER),
    uv: makeBuffer(geometry.uvs, gl.ARRAY_BUFFER),
    color: makeBuffer(colors, gl.ARRAY_BUFFER),
    index: makeBuffer(geometry.indices, gl.ELEMENT_ARRAY_BUFFER),
    count: geometry.indices.length,
    // WebGL1 needs OES_element_index_uint for 32-bit indices; without
    // it large meshes cannot draw and the layer is skipped with a log.
    indexType: gl.UNSIGNED_INT,
  };
  state.geometryBuffers.set(geometry, entry);
  return entry;
}

// Evaluate one layer's 3D local transform at an absolute scene time.
// Ancestors use the same evaluation, so parenting is a plain matrix
// chain: world = root * ... * parent * layer.
function localMatrixAt(engine, layer, absoluteMs, out) {
  const progress = engine.resolveEffectTime(layer, absoluteMs);
  const channelTimeSec = channelTimeSeconds(layer, progress);
  const transform = layer.transform || {};
  const scratch = [0, 0, 0, 0];
  const location = evaluateChannelInto(transform.location, channelTimeSec, scratch)
    .slice(0, 3);
  while (location.length < 3) location.push(0);
  const scaleValues = evaluateChannelInto(transform.scale, channelTimeSec, scratch);
  const scale = [
    scaleValues[0] === undefined ? 1 : scaleValues[0],
    scaleValues[1] === undefined ? 1 : scaleValues[1],
    transform.scaleZ
      ? evaluateScalarChannel(transform.scaleZ, channelTimeSec)
      : 1,
  ];
  const rotation = [
    transform.rotationX
      ? evaluateScalarChannel(transform.rotationX, channelTimeSec) || 0
      : 0,
    transform.rotationY
      ? evaluateScalarChannel(transform.rotationY, channelTimeSec) || 0
      : 0,
    evaluateScalarChannel(transform.rotation, channelTimeSec) || 0,
  ];
  return composeMat4(out, location, rotation, scale);
}

export function object3dWorldMatrix(engine, layer, absoluteMs) {
  const chain = [layer];
  let ancestor = parentOf(engine, layer, true);
  let depth = 0;
  while (ancestor && depth < 16) {
    depth += 1;
    chain.push(ancestor);
    ancestor = parentOf(engine, ancestor, false);
  }
  chain.reverse();
  const world = identityMat4(new Float32Array(16));
  const local = new Float32Array(16);
  for (const chainLayer of chain) {
    localMatrixAt(engine, chainLayer, absoluteMs, local);
    multiplyMat4(world, world, local);
  }
  return world;
}

function activeCameraLayer(engine, timeMs) {
  const layers = (engine.scene && engine.scene.layers) || [];
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const candidate = layers[index];
    if (candidate.tag !== 'camera') continue;
    if (timeMs < candidate.startMs || timeMs > candidate.endMs) continue;
    if (candidate.hidden || candidate.hiddenFlag) continue;
    if (engine.hiddenLayers && engine.hiddenLayers.has(candidate.id)) continue;
    return candidate;
  }
  return null;
}

function cameraMatrices(engine, timeMs, aspect) {
  const scene = engine.scene;
  const camera = activeCameraLayer(engine, timeMs);
  const view = new Float32Array(16);
  const projection = new Float32Array(16);
  let cameraPosition;
  let fov = 60;
  let orthographic = false;
  if (camera) {
    const world = object3dWorldMatrix(engine, camera, timeMs);
    if (!invertMat4(view, world)) identityMat4(view);
    cameraPosition = [world[12], world[13], world[14]];
    fov = camera.fov > 0 ? camera.fov : 60;
    orthographic = camera.cameraType === 'orthographic';
  } else {
    const distance = (scene.height / 2) / Math.tan((fov * Math.PI) / 360);
    cameraPosition = [scene.width / 2, scene.height / 2, distance];
    identityMat4(view);
    view[12] = -cameraPosition[0];
    view[13] = -cameraPosition[1];
    view[14] = -cameraPosition[2];
  }
  const distanceToScene = Math.max(1, Math.abs(cameraPosition[2]));
  const near = Math.max(0.1, distanceToScene / 100);
  const far = distanceToScene * 20 + Math.max(scene.width, scene.height) * 4;
  if (orthographic) {
    const halfHeight = scene.height / 2;
    orthographicMat4(projection, halfHeight * aspect, halfHeight, near, far);
  } else {
    perspectiveMat4(projection, fov, aspect, near, far);
  }
  const viewProjection = new Float32Array(16);
  multiplyMat4(viewProjection, projection, view);
  return { viewProjection, cameraPosition, hasCameraLayer: Boolean(camera) };
}

function collectLights(engine, timeMs) {
  const layers = (engine.scene && engine.scene.layers) || [];
  const lights = [];
  const ambient = [0.22, 0.22, 0.24];
  for (const layer of layers) {
    if (layer.tag !== 'light') continue;
    if (timeMs < layer.startMs || timeMs > layer.endMs) continue;
    if (layer.hidden || layer.hiddenFlag) continue;
    if (engine.hiddenLayers && engine.hiddenLayers.has(layer.id)) continue;
    const settings = layer.light || {};
    const kind = settings.kind || 'point';
    const color = Array.isArray(layer.fillColor) ? layer.fillColor : [1, 1, 1, 1];
    const intensity = settings.intensity === undefined ? 1 : settings.intensity;
    if (kind === 'ambient') {
      ambient[0] += color[0] * intensity;
      ambient[1] += color[1] * intensity;
      ambient[2] += color[2] * intensity;
      continue;
    }
    if (lights.length >= MAX_LIGHTS) continue;
    const world = object3dWorldMatrix(engine, layer, timeMs);
    if (kind === 'directional') {
      // Light forward is -z in its local space; the shader wants the
      // direction toward the light.
      const forward = transformDirection(world, [0, 0, -1]);
      lights.push({
        position: [0, 0, 0, 0],
        color: [color[0] * intensity, color[1] * intensity, color[2] * intensity, 1],
        direction: [-forward[0], -forward[1], -forward[2], 0],
      });
    } else {
      const range = settings.range > 0
        ? settings.range
        : Math.max(engine.scene.width, engine.scene.height) * 1.5;
      lights.push({
        position: [world[12], world[13], world[14], 1],
        color: [color[0] * intensity, color[1] * intensity, color[2] * intensity, range],
        direction: [0, 0, 1, 0],
      });
    }
  }
  if (!lights.length) {
    const direction = transformDirection(
      composeMat4(new Float32Array(16), [0, 0, 0], [-50, 30, 0], [1, 1, 1]),
      [0, 0, -1],
    );
    lights.push({
      position: [0, 0, 0, 0],
      color: [1.05, 1.0, 0.95, 1],
      direction: [-direction[0], -direction[1], -direction[2], 0],
    });
  }
  return { lights, ambient };
}

function loadModel(engine, state, uri) {
  let entry = state.models.get(uri);
  if (entry) return entry;
  entry = { status: 'loading', model: null, textures: new Map() };
  state.models.set(uri, entry);
  engine.log('[3D] Loading model ' + uri);
  fetch(uri)
    .then((response) => {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.arrayBuffer();
    })
    .then((buffer) => {
      entry.model = parseGlb(buffer);
      entry.status = 'ready';
      engine.log(
        '[3D] Model ready: ' + uri + ' (' + entry.model.meshes.length
        + ' mesh(es), ' + Math.round(entry.model.triangleCount) + ' triangles'
        + (entry.model.warnings.length
          ? '; ' + entry.model.warnings.join('; ')
          : '')
        + ')',
      );
    })
    .catch((error) => {
      entry.status = 'failed';
      entry.error = error;
      engine.log('[3D] Model failed: ' + uri + ' (' + error.message + ')');
    });
  return entry;
}

function textureForImage(engine, state, entry, imageIndex) {
  if (imageIndex < 0 || !entry.model.images[imageIndex]) return null;
  const cached = entry.textures.get(imageIndex);
  if (cached) return cached.ready ? cached.tex : null;
  const gl = engine.gl;
  const image = entry.model.images[imageIndex];
  const record = { tex: gl.createTexture(), ready: false };
  entry.textures.set(imageIndex, record);
  const blob = new Blob([image.bytes], { type: image.mimeType });
  createImageBitmap(blob)
    .then((bitmap) => {
      gl.bindTexture(gl.TEXTURE_2D, record.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
      engine.applyLinearClampTextureParams();
      if (engine.webglVersion >= 2) gl.generateMipmap(gl.TEXTURE_2D);
      record.ready = true;
      engine.log('[3D] Model texture ready (' + bitmap.width + 'x' + bitmap.height + ')');
    })
    .catch((error) => {
      engine.log('[3D] Model texture failed: ' + error.message);
    });
  return null;
}

function drawMesh(engine, state, geometry, material, modelMatrix, uniforms) {
  const gl = engine.gl;
  const buffers = buffersForGeometry(engine, state, geometry);
  const attribs = state.attribs;
  const bindAttrib = (location, buffer, size) => {
    if (location < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  };
  bindAttrib(attribs.a_position, buffers.position, 3);
  bindAttrib(attribs.a_normal, buffers.normal, 3);
  bindAttrib(attribs.a_uv, buffers.uv, 2);
  bindAttrib(attribs.a_color, buffers.color, 4);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.index);

  const normalMatrix = normalMat3(new Float32Array(9), modelMatrix);
  gl.uniformMatrix4fv(uniforms.u_model, false, modelMatrix);
  gl.uniformMatrix3fv(uniforms.u_normalMatrix, false, normalMatrix);
  gl.uniform4fv(uniforms.u_color, material.color);
  gl.uniform1f(uniforms.u_roughness, material.roughness);
  gl.uniform1f(uniforms.u_metalness, material.metalness);
  gl.activeTexture(gl.TEXTURE0);
  if (material.mapTexture) {
    gl.bindTexture(gl.TEXTURE_2D, material.mapTexture);
    gl.uniform1f(uniforms.u_hasMap, 1);
  } else {
    gl.bindTexture(gl.TEXTURE_2D, engine.placeholderTexture);
    gl.uniform1f(uniforms.u_hasMap, 0);
  }
  if (uniforms.u_map) gl.uniform1i(uniforms.u_map, 0);
  gl.drawElements(gl.TRIANGLES, buffers.count, buffers.indexType, 0);
}

// Render one object3d layer and composite it into the scene target,
// mirroring the tail of renderLayerOnce (effect chain, shader blend,
// premultiplied blit) so blend modes, opacity, and effects behave
// the same as for 2D layers.
export function renderObject3dLayer(engine, layer, progress, layerTimeSec, alphaScale, element) {
  const state = ensureObject3dState(engine);
  const gl = engine.gl;
  const scene = engine.scene;
  const surfaceWidth = engine.surfWidth;
  const surfaceHeight = engine.surfHeight;
  const absoluteMs = layer.startMs + layerTimeSec * 1000;
  const effectiveAlpha = clamp01(
    element.alpha * alphaScale * engine.combinedAncestorAlpha(layer, layerTimeSec),
  );
  if (effectiveAlpha <= 0) return;

  const settings = layer.object3d || {};
  const dimensions = Array.isArray(settings.dimensions) && settings.dimensions.length >= 3
    ? settings.dimensions
    : [200, 200, 200];
  const world = object3dWorldMatrix(engine, layer, absoluteMs);
  const aspect = surfaceWidth / Math.max(1, surfaceHeight);
  const camera = cameraMatrices(engine, absoluteMs, aspect);
  const { lights, ambient } = collectLights(engine, absoluteMs);

  const target = acquireDepthTarget(engine, state, surfaceWidth, surfaceHeight);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
  gl.viewport(0, 0, surfaceWidth, surfaceHeight);
  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(true);
  gl.disable(gl.CULL_FACE);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(state.program);
  const uniforms = state.uniforms;
  gl.uniformMatrix4fv(uniforms.u_viewProjection, false, camera.viewProjection);
  gl.uniform3fv(uniforms.u_cameraPosition, camera.cameraPosition);
  gl.uniform3fv(uniforms.u_ambient, ambient);
  gl.uniform1i(uniforms.u_lightCount, lights.length);
  const lightPositions = new Float32Array(MAX_LIGHTS * 4);
  const lightColors = new Float32Array(MAX_LIGHTS * 4);
  const lightDirections = new Float32Array(MAX_LIGHTS * 4);
  lights.forEach((light, index) => {
    lightPositions.set(light.position, index * 4);
    lightColors.set(light.color, index * 4);
    lightDirections.set(light.direction, index * 4);
  });
  gl.uniform4fv(uniforms.u_lightPosition, lightPositions);
  gl.uniform4fv(uniforms.u_lightColor, lightColors);
  gl.uniform4fv(uniforms.u_lightDirection, lightDirections);

  const baseColor = Array.isArray(layer.evaluatedFillColor || layer.fillColor)
    ? (layer.evaluatedFillColor || layer.fillColor)
    : [1, 1, 1, 1];
  const primitive = settings.primitive || 'box';
  if (primitive === 'model' && settings.modelUri) {
    const entry = loadModel(engine, state, settings.modelUri);
    if (entry.status === 'ready') {
      const fit = glbFitMatrix(entry.model, dimensions);
      const modelBase = new Float32Array(16);
      multiplyMat4(modelBase, world, fit);
      for (const mesh of entry.model.meshes) {
        const modelMatrix = new Float32Array(16);
        multiplyMat4(modelMatrix, modelBase, mesh.nodeMatrix);
        drawMesh(engine, state, mesh.geometry, {
          color: [
            mesh.material.color[0] * baseColor[0],
            mesh.material.color[1] * baseColor[1],
            mesh.material.color[2] * baseColor[2],
            (mesh.material.color[3] === undefined ? 1 : mesh.material.color[3])
              * (baseColor[3] === undefined ? 1 : baseColor[3]),
          ],
          roughness: settings.roughness === undefined
            ? mesh.material.roughness : settings.roughness,
          metalness: settings.metalness === undefined
            ? mesh.material.metalness : settings.metalness,
          mapTexture: textureForImage(engine, state, entry, mesh.material.mapImageIndex),
        }, modelMatrix, uniforms);
      }
    } else {
      logOnce(engine, state, 'placeholder:' + settings.modelUri,
        '[3D] Model ' + entry.status + ', showing placeholder box: ' + settings.modelUri);
      drawPlaceholder(engine, state, world, dimensions, baseColor, uniforms);
    }
  } else {
    const scaled = new Float32Array(16);
    multiplyMat4(scaled, world, composeMat4(
      new Float32Array(16), [0, 0, 0], [0, 0, 0], dimensions,
    ));
    drawMesh(engine, state, primitiveGeometry(primitive), {
      color: baseColor,
      roughness: settings.roughness === undefined ? 0.55 : settings.roughness,
      metalness: settings.metalness === undefined ? 0.05 : settings.metalness,
      mapTexture: null,
    }, scaled, uniforms);
  }

  // Restore the state the 2D pipeline expects: no depth test, no
  // stray attribute arrays, scene target bound by the composite tail.
  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(true);
  for (const location of Object.values(state.attribs)) {
    if (location >= 0) gl.disableVertexAttribArray(location);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  gl.activeTexture(gl.TEXTURE0);

  layer.ownerScene = scene;
  layer.localTimeMs = Math.max(0, layerTimeSec * 1000);
  layer.durationMs = layer.endMs - layer.startMs;
  // Effects sample layerScreenSpace; give them the full surface.
  const screenSpace = engine.layerScreenSpace;
  screenSpace.toScreen.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  screenSpace.toLayer.set(screenSpace.toScreen);
  screenSpace.sizePx = [surfaceWidth, surfaceHeight];
  screenSpace.sizeNorm = [1, 1];
  screenSpace.centerPx = [surfaceWidth / 2, surfaceHeight / 2];
  screenSpace.centerNorm = [0.5, 0.5];
  screenSpace.valid = true;

  const placed = {
    texture: target.tex,
    matrix: [1, 0, 0, 1, surfaceWidth / 2, surfaceHeight / 2],
    width: surfaceWidth,
    height: surfaceHeight,
  };
  const chainResult = engine.runEffectChain(
    layer, progress, layerTimeSec, surfaceWidth, surfaceHeight,
    element.velocity, placed, null,
  );
  let resultTexture = chainResult.texture;
  const normalizedMode = normalizeBlendMode(layer.blendMode);
  const shaderBlendMode = GLSL_BLEND_MODES[normalizedMode] ? normalizedMode : null;
  if (shaderBlendMode) {
    resultTexture = engine.applyShaderBlend(
      resultTexture, shaderBlendMode, surfaceWidth, surfaceHeight,
    );
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, engine.sceneTarget.fbo);
  gl.viewport(0, 0, surfaceWidth, surfaceHeight);
  gl.enable(gl.BLEND);
  const blendFactors = engine.getBlendFactors(shaderBlendMode ? 'normal' : layer.blendMode);
  gl.blendFunc(blendFactors[0], blendFactors[1]);
  gl.useProgram(engine.blitProgram);
  engine.bindQuadAttribs(engine.blitAttribs);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, resultTexture);
  if (engine.blitUniforms.u_image) gl.uniform1i(engine.blitUniforms.u_image, 0);
  if (engine.blitUniforms.u_alpha) gl.uniform1f(engine.blitUniforms.u_alpha, effectiveAlpha);
  if (engine.blitUniforms.u_transform) {
    gl.uniformMatrix3fv(engine.blitUniforms.u_transform, false, IDENTITY_MAT3);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.disable(gl.BLEND);
  engine.stats.passes += 1;
}

function drawPlaceholder(engine, state, world, dimensions, baseColor, uniforms) {
  const scaled = new Float32Array(16);
  multiplyMat4(scaled, world, composeMat4(
    new Float32Array(16), [0, 0, 0], [0, 0, 0], dimensions,
  ));
  drawMesh(engine, state, primitiveGeometry('box'), {
    color: [baseColor[0], baseColor[1], baseColor[2], 0.35],
    roughness: 0.9,
    metalness: 0,
    mapTexture: null,
  }, scaled, uniforms);
}

export function isObject3dLayer(layer) {
  return Boolean(layer) && layer.tag === 'object3d';
}
