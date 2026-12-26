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
