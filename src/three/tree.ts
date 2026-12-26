import * as THREE from 'three'

// ---------------------------------------------------------------------------
// Scene 5 — Christmas Tree (letter-instancing style)
//
// A conical tree built from thousands of tiny glowing monospace letters
// spelling "MERRY CHRISTMAS", with garland, colored lights, ornaments,
// and a gold star on top.
// ---------------------------------------------------------------------------

export interface TreeHandle {
  tick(sceneElapsed: number): void
  setScale(s: number): void
  dispose(): void
}

// ---------------------------------------------------------------------------
// Atlas (same technique as bouquet)
// ---------------------------------------------------------------------------

const ATLAS_COLS  = 6
const ATLAS_ROWS  = 5
const GLYPH_PX    = 32
const ATLAS_W     = ATLAS_COLS * GLYPH_PX   // 192
const ATLAS_H     = ATLAS_ROWS * GLYPH_PX   // 160
const ATLAS_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ01234'

function buildTreeAtlas(): THREE.CanvasTexture {
  const c   = document.createElement('canvas')
  c.width   = ATLAS_W
  c.height  = ATLAS_H
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, ATLAS_W, ATLAS_H)
  ctx.fillStyle    = '#fff'
  ctx.font         = `bold ${Math.round(GLYPH_PX * 0.78)}px 'Courier New', monospace`
  ctx.textAlign    = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < ATLAS_COLS * ATLAS_ROWS; i++) {
    const ch = ATLAS_CHARS[i]
    if (!ch) break
    ctx.fillText(
      ch,
      (i % ATLAS_COLS) * GLYPH_PX + GLYPH_PX / 2,
      Math.floor(i / ATLAS_COLS) * GLYPH_PX + GLYPH_PX / 2,
    )
  }
  return new THREE.CanvasTexture(c)
}

function treeCharToGlyph(ch: string): [number, number] {
  let idx = ATLAS_CHARS.indexOf(ch.toUpperCase())
  if (idx < 0) idx = 0
  const col = idx % ATLAS_COLS
  const row = Math.floor(idx / ATLAS_COLS)
  return [col / ATLAS_COLS, (ATLAS_ROWS - 1 - row) / ATLAS_ROWS]
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

const VERT = /* glsl */`
#include <instanced_pars_vertex>
attribute vec2 aUVOffset;
attribute vec3 aLetterColor;
varying vec2  vUv;
varying vec3  vCol;

void main() {
  vCol = aLetterColor;
  vUv  = uv / vec2(${ATLAS_COLS}.0, ${ATLAS_ROWS}.0) + aUVOffset;

  vec3 p = position;
#ifdef USE_INSTANCING
  p = (instanceMatrix * vec4(p, 1.0)).xyz;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`

const FRAG = /* glsl */`
uniform sampler2D uAtlas;
uniform float     uBrightness;
uniform float     uAlpha;
varying vec2  vUv;
varying vec3  vCol;

void main() {
  float a = texture2D(uAtlas, vUv).r;
  if (a < 0.07) discard;
  gl_FragColor = vec4(vCol * uBrightness, a * 0.92 * uAlpha);
}
`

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

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x))
}

function makeGlowSprite(hex: string, radius: number): THREE.Sprite {
  const sz  = 128
  const c   = document.createElement('canvas')
  c.width   = sz
  c.height  = sz
  const ctx = c.getContext('2d')!
  const col = new THREE.Color(hex)
  const r   = Math.round(col.r * 255)
  const g   = Math.round(col.g * 255)
  const b   = Math.round(col.b * 255)
  const grd = ctx.createRadialGradient(sz / 2, sz / 2, 0, sz / 2, sz / 2, sz / 2)
  grd.addColorStop(0,   `rgba(${r},${g},${b},0.9)`)
  grd.addColorStop(0.4, `rgba(${r},${g},${b},0.3)`)
  grd.addColorStop(1,   `rgba(${r},${g},${b},0)`)
  ctx.fillStyle = grd
  ctx.fillRect(0, 0, sz, sz)
  const tex = new THREE.CanvasTexture(c)
  const mat = new THREE.SpriteMaterial({
    map:         tex,
    transparent: true,
    depthWrite:  false,
    blending:    THREE.AdditiveBlending,
  })
  const sp = new THREE.Sprite(mat)
  sp.scale.set(radius, radius, 1)
  return sp
}

