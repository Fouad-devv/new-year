import * as THREE from 'three'

// ---------------------------------------------------------------------------
// Scene 1 — Shooting Star (0–5 s)
//
// Visual sequence:
//   0–1 s   : canvas fades in (onOpacity 0→1)
//   0.5–2 s : shooting star trail arcs from loginStarPos to (0, -3, 3)
//   2 s     : landing flash (CircleGeometry scale 0→2.5, opacity 1→0)
//   2.5–5 s : snowy hill fades in, warm point light intensifies 0→2
// ---------------------------------------------------------------------------

export interface Scene1Handle {
  /** Begin the animation.  loginStarNDC is the NDC position of the login star. */
  start(loginStarNDC: { x: number; y: number }): void
  /** Optional external tick — elapsed seconds since scene started. */
  tick(elapsed: number): void
  dispose(): void
}

const PARTICLE_COUNT = 30

// ---------------------------------------------------------------------------
// GLSL for the shooting-star trail
// ---------------------------------------------------------------------------

const TRAIL_VERT = `
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = max(aSize * 8.0 / -mvPos.z, 1.0);
  }
`

const TRAIL_FRAG = `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float alpha = (1.0 - smoothstep(0.2, 0.5, d)) * vAlpha;
    // Gold colour: rgb(255, 211, 110) = #FFD36E
    gl_FragColor = vec4(1.0, 0.827, 0.431, alpha);
  }
`

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function ndcToWorld(
  ndc: { x: number; y: number },
  worldZ: number,
  camera: THREE.Camera,
): THREE.Vector3 {
  const v = new THREE.Vector3(ndc.x, ndc.y, -1)
  v.unproject(camera)
  const camPos = (camera as THREE.PerspectiveCamera).position
  const dir = new THREE.Vector3().subVectors(v, camPos).normalize()
  const tParam = dir.z !== 0 ? (worldZ - camPos.z) / dir.z : 0
  return new THREE.Vector3(
    camPos.x + dir.x * tParam,
    camPos.y + dir.y * tParam,
    worldZ,
  )
}

function quadBezier(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  t: number,
): THREE.Vector3 {
  const mt = 1 - t
  return new THREE.Vector3(
    mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    mt * mt * p0.z + 2 * mt * t * p1.z + t * t * p2.z,
  )
}

