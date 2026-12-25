import * as THREE from 'three'

// ---------------------------------------------------------------------------
// Scene 6 — Fireworks engine (55–67s)
// All particle types share one THREE.Points geometry for performance.
// ---------------------------------------------------------------------------

export interface FireworksHandle {
  spawnRoundShell(x: number, y: number, z: number, color: string): void
  spawnGoldenWillow(x: number, y: number, z: number): void
  spawnRing(x: number, y: number, z: number, color: string): void
  spawnGlitterCrackle(x: number, y: number, z: number): void
  spawnHeart(x: number, y: number, z: number, color: string): void
  tick(dt: number): void
  dispose(): void
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_PARTICLES = 2000
const RISER_DURATION = 1  // seconds to rise before burst
const RISER_HEIGHT   = 4  // world units risen

// ---------------------------------------------------------------------------
// Particle data
// ---------------------------------------------------------------------------

interface Particle {
  alive: boolean
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  age: number
  maxAge: number
  r: number; g: number; b: number
  gravity: number
  size: number
  isGlitterParent: boolean
  childrenSpawned: boolean
}

function makeParticle(): Particle {
  return {
    alive: false,
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    age: 0, maxAge: 2,
    r: 1, g: 1, b: 1,
    gravity: 0.15,
    size: 4,
    isGlitterParent: false,
    childrenSpawned: false,
  }
}

// ---------------------------------------------------------------------------
// Riser (rising trail line before burst)
// ---------------------------------------------------------------------------

interface Riser {
  startY: number
  endY: number
  age: number
  line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>
  lineArr: Float32Array
  onBurst: () => void
  burst: boolean
}

// ---------------------------------------------------------------------------
// createFireworks
// ---------------------------------------------------------------------------

export function createFireworks(scene: THREE.Scene): FireworksHandle {

  // ---- Particle pool ----
  const pool: Particle[] = Array.from({ length: MAX_PARTICLES }, makeParticle)

  const posArr   = new Float32Array(MAX_PARTICLES * 3)
  const colArr   = new Float32Array(MAX_PARTICLES * 3)
  const sizeArr  = new Float32Array(MAX_PARTICLES)
  const alphaArr = new Float32Array(MAX_PARTICLES)

  const geom = new THREE.BufferGeometry()

  const posAttr   = new THREE.Float32BufferAttribute(posArr, 3)
  const colAttr   = new THREE.Float32BufferAttribute(colArr, 3)
  const sizeAttr  = new THREE.Float32BufferAttribute(sizeArr, 1)
  const alphaAttr = new THREE.Float32BufferAttribute(alphaArr, 1)

  posAttr.setUsage(THREE.DynamicDrawUsage)
  colAttr.setUsage(THREE.DynamicDrawUsage)
  sizeAttr.setUsage(THREE.DynamicDrawUsage)
  alphaAttr.setUsage(THREE.DynamicDrawUsage)

  geom.setAttribute('position', posAttr)
  geom.setAttribute('aColor',   colAttr)
  geom.setAttribute('aSize',    sizeAttr)
  geom.setAttribute('aAlpha',   alphaAttr)

  // All particles start off-screen / invisible
  for (let i = 0; i < MAX_PARTICLES; i++) {
    posArr[i * 3 + 1] = -1000
    alphaArr[i] = 0
  }

  const vs = /* glsl */`
    attribute float aSize;
    attribute float aAlpha;
    attribute vec3 aColor;
    varying vec3 vCol;
    varying float vAlpha;
    void main() {
      vCol = aColor;
      vAlpha = aAlpha;
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = aSize * (300.0 / -mvPos.z);
      gl_Position = projectionMatrix * mvPos;
    }
  `
  const fs = /* glsl */`
    varying vec3 vCol;
    varying float vAlpha;
    void main() {
      float d = length(gl_PointCoord - vec2(0.5));
      if (d > 0.5) discard;
      float soft = 1.0 - smoothstep(0.3, 0.5, d);
      gl_FragColor = vec4(vCol, vAlpha * soft);
    }
  `

  const mat = new THREE.ShaderMaterial({
    vertexShader:   vs,
    fragmentShader: fs,
    transparent: true,
    depthWrite:  false,
  })

  const points = new THREE.Points(geom, mat)
  scene.add(points)

  // ---- PointLight pool (capped at 4) ----
  interface LightSlot {
    light: THREE.PointLight
    active: boolean
    age: number
    maxAge: number
  }

  const lightPool: LightSlot[] = []
  for (let i = 0; i < 4; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 15, 2)
    l.visible = false
    scene.add(l)
    lightPool.push({ light: l, active: false, age: 0, maxAge: 1 })
  }

