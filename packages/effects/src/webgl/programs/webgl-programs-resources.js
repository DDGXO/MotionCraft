function videoVertexShader(isWebGL2) {
  if (isWebGL2) {
    return `#version 300 es
precision highp float;
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_texCoord;
uniform mat3 u_transform;
uniform vec2 u_sizePx;
uniform vec4 u_uvRect;
void main() {
    vec2 local = a_position * u_sizePx * 0.5;
    vec3 pos = u_transform * vec3(local, 1.0);
    gl_Position = vec4(pos.xy, 0.0, 1.0);
    v_texCoord = mix(u_uvRect.xy, u_uvRect.zw, a_texCoord);
}
`;
  }
  return `precision highp float;
attribute vec2 a_position;
attribute vec2 a_texCoord;
varying vec2 v_texCoord;
uniform mat3 u_transform;
uniform vec2 u_sizePx;
uniform vec4 u_uvRect;
void main() {
    vec2 local = a_position * u_sizePx * 0.5;
    vec3 pos = u_transform * vec3(local, 1.0);
    gl_Position = vec4(pos.xy, 0.0, 1.0);
    v_texCoord = mix(u_uvRect.xy, u_uvRect.zw, a_texCoord);
}
`;
}

function videoFragmentShader(isWebGL2) {
  if (isWebGL2) {
    return `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragmentColorOutput;
uniform sampler2D u_image;
void main() {
    fragmentColorOutput = texture(u_image, v_texCoord);
}
`;
  }
  return `precision highp float;
varying vec2 v_texCoord;
uniform sampler2D u_image;
void main() {
    gl_FragColor = texture2D(u_image, v_texCoord);
}
`;
}

function blitVertexShader(isWebGL2) {
  if (isWebGL2) {
    return `#version 300 es
precision highp float;
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_texCoord;
uniform mat3 u_transform;
void main() {
    vec3 pos = u_transform * vec3(a_position, 1.0);
    gl_Position = vec4(pos.xy, 0.0, 1.0);
    v_texCoord = a_texCoord;
}
`;
  }
  return `precision highp float;
attribute vec2 a_position;
attribute vec2 a_texCoord;
varying vec2 v_texCoord;
uniform mat3 u_transform;
void main() {
    vec3 pos = u_transform * vec3(a_position, 1.0);
    gl_Position = vec4(pos.xy, 0.0, 1.0);
    v_texCoord = a_texCoord;
}
`;
}

function blitFragmentShader(isWebGL2) {
  if (isWebGL2) {
    return `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragmentColorOutput;
uniform sampler2D u_image;
uniform float u_alpha;
void main() {
    vec4 c = texture(u_image, v_texCoord);
    fragmentColorOutput = vec4(c.rgb * u_alpha, c.a * u_alpha);
}
`;
  }
  return `precision highp float;
varying vec2 v_texCoord;
uniform sampler2D u_image;
uniform float u_alpha;
void main() {
    vec4 c = texture2D(u_image, v_texCoord);
    gl_FragColor = vec4(c.rgb * u_alpha, c.a * u_alpha);
}
`;
}

export const programResourceMethods = {
  initGlResources() {
    const gl = this.gl;

    this.positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    this.texCoordBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.texCoordBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]),
      gl.STATIC_DRAW
    );

    this.placeholderTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.placeholderTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([30, 30, 40, 255])
    );
    this.applyLinearClampTextureParams();

    this.blitProgram = this.linkProgram(this.getBlitVertexShaderSource(), this.getBlitFragmentShaderSource());
    this.blitUniforms = this.collectUniformLocations(this.blitProgram);
    this.blitAttribs = this.collectAttribLocations(this.blitProgram);

    this.videoProgram = this.linkProgram(this.getVideoVertexShaderSource(), this.getVideoFragmentShaderSource());
    this.videoUniforms = this.collectUniformLocations(this.videoProgram);
    this.videoAttribs = this.collectAttribLocations(this.videoProgram);
  },

  getVideoVertexShaderSource() {
    return videoVertexShader(this.webglVersion >= 2);
  },

  getVideoFragmentShaderSource() {
    return videoFragmentShader(this.webglVersion >= 2);
  },

  getBlitVertexShaderSource() {
    return blitVertexShader(this.webglVersion >= 2);
  },

  getBlitFragmentShaderSource() {
    return blitFragmentShader(this.webglVersion >= 2);
  },

  applyLinearClampTextureParams() {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  },

  compileShader(shaderType, source) {
    const gl = this.gl;
    const shader = gl.createShader(shaderType);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const infoLog = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(infoLog.split('\n')[0]);
    }
    return shader;
  },

  linkProgram(vertexSource, fragmentSource) {
    const gl = this.gl;
    const vertexShader = this.compileShader(gl.VERTEX_SHADER, vertexSource);
    const fragmentShader = this.compileShader(gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const infoLog = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(infoLog.split('\n')[0]);
    }
    return program;
  },

  collectUniformLocations(program) {
    const gl = this.gl;
    const locations = {};
    const uniformCount = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let index = 0; index < uniformCount; index += 1) {
      const uniform = gl.getActiveUniform(program, index);
      if (uniform) {
        locations[uniform.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, uniform.name);
      }
    }
    return locations;
  },

  collectAttribLocations(program) {
    return {
      a_position: this.gl.getAttribLocation(program, 'a_position'),
      a_texCoord: this.gl.getAttribLocation(program, 'a_texCoord')
    };
  },

  bindQuadAttribs(attribs) {
    const gl = this.gl;
    if (attribs.a_position >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
      gl.enableVertexAttribArray(attribs.a_position);
      gl.vertexAttribPointer(attribs.a_position, 2, gl.FLOAT, false, 0, 0);
    }
    if (attribs.a_texCoord >= 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.texCoordBuffer);
      gl.enableVertexAttribArray(attribs.a_texCoord);
      gl.vertexAttribPointer(attribs.a_texCoord, 2, gl.FLOAT, false, 0, 0);
    }
  },
};