function makeStarSprite(): THREE.Sprite {
  const c   = document.createElement('canvas')
  c.width   = 128
  c.height  = 128
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 128, 128)
  ctx.fillStyle   = '#FFD700'
  ctx.shadowColor = '#FFF5A0'
  ctx.shadowBlur  = 24
  ctx.beginPath()
  for (let i = 0; i < 5; i++) {
    const outerA = (i * 4 * Math.PI / 5) - Math.PI / 2
    const innerA = outerA + Math.PI / 5
    if (i === 0) ctx.moveTo(64 + 50 * Math.cos(outerA), 64 + 50 * Math.sin(outerA))
    else         ctx.lineTo(64 + 50 * Math.cos(outerA), 64 + 50 * Math.sin(outerA))
    ctx.lineTo(64 + 22 * Math.cos(innerA), 64 + 22 * Math.sin(innerA))
  }
  ctx.closePath()
  ctx.fill()
  const tex = new THREE.CanvasTexture(c)
  const mat = new THREE.SpriteMaterial({
    map:         tex,
    transparent: true,
    depthWrite:  false,
    blending:    THREE.AdditiveBlending,
  })
  const sp = new THREE.Sprite(mat)
  sp.scale.set(1.2, 1.2, 1)
  return sp
}

// ---------------------------------------------------------------------------
// Tree geometry constants
// ---------------------------------------------------------------------------

const TREE_H  = 5.5   // height from base to apex
const TREE_R  = 2.0   // base radius
const TREE_Y0 = -0.5  // y at tree base

// Cone outward-normal components (radial, vertical)
const CONE_L  = Math.sqrt(TREE_R * TREE_R + TREE_H * TREE_H)
const CONE_NR = TREE_H / CONE_L   // radial component of outward normal
const CONE_NY = TREE_R / CONE_L   // vertical component of outward normal

// Letter text
const TREE_TEXT = 'MERRYCHRISTMAS'

// Tier definitions: angCount = letters around ring, rowCount = rows per tier
const IS_PHONE = typeof window !== 'undefined' && window.innerWidth < 600

type TierDef = { angCount: number; rowCount: number }

const TIER_DEFS: TierDef[] = IS_PHONE ? [
  { angCount:  8, rowCount: 2 },
  { angCount:  7, rowCount: 2 },
  { angCount:  6, rowCount: 1 },
  { angCount:  5, rowCount: 1 },
  { angCount:  4, rowCount: 1 },
  { angCount:  3, rowCount: 1 },
  { angCount:  2, rowCount: 1 },
] : [
  { angCount: 16, rowCount: 5 },
  { angCount: 14, rowCount: 4 },
  { angCount: 12, rowCount: 4 },
  { angCount: 10, rowCount: 3 },
  { angCount:  8, rowCount: 3 },
  { angCount:  6, rowCount: 2 },
  { angCount:  4, rowCount: 2 },
]

function totalTreeLetterCount(): number {
  return TIER_DEFS.reduce((s, t) => s + t.angCount * t.rowCount, 0)
}

// ---------------------------------------------------------------------------
// createTree
// ---------------------------------------------------------------------------