  // ---- Risers ----
  const risers: Riser[] = []

  // ---- Helpers ----

  function allocParticle(): Particle | null {
    for (const p of pool) {
      if (!p.alive) return p
    }
    return null
  }

  function assignLight(x: number, y: number, z: number, color: THREE.Color): void {
    const slot = lightPool.find(s => !s.active)
    if (!slot) return
    slot.light.position.set(x, y, z)
    slot.light.color.copy(color)
    slot.light.intensity = 3
    slot.light.visible = true
    slot.active = true
    slot.age = 0
  }

  function spawnFlash(x: number, y: number, z: number, color: THREE.Color): void {
    const p = allocParticle()
    if (!p) return
    p.alive = true
    p.x = x; p.y = y; p.z = z
    p.vx = 0; p.vy = 0; p.vz = 0
    p.age = 0; p.maxAge = 0.3
    p.r = color.r; p.g = color.g; p.b = color.b
    p.gravity = 0; p.size = 60
    p.isGlitterParent = false; p.childrenSpawned = false
  }

  function addRiser(
    bx: number, by: number, bz: number,
    color: THREE.Color,
    onBurst: () => void,
  ): void {
    const startY = by - RISER_HEIGHT

    const lineArr = new Float32Array(6)
    // point 0 (bottom, fixed)
    lineArr[0] = bx; lineArr[1] = startY; lineArr[2] = bz
    // point 1 (top, rises to by)
    lineArr[3] = bx; lineArr[4] = startY; lineArr[5] = bz

    const lineGeom = new THREE.BufferGeometry()
    const lineAttr = new THREE.Float32BufferAttribute(lineArr, 3)
    lineAttr.setUsage(THREE.DynamicDrawUsage)
    lineGeom.setAttribute('position', lineAttr)

    const hexVal = (Math.round(color.r * 255) << 16) | (Math.round(color.g * 255) << 8) | Math.round(color.b * 255)
    const lineMat = new THREE.LineBasicMaterial({ color: hexVal, transparent: true })
    const line = new THREE.Line(lineGeom, lineMat)
    scene.add(line)

    risers.push({
      startY, endY: by,
      age: 0, line, lineArr, onBurst, burst: false,
    })
  }

  // ---- Burst helpers ----

  function burstRoundShell(bx: number, by: number, bz: number, color: THREE.Color): void {
    assignLight(bx, by, bz, color)
    spawnFlash(bx, by, bz, color)
    for (let i = 0; i < 150; i++) {
      const p = allocParticle()
      if (!p) break
      const theta = Math.random() * Math.PI * 2
      const phi   = Math.acos(2 * Math.random() - 1)
      const spd   = 2.0
      p.alive = true
      p.x = bx; p.y = by; p.z = bz
      p.vx = spd * Math.sin(phi) * Math.cos(theta)
      p.vy = spd * Math.sin(phi) * Math.sin(theta)
      p.vz = spd * Math.cos(phi)
      p.age = 0; p.maxAge = 2
      p.r = color.r; p.g = color.g; p.b = color.b
      p.gravity = 0.15; p.size = 4
      p.isGlitterParent = false; p.childrenSpawned = false
    }
  }

  function burstGoldenWillow(bx: number, by: number, bz: number): void {
    const color = new THREE.Color(0xFFD36E)
    assignLight(bx, by, bz, color)
    spawnFlash(bx, by, bz, color)
    for (let i = 0; i < 80; i++) {
      const p = allocParticle()
      if (!p) break
      p.alive = true
      p.x = bx; p.y = by; p.z = bz
      p.vx = (Math.random() - 0.5) * 1.0
      p.vy = 1.5 + Math.random() * 0.5
      p.vz = (Math.random() - 0.5) * 1.0
      p.age = 0; p.maxAge = 3
      p.r = color.r; p.g = color.g; p.b = color.b
      p.gravity = 0.4; p.size = 4
      p.isGlitterParent = false; p.childrenSpawned = false
    }
  }

