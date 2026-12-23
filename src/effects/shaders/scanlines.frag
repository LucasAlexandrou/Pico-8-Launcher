#ifdef GL_ES
precision mediump float;
#endif
varying vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uSource;
uniform vec2 uOutput;
uniform float uTime;

// Flat picture with gentle dark lines between pixel rows.
void main() {
  vec2 cell = (floor(vUV * uSource) + 0.5) / uSource;
  float f = fract(vUV.y * uSource.y);
  float line = 1.0 - 0.38 * smoothstep(0.28, 0.5, abs(f - 0.5));
  gl_FragColor = vec4(texture2D(uTex, cell).rgb * line * 1.05, 1.0);
}
