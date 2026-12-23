#ifdef GL_ES
precision mediump float;
#endif
varying vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uSource;
uniform vec2 uOutput;
uniform float uTime;

void main() {
  vec2 c = vUV * 2.0 - 1.0;
  c *= 1.0 + 0.03 * c.yx * c.yx;
  vec2 uv = c * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 cell = (floor(uv * uSource) + 0.5) / uSource;
  vec3 col = texture2D(uTex, cell).rgb;
  vec3 side = texture2D(uTex, cell + vec2(1.0 / uSource.x, 0.0)).rgb;
  vec2 f = fract(uv * uSource);
  col = mix(col, side, smoothstep(0.6, 1.0, f.x) * 0.5);
  float line = 0.65 + 0.5 * sin(3.14159 * f.y);
  float stripe = mod(floor(vUV.x * uOutput.x), 3.0);
  vec3 mask = vec3(stripe == 0.0 ? 1.1 : 0.88, stripe == 1.0 ? 1.1 : 0.88, stripe == 2.0 ? 1.1 : 0.88);
  float edge = 1.0 - 0.25 * dot(c, c) * 0.5;
  gl_FragColor = vec4(col * line * mask * edge * 1.1, 1.0);
}