  function burstRing(bx: number, by: number, bz: number, color: THREE.Color): void {
    assignLight(bx, by, bz, color)
    spawnFlash(bx, by, bz, color)
    const N = 60
    for (let i = 0; i < N; i++) {
      const p = allocParticle()
      if (!p) break
      const angle = (i / N) * Math.PI * 2
      p.alive = true
      p.x = bx; p.y = by; p.z = bz
      p.vx = Math.cos(angle) * 2
      p.vy = 0
      p.vz = Math.sin(angle) * 2
      p.age = 0; p.maxAge = 1.5
      p.r = color.r; p.g = color.g; p.b = color.b
      p.gravity = 0; p.size = 4
      p.isGlitterParent = false; p.childrenSpawned = false
    }
  }

  function burstGlitterCrackle(bx: number, by: number, bz: number): void {
    const color = new THREE.Color(0xF0F0FF)
    assignLight(bx, by, bz, color)
    spawnFlash(bx, by, bz, color)
    for (let i = 0; i < 40; i++) {
      const p = allocParticle()
      if (!p) break
      const theta = Math.random() * Math.PI * 2
      const phi   = Math.acos(2 * Math.random() - 1)
      const spd   = 1.5
      p.alive = true
      p.x = bx; p.y = by; p.z = bz
      p.vx = spd * Math.sin(phi) * Math.cos(theta)
      p.vy = spd * Math.sin(phi) * Math.sin(theta)
      p.vz = spd * Math.cos(phi)
      p.age = 0; p.maxAge = 0.6
      p.r = color.r; p.g = color.g; p.b = color.b
      p.gravity = 0.15; p.size = 4
      p.isGlitterParent = true; p.childrenSpawned = false
    }
  }

