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
  // Wave the vertices: top more than bottom (scaled by vUv.y = pos in uv-space)
  pos.x += sin(uTime * 0.5 + pos.y * 0.3) * 0.5;
  pos.y += cos(uTime * 0.3 + pos.x * 0.2) * 0.2;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`

const AURORA_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;

void main() {
  // Top bright (vUv.y = 1), bottom transparent (vUv.y = 0)
  gl_FragColor = vec4(uColor, vUv.y * uAlpha);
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
    { color: new THREE.Color('#3DF2B0'), z: -15, x: -3, driftSpeed: 0.02 },
    { color: new THREE.Color('#37C8F5'), z: -17, x:  0, driftSpeed: 0.03 },
    { color: new THREE.Color('#A06BFF'), z: -20, x:  3, driftSpeed: 0.04 },
  ]

  const meshes: THREE.Mesh[] = []
  const materials: THREE.ShaderMaterial[] = []

  for (const cfg of configs) {
    const geo = new THREE.PlaneGeometry(0.8, 8, 10, 20)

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
    mesh.position.set(cfg.x, 0, cfg.z)
    // Slight tilt so the ribbon faces the camera at an angle
    mesh.rotation.x = Math.PI * 0.08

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

      const fadeIn = Math.min(elapsed / 3, 1) * 0.6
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
