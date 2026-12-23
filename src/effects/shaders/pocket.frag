#ifdef GL_ES
precision mediump float;
#endif
varying vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uSource;
uniform vec2 uOutput;
uniform float uTime;

// Four shades of green, as on an early handheld.
void main() {
  vec2 at = floor(vUV * uSource);
  vec3 col = texture2D(uTex, (at + 0.5) / uSource).rgb;
  float level = pow(dot(col, vec3(0.299, 0.587, 0.114)), 0.75);
  float checker = mod(at.x + at.y, 2.0) - 0.5;
  float shade = clamp(floor(level * 3.0 + 0.5 + checker * 0.3), 0.0, 3.0);
  vec3 ink = vec3(0.10, 0.19, 0.13);
  vec3 dark = vec3(0.23, 0.38, 0.22);
  vec3 mid = vec3(0.50, 0.62, 0.26);
  vec3 paper = vec3(0.74, 0.80, 0.42);
  vec3 tone = shade < 0.5 ? ink : shade < 1.5 ? dark : shade < 2.5 ? mid : paper;
  vec2 f = abs(fract(vUV * uSource) - 0.5);
  float grid = smoothstep(0.38, 0.5, max(f.x, f.y)) * 0.28;
  gl_FragColor = vec4(mix(tone, paper, grid), 1.0);
}
