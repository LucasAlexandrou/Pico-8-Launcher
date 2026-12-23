#ifdef GL_ES
precision mediump float;
#endif
varying vec2 vUV;
uniform sampler2D uTex;
uniform vec2 uSource;
uniform vec2 uOutput;
uniform float uTime;

// Handheld screen: a thin grid around every pixel and slightly softer colours.
void main() {
  vec2 cell = (floor(vUV * uSource) + 0.5) / uSource;
  vec2 f = abs(fract(vUV * uSource) - 0.5);
  float grid = (1.0 - 0.4 * smoothstep(0.36, 0.5, f.x)) * (1.0 - 0.4 * smoothstep(0.36, 0.5, f.y));
  vec3 col = texture2D(uTex, cell).rgb;
  float grey = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(grey), col, 0.86) * 0.93 + 0.05;
  gl_FragColor = vec4(col * grid * 1.06, 1.0);
}
