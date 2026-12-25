import * as THREE from 'three'

// ---------------------------------------------------------------------------
// Scene 5 — The Christmas Tree (40–55s, sceneElapsed 0–15s)
//
// sceneElapsed  0–3s  : petal wind spiral (driven by ShowPage via flowerHandle)
// sceneElapsed  3–10s : tree layers grow (5 cones + needles + trunk)
// sceneElapsed  4–6s  : garland fades in
// sceneElapsed  5–10s : light rows turn on (bottom to top)
// sceneElapsed  9–12s : ornaments spring in
// sceneElapsed 10–12s : wrapped gifts spring in
// sceneElapsed 12–15s : gold star falls, lands, flashes
// continuous         : falling snow
// ---------------------------------------------------------------------------

export interface TreeHandle {
  tick(sceneElapsed: number): void
  setScale(s: number): void
  dispose(): void
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function springBounce(t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return 1
  const breakPoint = 0.7
  if (t < breakPoint) return (t / breakPoint) * 1.1
  const recover = (t - breakPoint) / (1 - breakPoint)
  return 1.1 - 0.1 * recover
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createTree(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  displayName: string,
  _birthday: string,
  onLightSwitch: () => void,
  onTopStarLand: () => void,
): TreeHandle {

  // ── Root group — lets us scale the whole tree for small screens ──────────
  const treeRoot = new THREE.Group()
  scene.add(treeRoot)

  // ── Shared dummy for matrix composition ──────────────────────────────────
  const dummy = new THREE.Object3D()

  // ── Lighting ─────────────────────────────────────────────────────────────
  const ambientLight = new THREE.AmbientLight(0xFFF5E0, 0.6)
  treeRoot.add(ambientLight)

  const keyLight = new THREE.DirectionalLight(0xFFF5E0, 1.2)
  keyLight.position.set(3, 5, 3)
  treeRoot.add(keyLight)

  // ── Trunk ─────────────────────────────────────────────────────────────────
  const trunkGeo = new THREE.CylinderGeometry(0.1, 0.12, 0.8, 8)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3D1C02 })
  const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat)
  trunkMesh.position.set(0, -2.4, 0)
  treeRoot.add(trunkMesh)

  // ── Cone layers ───────────────────────────────────────────────────────────
  const layerRadii   = [0.8, 0.65, 0.5, 0.35, 0.2]
  const layerHeights = [1.2, 1.0, 0.8, 0.6, 0.4]
  // Center Y of each layer (stacked bottom-to-top from y = -2.0):
  //   Layer 0: starts y=-2.0, h=1.2 → center y=-1.4
  //   Layer 1: starts y=-0.8, h=1.0 → center y=-0.3
  //   Layer 2: starts y= 0.2, h=0.8 → center y= 0.6
  //   Layer 3: starts y= 1.0, h=0.6 → center y= 1.3
  //   Layer 4: starts y= 1.6, h=0.4 → center y= 1.8
  const layerCenterY = [-1.4, -0.3, 0.6, 1.3, 1.8]

  const coneMeshes: THREE.Mesh[]               = []
  const coneGeos:   THREE.ConeGeometry[]       = []
  const coneMats:   THREE.MeshStandardMaterial[] = []

  const needleGeo = new THREE.BoxGeometry(0.02, 0.15, 0.02)
  const needleMat = new THREE.MeshStandardMaterial({
    color: 0xFFFFFF,
    vertexColors: true,
    roughness: 0.9,
  })
  const needleInstances: THREE.InstancedMesh[] = []

  const needleColor1 = new THREE.Color(0x0F7B5A)
  const needleColor2 = new THREE.Color(0x1A9E6A)
  const NEEDLES_PER_LAYER = 300

  for (let li = 0; li < 5; li++) {
    const r = layerRadii[li]!
    const h = layerHeights[li]!
    const cy = layerCenterY[li]!

    const geo = new THREE.ConeGeometry(r, h, 10)
    const mat = new THREE.MeshStandardMaterial({ color: 0x0F5A3A, roughness: 0.9 })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(0, cy, 0)
    mesh.scale.set(0, 0, 0)

    // ── Needle instances (child of cone so they scale with it) ──
    const nm = new THREE.InstancedMesh(needleGeo, needleMat, NEEDLES_PER_LAYER)
    nm.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(NEEDLES_PER_LAYER * 3), 3,
    )

    for (let n = 0; n < NEEDLES_PER_LAYER; n++) {
      const yLocal  = (Math.random() - 0.5) * h
      const rAtY    = r * (h / 2 - yLocal) / h
      const nAngle  = Math.random() * Math.PI * 2
      dummy.position.set(rAtY * Math.cos(nAngle), yLocal, rAtY * Math.sin(nAngle))
      dummy.rotation.set(
        (Math.random() - 0.5) * 0.6,
        nAngle,
        Math.random() * 0.3,
      )
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      nm.setMatrixAt(n, dummy.matrix)
      nm.setColorAt(n, n % 2 === 0 ? needleColor1 : needleColor2)
    }
    nm.instanceMatrix.needsUpdate  = true
    nm.instanceColor!.needsUpdate  = true

    mesh.add(nm)
    treeRoot.add(mesh)

    coneGeos.push(geo)
    coneMats.push(mat)
    coneMeshes.push(mesh)
    needleInstances.push(nm)
  }

  // ── Garland ──────────────────────────────────────────────────────────────
  const helixPoints: THREE.Vector3[] = []
  const HELIX_STEPS = 60
  for (let i = 0; i <= HELIX_STEPS; i++) {
    const t      = i / HELIX_STEPS
    const angle  = t * 3 * Math.PI * 2
    const y      = -2 + t * 3  // y: -2 → 1
    helixPoints.push(new THREE.Vector3(0.9 * Math.cos(angle), y, 0.9 * Math.sin(angle)))
  }
  const garlandCurve = new THREE.CatmullRomCurve3(helixPoints)
  const garlandGeo   = new THREE.TubeGeometry(garlandCurve, 60, 0.03, 8, false)
  const garlandMat   = new THREE.MeshStandardMaterial({
    color: 0xFFD36E,
    emissive: new THREE.Color(0xFFD36E),
    emissiveIntensity: 0.3,
    transparent: true,
    opacity: 0,
  })
  const garlandMesh = new THREE.Mesh(garlandGeo, garlandMat)
  treeRoot.add(garlandMesh)

  // ── Light spheres (InstancedMesh) ─────────────────────────────────────────
  const LIGHT_ROWS = 8
  const lightSphereGeo = new THREE.SphereGeometry(0.05, 6, 6)
  const lightSphereMat = new THREE.MeshBasicMaterial({
    color: 0xFFFFFF,
    vertexColors: true,
  })
  const lightSphereInstances = new THREE.InstancedMesh(lightSphereGeo, lightSphereMat, 60)
  lightSphereInstances.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(60 * 3), 3,
  )
  lightSphereInstances.instanceMatrix.setUsage(THREE.DynamicDrawUsage)

  interface LightRow {
    readonly y: number
    readonly colorHex: number
    readonly sphereIndices: number[]
    readonly spherePositions: Array<{ x: number; y: number; z: number }>
    activated: boolean
  }

  const rowColorHexes = [0xFFF5E0, 0xC81D3A, 0x0F7B5A, 0x37C8F5, 0xFFD36E]
  const lightRows: LightRow[] = []
  let   sphereIdx = 0

  // Initialize all sphere matrices to scale=0 (hidden)
  const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0)
  for (let si = 0; si < 60; si++) {
    lightSphereInstances.setMatrixAt(si, hiddenMatrix)
    lightSphereInstances.setColorAt(si, new THREE.Color(0xFFFFFF))
  }

  for (let ri = 0; ri < LIGHT_ROWS; ri++) {
    const rowY      = -1.8 + ri * (3.2 / 7)
    const colorHex  = rowColorHexes[ri % 5]!
    const count     = ri < 4 ? 8 : 7
    const treeR     = Math.max(0.12, (0.4 - 0.2 * rowY) * 0.85)
    const indices:   number[]                              = []
    const positions: Array<{ x: number; y: number; z: number }> = []

    for (let si = 0; si < count; si++) {
      const ang = (si / count) * Math.PI * 2
      const px  = treeR * Math.cos(ang)
      const pz  = treeR * Math.sin(ang)
      positions.push({ x: px, y: rowY, z: pz })
      indices.push(sphereIdx)
      lightSphereInstances.setColorAt(sphereIdx, new THREE.Color(colorHex))
      sphereIdx++
    }
    lightRows.push({ y: rowY, colorHex, sphereIndices: indices, spherePositions: positions, activated: false })
  }

  lightSphereInstances.instanceMatrix.needsUpdate = true
  lightSphereInstances.instanceColor!.needsUpdate  = true
  treeRoot.add(lightSphereInstances)

  // ── 4 recycled PointLights ────────────────────────────────────────────────
  const pointLights: THREE.PointLight[] = []
  for (let i = 0; i < 4; i++) {
    const pl = new THREE.PointLight(0xFFFFFF, 0, 2)
    treeRoot.add(pl)
    pointLights.push(pl)
  }
  let nextLightSlot = 0

  // ── Ornaments ─────────────────────────────────────────────────────────────
  const ornamentColors = [0xC81D3A, 0xFFD36E, 0x37C8F5, 0x0F7B5A]
  const ornamentPositions = [
    [-0.4, -1.3,  0.3],
    [ 0.3, -0.9, -0.3],
    [-0.2, -0.4,  0.4],
    [ 0.3,  0.0, -0.2],
    [ 0.0,  0.3,  0.3],  // index 4 — displayName texture
    [-0.3,  0.1, -0.4],
    [ 0.2, -0.6,  0.4],
    [-0.1, -1.0, -0.4],
  ]

  const ornamentGeo  = new THREE.SphereGeometry(0.1, 10, 10)
  const ornamentMeshes: THREE.Mesh[]               = []
  const ornamentMats:   THREE.MeshStandardMaterial[] = []
  let   nameTexture:   THREE.CanvasTexture | null   = null

  for (let oi = 0; oi < 8; oi++) {
    const colorHex = ornamentColors[oi % 4]!
    const pos      = ornamentPositions[oi]!

    let mat: THREE.MeshStandardMaterial

    if (oi === 4) {
      // Build CanvasTexture with displayName
      try {
        const oc    = new OffscreenCanvas(128, 128)
        const ctx2d = oc.getContext('2d')
        if (ctx2d) {
          ctx2d.fillStyle = '#C81D3A'
          ctx2d.fillRect(0, 0, 128, 128)
          ctx2d.fillStyle = '#FFFFFF'
          ctx2d.font      = '24px Fraunces, serif'
          ctx2d.textAlign     = 'center'
          ctx2d.textBaseline  = 'middle'
          ctx2d.fillText(displayName, 64, 64)
        }
        nameTexture = new THREE.CanvasTexture(oc as unknown as HTMLCanvasElement)
        mat = new THREE.MeshStandardMaterial({
          map: nameTexture,
          roughness: 0.3,
          metalness: 0.4,
        })
      } catch {
        mat = new THREE.MeshStandardMaterial({
          color: colorHex,
          roughness: 0.3,
          metalness: 0.4,
        })
      }
    } else {
      mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.3,
        metalness: 0.4,
        emissive: new THREE.Color(colorHex),
        emissiveIntensity: 0.1,
      })
    }

    const mesh = new THREE.Mesh(ornamentGeo, mat)
    mesh.position.set(pos[0]!, pos[1]!, pos[2]!)
    mesh.scale.set(0, 0, 0)
    mesh.visible = false
    treeRoot.add(mesh)
    ornamentMeshes.push(mesh)
    ornamentMats.push(mat)
  }

  // ── Wrapped gifts ─────────────────────────────────────────────────────────
  const giftPositions = [
    { x: -0.5, y: -2.1, z: 0 },
    { x:  0.0, y: -2.1, z: 0 },
    { x:  0.5, y: -2.1, z: 0 },
  ]
  const giftColorHexes = [0xC81D3A, 0x37C8F5, 0x0F7B5A]
  const giftGeo  = new THREE.BoxGeometry(0.4, 0.3, 0.3)
  const giftMeshes: THREE.Mesh[]               = []
  const giftMats:   THREE.MeshStandardMaterial[] = []

  for (let gi = 0; gi < 3; gi++) {
    const gpos = giftPositions[gi]!
    const mat  = new THREE.MeshStandardMaterial({
      color: giftColorHexes[gi]!,
      roughness: 0.7,
    })
    const mesh = new THREE.Mesh(giftGeo, mat)
    mesh.position.set(gpos.x, gpos.y, gpos.z)
    mesh.scale.set(0, 0, 0)
    mesh.visible = false
    treeRoot.add(mesh)
    giftMeshes.push(mesh)
    giftMats.push(mat)
  }

  // ── Gold star + flash ─────────────────────────────────────────────────────
  const starGeo = new THREE.SphereGeometry(0.08, 8, 8)
  const starMat = new THREE.MeshBasicMaterial({ color: 0xFFD36E })
  const starMesh = new THREE.Mesh(starGeo, starMat)
  starMesh.position.set(0, 3, 0)
  starMesh.visible = false
  treeRoot.add(starMesh)

  const flashGeo = new THREE.CircleGeometry(0.3, 16)
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xFFD36E,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  })
  const flashMesh = new THREE.Mesh(flashGeo, flashMat)
  flashMesh.position.set(0, 1.5, 0)
  flashMesh.visible = false
  treeRoot.add(flashMesh)

  const topStarLight = new THREE.PointLight(0xFFD36E, 0, 5)
  topStarLight.position.set(0, 1.5, 0)
  treeRoot.add(topStarLight)

  // ── Falling snow ──────────────────────────────────────────────────────────
  const SNOW_COUNT   = 200
  const snowPositions = new Float32Array(SNOW_COUNT * 3)
  for (let si = 0; si < SNOW_COUNT; si++) {
    snowPositions[si * 3]     = (Math.random() - 0.5) * 6
    snowPositions[si * 3 + 1] = (Math.random() - 0.5) * 6
    snowPositions[si * 3 + 2] = -(1 + Math.random() * 2)
  }
  const snowPosAttr = new THREE.BufferAttribute(snowPositions, 3)
  snowPosAttr.setUsage(THREE.DynamicDrawUsage)
  const snowGeo = new THREE.BufferGeometry()
  snowGeo.setAttribute('position', snowPosAttr)
  const snowMat = new THREE.PointsMaterial({
    color: 0xFFFFFF,
    size: 0.04,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  })
  const snowPoints = new THREE.Points(snowGeo, snowMat)
  treeRoot.add(snowPoints)

  // ── State ─────────────────────────────────────────────────────────────────
  let prevElapsed  = 0
  let starLanded   = false

  // ── tick ──────────────────────────────────────────────────────────────────
  function tick(sceneElapsed: number): void {
    const dt = sceneElapsed - prevElapsed
    prevElapsed = sceneElapsed

    // ── Camera: gentle pull-back over first 5s ──────────────────────────────
    if (sceneElapsed < 5) {
      camera.position.z += (6 - camera.position.z) * 0.015
      camera.lookAt(0, 0, 0)
    }

    // ── Cone layers grow (3–10s) ────────────────────────────────────────────
    for (let li = 0; li < 5; li++) {
      const startAt = 3 + li * 1.2
      if (sceneElapsed >= startAt) {
        const t  = Math.min((sceneElapsed - startAt) / 1.0, 1)
        const sc = springBounce(t)
        coneMeshes[li]!.scale.setScalar(sc)
      }
    }

    // ── Garland fades in (4–6s) ─────────────────────────────────────────────
    if (sceneElapsed >= 4 && sceneElapsed < 6) {
      garlandMat.opacity = Math.min((sceneElapsed - 4) / 2, 1)
    } else if (sceneElapsed >= 6) {
      garlandMat.opacity = 1
    }

    // ── Light rows (5–10s) ───────────────────────────────────────────────────
    let colorNeedsUpdate = false
    for (let ri = 0; ri < LIGHT_ROWS; ri++) {
      const row = lightRows[ri]!
      const rowOnAt = 5 + ri * 0.4

      if (!row.activated && sceneElapsed >= rowOnAt) {
        row.activated = true
        onLightSwitch()

        // Show sphere instances for this row
        for (let k = 0; k < row.sphereIndices.length; k++) {
          const idx = row.sphereIndices[k]!
          const p   = row.spherePositions[k]!
          dummy.position.set(p.x, p.y, p.z)
          dummy.scale.set(1, 1, 1)
          dummy.updateMatrix()
          lightSphereInstances.setMatrixAt(idx, dummy.matrix)
        }
        lightSphereInstances.instanceMatrix.needsUpdate = true

        // Assign a recycled PointLight to this row
        const pl = pointLights[nextLightSlot % 4]!
        pl.color.setHex(row.colorHex)
        pl.intensity = 0.8
        pl.position.set(0, row.y, 0)
        nextLightSlot++
      }

      if (row.activated) {
        const brightness = 0.7 + 0.3 * Math.sin(sceneElapsed * (5 + ri * 0.3))
        const col = new THREE.Color(row.colorHex)
        col.multiplyScalar(brightness)
        for (const idx of row.sphereIndices) {
          lightSphereInstances.setColorAt(idx, col)
        }
        colorNeedsUpdate = true
      }
    }
    if (colorNeedsUpdate) {
      lightSphereInstances.instanceColor!.needsUpdate = true
    }

    // ── Ornaments spring in (9–12s) ──────────────────────────────────────────
    for (let oi = 0; oi < 8; oi++) {
      const startAt = 9 + oi * 0.4
      if (sceneElapsed >= startAt) {
        const t  = Math.min((sceneElapsed - startAt) / 2, 1)
        const sc = springBounce(t)
        const om = ornamentMeshes[oi]!
        if (!om.visible) om.visible = true
        om.scale.setScalar(sc)
      }
    }

    // ── Gifts spring in (10–12s) ─────────────────────────────────────────────
    if (sceneElapsed >= 10) {
      for (let gi = 0; gi < 3; gi++) {
        const t  = Math.min((sceneElapsed - 10) / 2, 1)
        const sc = springBounce(t)
        const gm = giftMeshes[gi]!
        if (!gm.visible && t > 0) gm.visible = true
        gm.scale.setScalar(sc)
      }
    }

    // ── Gold star falls (12–14s) ──────────────────────────────────────────────
    if (sceneElapsed >= 12) {
      if (!starMesh.visible) starMesh.visible = true
      const fallT = Math.min((sceneElapsed - 12) / 2, 1)
      starMesh.position.set(0, 3 - fallT * 1.5, 0)
      // Gentle rotation
      starMesh.rotation.y = sceneElapsed * 2

      if (fallT >= 1 && !starLanded) {
        starLanded = true
        onTopStarLand()
        topStarLight.intensity = 2
        flashMesh.visible = true
      }
    }

    // ── Star landing flash (after landing) ───────────────────────────────────
    if (starLanded) {
      const landingTime  = 14  // 12 + 2
      const flashElapsed = sceneElapsed - landingTime
      if (flashElapsed >= 0 && flashElapsed < 0.5) {
        flashMesh.visible = true
        const flashT = flashElapsed / 0.5
        flashMesh.scale.setScalar(flashT * 3)
        flashMat.opacity = 1 - flashT
      } else if (flashElapsed >= 0.5) {
        flashMesh.visible = false
      }
    }

    // ── Falling snow ──────────────────────────────────────────────────────────
    for (let si = 0; si < SNOW_COUNT; si++) {
      snowPositions[si * 3 + 1] -= 0.3 * dt
      if (snowPositions[si * 3 + 1] < -3) {
        snowPositions[si * 3 + 1] = 3
      }
    }
    snowPosAttr.needsUpdate = true
  }

  // ── setScale ──────────────────────────────────────────────────────────────
  function setScale(s: number): void {
    treeRoot.scale.setScalar(s)
  }

  // ── dispose ───────────────────────────────────────────────────────────────
  function dispose(): void {
    treeRoot.remove(ambientLight)
    treeRoot.remove(keyLight)

    treeRoot.remove(trunkMesh)
    trunkGeo.dispose()
    trunkMat.dispose()

    for (let li = 0; li < 5; li++) {
      const cm = coneMeshes[li]!
      cm.remove(needleInstances[li]!)
      treeRoot.remove(cm)
      coneGeos[li]!.dispose()
      coneMats[li]!.dispose()
      needleInstances[li]!.dispose()
    }
    needleGeo.dispose()
    needleMat.dispose()

    treeRoot.remove(garlandMesh)
    garlandGeo.dispose()
    garlandMat.dispose()

    treeRoot.remove(lightSphereInstances)
    lightSphereGeo.dispose()
    lightSphereMat.dispose()
    lightSphereInstances.dispose()

    for (const pl of pointLights) {
      treeRoot.remove(pl)
    }

    for (let oi = 0; oi < 8; oi++) {
      treeRoot.remove(ornamentMeshes[oi]!)
      ornamentMats[oi]!.dispose()
    }
    ornamentGeo.dispose()
    if (nameTexture) nameTexture.dispose()

    for (let gi = 0; gi < 3; gi++) {
      treeRoot.remove(giftMeshes[gi]!)
      giftMats[gi]!.dispose()
    }
    giftGeo.dispose()

    treeRoot.remove(starMesh)
    starGeo.dispose()
    starMat.dispose()

    treeRoot.remove(flashMesh)
    flashGeo.dispose()
    flashMat.dispose()

    treeRoot.remove(topStarLight)

    treeRoot.remove(snowPoints)
    snowGeo.dispose()
    snowMat.dispose()

    scene.remove(treeRoot)
  }

  return { tick, setScale, dispose }
}