function easeOutQuad(t: number): number {
  return 1 - (1 - t) * (1 - t)
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createScene1(
  scene: THREE.Scene,
  camera: THREE.Camera,
  _renderer: THREE.WebGLRenderer,
  options: {
    onOpacity: (v: number) => void
    onLanding?: () => void
    reducedMotion?: boolean
  },
): Scene1Handle {
  const { onOpacity, onLanding, reducedMotion = false } = options

  let disposed = false
  let startTime: number | null = null
  let rafId = 0
  let landingFired = false

  // ── Trail geometry ──────────────────────────────────────────────────────

  const trailPositions = new Float32Array(PARTICLE_COUNT * 3)
  const trailSizes     = new Float32Array(PARTICLE_COUNT)
  const trailAlphas    = new Float32Array(PARTICLE_COUNT)

  const trailGeo = new THREE.BufferGeometry()
  const trailPosAttr   = new THREE.BufferAttribute(trailPositions, 3)
  const trailSizeAttr  = new THREE.BufferAttribute(trailSizes, 1)
  const trailAlphaAttr = new THREE.BufferAttribute(trailAlphas, 1)
  trailPosAttr.setUsage(THREE.DynamicDrawUsage)
  trailSizeAttr.setUsage(THREE.DynamicDrawUsage)
  trailAlphaAttr.setUsage(THREE.DynamicDrawUsage)
  trailGeo.setAttribute('position', trailPosAttr)
  trailGeo.setAttribute('aSize', trailSizeAttr)
  trailGeo.setAttribute('aAlpha', trailAlphaAttr)

  const trailMat = new THREE.ShaderMaterial({
    vertexShader: TRAIL_VERT,
    fragmentShader: TRAIL_FRAG,
    transparent: true,
    depthWrite: false,
  })

  const trailPoints = new THREE.Points(trailGeo, trailMat)
  trailPoints.visible = false
  scene.add(trailPoints)

  // ── Landing flash ───────────────────────────────────────────────────────

  const flashGeo = new THREE.CircleGeometry(0.5, 32)
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xFFD36E,
    transparent: true,
    opacity: 0,
  })
  const flashMesh = new THREE.Mesh(flashGeo, flashMat)
  flashMesh.position.set(0, -3, 3)
  flashMesh.scale.set(0, 0, 0)
  flashMesh.visible = false
  scene.add(flashMesh)

  // ── Snowy hill ──────────────────────────────────────────────────────────

  const HILL_VERTS = 30
  const hillVertexData: number[] = []
  const hillIndexData: number[] = []

  // Top curve (indices 0 .. HILL_VERTS-1)
  for (let i = 0; i < HILL_VERTS; i++) {
    const x = -4 + i * (8 / (HILL_VERTS - 1))
    const y = -3.5 + 0.8 * Math.cos(x * 0.5 + Math.PI)
    hillVertexData.push(x, y, 2.5)
  }
  // Bottom row (indices HILL_VERTS .. 2*HILL_VERTS-1)
  for (let i = 0; i < HILL_VERTS; i++) {
    const x = -4 + i * (8 / (HILL_VERTS - 1))
    hillVertexData.push(x, -6, 2.5)
  }
  // Quad strips
  for (let i = 0; i < HILL_VERTS - 1; i++) {
    const tl = i
    const tr = i + 1
    const bl = i + HILL_VERTS
    const br = i + 1 + HILL_VERTS
    hillIndexData.push(tl, bl, tr)
    hillIndexData.push(tr, bl, br)
  }

  const hillGeo = new THREE.BufferGeometry()
  hillGeo.setAttribute('position', new THREE.Float32BufferAttribute(hillVertexData, 3))
  hillGeo.setIndex(hillIndexData)
  hillGeo.computeVertexNormals()

  const hillMat = new THREE.MeshStandardMaterial({
    color: 0xD4E8F5,
    roughness: 0.9,
    metalness: 0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const hillMesh = new THREE.Mesh(hillGeo, hillMat)
  hillMesh.visible = false
  scene.add(hillMesh)

  // Ambient light so the hill is visible even before the warm point light
  const ambientLight = new THREE.AmbientLight(0x334466, 0.4)
  scene.add(ambientLight)

  // Warm point light at landing position
  const pointLight = new THREE.PointLight(0xFFD36E, 0, 8)
  pointLight.position.set(0, -2.5, 4)
  scene.add(pointLight)

  // ── Arc setup ───────────────────────────────────────────────────────────

  const arcLandingPos = new THREE.Vector3(0, -3, 3)
  let arcStart  = new THREE.Vector3()
  let arcControl = new THREE.Vector3()

  function buildArc(loginStarNDC: { x: number; y: number }): void {
    arcStart   = ndcToWorld(loginStarNDC, 3, camera)
    // Bezier control point: offset toward screen-right for a natural arc
    arcControl = new THREE.Vector3(
      (arcStart.x + arcLandingPos.x) * 0.5 + 1.5,
      (arcStart.y + arcLandingPos.y) * 0.5 + 1.0,
      3,
    )

    // Pre-compute static positions along the arc
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const t = i / (PARTICLE_COUNT - 1)
      const pos = quadBezier(arcStart, arcControl, arcLandingPos, t)
      trailPositions[i * 3]     = pos.x
      trailPositions[i * 3 + 1] = pos.y
      trailPositions[i * 3 + 2] = pos.z
      // Tail is big, head is small
      trailSizes[i]  = 2.0 - 1.5 * t   // 2.0 at tail, 0.5 at head
      trailAlphas[i] = 0
    }
    trailPosAttr.needsUpdate   = true
    trailSizeAttr.needsUpdate  = true
    trailAlphaAttr.needsUpdate = true
  }

  // ── Core per-frame update ────────────────────────────────────────────────

  function updateScene(elapsed: number): void {
    // ── Canvas opacity: 0→1 over first 1 s ─────────────────────────────
    onOpacity(Math.min(elapsed / 1.0, 1))

    if (reducedMotion) return

    // ── Trail: active 0.5–2 s ──────────────────────────────────────────
    const TRAIL_START    = 0.5
    const TRAIL_END      = 2.0
    const HEAD_DURATION  = TRAIL_END - TRAIL_START   // 1.5 s

    if (elapsed >= TRAIL_START) {
      trailPoints.visible = true
      const headT = Math.min((elapsed - TRAIL_START) / HEAD_DURATION, 1)

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const pT = i / (PARTICLE_COUNT - 1)
        if (pT <= headT) {
          // Particle has been passed — fade it out quickly
          const behind = headT - pT
          trailAlphas[i] = Math.max(0, 1.0 - behind * 2.5)
        } else {
          trailAlphas[i] = 0
        }
      }
      trailAlphaAttr.needsUpdate = true

      // Hide trail shortly after head reaches the end
      if (elapsed > TRAIL_END + 0.6) {
        trailPoints.visible = false
      }
    }

    // ── Landing: fire callback once at t = 2 s ─────────────────────────
    if (!landingFired && elapsed >= TRAIL_END) {
      landingFired = true
      onLanding?.()
    }

    // ── Flash: 2 s, duration 0.4 s ─────────────────────────────────────
    const FLASH_START    = 2.0
    const FLASH_DURATION = 0.4
    if (elapsed >= FLASH_START) {
      const ft = Math.min((elapsed - FLASH_START) / FLASH_DURATION, 1)
      flashMesh.visible = true
      const scale = easeOutQuad(ft) * 2.5
      flashMesh.scale.set(scale, scale, scale)
      flashMat.opacity = 1 - ft
    }

    // ── Snowy hill: fade in 2.5–5 s ────────────────────────────────────
    const HILL_START    = 2.5
    const HILL_DURATION = 2.5   // fade duration
    if (elapsed >= HILL_START) {
      const ht = Math.min((elapsed - HILL_START) / HILL_DURATION, 1)
      hillMesh.visible     = true
      hillMat.opacity      = ht
      pointLight.intensity = ht * 2
    }
  }

  // ── Internal rAF loop ────────────────────────────────────────────────────

  function start(loginStarNDC: { x: number; y: number }): void {
    buildArc(loginStarNDC)
    startTime = performance.now() / 1000

    function loop() {
      if (disposed) return
      const elapsed = performance.now() / 1000 - startTime!
      updateScene(elapsed)
      rafId = requestAnimationFrame(loop)
    }
    rafId = requestAnimationFrame(loop)
  }

  function tick(elapsed: number): void {
    // External tick — only used if start() was not called
    if (startTime === null) {
      updateScene(elapsed)
    }
  }

  function dispose(): void {
    disposed = true
    cancelAnimationFrame(rafId)

    scene.remove(trailPoints)
    trailGeo.dispose()
    trailMat.dispose()

    scene.remove(flashMesh)
    flashGeo.dispose()
    flashMat.dispose()

    scene.remove(hillMesh)
    hillGeo.dispose()
    hillMat.dispose()

    scene.remove(ambientLight)
    scene.remove(pointLight)
  }

  return { start, tick, dispose }
}
