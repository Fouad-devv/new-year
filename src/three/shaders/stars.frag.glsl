varying vec3 vColor;
varying float vAlpha;

void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  if (d > 0.5) discard;
  // Soft falloff from center
  float alpha = (1.0 - smoothstep(0.2, 0.5, d)) * vAlpha;
  gl_FragColor = vec4(vColor, alpha);
}
