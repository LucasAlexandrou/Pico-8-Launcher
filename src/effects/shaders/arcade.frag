#ifdef GL_ES
precision mediump float;
#endif
varying vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uSource;
uniform vec2 uOutput;
uniform float uTime;

// Curved glass with a soft glow around bright pixels.
vec3 pixel(vec2 uv) { return texture2D(uTex, (floor(uv * uSource) + 0.5) / uSource).rgb; }

void main() {
  vec2 c = vUV * 2.0 - 1.0;
  c *= 1.0 + 0.06 * c.yx * c.yx;
  vec2 uv = c * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 px = 1.0 / uSource;
  vec3 glow = vec3(0.0);
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 near = floor(uv * uSource + o) + 0.5;
      vec2 d = near - uv * uSource;
      glow += texture2D(uTex, near * px).rgb * exp(-dot(d, d) * 0.55);
    }
  }
  glow *= 0.175;
  float f = fract(uv.y * uSource.y);
  float line = 1.0 - 0.45 * smoothstep(0.2, 0.5, abs(f - 0.5));
  float stripe = mod(floor(vUV.x * uOutput.x), 3.0);
  vec3 mask = vec3(stripe == 0.0 ? 1.12 : 0.9, stripe == 1.0 ? 1.12 : 0.9, stripe == 2.0 ? 1.12 : 0.9);
  float edge = 1.0 - 0.22 * dot(c, c);
  gl_FragColor = vec4((pixel(uv) * line * mask * 0.85 + glow * 0.5) * edge, 1.0);
}
