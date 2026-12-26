import * as THREE from 'three'

export interface AuroraHandle {
  tick(elapsed: number): void
  startFadeOut(durationSecs?: number): void
  dispose(): void
}

// ---------------------------------------------------------------------------
// Inline shaders for aurora ribbons
// ---------------------------------------------------------------------------

const AURORA_VERT = /* glsl */ `
uniform float uTime;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 pos = position;
  // Multi-frequency curtain waves — wider plane means more visible undulation
  float nx = (vUv.x - 0.5) * 2.0;  // -1 to 1 across width
  pos.x += sin(uTime * 0.4 + pos.y * 0.25 + nx * 1.2) * 1.2;
  pos.x += sin(uTime * 0.7 + pos.y * 0.6  + nx * 0.8) * 0.4;
  pos.y += cos(uTime * 0.3 + nx * 0.5) * 0.3;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`

const AURORA_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;

void main() {
  // Fade top→bright, bottom→transparent; also fade left+right edges
  float vertFade = vUv.y * vUv.y;
  float edgeFade = 1.0 - smoothstep(0.3, 0.5, abs(vUv.x - 0.5) * 2.0);
  gl_FragColor = vec4(uColor, vertFade * edgeFade * uAlpha);
}
`

// ---------------------------------------------------------------------------
// Ribbon configuration
// ---------------------------------------------------------------------------

interface RibbonConfig {
  readonly color: THREE.Color
  readonly x: number
  readonly z: number
  readonly driftSpeed: number
}

// ---------------------------------------------------------------------------
// createAurora
// ---------------------------------------------------------------------------

export function createAurora(scene: THREE.Scene): AuroraHandle {
  const configs: RibbonConfig[] = [
    { color: new THREE.Color('#3DF2B0'), z: -18, x: -4,  driftSpeed: 0.012 },
    { color: new THREE.Color('#37C8F5'), z: -22, x:  1,  driftSpeed: 0.018 },
    { color: new THREE.Color('#A06BFF'), z: -26, x:  5,  driftSpeed: 0.025 },
  ]

  const meshes: THREE.Mesh[] = []
  const materials: THREE.ShaderMaterial[] = []

  for (const cfg of configs) {
    // Wide curtain — 12 units across, 10 tall, many segments for fluid waves
    const geo = new THREE.PlaneGeometry(12, 10, 40, 30)

    const mat = new THREE.ShaderMaterial({
      vertexShader: AURORA_VERT,
      fragmentShader: AURORA_FRAG,
      uniforms: {
        uTime:  { value: 0 },
        uAlpha: { value: 0 },
        uColor: { value: cfg.color },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })

    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(cfg.x, 2, cfg.z)
    mesh.rotation.x = Math.PI * 0.05

    scene.add(mesh)
    meshes.push(mesh)
    materials.push(mat)
  }

  let disposed = false
  let fadeOutStart = -1
  let fadeOutDuration = 2

  function startFadeOut(durationSecs = 2): void {
    if (fadeOutStart >= 0) return
    fadeOutStart = -999
    fadeOutDuration = durationSecs
  }

  function tick(elapsed: number): void {
    if (disposed) return

    if (fadeOutStart === -999) fadeOutStart = elapsed

    for (let i = 0; i < configs.length; i++) {
      const mat = materials[i]
      const cfg = configs[i]
      const mesh = meshes[i]
      if (!mat || !cfg || !mesh) continue

      mat.uniforms.uTime.value = elapsed

      const fadeIn = Math.min(elapsed / 3, 1) * 0.35
      const fadeOut = fadeOutStart >= 0
        ? Math.max(0, 1 - (elapsed - fadeOutStart) / fadeOutDuration)
        : 1
      mat.uniforms.uAlpha.value = fadeIn * fadeOut

      mesh.position.x = cfg.x + elapsed * cfg.driftSpeed
    }
  }

  function dispose(): void {
    if (disposed) return
    disposed = true

    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i]
      const mat  = materials[i]
      if (mesh) {
        scene.remove(mesh)
        mesh.geometry.dispose()
      }
      mat?.dispose()
    }
    meshes.length = 0
    materials.length = 0
  }

  return { tick, startFadeOut, dispose }
}