  function burstHeart(bx: number, by: number, bz: number, color: THREE.Color): void {
    assignLight(bx, by, bz, color)
    spawnFlash(bx, by, bz, color)
    const N = 60
    for (let i = 0; i < N; i++) {
      const p = allocParticle()
      if (!p) break
      const t     = (i / N) * Math.PI * 2
      // Heart parametric (normalized to radius ≈ 1)
      const hxRaw = 16 * Math.pow(Math.sin(t), 3)
      const hyRaw = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)
      const hx    = hxRaw / 17
      const hy    = hyRaw / 17
      const scale = 0.08
      p.alive = true
      p.x = bx + hx * scale
      p.y = by + hy * scale
      p.z = bz
      const len = Math.sqrt(hx * hx + hy * hy) || 1
      p.vx = (hx / len) * 1.5
      p.vy = (hy / len) * 1.5
      p.vz = (Math.random() - 0.5) * 0.5
      p.age = 0; p.maxAge = 2
      p.r = color.r; p.g = color.g; p.b = color.b
      p.gravity = 0.15; p.size = 4
      p.isGlitterParent = false; p.childrenSpawned = false
    }
  }

  // ---- Public spawn functions ----

  function spawnRoundShell(x: number, y: number, z: number, color: string): void {
    const c = new THREE.Color(color)
    addRiser(x, y, z, c, () => burstRoundShell(x, y, z, c))
  }

  function spawnGoldenWillow(x: number, y: number, z: number): void {
    const c = new THREE.Color(0xFFD36E)
    addRiser(x, y, z, c, () => burstGoldenWillow(x, y, z))
  }

  function spawnRing(x: number, y: number, z: number, color: string): void {
    const c = new THREE.Color(color)
    addRiser(x, y, z, c, () => burstRing(x, y, z, c))
  }

  function spawnGlitterCrackle(x: number, y: number, z: number): void {
    const c = new THREE.Color(0xF0F0FF)
    addRiser(x, y, z, c, () => burstGlitterCrackle(x, y, z))
  }

  function spawnHeart(x: number, y: number, z: number, color: string): void {
    const c = new THREE.Color(color)
    addRiser(x, y, z, c, () => burstHeart(x, y, z, c))
  }

  // ---- tick ----

  function tick(dt: number): void {

    // --- Risers ---
    for (let i = risers.length - 1; i >= 0; i--) {
      const r = risers[i]!
      r.age += dt
      const t = Math.min(r.age / RISER_DURATION, 1)

      // Update top of trail line (index 1 → y component = lineArr[4])
      r.lineArr[4] = r.startY + (r.endY - r.startY) * t
      r.line.geometry.getAttribute('position').needsUpdate = true

      if (t >= 1 && !r.burst) {
        r.burst = true
        r.onBurst()
        scene.remove(r.line)
        r.line.geometry.dispose()
        r.line.material.dispose()
        risers.splice(i, 1)
      }
    }

    // --- Particles ---
    const pendingChildren: Array<{ x: number; y: number; z: number; r: number; g: number; b: number }> = []

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p    = pool[i]!
      const base = i * 3

      if (!p.alive) {
        // Keep off-screen / invisible (already set at init or on death)
        continue
      }

      p.age += dt

      if (p.age >= p.maxAge) {
        if (p.isGlitterParent && !p.childrenSpawned) {
          p.childrenSpawned = true
          for (let c = 0; c < 3; c++) {
            pendingChildren.push({ x: p.x, y: p.y, z: p.z, r: p.r, g: p.g, b: p.b })
          }
        }
        p.alive = false
        posArr[base + 1] = -1000
        sizeArr[i]  = 0
        alphaArr[i] = 0
        continue
      }

      // Physics
      p.vy -= p.gravity * dt
      p.x  += p.vx * dt
      p.y  += p.vy * dt
      p.z  += p.vz * dt

      // Fading
      const alpha = 1 - Math.pow(p.age / p.maxAge, 0.7)

      posArr[base]     = p.x
      posArr[base + 1] = p.y
      posArr[base + 2] = p.z
      colArr[base]     = p.r
      colArr[base + 1] = p.g
      colArr[base + 2] = p.b
      sizeArr[i]       = p.size
      alphaArr[i]      = alpha
    }

    // Spawn glitter children
    for (const c of pendingChildren) {
      const p = allocParticle()
      if (!p) continue
      const theta = Math.random() * Math.PI * 2
      const phi   = Math.acos(2 * Math.random() - 1)
      const spd   = 0.75
      p.alive = true
      p.x = c.x; p.y = c.y; p.z = c.z
      p.vx = spd * Math.sin(phi) * Math.cos(theta)
      p.vy = spd * Math.sin(phi) * Math.sin(theta)
      p.vz = spd * Math.cos(phi)
      p.age = 0; p.maxAge = 0.4
      p.r = c.r; p.g = c.g; p.b = c.b
      p.gravity = 0.15; p.size = 3
      p.isGlitterParent = false; p.childrenSpawned = false
    }

    // --- Lights ---
    for (const slot of lightPool) {
      if (!slot.active) continue
      slot.age += dt
      const t = Math.min(slot.age / slot.maxAge, 1)
      slot.light.intensity = 3 * (1 - t)
      if (t >= 1) {
        slot.active = false
        slot.light.intensity = 0
        slot.light.visible = false
      }
    }

    // Push updates to GPU
    posAttr.needsUpdate   = true
    colAttr.needsUpdate   = true
    sizeAttr.needsUpdate  = true
    alphaAttr.needsUpdate = true
  }

  // ---- dispose ----

  function dispose(): void {
    scene.remove(points)
    geom.dispose()
    mat.dispose()

    for (const r of risers) {
      scene.remove(r.line)
      r.line.geometry.dispose()
      r.line.material.dispose()
    }
    risers.length = 0

    for (const slot of lightPool) {
      scene.remove(slot.light)
      slot.light.dispose()
    }
  }

  return {
    spawnRoundShell,
    spawnGoldenWillow,
    spawnRing,
    spawnGlitterCrackle,
    spawnHeart,
    tick,
    dispose,
  }
}
