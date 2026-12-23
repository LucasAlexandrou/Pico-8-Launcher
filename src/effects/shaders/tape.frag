#ifdef GL_ES
precision mediump float;
#endif
varying vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uSource;
uniform vec2 uOutput;
uniform float uTime;

// Worn video tape: colours drift apart sideways and the picture sways slightly.
float noise(vec2 p) { return fract(sin(dot(mod(p, 61.0), vec2(12.9898, 78.233))) * 437.58); }

vec3 pixel(vec2 uv) { return texture2D(uTex, (floor(clamp(uv, 0.0, 0.999) * uSource) + 0.5) / uSource).rgb; }

void main() {
  float row = floor(vUV.y * uSource.y);
  float t = mod(uTime, 60.0);
  float sway = sin(row * 0.09 + t * 1.3) * 0.0018 + sin(row * 0.031 - t * 0.7) * 0.0015;
  vec2 uv = vUV + vec2(sway, 0.0);
  float split = 0.006;
  vec3 col = vec3(pixel(uv + vec2(split, 0.0)).r, pixel(uv).g, pixel(uv - vec2(split, 0.0)).b);
  col = mix(col, pixel(uv), 0.35);
  float grain = noise(floor(vUV * uSource * 2.0) + floor(t * 12.0)) - 0.5;
  float f = fract(vUV.y * uSource.y);
  float line = 1.0 - 0.22 * smoothstep(0.25, 0.5, abs(f - 0.5));
  gl_FragColor = vec4((col * 0.94 + 0.03 + grain * 0.05) * line, 1.0);
}
