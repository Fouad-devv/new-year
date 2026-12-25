attribute float aSize;
attribute vec3 aColor;
attribute vec3 aTarget;
attribute float aProgress;
uniform float uTime;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vAlpha;
varying vec3 vWorldPos;

void main() {
  // Mix current position toward target based on aProgress
  vec3 pos = mix(position, aTarget, aProgress);

  // Gentle shimmer when fully formed (aProgress near 1.0)
  float shimmer = aProgress * sin(uTime * 1.5 + position.z * 7.0) * 0.015;
  pos.xy += shimmer;

  vWorldPos = (modelMatrix * vec4(pos, 1.0)).xyz;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPos;
  gl_PointSize = max(aSize * (8.0 * uPixelRatio / -mvPos.z), 1.0);
  vColor = mix(vec3(1.0), aColor, min(aProgress, 1.0));
  vAlpha = aProgress;
}
