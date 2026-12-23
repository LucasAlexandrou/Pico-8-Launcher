'use strict';
// Shows a shader and overlay together over a 128x128 picture, the size of PICO-8's
// screen. The shaders are the same files that run over the real game.
class EffectPreview {
  constructor(host) {
    this.game = document.createElement('canvas');
    this.art = new Image();
    this.art.alt = '';
    host.replaceChildren(this.game, this.art);
    this.host = host;
    this.screen = null;
    this.gl = this.game.getContext('webgl', { alpha: false, antialias: false });
    if (!this.gl) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    new ResizeObserver(() => this.layout()).observe(host);
  }

  setPicture(picture) {
    const { gl } = this;
    if (!gl) return;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    this.hasPicture = true;
  }

  setShader(source) {
    const { gl } = this;
    if (!gl) return;
    const plain = 'precision mediump float; varying vec2 vUV; uniform sampler2D uTex; void main() { gl_FragColor = vec4(texture2D(uTex, vUV).rgb, 1.0); }';
    this.program = this.build(source || plain) || this.build(plain);
  }

  build(fragment) {
    const { gl } = this;
    const program = gl.createProgram();
    // Row 0 of the picture is its top, so v runs downward like it does in the game.
    const vertex = 'attribute vec2 p; varying vec2 vUV; void main() { vUV = vec2(p.x, -p.y) * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }';
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return program;
  }

  setOverlay(overlay) {
    this.art.hidden = !overlay;
    if (overlay) this.art.src = overlay.image;
    this.screen = overlay?.screen || null;
    this.layout();
  }

  layout() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    const side = h / w;
    const s = this.screen || { x: (1 - side) / 2, y: 0, w: side, h: 1 };
    const box = { left: s.x * w, top: s.y * h, width: s.w * w, height: s.h * h };
    for (const [k, v] of Object.entries(box)) this.game.style[k] = `${v}px`;
    this.game.width = Math.max(1, Math.round(box.width * devicePixelRatio));
    this.game.height = Math.max(1, Math.round(box.height * devicePixelRatio));
    this.draw();
  }

  draw() {
    const { gl, program } = this;
    if (!gl || !program || !this.hasPicture) return;
    gl.viewport(0, 0, this.game.width, this.game.height);
    gl.uniform2f(gl.getUniformLocation(program, 'uSource'), 128, 128);
    gl.uniform2f(gl.getUniformLocation(program, 'uOutput'), this.game.width, this.game.height);
    gl.uniform1f(gl.getUniformLocation(program, 'uTime'), performance.now() / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  run() {
    if (this.running) return;
    this.running = true;
    const tick = () => {
      if (!this.running) return;
      this.draw();
      requestAnimationFrame(tick);
    };
    tick();
  }

  stop() { this.running = false; }
}
