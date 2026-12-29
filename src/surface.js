export function canvas2d(canvas) {
  const ctx = canvas.getContext('2d')
  return {
    // The 2D fallback draws source canvases directly, so it owns no textures.
    upload: bitmap => bitmap,
    free() {},
    erase: (x, y, w, h) => ctx.clearRect(x, y, w, h),
    begin: () => ctx.clearRect(0, 0, canvas.width, canvas.height),
    draw: (image, x, y, w, h) => ctx.drawImage(image, x, y, w, h),
  }
}

export function webgl(canvas) {
  // Let setup errors reach the board. Switching context types needs a fresh canvas.
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false })
  if (!gl) throw new Error('WebGL 2 is unavailable in this browser.')

  const program = gl.createProgram()
  function attachShader(type, source) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    // The program keeps the shader alive while attached.
    gl.deleteShader(shader)
  }

  // Two bits of each vertex ID give the corner coordinates without a vertex buffer.
  attachShader(gl.VERTEX_SHADER, `#version 300 es
    uniform vec4 rect;
    out vec2 uv;
    void main() {
      uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
      gl_Position = vec4(rect.xy + uv * rect.zw, 0., 1.);
    }`)
  attachShader(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    uniform sampler2D tile;
    in vec2 uv;
    out vec4 color;
    void main() { color = texture(tile, uv); }`)

  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program))
  }
  gl.useProgram(program)
  const rect = gl.getUniformLocation(program, 'rect')

  // Upload premultiplies RGB, so use ONE to avoid applying alpha again.
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)

  return {
    // At board teardown, release the program and all remaining textures together.
    close: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),

    erase(x, y, w, h) {
      gl.enable(gl.SCISSOR_TEST)
      // Scissor rectangles start at the bottom left, unlike canvas pixels.
      gl.scissor(x, canvas.height - y - h, w, h)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.disable(gl.SCISSOR_TEST)
    },

    begin() {
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
    },

    upload(bitmap) {
      const texture = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, texture)
      // Blend between mip levels when zoomed out, without sampling the opposite edge.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
      gl.generateMipmap(gl.TEXTURE_2D)
      return texture
    },

    free: texture => gl.deleteTexture(texture),

    draw(texture, x, y, w, h) {
      gl.bindTexture(gl.TEXTURE_2D, texture)
      // In clip space the top left is (-1, 1) and the rectangle extends downward.
      gl.uniform4f(rect,
        2 * x / canvas.width - 1,
        1 - 2 * y / canvas.height,
        2 * w / canvas.width,
        -2 * h / canvas.height,
      )
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    },
  }
}
