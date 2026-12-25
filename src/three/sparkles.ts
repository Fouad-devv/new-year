import * as THREE from 'three'

export interface SparklesHandle {
  tick(elapsed: number): void
  dispose(): void
}

const SPARKLE_VERT = `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = max(aSize * (6.0 / -mvPos.z), 1.0);
  }
`

const SPARKLE_FRAG = `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float alpha = (1.0 - smoothstep(0.3, 0.5, d)) * vAlpha;
    gl_FragColor = vec4(vColor, alpha);
  }
`

const COLORS: readonly THREE.Color[] = [
  new THREE.Color('#FFD36E'), // gold
  new THREE.Color('#FF8C61'), // coral
  new THREE.Color('#FF4F79'), // magenta
]

export function createSparkles(
  scene: THREE.Scene,
  nameStarPositions: { x: number; y: number; z: number }[],
): SparklesHandle {
  const COUNT = 200

  // Per-particle CPU state
  const px = new Float32Array(COUNT)
  const py = new Float32Array(COUNT)
  const pz = new Float32Array(COUNT)
  const vx = new Float32Array(COUNT)
  const vy = new Float32Array(COUNT)
  const age = new Float32Array(COUNT)
  const lifetime = new Float32Array(COUNT)
  const colorIdx = new Uint8Array(COUNT)

  function spawn(i: number): void {
    const src = nameStarPositions[Math.floor(Math.random() * nameStarPositions.length)]!
    px[i] = src.x
    py[i] = src.y
    pz[i] = src.z
    // Radially outward from name center; travel 0.2–0.5 units over lifetime
    const lt = 0.4 + Math.random() * 0.4
    lifetime[i] = lt
    const dx = src.x
    const dy = src.y
    const len = Math.sqrt(dx * dx + dy * dy) || 1
    const travel = 0.2 + Math.random() * 0.3
    const speed = travel / lt
    vx[i] = (dx / len) * speed
    vy[i] = (dy / len) * speed
    age[i] = 0
    colorIdx[i] = Math.floor(Math.random() * 3) as 0 | 1 | 2
  }

  // Initialize all particles and stagger starting ages
  for (let i = 0; i < COUNT; i++) {
    spawn(i)
    // Start particles at a random point in their lifetime to avoid mass-spawn
    age[i] = Math.random() * lifetime[i]!
  }

  // GPU buffers
  const posArr = new Float32Array(COUNT * 3)
  const colorArr = new Float32Array(COUNT * 3)
  const alphaArr = new Float32Array(COUNT)
  const sizeArr = new Float32Array(COUNT)

  // Random sizes 2–4 (fixed per particle)
  for (let i = 0; i < COUNT; i++) {
    sizeArr[i] = 2 + Math.random() * 2
  }

  const geo = new THREE.BufferGeometry()

  const posAttr = new THREE.BufferAttribute(posArr, 3)
  posAttr.setUsage(THREE.DynamicDrawUsage)

  const alphaAttr = new THREE.BufferAttribute(alphaArr, 1)
  alphaAttr.setUsage(THREE.DynamicDrawUsage)

  const colorAttr = new THREE.BufferAttribute(colorArr, 3)
  colorAttr.setUsage(THREE.DynamicDrawUsage)

  geo.setAttribute('position', posAttr)
  geo.setAttribute('aAlpha', alphaAttr)
  geo.setAttribute('aColor', colorAttr)
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizeArr, 1))

  const mat = new THREE.ShaderMaterial({
    vertexShader: SPARKLE_VERT,
    fragmentShader: SPARKLE_FRAG,
    transparent: true,
    depthWrite: false,
  })

  const points = new THREE.Points(geo, mat)
  scene.add(points)

  let lastElapsed = -1

  function tick(elapsed: number): void {
    // On first call, initialise lastElapsed to avoid a giant dt spike
    if (lastElapsed < 0) {
      lastElapsed = elapsed
    }
    const dt = Math.min(elapsed - lastElapsed, 0.05)
    lastElapsed = elapsed

    for (let i = 0; i < COUNT; i++) {
      age[i] += dt
      if (age[i] >= lifetime[i]!) {
        spawn(i)
      }
      px[i] += vx[i] * dt
      py[i] += vy[i] * dt

      const a = age[i] / lifetime[i]!
      alphaArr[i] = Math.max(0, a)

      posArr[i * 3] = px[i]!
      posArr[i * 3 + 1] = py[i]!
      posArr[i * 3 + 2] = pz[i]!

      const col = COLORS[colorIdx[i]!]!
      colorArr[i * 3] = col.r
      colorArr[i * 3 + 1] = col.g
      colorArr[i * 3 + 2] = col.b
    }

    posAttr.needsUpdate = true
    alphaAttr.needsUpdate = true
    colorAttr.needsUpdate = true
  }

  function dispose(): void {
    scene.remove(points)
    geo.dispose()
    mat.dispose()
  }

  return { tick, dispose }
}
