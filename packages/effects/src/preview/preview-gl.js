const QUAD_POSITIONS = [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1];
const QUAD_TEX_COORDS = [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1];
export const INPUT_TEXTURE_SIZE = 512;

export function createPreviewContext(canvas, log) {
  const gl2 = canvas.getContext('webgl2') || null;
  const gl = gl2 ||
    canvas.getContext('webgl', { preserveDrawingBuffer: true }) ||
    canvas.getContext('experimental-webgl');
  if (!gl) throw new Error('WebGL not supported');
  const webglVersion = gl2 ? 2 : 1;
  log('[WEBGL] Backend: WebGL' + webglVersion +
    ' (GLSL ES ' + (webglVersion >= 2 ? '3.00' : '1.00') + ')');
  if (webglVersion < 2) {
    log('[WEBGL] WebGL2 not available; some effects (dynamic loops / integer min-max) may fail to compile.');
  }
  return { gl, gl2, webglVersion };
}

function makeVertexBuffer(gl, values) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
  return buffer;
}

export function initPreviewGeometry(renderer) {
  const gl = renderer.gl;
  renderer.positionBuffer = makeVertexBuffer(gl, QUAD_POSITIONS);
  renderer.texCoordBuffer = makeVertexBuffer(gl, QUAD_TEX_COORDS);
  renderer.placeholderTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, renderer.placeholderTexture);
  gl.texImage2D(
    gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0,
    gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255])
  );
  renderer.inputTexture = renderer.placeholderTexture;
}

function createShader(renderer, type, source) {
  const gl = renderer.gl;
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const infoLog = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error('Shader Compile Error (' +
      (type === gl.VERTEX_SHADER ? 'Vertex' : 'Fragment') + '):\n' +
      infoLog + '\n\nSource:\n' + source);
  }
  return shader;
}

export function compilePreviewProgram(renderer, vertexSource, fragmentSource) {
  const gl = renderer.gl;
  renderer.log('[SHADER] Compiling vertex and fragment shaders...');
  const program = gl.createProgram();
  gl.attachShader(program, createShader(renderer, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, createShader(renderer, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const infoLog = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error('Shader Link Error:\n' + infoLog +
      '\n\nFragment Shader Code:\n' + fragmentSource);
  }
  renderer.attribLocations = {
    a_position: gl.getAttribLocation(program, 'a_position'),
    a_texCoord: gl.getAttribLocation(program, 'a_texCoord')
  };
  renderer.uniformLocations = {};
  const activeUniforms = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < activeUniforms; i++) {
    const uniformInfo = gl.getActiveUniform(program, i);
    if (uniformInfo) {
      renderer.uniformLocations[uniformInfo.name] =
        gl.getUniformLocation(program, uniformInfo.name);
    }
  }
  const previousProgram = renderer.program;
  renderer.program = program;
  if (previousProgram) gl.deleteProgram(previousProgram);
  renderer.log('[SHADER] Shader compiled & linked successfully.');
  return program;
}

export function setPreviewInputImage(renderer, image) {
  const gl = renderer.gl;
  const staging = document.createElement('canvas');
  staging.width = INPUT_TEXTURE_SIZE;
  staging.height = INPUT_TEXTURE_SIZE;
  staging.getContext('2d').drawImage(
    image, 0, 0, INPUT_TEXTURE_SIZE, INPUT_TEXTURE_SIZE
  );
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  for (const [parameter, value] of [
    [gl.TEXTURE_WRAP_S, gl.REPEAT],
    [gl.TEXTURE_WRAP_T, gl.REPEAT],
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR]
  ]) {
    gl.texParameteri(gl.TEXTURE_2D, parameter, value);
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, staging);
  renderer.inputTexture = texture;
  renderer.inputImageSize = [INPUT_TEXTURE_SIZE, INPUT_TEXTURE_SIZE];
  renderer.log('[WEBGL] Updated input texture size to POT canvas: 512x512');
}

export function bindPreviewQuadAttributes(renderer) {
  const gl = renderer.gl;
  const attributes = [
    [renderer.attribLocations.a_position, renderer.positionBuffer],
    [renderer.attribLocations.a_texCoord, renderer.texCoordBuffer]
  ];
  for (const [location, buffer] of attributes) {
    if (location < 0) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
  }
}

export function beginPreviewFrame(renderer) {
  const gl = renderer.gl;
  gl.viewport(0, 0, renderer.canvas.width, renderer.canvas.height);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(renderer.program);
  bindPreviewQuadAttributes(renderer);
}

export function uploadPreviewUniform(renderer, name, method, values) {
  const location = renderer.uniformLocations[name];
  if (location) renderer.gl[method](location, ...values);
}
