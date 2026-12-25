import * as THREE from 'three'

// ---------------------------------------------------------------------------
// Scene 4 — The Flower (25–40s, sceneElapsed 0–15s)
//
// sceneElapsed 0–1s   : seed star falls along bezier arc to snowy hill
// sceneElapsed 1–3s   : stem grows from y=-2.5 to y=0.5 via drawRange
// sceneElapsed 3–5s   : two leaves unfurl with spring overshoot
// sceneElapsed 5–15s  : petals open one by one (golden angle layout)
// sceneElapsed 10–15s : pollen drifts upward, fades out
// sceneElapsed 5+     : camera orbits gently around the flower
// ---------------------------------------------------------------------------

export interface FlowerHandle {
  tick(sceneElapsed: number): void
  startWindSpiral(): void
  dispose(): void
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function quadBez(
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

// Spring scale: 0 → 1.1 → 1.0 (overshoot then settle)
function springScale(t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return 1
  const breakPoint = 0.7
  if (t < breakPoint) {
    return (t / breakPoint) * 1.1
  }
  const recover = (t - breakPoint) / (1 - breakPoint)
  return 1.1 - 0.1 * recover
}

// Leaf spring: 0 → overshoot → target  (spring-ease in degrees/radians)
function leafSpring(t: number, target: number, overshoot: number): number {
  if (t <= 0) return 0
  if (t >= 1) return target
  const breakPoint = 0.65
  if (t < breakPoint) {
    return (t / breakPoint) * overshoot
  }
  const recover = (t - breakPoint) / (1 - breakPoint)
  return overshoot + (target - overshoot) * recover
}

// Teardrop shape: starts at (0,0), bulges sideways, tapers to (0,h)
function createTeardropShape(w: number, h: number): THREE.Shape {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.bezierCurveTo(-w * 0.6, h * 0.2, -w * 0.4, h * 0.8, 0, h)
  shape.bezierCurveTo(w * 0.4, h * 0.8, w * 0.6, h * 0.2, 0, 0)
  return shape
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createFlower(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  birthday: string,
  onPetalProgress: (progress: number) => void,
  cameraZ = 5,
): FlowerHandle {
  const yearsAlive = new Date().getFullYear() - parseInt(birthday.slice(0, 4), 10)
  const petalCount = Math.max(8, Math.min(70, yearsAlive))

  const GOLDEN_ANGLE = 137.508 * (Math.PI / 180)
  const FLOWER_CENTER = new THREE.Vector3(0, 0.5, 0)

  // ── Directional light ──────────────────────────────────────────────────────
  const dirLight = new THREE.DirectionalLight(0xFFFDF0, 1.5)
  dirLight.position.set(3, 5, 2)
  scene.add(dirLight)

  // ── Seed star (single-particle Points) ────────────────────────────────────
  const seedPosArr = new Float32Array([0, 0, 0])
  const seedPosAttr = new THREE.BufferAttribute(seedPosArr, 3)
  seedPosAttr.setUsage(THREE.DynamicDrawUsage)
  const seedGeo = new THREE.BufferGeometry()
  seedGeo.setAttribute('position', seedPosAttr)
  const seedMat = new THREE.PointsMaterial({
    color: 0xFFD36E,
    size: 0.15,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  })
  const seedStar = new THREE.Points(seedGeo, seedMat)
  seedStar.visible = false
  scene.add(seedStar)

  const SEED_P0 = new THREE.Vector3(0, 0, 0)
  const SEED_P1 = new THREE.Vector3(0.3, 1.5, 0)
  const SEED_P2 = new THREE.Vector3(0, -2.5, 0)

  // ── Stem ──────────────────────────────────────────────────────────────────
  // QuadraticBezierCurve3: start (y=-2.5) → control (x=0.3) → end (y=0.5)
  const stemCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, -2.5, 0),
    new THREE.Vector3(0.3, -1.0, 0),
    new THREE.Vector3(0, 0.5, 0),
  )
  const STEM_TUBULAR = 20
  const STEM_RADIAL  = 6
  const stemGeo = new THREE.TubeGeometry(stemCurve, STEM_TUBULAR, 0.04, STEM_RADIAL, false)
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x0F7B5A })
  const stemMesh = new THREE.Mesh(stemGeo, stemMat)
  stemMesh.visible = false
  scene.add(stemMesh)
  // Indexed BufferGeometry: each cell = 2 triangles × 3 indices = 6 indices
  const STEM_TOTAL_IDX = STEM_TUBULAR * STEM_RADIAL * 6

  // ── Leaves ────────────────────────────────────────────────────────────────
  const leafShape = createTeardropShape(0.2, 0.5)

  const leftLeafGeo  = new THREE.ShapeGeometry(leafShape)
  const leftLeafMat  = new THREE.MeshStandardMaterial({ color: 0x0F7B5A, side: THREE.DoubleSide })
  const leftLeaf     = new THREE.Mesh(leftLeafGeo, leftLeafMat)
  leftLeaf.position.set(-0.4, 0, 0)
  leftLeaf.scale.set(0, 0, 0)
  leftLeaf.visible = false
  scene.add(leftLeaf)

  const rightLeafGeo = new THREE.ShapeGeometry(leafShape)
  const rightLeafMat = new THREE.MeshStandardMaterial({ color: 0x0F7B5A, side: THREE.DoubleSide })
  const rightLeaf    = new THREE.Mesh(rightLeafGeo, rightLeafMat)
  rightLeaf.position.set(0.4, 0, 0)
  rightLeaf.scale.set(0, 0, 0)
  rightLeaf.visible = false
  scene.add(rightLeaf)

  // ── Petals ────────────────────────────────────────────────────────────────
  interface PetalEntry {
    mesh: THREE.Mesh
    readonly openAt: number
    readonly openDuration: number
    readonly initX: number
    readonly initY: number
    readonly angle: number
  }

  const petalShape = createTeardropShape(0.12, 0.3)
  const petalEntries: PetalEntry[] = []
  const petalMaterials: THREE.MeshStandardMaterial[] = []
  const petalGeometries: THREE.BufferGeometry[] = []

  for (let i = 0; i < petalCount; i++) {
    const angle  = i * GOLDEN_ANGLE
    const radius = Math.sqrt(i) * 0.25

    let petalColorHex: number
    if (i < petalCount * 0.3) {
      petalColorHex = 0xC81D3A  // deep crimson
    } else if (i < petalCount * 0.7) {
      petalColorHex = 0xFF4F79  // rose
    } else {
      petalColorHex = 0xFFD36E  // warm gold
    }

    const pGeo = new THREE.ShapeGeometry(petalShape)
    const pMat = new THREE.MeshStandardMaterial({
      color: petalColorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    })
    const pMesh = new THREE.Mesh(pGeo, pMat)
    pMesh.position.set(
      FLOWER_CENTER.x + Math.cos(angle) * radius,
      FLOWER_CENTER.y + Math.sin(angle) * radius,
      0,
    )
    pMesh.rotation.z = angle
    pMesh.scale.set(0, 0, 0)
    pMesh.visible = false
    scene.add(pMesh)

    petalGeometries.push(pGeo)
    petalMaterials.push(pMat)
    petalEntries.push({
      mesh: pMesh,
      openAt: 5 + i * (10 / petalCount),
      openDuration: 0.5,
      initX: FLOWER_CENTER.x + Math.cos(angle) * radius,
      initY: FLOWER_CENTER.y + Math.sin(angle) * radius,
      angle,
    })
  }

  // ── Pollen ────────────────────────────────────────────────────────────────
  const POLLEN_COUNT = 50
  const pollenPosArr = new Float32Array(POLLEN_COUNT * 3)
  for (let i = 0; i < POLLEN_COUNT; i++) {
    pollenPosArr[i * 3]     = FLOWER_CENTER.x
    pollenPosArr[i * 3 + 1] = FLOWER_CENTER.y
    pollenPosArr[i * 3 + 2] = FLOWER_CENTER.z
  }
  const pollenPosAttr = new THREE.BufferAttribute(pollenPosArr, 3)
  pollenPosAttr.setUsage(THREE.DynamicDrawUsage)
  const pollenGeo = new THREE.BufferGeometry()
  pollenGeo.setAttribute('position', pollenPosAttr)
  const pollenMat = new THREE.PointsMaterial({
    color: 0xFFD36E,
    size: 0.06,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const pollenPoints = new THREE.Points(pollenGeo, pollenMat)
  pollenPoints.visible = false
  scene.add(pollenPoints)

  // Per-particle velocities and staggered birth delays (0–1.5s after phase start)
  const pollenVelX        = new Float32Array(POLLEN_COUNT)
  const pollenVelY        = new Float32Array(POLLEN_COUNT)
  const pollenVelZ        = new Float32Array(POLLEN_COUNT)
  const pollenBirthDelay  = new Float32Array(POLLEN_COUNT)
  for (let i = 0; i < POLLEN_COUNT; i++) {
    pollenVelX[i]       = (Math.random() - 0.5) * 0.3
    pollenVelY[i]       = 0.3 + Math.random() * 0.4
    pollenVelZ[i]       = (Math.random() - 0.5) * 0.1
    pollenBirthDelay[i] = Math.random() * 1.5
  }

  // ── State ─────────────────────────────────────────────────────────────────
  let stemStarted   = false
  let leavesStarted = false
  let pollenStarted = false

  // Wind spiral state (driven by TREE scene)
  let windSpiralActive  = false
  let windSpiralElapsed = 0

  // ── tick ──────────────────────────────────────────────────────────────────
  function tick(sceneElapsed: number): void {

    // Phase 1 — Seed star falls (0–1s)
    if (sceneElapsed >= 0 && sceneElapsed <= 1.1) {
      const t = Math.min(sceneElapsed, 1)
      const pos = quadBez(SEED_P0, SEED_P1, SEED_P2, t)
      seedPosArr[0] = pos.x
      seedPosArr[1] = pos.y
      seedPosArr[2] = pos.z
      seedPosAttr.needsUpdate = true
      seedStar.visible = true
    } else if (sceneElapsed > 1.1) {
      seedStar.visible = false
    }

    // Phase 2 — Stem grows (1–3s)
    if (sceneElapsed >= 1 && !stemStarted) {
      stemStarted = true
      stemMesh.visible = true
    }
    if (stemStarted) {
      const t = Math.min(Math.max((sceneElapsed - 1) / 2, 0), 1)
      stemGeo.setDrawRange(0, Math.floor(t * STEM_TOTAL_IDX))
    }

    // Phase 3 — Leaves unfurl (3–5s)
    if (sceneElapsed >= 3 && !leavesStarted) {
      leavesStarted = true
      leftLeaf.visible  = true
      rightLeaf.visible = true
    }
    if (leavesStarted) {
      const t = Math.min(Math.max((sceneElapsed - 3) / 2, 0), 1)
      // Overshoot to ±50°, settle at ±45°
      const leftAngle  = leafSpring(t, -Math.PI / 4, -(Math.PI * 5) / 18)
      const rightAngle = leafSpring(t,  Math.PI / 4,  (Math.PI * 5) / 18)
      const sc = Math.min(t * 2, 1)
      leftLeaf.scale.set(sc, sc, sc)
      rightLeaf.scale.set(sc, sc, sc)
      leftLeaf.rotation.z  = leftAngle
      rightLeaf.rotation.z = rightAngle
    }

    // Phase 4 — Petals open (5–15s)
    if (sceneElapsed >= 5) {
      let openedCount = 0
      for (let i = 0; i < petalCount; i++) {
        const entry = petalEntries[i] as PetalEntry
        if (sceneElapsed >= entry.openAt) {
          if (!entry.mesh.visible) entry.mesh.visible = true
          const t  = Math.min((sceneElapsed - entry.openAt) / entry.openDuration, 1)
          const sc = springScale(t)
          entry.mesh.scale.set(sc, sc, sc)
          if (t >= 1) openedCount++
        }
      }
      onPetalProgress(openedCount / petalCount)
    }

    // Phase 5 — Pollen (sceneElapsed >= 10s)
    if (sceneElapsed >= 10 && !pollenStarted) {
      pollenStarted = true
      pollenPoints.visible = true
    }
    if (pollenStarted) {
      const phase = sceneElapsed - 10
      for (let i = 0; i < POLLEN_COUNT; i++) {
        const bd  = pollenBirthDelay[i] as number
        const age = phase - bd
        if (age <= 0) continue
        const drift = Math.sin(age * 2 + i * 0.5) * 0.1
        pollenPosArr[i * 3]     = FLOWER_CENTER.x + (pollenVelX[i] as number) * age + drift
        pollenPosArr[i * 3 + 1] = FLOWER_CENTER.y + (pollenVelY[i] as number) * age
        pollenPosArr[i * 3 + 2] = FLOWER_CENTER.z + (pollenVelZ[i] as number) * age
      }
      pollenPosAttr.needsUpdate = true
      // Fade in 1s, hold, then fade out over 1.5s after the 2s mark
      if (phase < 1) {
        pollenMat.opacity = phase * 0.9
      } else if (phase < 2) {
        pollenMat.opacity = 0.9
      } else {
        pollenMat.opacity = Math.max(0, 0.9 * (1 - (phase - 2) / 1.5))
      }
    }

    // Wind spiral (triggered by TREE scene; sceneElapsed here is TREE's elapsed 0–4s)
    if (windSpiralActive) {
      windSpiralElapsed = sceneElapsed
      const SPIRAL_RADIUS = 1.5
      const t = Math.min(windSpiralElapsed / 3, 1)

      for (let j = 0; j < petalCount; j++) {
        const entry = petalEntries[j] as PetalEntry
        if (!entry.mesh.visible) continue

        if (windSpiralElapsed < 3) {
          entry.mesh.position.x =
            entry.initX + (Math.cos(entry.angle + t * 1.2) * SPIRAL_RADIUS - entry.initX) * t
          entry.mesh.position.y = entry.initY + 2 * t
          entry.mesh.position.z = Math.sin(entry.angle + t * 1.2) * SPIRAL_RADIUS
        } else if (windSpiralElapsed < 4) {
          const fadeT = windSpiralElapsed - 3
          ;(petalMaterials[j] as THREE.MeshStandardMaterial).opacity =
            Math.max(0, 0.85 * (1 - fadeT))
        } else {
          entry.mesh.visible = false
        }
      }
    }

    // Camera orbit: gentle slow rotation from sceneElapsed=5s
    if (sceneElapsed >= 5) {
      const targetX = Math.sin(sceneElapsed * 0.3) * 0.5
      const targetZ = cameraZ + Math.cos(sceneElapsed * 0.3) * 0.5
      camera.position.x += (targetX - camera.position.x) * 0.02
      camera.position.z += (targetZ - camera.position.z) * 0.02
      camera.lookAt(0, 0, 0)
    }
  }

  // ── startWindSpiral ───────────────────────────────────────────────────────
  function startWindSpiral(): void {
    windSpiralActive  = true
    windSpiralElapsed = 0
  }

  // ── dispose ───────────────────────────────────────────────────────────────
  function dispose(): void {
    scene.remove(dirLight)

    scene.remove(seedStar)
    seedGeo.dispose()
    seedMat.dispose()

    scene.remove(stemMesh)
    stemGeo.dispose()
    stemMat.dispose()

    scene.remove(leftLeaf)
    leftLeafGeo.dispose()
    leftLeafMat.dispose()

    scene.remove(rightLeaf)
    rightLeafGeo.dispose()
    rightLeafMat.dispose()

    for (let i = 0; i < petalCount; i++) {
      const entry = petalEntries[i] as PetalEntry
      scene.remove(entry.mesh)
      ;(petalGeometries[i] as THREE.BufferGeometry).dispose()
      ;(petalMaterials[i] as THREE.MeshStandardMaterial).dispose()
    }

    scene.remove(pollenPoints)
    pollenGeo.dispose()
    pollenMat.dispose()
  }

  return { tick, startWindSpiral, dispose }
}