export function createTree(
  scene:         THREE.Scene,
  camera:        THREE.PerspectiveCamera,
  displayName:   string,
  _birthday:     string,
  onLightSwitch: () => void,
  onTopStarLand: () => void,
): TreeHandle {
  void displayName  // incorporated via TREE_TEXT; kept for interface

  const treeRoot = new THREE.Group()
  scene.add(treeRoot)

  // ── Atlas + letter instances ───────────────────────────────────────────────
  const atlas  = buildTreeAtlas()
  const count  = totalTreeLetterCount()
  const ZFwd   = new THREE.Vector3(0, 0, 1)
  const dummy  = new THREE.Object3D()

  const uvOffsets  = new Float32Array(count * 2)
  const colors     = new Float32Array(count * 3)
  const matrices   = new Float32Array(count * 16)

  const C_DEEP   = new THREE.Color('#2D7A4A')
  const C_BRIGHT = new THREE.Color('#5EC97E')
  const tmpCol   = new THREE.Color()
  let   letterCursor = 0
  let   idx          = 0

  for (let ti = 0; ti < 7; ti++) {
    const def    = TIER_DEFS[ti]!
    const tFrac  = ti / 6                              // 0=bottom, 1=top
    const yBase  = TREE_Y0 + tFrac * TREE_H
    const tierH  = TREE_H / 7

    for (let ri = 0; ri < def.rowCount; ri++) {
      const rowFrac = (ri + 0.5) / def.rowCount
      const y       = yBase + rowFrac * tierH
      const yNorm   = clamp01((y - TREE_Y0) / TREE_H)   // 0=base, 1=apex
      const r       = TREE_R * (1 - yNorm)

      for (let ai = 0; ai < def.angCount; ai++) {
        const theta = (ai / def.angCount) * Math.PI * 2
        const px = r * Math.cos(theta)
        const pz = r * Math.sin(theta)

        // Outward cone normal
        const nx = CONE_NR * Math.cos(theta)
        const ny = CONE_NY
        const nz = CONE_NR * Math.sin(theta)
        const normal = new THREE.Vector3(nx, ny, nz).normalize()

        dummy.position.set(px, y, pz)
        dummy.quaternion.setFromUnitVectors(ZFwd, normal)
        dummy.scale.setScalar(1)
        dummy.updateMatrix()
        dummy.matrix.toArray(matrices, idx * 16)

        const ch       = TREE_TEXT[letterCursor % TREE_TEXT.length]!
        const [uo, vo] = treeCharToGlyph(ch)
        uvOffsets[idx * 2]     = uo
        uvOffsets[idx * 2 + 1] = vo
        letterCursor++

        const heightVar = yNorm + (Math.sin(theta * 7 + ti) * 0.1)
        tmpCol.lerpColors(C_DEEP, C_BRIGHT, clamp01(heightVar))
        colors[idx * 3]     = tmpCol.r
        colors[idx * 3 + 1] = tmpCol.g
        colors[idx * 3 + 2] = tmpCol.b

        idx++
      }
    }
  }

  const baseGeo = new THREE.PlaneGeometry(0.09, 0.11)
  baseGeo.setAttribute('aUVOffset',    new THREE.InstancedBufferAttribute(uvOffsets, 2))
  baseGeo.setAttribute('aLetterColor', new THREE.InstancedBufferAttribute(colors, 3))

  const brightnessUni = { value: 1.0 }
  const alphaUni      = { value: 0.0 }
  const material = new THREE.ShaderMaterial({
    uniforms:       { uAtlas: { value: atlas }, uBrightness: brightnessUni, uAlpha: alphaUni },
    vertexShader:   VERT,
    fragmentShader: FRAG,
    transparent:    true,
    depthWrite:     true,
    alphaTest:      0.04,
    side:           THREE.DoubleSide,
  })

  const letterMesh = new THREE.InstancedMesh(baseGeo, material, count)
  letterMesh.frustumCulled = false
  letterMesh.renderOrder   = 2

  const im = new THREE.Matrix4()
  for (let i = 0; i < count; i++) {
    im.fromArray(matrices, i * 16)
    letterMesh.setMatrixAt(i, im)
  }
  letterMesh.instanceMatrix.needsUpdate = true
  treeRoot.add(letterMesh)

  // ── Trunk ──────────────────────────────────────────────────────────────────
  const trunkGeo  = new THREE.CylinderGeometry(0.1, 0.14, 0.9, 8)
  const trunkMat  = new THREE.MeshBasicMaterial({ color: 0x3D1C02 })
  const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat)
  trunkMesh.position.set(0, TREE_Y0 - 0.45, 0)
  treeRoot.add(trunkMesh)

  // ── Garland ────────────────────────────────────────────────────────────────
  const garlandPts: THREE.Vector3[] = []
  for (let i = 0; i < 120; i++) {
    const t      = i / 119
    const angle  = t * Math.PI * 2 * 4
    const y      = TREE_Y0 + t * TREE_H * 0.95
    const yNorm  = (y - TREE_Y0) / TREE_H
    const radius = TREE_R * (1 - yNorm) * 0.85
    garlandPts.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius))
  }
  const garlandCurve = new THREE.CatmullRomCurve3(garlandPts)
  const garlandGeo   = new THREE.TubeGeometry(garlandCurve, 200, 0.03, 6, false)
  const garlandMat   = new THREE.MeshBasicMaterial({ color: 0xFFD700, transparent: true, opacity: 0 })
  const garlandMesh  = new THREE.Mesh(garlandGeo, garlandMat)
  treeRoot.add(garlandMesh)

  // ── Tree lights (Points with per-vertex color) ─────────────────────────────
  const LIGHT_COUNT = IS_PHONE ? 100 : 300
  const lPositions  = new Float32Array(LIGHT_COUNT * 3)
  const lColors     = new Float32Array(LIGHT_COUNT * 3)
  const palette: [number, number, number][] = [
    [1, 0.95, 0.7],
    [1, 0.8,  0.1],
    [1, 0.2,  0.1],
    [0.1, 0.4, 1],
    [0.1, 0.9, 0.2],
    [1, 0.4,  0.8],
  ]
  for (let i = 0; i < LIGHT_COUNT; i++) {
    const y     = TREE_Y0 + Math.random() * TREE_H * 0.95
    const yNorm = (y - TREE_Y0) / TREE_H
    const r     = TREE_R * (1 - yNorm) * (0.3 + Math.random() * 0.65)
    const theta = Math.random() * Math.PI * 2
    lPositions[i * 3]     = r * Math.cos(theta)
    lPositions[i * 3 + 1] = y
    lPositions[i * 3 + 2] = r * Math.sin(theta)
    const p = palette[i % palette.length]!
    lColors[i * 3]     = p[0]
    lColors[i * 3 + 1] = p[1]
    lColors[i * 3 + 2] = p[2]
  }
  const lightGeo = new THREE.BufferGeometry()
  lightGeo.setAttribute('position', new THREE.BufferAttribute(lPositions, 3))
  lightGeo.setAttribute('color',    new THREE.BufferAttribute(lColors, 3))
  const lightMat    = new THREE.PointsMaterial({
    size: 0.08, vertexColors: true, sizeAttenuation: true,
    transparent: true, opacity: 0, depthWrite: false,
  })
  const lightPoints = new THREE.Points(lightGeo, lightMat)
  treeRoot.add(lightPoints)

  // ── Ornaments ──────────────────────────────────────────────────────────────
  const ORN_COUNT   = IS_PHONE ? 10 : 20
  const ornGeo      = new THREE.SphereGeometry(0.08, 8, 6)
  const ornPalette  = [0xCC2222, 0xFFD700, 0x1144CC, 0xCCCCCC, 0xCC8800]
  const ornMeshes:  THREE.Mesh[]             = []
  const ornMats:    THREE.MeshBasicMaterial[] = []
  const ornGlows:   THREE.Sprite[]           = []

  for (let oi = 0; oi < ORN_COUNT; oi++) {
    const colorHex = ornPalette[oi % ornPalette.length]!
    const oFrac    = (oi + 0.5) / ORN_COUNT
    const y        = TREE_Y0 + oFrac * TREE_H * 0.85
    const yNorm    = (y - TREE_Y0) / TREE_H
    const r        = TREE_R * (1 - yNorm) * (0.4 + (oi % 3) * 0.15)
    const theta    = (oi / ORN_COUNT) * Math.PI * 2 + (oi % 2 === 0 ? 0.4 : -0.4)

    const mat  = new THREE.MeshBasicMaterial({ color: colorHex })
    const mesh = new THREE.Mesh(ornGeo, mat)
    mesh.position.set(r * Math.cos(theta), y, r * Math.sin(theta))
    mesh.scale.setScalar(0)
    mesh.visible = false
    treeRoot.add(mesh)
    ornMeshes.push(mesh)
    ornMats.push(mat)

    const col  = new THREE.Color(colorHex)
    const glow = makeGlowSprite('#' + col.getHexString(), 0.5)
    glow.position.copy(mesh.position)
    glow.visible = false
    treeRoot.add(glow)
    ornGlows.push(glow)
  }

  // ── Spotlights ─────────────────────────────────────────────────────────────
  const spotLight = new THREE.SpotLight(0x1A5C2A, 0, 20, Math.PI / 6)
  spotLight.position.set(2, TREE_Y0 + TREE_H + 3, 4)
  spotLight.target.position.set(0, TREE_Y0 + TREE_H / 2, 0)
  treeRoot.add(spotLight)
  treeRoot.add(spotLight.target)

  const topLight = new THREE.PointLight(0xFFD700, 0, 8)
  topLight.position.set(0, TREE_Y0 + TREE_H + 0.3, 0)
  treeRoot.add(topLight)

  // ── Star on top ────────────────────────────────────────────────────────────
  const starSprite = makeStarSprite()
  const starTopY   = TREE_Y0 + TREE_H + 0.6
  starSprite.position.set(0, starTopY + 2.0, 0)   // start above, descends in tick
  starSprite.visible = false
  treeRoot.add(starSprite)

  const starGlow = makeGlowSprite('#FFD700', 2.0)
  starGlow.position.copy(starSprite.position)
  starGlow.visible = false
  treeRoot.add(starGlow)

  // ── State ──────────────────────────────────────────────────────────────────
  let lightsRevealCount = 0
  const LIGHT_EVENTS    = 7
  let   starLanded      = false

  // ── tick ───────────────────────────────────────────────────────────────────
  function tick(sceneElapsed: number): void {
    // Camera pull-back
    if (sceneElapsed < 5) {
      camera.position.z += (6 - camera.position.z) * 0.015
      camera.lookAt(0, 0, 0)
    }

    // 0–3s: tree letters fade in
    if (sceneElapsed < 3) {
      alphaUni.value      = clamp01(sceneElapsed / 3)
      brightnessUni.value = 0.5 + 0.5 * alphaUni.value
      spotLight.intensity = alphaUni.value * 2.0
    } else {
      alphaUni.value      = 1.0
      brightnessUni.value = 0.9 + 0.1 * Math.sin(sceneElapsed * 1.3)
      spotLight.intensity = 2.0
    }

    // 3–6s: garland fades in
    garlandMat.opacity = clamp01((sceneElapsed - 3) / 3)

    // 5–10s: lights appear, fire onLightSwitch per tier
    if (sceneElapsed >= 5) {
      const lightT       = clamp01((sceneElapsed - 5) / 5)
      lightMat.opacity   = lightT
      const tiersRevealed = Math.floor(lightT * LIGHT_EVENTS)
      while (lightsRevealCount < tiersRevealed) {
        onLightSwitch()
        lightsRevealCount++
      }
    }

    // 9–12s: ornaments spring in
    for (let oi = 0; oi < ORN_COUNT; oi++) {
      const startAt = 9 + oi * (3.0 / ORN_COUNT)
      if (sceneElapsed >= startAt) {
        const t  = clamp01((sceneElapsed - startAt) / 1.5)
        const sc = springBounce(t)
        ornMeshes[oi]!.visible = true
        ornMeshes[oi]!.scale.setScalar(sc)
        ornGlows[oi]!.visible  = sc > 0.05
      }
    }

    // 12–14s: star descends and lands
    if (sceneElapsed >= 12) {
      const fallT = clamp01((sceneElapsed - 12) / 2)
      const startY = TREE_Y0 + TREE_H + 2.6
      const landY  = starTopY
      const curY   = startY + (landY - startY) * fallT
      const sc     = springBounce(fallT)

      starSprite.visible     = true
      starGlow.visible       = true
      starSprite.position.y  = curY
      starGlow.position.y    = curY
      starSprite.scale.setScalar(sc * 1.2)
      starGlow.scale.setScalar(sc * 2.0)
      topLight.intensity     = sc * 3.0

      if (fallT >= 1 && !starLanded) {
        starLanded = true
        onTopStarLand()
      }
    }

    // After landing: twinkle
    if (starLanded) {
      const tw = 0.85 + 0.15 * Math.sin(sceneElapsed * 4.2)
      topLight.intensity = 3.0 * tw
      starSprite.scale.setScalar(1.2 * tw)
      starGlow.scale.setScalar(2.0 * (0.7 + 0.3 * Math.sin(sceneElapsed * 2.1)))
    }
  }

  // ── setScale ───────────────────────────────────────────────────────────────
  function setScale(s: number): void {
    treeRoot.scale.setScalar(s)
  }

  // ── dispose ────────────────────────────────────────────────────────────────
  function dispose(): void {
    scene.remove(treeRoot)

    baseGeo.dispose()
    material.dispose()
    atlas.dispose()

    trunkGeo.dispose()
    trunkMat.dispose()

    garlandGeo.dispose()
    garlandMat.dispose()

    lightGeo.dispose()
    lightMat.dispose()

    ornGeo.dispose()
    for (let oi = 0; oi < ORN_COUNT; oi++) {
      ornMats[oi]!.dispose()
      ;(ornGlows[oi]!.material as THREE.SpriteMaterial).map?.dispose()
      ornGlows[oi]!.material.dispose()
    }

    ;(starSprite.material as THREE.SpriteMaterial).map?.dispose()
    starSprite.material.dispose()
    ;(starGlow.material as THREE.SpriteMaterial).map?.dispose()
    starGlow.material.dispose()
  }

  return { tick, setScale, dispose }
}
