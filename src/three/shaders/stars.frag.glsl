varying vec3 vColor;
varying float vAlpha;
varying vec3 vWorldPos;
uniform bool uNameActive;
uniform float uGradientTime;

void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  if (d > 0.5) discard;
  // Soft falloff from center; min 0.2 so stars don't blink out mid-transition
  float alpha = (1.0 - smoothstep(0.2, 0.5, d)) * max(vAlpha, 0.2);
  vec3 baseColor = vColor;
  if (uNameActive) {
    float t = mod(uGradientTime * 0.3 + (vWorldPos.x + 5.0) / 10.0, 1.0);
    vec3 g0 = vec3(1.0, 0.827, 0.431);   // gold #FFD36E
    vec3 g1 = vec3(1.0, 0.549, 0.380);   // coral #FF8C61
    vec3 g2 = vec3(1.0, 0.310, 0.475);   // magenta #FF4F79
    vec3 g3 = vec3(0.627, 0.420, 1.0);   // violet #A06BFF
    vec3 grad;
    if (t < 0.33) grad = mix(g0, g1, t / 0.33);
    else if (t < 0.66) grad = mix(g1, g2, (t - 0.33) / 0.33);
    else grad = mix(g2, g3, (t - 0.66) / 0.34);
    baseColor = grad;
  }
  gl_FragColor = vec4(baseColor, alpha);
}
