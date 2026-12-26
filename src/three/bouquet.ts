import * as THREE from 'three'

// ---------------------------------------------------------------------------
// Scene 4 — Single Rose (letter-bouquet technique)
//
// A rose built from thousands of tiny glowing monospace letters that spell
// the guest's name, curved across parametric petal surfaces.
// ---------------------------------------------------------------------------

export interface BouquetHandle {
  tick(elapsed: number): void
  startWindSpiral(): void  // noop for now; called by TREE scene for transition
  dispose(): void
}

// ---------------------------------------------------------------------------
// Atlas
// ---------------------------------------------------------------------------

const ATLAS_COLS  = 6
const ATLAS_ROWS  = 5
const GLYPH_PX    = 32
const ATLAS_W     = ATLAS_COLS * GLYPH_PX   // 192
const ATLAS_H     = ATLAS_ROWS * GLYPH_PX   // 160
const ATLAS_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ01234'  // 31 chars → first 30

function buildAtlas(): THREE.CanvasTexture {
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
  const tex = new THREE.CanvasTexture(c)
  // flipY = true (default): canvas row 0 → WebGL top → UV v near 1
  // charToGlyph accounts for this flip
  return tex
}

// Returns [uvOffsetX, uvOffsetY] for glyphShader: vUv = uv/vec2(COLS,ROWS) + offset
function charToGlyph(ch: string): [number, number] {
  let idx = ATLAS_CHARS.indexOf(ch.toUpperCase())
  if (idx < 0) {
    idx = ATLAS_CHARS.indexOf((ch.charCodeAt(0) >= 65 ? ch.toUpperCase() : 'A'))
  }
  if (idx < 0) idx = 0
  const col = idx % ATLAS_COLS
  const row = Math.floor(idx / ATLAS_COLS)
  // With flipY=true: glyph at canvas row `row` occupies UV v in
  // [(ROWS-1-row)/ROWS, (ROWS-row)/ROWS]
  // The plane's uv goes 0→1, so uvOffset.y = (ROWS-1-row)/ROWS gives bottom of glyph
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
varying vec2  vUv;
varying vec3  vCol;

void main() {
  float a = texture2D(uAtlas, vUv).r;
  if (a < 0.07) discard;
  gl_FragColor = vec4(vCol * uBrightness, a * 0.92);
}
`

// ---------------------------------------------------------------------------
// Colors
// ---------------------------------------------------------------------------

const C_HEART   = new THREE.Color('#FF2E78')
const C_MID     = new THREE.Color('#FF8AB8')
const C_EDGE    = new THREE.Color('#FFD6E7')
const C_BACKING = new THREE.Color('#180008')

// ---------------------------------------------------------------------------
// Petal surface math
// ---------------------------------------------------------------------------

interface PParams {
  length:     number
  width:      number
  curl:       number
  tiltAngle:  number  // radians from vertical (0 = upright, PI/2 = horizontal)
}

// Returns a point on the petal surface in LOCAL petal space.
// u = 0 (base/center) → 1 (tip/edge)
// v = -1 (left) → +1 (right)
// The petal is hinged at origin, extends in a direction combining +Y (up) and +Z (radially out).
function petalPt(u: number, v: number, p: PParams): THREE.Vector3 {
  const w   = Math.sin(u * Math.PI * 0.9) * p.width  // narrow at base + tip
  const x   = v * w * 0.5

  const r    = u * p.length
  const sinT = Math.sin(p.tiltAngle)
  const cosT = Math.cos(p.tiltAngle)

  const baseY = r * cosT
  const baseZ = r * sinT

  // Cup: edges curve upward more
  const cup  = Math.pow(Math.abs(v), 1.8) * p.curl * 0.4 * Math.min(u * 2, 1)
  // Tip: slight forward fold
  const fold = -Math.pow(u, 2.5) * p.curl * 0.12

  return new THREE.Vector3(x, baseY + cup + fold, baseZ)
}

// Rotate a vector around the Y axis
function rotY(v: THREE.Vector3, a: number): THREE.Vector3 {
  const ca = Math.cos(a), sa = Math.sin(a)
  return new THREE.Vector3(ca * v.x - sa * v.z, v.y, sa * v.x + ca * v.z)
}

// ---------------------------------------------------------------------------
// Layer definitions (innermost first)
// ---------------------------------------------------------------------------

interface LayerDef {
  n:          number  // petal count
  off:        number  // angular offset for staggering
  p:          PParams
}

const LAYERS: LayerDef[] = [
  { n: 3, off: 0,              p: { length: 0.28, width: 0.18, curl: 0.4, tiltAngle: 0.14 } },
  { n: 5, off: Math.PI / 5,   p: { length: 0.46, width: 0.32, curl: 0.5, tiltAngle: 0.37 } },
  { n: 5, off: 0,              p: { length: 0.65, width: 0.46, curl: 0.6, tiltAngle: 0.60 } },
  { n: 7, off: Math.PI / 7,   p: { length: 0.85, width: 0.60, curl: 0.7, tiltAngle: 0.82 } },
  { n: 7, off: 0,              p: { length: 1.05, width: 0.75, curl: 0.8, tiltAngle: 1.00 } },
  { n: 8, off: Math.PI / 8,   p: { length: 1.25, width: 0.90, curl: 1.0, tiltAngle: 1.12 } },
]

const GRID_U = 14
const GRID_V = 5

function totalLetterCount(): number {
  return LAYERS.reduce((s, l) => s + l.n * GRID_U * GRID_V, 0)
}

// ---------------------------------------------------------------------------
// Glow sprite helper
// ---------------------------------------------------------------------------

function makeGlow(hex: string, radius: number): THREE.Sprite {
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
    map:      tex,
    transparent: true,
    depthWrite:  false,
    blending:    THREE.AdditiveBlending,
  })
  const sp = new THREE.Sprite(mat)
  sp.scale.set(radius, radius, 1)
  return sp
}

// ---------------------------------------------------------------------------
// createSingleRose
// ---------------------------------------------------------------------------

export function createSingleRose(
  scene:     THREE.Scene,
  _camera:   THREE.Camera,
  guestName: string,
  _cameraZ:  number,
): BouquetHandle {
  const atlas = buildAtlas()
  const name  = guestName.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'ROSE'
  const count = totalLetterCount()

  // Per-instance data arrays
  const uvOffsets  = new Float32Array(count * 2)
  const colors     = new Float32Array(count * 3)
  const matrices   = new Float32Array(count * 16)

  const dummy  = new THREE.Object3D()
  const ZFwd   = new THREE.Vector3(0, 0, 1)
  const tmpA   = new THREE.Vector3()
  const tmpB   = new THREE.Vector3()
  const tmpN   = new THREE.Vector3()

  let idx          = 0
  let letterCursor = 0

  LAYERS.forEach((layer, layerIdx) => {
    // layerT: 0 = innermost, 1 = outermost
    const layerT = layerIdx / (LAYERS.length - 1)

    for (let pi = 0; pi < layer.n; pi++) {
      const angle = (2 * Math.PI * pi / layer.n) + layer.off

      for (let iu = 0; iu < GRID_U; iu++) {
        for (let iv = 0; iv < GRID_V; iv++) {
          const u = (iu + 0.5) / GRID_U
          const v = (iv / (GRID_V - 1)) * 2 - 1

          const lp = petalPt(u, v, layer.p)
          const wp = rotY(lp, angle)

          // Numerical normal (du × dv in local space, then rotate)
          const eps = 0.001
          tmpA.copy(petalPt(u + eps, v, layer.p)).sub(petalPt(u - eps, v, layer.p)).normalize()
          tmpB.copy(petalPt(u, v + eps, layer.p)).sub(petalPt(u, v - eps, layer.p)).normalize()
          tmpN.crossVectors(tmpA, tmpB).normalize()
          const wn = rotY(tmpN, angle).normalize()

          // Quaternion: letter plane normal (0,0,1) → petal surface normal
          dummy.position.copy(wp)
          dummy.quaternion.setFromUnitVectors(ZFwd, wn)
          dummy.scale.setScalar(1)
          dummy.updateMatrix()
          dummy.matrix.toArray(matrices, idx * 16)

          // UV
          const ch         = name[letterCursor % name.length]!
          const [uo, vo]   = charToGlyph(ch)
          uvOffsets[idx * 2]     = uo
          uvOffsets[idx * 2 + 1] = vo
          letterCursor++

          // Color: blend heart→mid→edge
          const baseCol = new THREE.Color()
          baseCol.lerpColors(C_HEART, C_MID, layerT * 0.55 + u * 0.45)
          baseCol.lerp(C_EDGE, Math.abs(v) * 0.38)
          colors[idx * 3]     = baseCol.r
          colors[idx * 3 + 1] = baseCol.g
          colors[idx * 3 + 2] = baseCol.b

          idx++
        }
      }
    }
  })

  // Build geometry — standard PlaneGeometry + per-instance attributes
  const baseGeo = new THREE.PlaneGeometry(0.075, 0.095)
  baseGeo.setAttribute('aUVOffset',    new THREE.InstancedBufferAttribute(uvOffsets, 2))
  baseGeo.setAttribute('aLetterColor', new THREE.InstancedBufferAttribute(colors, 3))

  const brightnessUni = { value: 1.0 }
  const material = new THREE.ShaderMaterial({
    uniforms:       { uAtlas: { value: atlas }, uBrightness: brightnessUni },
    vertexShader:   VERT,
    fragmentShader: FRAG,
    transparent:    true,
    depthWrite:     true,
    alphaTest:      0.05,
    side:           THREE.DoubleSide,
  })

  const letterMesh = new THREE.InstancedMesh(baseGeo, material, count)
  letterMesh.frustumCulled = false
  letterMesh.renderOrder   = 2

  // Apply instance matrices
  const im = new THREE.Matrix4()
  for (let i = 0; i < count; i++) {
    im.fromArray(matrices, i * 16)
    letterMesh.setMatrixAt(i, im)
  }
  letterMesh.instanceMatrix.needsUpdate = true

  // ---------------------------------------------------------------------------
  // Petal backing meshes (solid dark, one per petal)
  // ---------------------------------------------------------------------------

  const backMat = new THREE.MeshBasicMaterial({
    color:      C_BACKING,
    side:       THREE.DoubleSide,
    depthWrite: true,
  })
  const backingGroup = new THREE.Group()
  const NU2 = 8, NV2 = 4

  LAYERS.forEach((layer, layerIdx) => {
    const rOrder = (LAYERS.length - 1 - layerIdx) * 2  // outer layers first = lower renderOrder

    for (let pi = 0; pi < layer.n; pi++) {
      const angle = (2 * Math.PI * pi / layer.n) + layer.off
      const verts: number[] = []
      const inds:  number[] = []

      for (let iu = 0; iu <= NU2; iu++) {
        for (let iv = 0; iv <= NV2; iv++) {
          const u  = iu / NU2
          const v  = (iv / NV2) * 2 - 1
          const pt = rotY(petalPt(u, v, layer.p), angle)
          verts.push(pt.x, pt.y, pt.z)
        }
      }
      for (let iu = 0; iu < NU2; iu++) {
        for (let iv = 0; iv < NV2; iv++) {
          const a = iu * (NV2 + 1) + iv
          const b = iu * (NV2 + 1) + iv + 1
          const c = (iu + 1) * (NV2 + 1) + iv
          const d = (iu + 1) * (NV2 + 1) + iv + 1
          inds.push(a, c, b, b, c, d)
        }
      }

      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3))
      geo.setIndex(inds)
      const mesh = new THREE.Mesh(geo, backMat)
      mesh.renderOrder  = rOrder
      backingGroup.add(mesh)
    }
  })

  // ---------------------------------------------------------------------------
  // Glow sprites
  // ---------------------------------------------------------------------------

  const heartGlow  = makeGlow('#FF2E78', 2.2)
  heartGlow.position.set(0, 0.3, 0.3)

  const outerGlow  = makeGlow('#FF6AAE', 4.0)
  outerGlow.position.set(0, 0.5, -0.2)
  outerGlow.renderOrder = 0

  // Pink point light at the heart
  const light = new THREE.PointLight('#FF1060', 1.6, 10)
  light.position.set(0, 0.5, 2.5)

  // ---------------------------------------------------------------------------
  // Assemble group
  // ---------------------------------------------------------------------------

  const group = new THREE.Group()
  group.scale.setScalar(1.5)
  // Tilt the rose slightly to show its face better
  group.rotation.x = -0.3

  group.add(backingGroup)
  group.add(letterMesh)
  group.add(heartGlow)
  group.add(outerGlow)
  group.add(light)

  scene.add(group)

  let disposed = false

  // ---------------------------------------------------------------------------
  // Handle
  // ---------------------------------------------------------------------------

  return {
    tick(elapsed: number) {
      if (disposed) return
      group.rotation.y = elapsed * 0.0004
      brightnessUni.value = 0.88 + 0.12 * Math.sin(elapsed * 2.1)
    },

    startWindSpiral() {
      // noop: handled by full bouquet later
    },

    dispose() {
      if (disposed) return
      disposed = true
      scene.remove(group)

      baseGeo.dispose()
      material.dispose()
      atlas.dispose()
      backMat.dispose()

      backingGroup.children.forEach((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose()
      })

      heartGlow.material.dispose()
      ;(heartGlow.material as THREE.SpriteMaterial).map?.dispose()
      outerGlow.material.dispose()
      ;(outerGlow.material as THREE.SpriteMaterial).map?.dispose()
    },
  }
}

// ---------------------------------------------------------------------------
// Helpers for full bouquet
// ---------------------------------------------------------------------------

function easeOut3(t: number): number {
  const t1 = 1 - t
  return 1 - t1 * t1 * t1
}

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t)
}

interface RoseParts {
  group: THREE.Group
  brightnessUni: { value: number }
  light: THREE.PointLight
  dispose(): void
}

function buildRoseMesh(atlas: THREE.CanvasTexture, name: string, rotOffset: number): RoseParts {
  const count      = totalLetterCount()
  const uvOffsets  = new Float32Array(count * 2)
  const colors     = new Float32Array(count * 3)
  const matrices   = new Float32Array(count * 16)
  const dummy      = new THREE.Object3D()
  const ZFwd       = new THREE.Vector3(0, 0, 1)
  const tmpA       = new THREE.Vector3()
  const tmpB       = new THREE.Vector3()
  const tmpN       = new THREE.Vector3()
  let idx          = 0
  let letterCursor = 0

  LAYERS.forEach((layer, layerIdx) => {
    const layerT = layerIdx / (LAYERS.length - 1)
    for (let pi = 0; pi < layer.n; pi++) {
      const angle = (2 * Math.PI * pi / layer.n) + layer.off
      for (let iu = 0; iu < GRID_U; iu++) {
        for (let iv = 0; iv < GRID_V; iv++) {
          const u  = (iu + 0.5) / GRID_U
          const v  = (iv / (GRID_V - 1)) * 2 - 1
          const lp = petalPt(u, v, layer.p)
          const wp = rotY(lp, angle)
          const eps = 0.001
          tmpA.copy(petalPt(u + eps, v, layer.p)).sub(petalPt(u - eps, v, layer.p)).normalize()
          tmpB.copy(petalPt(u, v + eps, layer.p)).sub(petalPt(u, v - eps, layer.p)).normalize()
          tmpN.crossVectors(tmpA, tmpB).normalize()
          const wn = rotY(tmpN, angle).normalize()
          dummy.position.copy(wp)
          dummy.quaternion.setFromUnitVectors(ZFwd, wn)
          dummy.scale.setScalar(1)
          dummy.updateMatrix()
          dummy.matrix.toArray(matrices, idx * 16)
          const ch         = name[letterCursor % name.length]!
          const [uo, vo]   = charToGlyph(ch)
          uvOffsets[idx * 2]     = uo
          uvOffsets[idx * 2 + 1] = vo
          letterCursor++
          const baseCol = new THREE.Color()
          baseCol.lerpColors(C_HEART, C_MID, layerT * 0.55 + u * 0.45)
          baseCol.lerp(C_EDGE, Math.abs(v) * 0.38)
          colors[idx * 3]     = baseCol.r
          colors[idx * 3 + 1] = baseCol.g
          colors[idx * 3 + 2] = baseCol.b
          idx++
        }
      }
    }
  })

  const baseGeo = new THREE.PlaneGeometry(0.075, 0.095)
  baseGeo.setAttribute('aUVOffset',    new THREE.InstancedBufferAttribute(uvOffsets, 2))
  baseGeo.setAttribute('aLetterColor', new THREE.InstancedBufferAttribute(colors, 3))
  const brightnessUni = { value: 1.0 }
  const material = new THREE.ShaderMaterial({
    uniforms:       { uAtlas: { value: atlas }, uBrightness: brightnessUni },
    vertexShader:   VERT,
    fragmentShader: FRAG,
    transparent:    true,
    depthWrite:     true,
    alphaTest:      0.05,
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

  const backMat = new THREE.MeshBasicMaterial({ color: C_BACKING, side: THREE.DoubleSide, depthWrite: true })
  const backingGroup = new THREE.Group()
  const NU2 = 8, NV2 = 4
  LAYERS.forEach((layer, layerIdx) => {
    const rOrder = (LAYERS.length - 1 - layerIdx) * 2
    for (let pi = 0; pi < layer.n; pi++) {
      const angle = (2 * Math.PI * pi / layer.n) + layer.off
      const verts: number[] = []
      const inds:  number[] = []
      for (let iu = 0; iu <= NU2; iu++) {
        for (let iv = 0; iv <= NV2; iv++) {
          const u  = iu / NU2
          const v  = (iv / NV2) * 2 - 1
          const pt = rotY(petalPt(u, v, layer.p), angle)
          verts.push(pt.x, pt.y, pt.z)
        }
      }
      for (let iu = 0; iu < NU2; iu++) {
        for (let iv = 0; iv < NV2; iv++) {
          const a = iu * (NV2 + 1) + iv
          const b = iu * (NV2 + 1) + iv + 1
          const c = (iu + 1) * (NV2 + 1) + iv
          const d = (iu + 1) * (NV2 + 1) + iv + 1
          inds.push(a, c, b, b, c, d)
        }
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3))
      geo.setIndex(inds)
      const mesh = new THREE.Mesh(geo, backMat)
      mesh.renderOrder = rOrder
      backingGroup.add(mesh)
    }
  })

  const heartGlow = makeGlow('#FF2E78', 2.2)
  heartGlow.position.set(0, 0.3, 0.3)
  const outerGlow = makeGlow('#FF6AAE', 4.0)
  outerGlow.position.set(0, 0.5, -0.2)
  outerGlow.renderOrder = 0
  const light = new THREE.PointLight('#FF1060', 1.6, 10)
  light.position.set(0, 0.5, 2.5)

  const group = new THREE.Group()
  group.rotation.y = rotOffset
  group.add(backingGroup, letterMesh, heartGlow, outerGlow, light)

  return {
    group,
    brightnessUni,
    light,
    dispose() {
      baseGeo.dispose()
      material.dispose()
      backMat.dispose()
      backingGroup.children.forEach(child => {
        if (child instanceof THREE.Mesh) child.geometry.dispose()
      })
      heartGlow.material.dispose()
      ;(heartGlow.material as THREE.SpriteMaterial).map?.dispose()
      outerGlow.material.dispose()
      ;(outerGlow.material as THREE.SpriteMaterial).map?.dispose()
    },
  }
}

// ---------------------------------------------------------------------------
// createFullBouquet
// ---------------------------------------------------------------------------

export function createFullBouquet(
  scene:     THREE.Scene,
  _camera:   THREE.Camera,
  guestName: string,
  _cameraZ:  number,
): BouquetHandle {
  const atlas = buildAtlas()
  const name  = guestName.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'ROSE'

  const bouquetGroup = new THREE.Group()
  bouquetGroup.rotation.x = -0.25
  scene.add(bouquetGroup)

  // --- 7 roses: center + ring of 6 ---
  const roseConfigs = [
    { x: 0, y: 0, z: 0, scale: 1.5, rotY: 0 },
    ...Array.from({ length: 6 }, (_, i) => {
      const angle = i * Math.PI / 3
      return {
        x:     Math.cos(angle) * 1.9,
        y:     Math.sin(angle) * 1.1 - 0.6,
        z:     -Math.sin(angle * 0.7) * 0.4,
        scale: 1.1,
        rotY:  i * Math.PI / 3 * 0.4,
      }
    }),
  ]

  const roses: RoseParts[] = roseConfigs.map(cfg => {
    const r = buildRoseMesh(atlas, name, cfg.rotY)
    r.group.position.set(cfg.x, cfg.y, cfg.z)
    r.group.scale.setScalar(cfg.scale)
    bouquetGroup.add(r.group)
    return r
  })

  // Ring roses start invisible; bloom in phase 4
  for (let i = 1; i < roses.length; i++) roses[i]!.group.scale.setScalar(0)

  // --- Baby's breath ---
  const babyGeo = new THREE.BufferGeometry()
  const babyPos = new Float32Array(400 * 3)
  for (let i = 0; i < 400; i++) {
    const r     = 1.4 + Math.random() * 1.5
    const theta = Math.random() * Math.PI * 2
    const phi   = Math.random() * Math.PI * 0.6
    babyPos[i * 3]     = r * Math.sin(phi) * Math.cos(theta)
    babyPos[i * 3 + 1] = r * Math.cos(phi) - 0.3
    babyPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) * 0.5
  }
  babyGeo.setAttribute('position', new THREE.BufferAttribute(babyPos, 3))
  const babyMat = new THREE.PointsMaterial({ color: 0xFFFBF0, size: 0.06, transparent: true, opacity: 0.85, sizeAttenuation: true })
  const baby    = new THREE.Points(babyGeo, babyMat)
  baby.renderOrder = 1
  bouquetGroup.add(baby)

  // --- Eucalyptus leaves ---
  const leavesGroup = new THREE.Group()
  const leafMat  = new THREE.MeshBasicMaterial({ color: 0x3A6B4A, transparent: true, opacity: 0, side: THREE.DoubleSide })
  const leafGeos: THREE.PlaneGeometry[] = []
  for (let i = 0; i < 20; i++) {
    const r     = 2.0 + Math.random() * 0.6
    const theta = Math.random() * Math.PI * 2
    const phi   = (0.4 + Math.random() * 0.5) * Math.PI
    const lx    = r * Math.sin(phi) * Math.cos(theta)
    const ly    = r * Math.cos(phi) - 0.3
    const lz    = r * Math.sin(phi) * Math.sin(theta) * 0.5
    const geo   = new THREE.PlaneGeometry(0.4 + Math.random() * 0.2, 0.18 + Math.random() * 0.08)
    leafGeos.push(geo)
    const leaf  = new THREE.Mesh(geo, leafMat)
    leaf.position.set(lx, ly, lz)
    leaf.lookAt(lx * 2, ly, lz * 2)
    leaf.rotateX(Math.random() * 0.4 - 0.2)
    leavesGroup.add(leaf)
  }
  bouquetGroup.add(leavesGroup)

  // --- Wrapping paper cone ---
  const coneRows  = 12
  const coneCols  = 20
  const coneCount = coneRows * coneCols
  const coneUVOff = new Float32Array(coneCount * 2)
  const coneCols3 = new Float32Array(coneCount * 3)
  const coneMats  = new Float32Array(coneCount * 16)
  const coneC     = new THREE.Color('#FFF3E0')
  const coneDummy = new THREE.Object3D()
  let cIdx = 0, cLetter = 0
  for (let row = 0; row < coneRows; row++) {
    const t  = row / (coneRows - 1)
    const cy = -3.5 + t * 2.5
    const cr = t * 1.8
    for (let col = 0; col < coneCols; col++) {
      const angle   = (col / coneCols) * Math.PI * 2
      const cx      = cr * Math.cos(angle)
      const cz      = cr * Math.sin(angle)
      const outward = new THREE.Vector3(Math.cos(angle), 0.3, Math.sin(angle)).normalize()
      coneDummy.position.set(cx, cy, cz)
      coneDummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), outward)
      coneDummy.scale.setScalar(0.9)
      coneDummy.updateMatrix()
      coneDummy.matrix.toArray(coneMats, cIdx * 16)
      const ch         = name[cLetter % name.length]!
      const [cuo, cvo] = charToGlyph(ch)
      coneUVOff[cIdx * 2]     = cuo
      coneUVOff[cIdx * 2 + 1] = cvo
      cLetter++
      coneCols3[cIdx * 3]     = coneC.r
      coneCols3[cIdx * 3 + 1] = coneC.g
      coneCols3[cIdx * 3 + 2] = coneC.b
      cIdx++
    }
  }
  const coneGeo = new THREE.PlaneGeometry(0.075, 0.095)
  coneGeo.setAttribute('aUVOffset',    new THREE.InstancedBufferAttribute(coneUVOff, 2))
  coneGeo.setAttribute('aLetterColor', new THREE.InstancedBufferAttribute(coneCols3, 3))
  const coneBriUni = { value: 0.0 }
  const coneMat = new THREE.ShaderMaterial({
    uniforms:       { uAtlas: { value: atlas }, uBrightness: coneBriUni },
    vertexShader:   VERT,
    fragmentShader: FRAG,
    transparent:    true,
    depthWrite:     false,
    alphaTest:      0.05,
    side:           THREE.DoubleSide,
  })
  const coneMesh = new THREE.InstancedMesh(coneGeo, coneMat, coneCount)
  coneMesh.frustumCulled = false
  coneMesh.renderOrder   = 1
  const coneIM = new THREE.Matrix4()
  for (let i = 0; i < coneCount; i++) {
    coneIM.fromArray(coneMats, i * 16)
    coneMesh.setMatrixAt(i, coneIM)
  }
  coneMesh.instanceMatrix.needsUpdate = true
  bouquetGroup.add(coneMesh)

  // --- Ribbon bow ---
  const ribbonMat = new THREE.MeshBasicMaterial({ color: 0xC8A87A, transparent: true, opacity: 0 })
  const ribbonGroup = new THREE.Group()
  ribbonGroup.position.set(0, -1, 0)
  const leftLoop  = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07, 8, 20), ribbonMat)
  leftLoop.position.set(-0.3, 0, 0.1)
  leftLoop.rotation.set(0.3, 0.2, 0.4)
  const rightLoop = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07, 8, 20), ribbonMat)
  rightLoop.position.set(0.3, 0, 0.1)
  rightLoop.rotation.set(0.3, -0.2, -0.4)
  const leftTail  = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.06), ribbonMat)
  leftTail.position.set(-0.35, -0.4, 0.05)
  leftTail.rotation.z = -0.3
  const rightTail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.06), ribbonMat)
  rightTail.position.set(0.35, -0.4, 0.05)
  rightTail.rotation.z = 0.3
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), ribbonMat)
  ribbonGroup.add(leftLoop, rightLoop, leftTail, rightTail, knot)
  bouquetGroup.add(ribbonGroup)

  // --- Gift tag ---
  const tagCanvas = document.createElement('canvas')
  tagCanvas.width  = 128
  tagCanvas.height = 64
  const tctx = tagCanvas.getContext('2d')!
  tctx.fillStyle = '#FFF8F0'
  tctx.fillRect(0, 0, 128, 64)
  tctx.strokeStyle = '#C8A87A'
  tctx.lineWidth = 2
  tctx.strokeRect(2, 2, 124, 60)
  tctx.fillStyle = '#5D3A1A'
  tctx.font = "italic 14px Georgia, serif"
  tctx.textAlign = 'center'
  tctx.textBaseline = 'middle'
  tctx.fillText(`for ${guestName.slice(0, 12)}`, 64, 32)
  const tagTex = new THREE.CanvasTexture(tagCanvas)
  const tagGeo = new THREE.PlaneGeometry(0.6, 0.3)
  const tagMat = new THREE.MeshBasicMaterial({ map: tagTex, transparent: true, side: THREE.DoubleSide, opacity: 0 })
  const tag    = new THREE.Mesh(tagGeo, tagMat)
  tag.position.set(0.5, -1.6, 0.2)
  const stringGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.5, 4)
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xC8A87A, transparent: true, opacity: 0 })
  const tagString = new THREE.Mesh(stringGeo, stringMat)
  tagString.position.set(0.5, -1.35, 0.2)
  bouquetGroup.add(tag, tagString)

  // --- Letter rain (phase 1, 0–3s) ---
  const rainGroup  = new THREE.Group()
  scene.add(rainGroup)
  const rainGeo  = new THREE.PlaneGeometry(0.12, 0.14)
  const rainMat  = new THREE.MeshBasicMaterial({ map: atlas, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false })
  interface RainPlane { mesh: THREE.Mesh; vy: number }
  const rainPlanes: RainPlane[] = []
  for (let i = 0; i < 200; i++) {
    const m = new THREE.Mesh(rainGeo, rainMat)
    m.position.set((Math.random() - 0.5) * 10, 3 + Math.random() * 4, (Math.random() - 0.5) * 4)
    m.rotation.z = Math.random() * Math.PI * 2
    rainPlanes.push({ mesh: m, vy: 1.5 + Math.random() * 1.5 })
    rainGroup.add(m)
  }
  bouquetGroup.visible = false

  let disposed    = false
  let windActive  = false
  let windStart   = 0
  let lastElapsed = 0

  return {
    tick(elapsed: number) {
      if (disposed) return
      const dt = Math.min(elapsed - lastElapsed, 0.1)
      lastElapsed = elapsed

      // Phase 1: letter rain (0–3s)
      if (elapsed < 3) {
        rainGroup.visible = true
        for (const { mesh, vy } of rainPlanes) {
          mesh.position.y -= vy * dt
          if (mesh.position.y < -4) mesh.position.y = 5
        }
      } else {
        rainGroup.visible = false
        bouquetGroup.visible = true
      }

      // Phase 2: center rose scales in (3–8s)
      if (elapsed >= 3 && elapsed <= 8) {
        const t = easeOut3(clamp01((elapsed - 3) / 5))
        roses[0]!.group.scale.setScalar(lerp(0, 1.5, t))
      }

      // Phase 3: accessories fade in (8–10s)
      if (elapsed >= 8 && elapsed <= 11) {
        const t = clamp01((elapsed - 8) / 2)
        leafMat.opacity     = t * 0.85
        coneBriUni.value    = t * 0.9
        ribbonMat.opacity   = t * 0.9
        tagMat.opacity      = t
        stringMat.opacity   = t
      } else if (elapsed > 11) {
        leafMat.opacity   = 0.85
        coneBriUni.value  = 0.9
        ribbonMat.opacity = 0.9
        tagMat.opacity    = 1
        stringMat.opacity = 1
      }

      // Phase 4: ring roses bloom (11–19s), staggered 1.2s each
      for (let i = 1; i <= 6; i++) {
        const bs = 11 + (i - 1) * 1.2
        if (elapsed >= bs) {
          const t = easeOut3(clamp01((elapsed - bs) / 1.0))
          roses[i]!.group.scale.setScalar(lerp(0, 1.1, t))
          if (elapsed < bs + 0.6) {
            const pt = (elapsed - bs) / 0.6
            roses[i]!.light.intensity = pt < 0.3 ? (pt / 0.3) * 3 : 3 - ((pt - 0.3) / 0.7) * (3 - 0.8)
          } else {
            roses[i]!.light.intensity = 0.8
          }
        }
      }

      // Phase 5: steady breathing (19+s)
      if (elapsed >= 19) {
        bouquetGroup.scale.setScalar(1 + 0.015 * Math.sin(elapsed * 1.5))
        bouquetGroup.rotation.y = elapsed * 0.0003
      }

      // Tag pendulum
      if (elapsed >= 8) {
        tag.rotation.z = Math.sin(elapsed * 1.4) * 0.12
      }

      // Brightness pulse for all roses
      const brightness = 0.88 + 0.12 * Math.sin(elapsed * 2.1)
      for (const r of roses) r.brightnessUni.value = brightness

      // Wind scatter
      if (windActive) {
        const we = elapsed - windStart
        bouquetGroup.position.y += 0.004 * Math.min(we * 2, 1)
        const sc = bouquetGroup.scale.x * Math.pow(0.998, dt * 60)
        bouquetGroup.scale.setScalar(sc)
      }
    },

    startWindSpiral() {
      windActive = true
      windStart  = lastElapsed
    },

    dispose() {
      if (disposed) return
      disposed = true
      scene.remove(bouquetGroup)
      scene.remove(rainGroup)

      for (const r of roses) r.dispose()
      atlas.dispose()

      babyGeo.dispose()
      babyMat.dispose()

      leafMat.dispose()
      for (const g of leafGeos) g.dispose()

      coneGeo.dispose()
      coneMat.dispose()

      ;[leftLoop, rightLoop, leftTail, rightTail, knot].forEach(m => m.geometry.dispose())
      ribbonMat.dispose()

      tagGeo.dispose()
      tagTex.dispose()
      tagMat.dispose()
      stringGeo.dispose()
      stringMat.dispose()
      rainGeo.dispose()
      rainMat.dispose()
    },
  }
}
