#ifdef GL_ES
precision mediump float;
#endif
varying vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uSource;
uniform vec2 uOutput;
uniform float uTime;

// One-colour amber monitor with scanlines and a faint glow.
float light(vec2 uv) { return dot(texture2D(uTex, (floor(uv * uSource) + 0.5) / uSource).rgb, vec3(0.35, 0.5, 0.15)); }

void main() {
  vec2 c = vUV * 2.0 - 1.0;
  c *= 1.0 + 0.025 * c.yx * c.yx;
  vec2 uv = c * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 px = 1.0 / uSource;
  float here = light(uv);
  float around = (light(uv + vec2(px.x, 0.0)) + light(uv - vec2(px.x, 0.0)) + light(uv + vec2(0.0, px.y)) + light(uv - vec2(0.0, px.y))) * 0.25;
  float f = fract(uv.y * uSource.y);
  float line = 1.0 - 0.45 * smoothstep(0.2, 0.5, abs(f - 0.5));
  float v = pow(here, 0.8) * line + around * 0.18 + 0.025;
  gl_FragColor = vec4(vec3(1.0, 0.66, 0.16) * v + vec3(0.25, 0.2, 0.1) * v * v, 1.0);
}
