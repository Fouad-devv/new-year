varying vec3 vColor;
varying float vAlpha;

void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  if (d > 0.5) discard;
  // Soft falloff from center; min 0.2 so stars don't blink out mid-transition
  float alpha = (1.0 - smoothstep(0.2, 0.5, d)) * max(vAlpha, 0.2);
  gl_FragColor = vec4(vColor, alpha);
}
