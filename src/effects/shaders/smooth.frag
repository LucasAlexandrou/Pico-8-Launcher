#ifdef GL_ES
precision mediump float;
#endif
varying vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uSource;
uniform vec2 uOutput;
uniform float uTime;

// Rounds the corners of diagonal steps, keeping edges sharp.
vec3 at(vec2 cell) { return texture2D(uTex, (cell + 0.5) / uSource).rgb; }

bool same(vec3 a, vec3 b) { return distance(a, b) < 0.04; }

void main() {
  vec2 p = vUV * uSource;
  vec2 cell = floor(p);
  vec2 f = p - cell - 0.5;
  vec2 dir = vec2(f.x < 0.0 ? -1.0 : 1.0, f.y < 0.0 ? -1.0 : 1.0);
  vec3 here = at(cell);
  vec3 side = at(cell + vec2(dir.x, 0.0));
  vec3 vert = at(cell + vec2(0.0, dir.y));
  vec3 otherSide = at(cell - vec2(dir.x, 0.0));
  vec3 otherVert = at(cell - vec2(0.0, dir.y));
  vec3 col = here;
  if (same(side, vert) && !same(side, here) && !same(side, otherSide) && !same(vert, otherVert)) {
    float d = abs(f.x) + abs(f.y) - 0.5;
    float soft = 0.5 * uSource.x / uOutput.x;
    col = mix(here, side, smoothstep(-soft, soft, d));
  }
  gl_FragColor = vec4(col, 1.0);
}
